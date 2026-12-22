// Los nodos de codigo de "Mandar Empresa" no son modulos: son el cuerpo de una funcion que
// n8n ejecuta con `$input` y `$` en el ambito. Aqui se ejecutan igual, con datos falsos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const codigo = (f) => readFileSync(new URL(`../workflows/PROD/nodes/${f}`, import.meta.url), 'utf8');
const ID = '2f1c3a4b-1111-4222-8333-abcdefabcdef';

function ejecutar(fichero, { entrada = {}, nodos = {} } = {}) {
  const $input = { first: () => ({ json: entrada }), all: () => [{ json: entrada }] };
  const $ = (n) => {
    assert.ok(n in nodos, `el nodo pide $('${n}') y el test no lo ha preparado`);
    return { first: () => ({ json: nodos[n] }), item: { json: nodos[n] } };
  };
  return new Function('$input', '$', codigo(fichero))($input, $);
}

const EMAIL = 'rrhh@empresa.example';
const rt = (t) => (t ? [{ plain_text: t, text: { content: t } }] : []);
/** Pagina de Notion de una oferta lista para enviar; `cambios` pisa propiedades. */
const oferta = (cambios = {}) => ({
  id: ID,
  properties: {
    Empresa: { title: [{ plain_text: 'ACME <S.L.>' }] },
    Puesto: { rich_text: rt('Lead "AI" Engineer') },
    Estado: { select: { name: 'En proceso' } },
    'Email empresa': { email: EMAIL },
    'Carta Enviada': { rich_text: rt('Hola, esta es mi carta.') },
    'Link CV Drive': { url: 'https://drive.google.com/file/d/abc/view' },
    'Link oferta': { url: 'https://empresa.example/jobs/1' },
    ...cambios,
  },
});
const decidir = (pagina) => ejecutar('code-decidir-envio-mandar.js', { entrada: pagina, nodos: { 'Code - Extraer ID Mandar': { id: ID } } })[0].json;
const pagina = (p) => ejecutar('code-pagina-confirmar-mandar.js', { entrada: p, nodos: { 'Code - Extraer ID Mandar (GET)': { id: ID } } })[0].json.html;

// --- Extraer ID ---------------------------------------------------------------------------

test('Extraer ID (POST) lee el body del formulario y, si no, la query, y valida', () => {
  const run = (entrada) => new Function('$input', codigo('code-extraer-id-mandar.js'))({ first: () => ({ json: entrada }) });
  assert.equal(run({ body: { id: ID }, query: {} })[0].json.id, ID);
  assert.equal(run({ query: { id: ID } })[0].json.id, ID);
  assert.throws(() => run({ body: {}, query: {} }));
  assert.throws(() => run({ body: { id: '../../x' } }));
});

test('Extraer ID (GET) solo acepta un id de Notion en la query', () => {
  const run = (entrada) => new Function('$input', codigo('code-extraer-id-mandar-get.js'))({ first: () => ({ json: entrada }) });
  assert.equal(run({ query: { id: ID } })[0].json.id, ID);
  for (const malo of [{}, { query: {} }, { query: { id: '../x' } }, { query: { id: 'a"b' } }, { body: { id: ID } }]) {
    assert.throws(() => run(malo));
  }
});

// --- Decidir (POST) -----------------------------------------------------------------------

test('oferta lista (En proceso, email valido, carta y CV): continue, con id y fecha', () => {
  const r = decidir(oferta());
  assert.equal(r.decision, 'continue');
  assert.equal(r.id, ID);
  assert.ok(!Number.isNaN(Date.parse(r.fechaEnvio)));
  assert.ok(r.html.includes(EMAIL));
});

test('ya enviada (Enviado a empresa): stop y mensaje neutro', () => {
  const r = decidir(oferta({ Estado: { select: { name: 'Enviado a empresa' } } }));
  assert.equal(r.decision, 'stop');
  assert.match(r.html, /ya se envió/);
  assert.match(r.html, /No se ha enviado nada/);
});

test('sin Email empresa, vacio o invalido: stop', () => {
  for (const email of [undefined, null, '', '   ', 'sin-arroba', 'a@b', 'dos@a@b.com', 'x y@b.com', 'a@b.com,c@d.com', '<x@b.com>']) {
    const r = decidir(oferta({ 'Email empresa': { email } }));
    assert.equal(r.decision, 'stop', String(email));
  }
  assert.equal(decidir(oferta({ 'Email empresa': undefined })).decision, 'stop');
});

test('CV o carta sin generar, o estado distinto de En proceso: stop', () => {
  for (const cambios of [
    { 'Carta Enviada': { rich_text: [] } },
    { 'Carta Enviada': { rich_text: rt('   ') } },
    { 'Link CV Drive': { url: null } },
    { 'Link CV Drive': { url: 'javascript:alert(1)' } },
    { Estado: { select: { name: 'Pendiente' } } },
    { Estado: { select: { name: 'Aprobado' } } },
    { Estado: { select: { name: 'Descartado' } } },
    { Estado: { select: { name: 'Entrevista' } } },
    { Estado: { select: null } },
  ]) {
    const r = decidir(oferta(cambios));
    assert.equal(r.decision, 'stop', JSON.stringify(cambios));
    assert.match(r.html, /No se ha enviado nada/);
  }
});

test('una respuesta de Notion rara (sin properties o de error) es stop', () => {
  for (const entrada of [{}, { properties: null }, { object: 'error', status: 404 }]) {
    assert.equal(decidir(entrada).decision, 'stop');
  }
});

