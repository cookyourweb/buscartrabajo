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

// --- Extraer ID ---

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

// --- Respuestas de cv-server ---------------------------------------------------------------

/** GET /maquina/ofertas/{id} de una oferta lista; `cambios` pisa la oferta. */
const leida = (cambios = {}, cuerpo = {}) => ({ statusCode: 200, body: {
  oferta: { id: ID, empresa: 'ACME <S.L.>', puesto: 'Lead "AI" Engineer', estado: 'En proceso', emailEmpresa: EMAIL, ...cambios },
  puede_enviar: true, motivo: null, email_usuaria: 'ana@acme.test', ...cuerpo,
} });
const revisar = (entrada) => ejecutar('code-revisar-envio-mandar.js', { entrada, nodos: { 'Code - Extraer ID Mandar': { id: ID } } })[0].json;
const pagina = (entrada) => ejecutar('code-pagina-confirmar-mandar.js', { entrada, nodos: { 'Code - Extraer ID Mandar (GET)': { id: ID } } })[0].json.html;
const decidir = (entrada) => ejecutar('code-decidir-envio-mandar.js', {
  entrada, nodos: { 'Code - Revisar Envio Mandar': { id: ID, responderA: 'ana@acme.test' } } })[0].json;

test('solo cambiado=true con intento continua tras el cerrojo', () => {
  const r = decidir({ statusCode: 200, body: { cambiado: true, intento: 'i-1', oferta: { emailEmpresa: EMAIL } } });
  assert.deepEqual([r.decision, r.intento, r.responderA], ['continue', 'i-1', 'ana@acme.test']);
  assert.ok(r.html.includes(EMAIL));
  for (const entrada of [{}, { statusCode: 200, body: { cambiado: true } }, { statusCode: 500 }, { statusCode: 409, body: { motivo: 'ambigua' } }]) {
    assert.equal(decidir(entrada).decision, 'error', JSON.stringify(entrada));
  }
  const no = decidir({ statusCode: 409, body: { cambiado: false, estado_actual: '<b>x</b>', motivo: 'estado' } });
  assert.equal(no.decision, 'stop');
  assert.match(no.html, /No se ha enviado nada/);
  assert.ok(!no.html.includes('<b>x</b>'));
});

test('"Solo si Continuar Mandar" deja pasar solo un envio bloqueado', () => {
  const run = (json) => new Function('$input', codigo('code-solo-si-continuar-mandar.js'))({ all: () => [{ json }] });
  assert.equal(run({ decision: 'continue', id: ID, intento: 'i-1' }).length, 1);
  assert.equal(run({ decision: 'continue', id: ID }).length, 0, 'sin intento no hay cerrojo');
  assert.equal(run({ decision: 'stop', id: ID, intento: 'i-1' }).length, 0);
  assert.equal(run({ id: ID }).length, 0);
});

test('la pagina muestra destinatario y oferta, escapados, y un formulario POST con el id', () => {
  const html = pagina(leida());
  assert.match(html, /<form method="post" action="">/);
  assert.ok(html.includes(`<input type="hidden" name="id" value="${ID}">`));
  assert.ok(html.includes(EMAIL));
  assert.ok(html.includes('ACME &lt;S.L.&gt;') && html.includes('Lead &quot;AI&quot; Engineer'));
  assert.ok(!html.includes('<S.L.>'));
  assert.ok(!pagina(leida({ emailEmpresa: 'a"><script>x</script>@b.com' })).includes('<script'));
});

test('la pagina y el POST aplican la misma regla (misma decision para cada caso)', () => {
  const casos = [
    leida(),
    leida({ estado: 'Enviado a empresa' }, { puede_enviar: false, motivo: 'estado' }),
    leida({}, { puede_enviar: false, motivo: 'falta la carta' }),
    leida({}, { email_usuaria: null }),
    leida({ emailEnviado: 'vieja@acme.test' }, { email_usuaria: null }),
    { statusCode: 404, body: {} },
  ];
  for (const c of casos) {
    assert.equal(/<form/.test(pagina(c)), revisar(c).decision === 'continue', JSON.stringify(c).slice(0, 120));
  }
});

// --- Correo de notificacion ---------------------------------------------------------------

function correo({ email = EMAIL, linkOferta = 'https://empresa.example/jobs/1' } = {}) {
  const nodos = {
    'Code - Datos Oferta': { id: ID, oferta: { empresa: 'ACME', puesto: 'Lead AI', emailEmpresa: email, enlace: linkOferta } },
    'Groq - Generar Carta': { carta: 'Hola.' },
    'CV Server - Generar CV': { link: 'https://drive.google.com/file/d/abc/view', email: 'yo@example.com' },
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