test('el email y el estado se escapan en la respuesta', () => {
  const r = decidir(oferta({ Estado: { select: { name: '<b>x</b>' } } }));
  assert.ok(!r.html.includes('<b>x</b>'));
});

test('"Solo si Continuar Mandar" deja pasar solo decision=continue', () => {
  const run = (json) => new Function('$input', codigo('code-solo-si-continuar-mandar.js'))({ all: () => [{ json }] });
  assert.equal(run({ decision: 'continue', id: ID }).length, 1);
  assert.equal(run({ decision: 'stop', id: ID }).length, 0);
  assert.equal(run({ id: ID }).length, 0);
});

// --- Pagina de confirmacion (GET) ---------------------------------------------------------

test('la pagina muestra destinatario y oferta, escapados, y un formulario POST con el id', () => {
  const html = pagina(oferta());
  assert.match(html, /<form method="post" action="">/);
  assert.ok(html.includes(`<input type="hidden" name="id" value="${ID}">`));
  assert.match(html, /Enviar a la empresa/);
  assert.ok(html.includes(EMAIL));
  assert.ok(html.includes('ACME &lt;S.L.&gt;'));
  assert.ok(html.includes('Lead &quot;AI&quot; Engineer'));
  assert.ok(!html.includes('<S.L.>'));
});

test('la pagina no inyecta HTML por el email', () => {
  const html = pagina(oferta({ 'Email empresa': { email: 'a"><script>alert(1)</script>@b.com' } }));
  assert.ok(!html.includes('<script'));
  assert.ok(!/<form/.test(html), 'un email invalido no debe ofrecer enviar');
});

test('si no se puede enviar (ya enviada, sin email, sin CV) no hay formulario ni boton', () => {
  for (const cambios of [
    { Estado: { select: { name: 'Enviado a empresa' } } },
    { 'Email empresa': { email: null } },
    { 'Carta Enviada': { rich_text: [] } },
    { 'Link CV Drive': { url: null } },
  ]) {
    const html = pagina(oferta(cambios));
    assert.ok(!/<form/.test(html), JSON.stringify(cambios));
    assert.ok(!/<button/.test(html));
  }
});

test('la pagina y el POST aplican la misma regla (misma decision para cada caso)', () => {
  const casos = [
    oferta(), oferta({ Estado: { select: { name: 'Enviado a empresa' } } }), oferta({ 'Email empresa': { email: '' } }),
    oferta({ 'Link CV Drive': { url: null } }), oferta({ Estado: { select: { name: 'Pendiente' } } }), {},
  ];
  for (const c of casos) {
    assert.equal(/<form/.test(pagina(c)), decidir(c).decision === 'continue', JSON.stringify(c).slice(0, 80));
  }
});

// --- Correo de notificacion ---------------------------------------------------------------

function correo({ email = EMAIL, linkOferta = 'https://empresa.example/jobs/1' } = {}) {
  const props = {
    Empresa: { title: [{ plain_text: 'ACME' }] },
    Puesto: { rich_text: [{ text: { content: 'Lead AI' } }] },
    'Email empresa': { email },
    'Link oferta': { url: linkOferta },
    'Email Enviado': { email: 'yo@example.com' },
  };
  const nodos = {
    'Notion - Obtener Datos Oferta': { id: ID, properties: props },
    'Groq - Generar Carta': { carta: 'Hola.' },
    'CV Server - Generar CV': { link: 'https://drive.google.com/file/d/abc/view' },
  };
  const r = ejecutar('code-preparar-email-carta-cv.js', { nodos })[0].json;
  return { ...r, subject: JSON.parse(r.brevoBody).subject };
}

test('el asunto dice que el CV y la carta estan listos, no "Revisar y enviar"', () => {
  const { subject } = correo();
  assert.equal(subject, 'CV y carta listos: Lead AI — ACME');
  assert.ok(!/Revisar y enviar/i.test(subject));
});

test('el correo lleva "Abrir oferta" con la URL de Link oferta', () => {
  const { htmlContent } = correo();
  assert.match(htmlContent, /<a href="https:\/\/empresa\.example\/jobs\/1"[^>]*>[^<]*Abrir oferta/);
});

test('"Abrir oferta" solo con http/https y escapado', () => {
  for (const malo of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x', '', null, 'empresa.example/sin-esquema']) {
    assert.ok(!/Abrir oferta/.test(correo({ linkOferta: malo }).htmlContent), String(malo));
  }
  const html = correo({ linkOferta: 'https://e.example/?a=1&b="x"<y>' }).htmlContent;
  assert.ok(html.includes('href="https://e.example/?a=1&amp;b=&quot;x&quot;&lt;y&gt;"'));
});

test('el boton de enviar a la empresa solo sale si hay Email empresa', () => {
  assert.match(correo().htmlContent, /Enviar a empresa/);
  assert.ok(correo().htmlContent.includes('@@SECRET:Webhook Mandar Empresa?id=' + ID));
  for (const email of [null, '', 'sin-arroba']) {
    const { htmlContent } = correo({ email });
    assert.ok(!/Enviar a empresa/.test(htmlContent), String(email));
    assert.ok(!htmlContent.includes('@@SECRET:Webhook Mandar Empresa'), String(email));
  }
});

test('el correo ya no dice que hay que "enviar" tras revisar: dice que esta listo', () => {
  const { htmlContent } = correo({ email: null });
  assert.ok(!/pulsá Enviar/i.test(htmlContent));
});
