// F1-7: Aprobar, Descartar and the 15-minute cron only name an action; cv-server decides (D14).
// 409 -> normal page, no alert. 404, 5xx or timeout -> generic page and then Stop and Error (R40).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo, alcanzables, salidas } from './lib/n8n.mjs';

const CV = 'https://cv-server-ggd8.onrender.com';
const ID = '2f1c3a4b111142228333abcdefabcdef';
const APROBAR = 'cv-server - Aprobar';
const APROBAR_CRON = 'cv-server - Aprobar (cron)';
const DESCARTAR = 'cv-server - Descartar';
const DOCS = 'cv-server - Guardar Documentos';
const OFERTA = {
  id: ID, empresa: 'ACME', puesto: 'Lead', estado: 'En proceso', emailEmpresa: 'rrhh@acme.test',
  enlace: 'https://acme.test/1', nombreContacto: 'Grace',
};
const hecho = { status: 200, body: { cambiado: true, oferta: OFERTA } };
const no = (estado, motivo = 'estado') => ({ status: 409, body: { ok: false, cambiado: false, estado_actual: estado, motivo } });

/** cv-server and Brevo answering well, with `cambios` by node name. */
const servidor = (cambios = {}) => (nombre) => cambios[nombre] ?? ({
  [APROBAR]: hecho,
  [APROBAR_CRON]: hecho,
  [DESCARTAR]: hecho,
  'Groq - Generar Carta': { status: 200, body: { carta: 'Hola, mi carta.', email: 'ana@acme.test' } },
  'CV Server - Generar CV': { status: 200, body: { link: 'https://drive.test/cv', cv_master_url: 'https://drive.test/master', email: 'ana@acme.test' } },
  'cv-server - Salud (cron)': { status: 200, body: { ok: true } },
  'cv-server - Aprobadas (cron)': { status: 200, body: [{ id: ID, usuario_id: 'u1' }, { id: 'f'.repeat(32), usuario_id: 'u1' }] },
}[nombre] ?? { status: 200, body: {} });

const boton = (inicio, cambios) => correr(inicio, { body: { id: ID } }, { http: servidor(cambios) });
const aprobar = (c) => boton('Webhook Aprobar (POST)', c);
const descartar = (c) => boton('Webhook Descartar (POST)', c);
const cron = (c) => correr('Cron - Revisar Aprobadas', {}, { http: servidor(c) });
const nombres = (r) => r.llamadas.map((l) => l.nodo);
const GENERAR = ['Groq - Generar Carta', 'CV Server - Generar CV', DOCS];

test('Aprobar: names the action, answers, then generates with oferta_id and stores the documents', () => {
  const r = aprobar();
  assert.equal(r.roto, null);
  assert.deepEqual([r.llamadas[0].method, r.llamadas[0].url], ['POST', `${CV}/maquina/ofertas/${ID}/acciones/aprobar`]);
  assert.match(r.paginas[0], /Aprobada/);
  for (const n of GENERAR.slice(0, 2)) assert.deepEqual(r.llamadas.find((l) => l.nodo === n).body, { oferta_id: ID }, n);
  const docs = r.llamadas.find((l) => l.nodo === DOCS);
  assert.deepEqual([docs.method, docs.url, docs.body], ['PUT', `${CV}/maquina/ofertas/${ID}/documentos`,
    { carta: 'Hola, mi carta.', link_cv: 'https://drive.test/cv', cv_usado: 'https://drive.test/master' }]);
  const aviso = r.llamadas.find((l) => l.nodo === 'Brevo - Enviar Carta+CV').body;
  assert.deepEqual(aviso.to, [{ email: 'ana@acme.test' }], 'the owner cv-server resolved, not a fixed mailbox');
  assert.ok(aviso.htmlContent.includes(`@@SECRET:Webhook Mandar Empresa?id=${ID}`));
  assert.deepEqual(r.stops, []);
});

test('Aprobar: the PUT never sends an empty or non-https part (cv-server rejects it)', () => {
  const r = aprobar({ 'Groq - Generar Carta': { status: 502, body: {} } });
  assert.deepEqual(r.llamadas.find((l) => l.nodo === DOCS).body,
    { link_cv: 'https://drive.test/cv', cv_usado: 'https://drive.test/master' });
  const sinEnlace = aprobar({ 'CV Server - Generar CV': { status: 200, body: { link: '', email: 'ana@acme.test' } } });
  assert.deepEqual(sinEnlace.llamadas.find((l) => l.nodo === DOCS).body, { carta: 'Hola, mi carta.' });
});

test('Aprobar: without an owner e-mail from cv-server nothing is mailed to a default box', () => {
  const r = aprobar({ 'CV Server - Generar CV': { status: 200, body: { link: 'https://drive.test/cv' } } });
  assert.ok(!nombres(r).includes('Brevo - Enviar Carta+CV'));
  assert.match(r.roto, /email/);
});

for (const [etiqueta, correrlo] of [['Aprobar', aprobar], ['Descartar', descartar]]) {
  const accion = etiqueta === 'Aprobar' ? APROBAR : DESCARTAR;

  test(`${etiqueta}: 409 is a normal page with the state, no alert, nothing else happens`, () => {
    const r = correrlo({ [accion]: no('Entrevista') });
    assert.equal(r.paginas.length, 1);
    assert.match(r.paginas[0], /Entrevista/);
    assert.deepEqual([r.stops, r.roto, nombres(r)], [[], null, [accion]]);
  });

  for (const [caso, respuesta] of [['401', { status: 401, body: {} }], ['404', { status: 404, body: {} }],
    ['503', { status: 503, body: { error: 'RAW-SECRET' } }], ['timeout', { caido: true }],
    ['409 ambigua', { status: 409, body: { motivo: 'ambigua' } }]]) {
    test(`${etiqueta}: ${caso} -> generic error page, then Stop and Error, nothing else`, () => {
      const r = correrlo({ [accion]: respuesta });
      assert.equal(r.paginas.length, 1);
      assert.match(r.paginas[0], /No se pudo/);
      assert.ok(!r.paginas[0].includes('RAW-SECRET'));
      assert.equal(r.stops.length, 1);
      assert.deepEqual(nombres(r), [accion]);
    });
  }

  test(`${etiqueta}: the action is not retried (a second try would answer 409 and lose the first)`, () => {
    assert.ok(!nodo(accion).retryOnFail);
  });
}

test('Descartar: names the action and says it is done', () => {
  const r = descartar();
  assert.deepEqual(r.llamadas.map((l) => [l.method, l.url]), [['POST', `${CV}/maquina/ofertas/${ID}/acciones/descartar`]]);
  assert.match(r.paginas[0], /descartada correctamente/);
});

test('cron: health first, then the approved list, then ONE offer down the same branch', () => {
  const r = cron();
  assert.equal(r.roto, null);
  assert.deepEqual(r.llamadas.slice(0, 4).map((l) => [l.method, l.url]), [
    ['GET', `${CV}/health`],
    ['GET', `${CV}/maquina/salud`],
    ['GET', `${CV}/maquina/ofertas?estado=Aprobado&limite=25`],
    ['POST', `${CV}/maquina/ofertas/${ID}/acciones/aprobar`],
  ]);
  assert.deepEqual(r.llamadas.filter((l) => l.nodo === APROBAR_CRON).length, 1);
  for (const n of GENERAR) assert.ok(nombres(r).includes(n), n);
});

test('cron: a failing health check stops before listing', () => {
  const r = cron({ 'cv-server - Salud (cron)': { status: 503, body: {} } });
  assert.deepEqual(nombres(r), ['Despertar CV Server (salud cron)', 'cv-server - Salud (cron)']);
  assert.ok(r.roto);
});

test('cron: if the button got there first (409) nothing is generated and no alert', () => {
  const r = cron({ [APROBAR_CRON]: no('En proceso') });
  assert.equal(r.roto, null);
  assert.ok(!nombres(r).includes('Groq - Generar Carta'));
});

test('cron: any other failure of the action is loud, and nothing is generated', () => {
  for (const mal of [{ status: 500, body: {} }, { status: 404, body: {} }, { status: 409, body: { motivo: 'ambigua' } }, { caido: true }]) {
    const r = cron({ [APROBAR_CRON]: mal });
    assert.ok(r.roto, JSON.stringify(mal));
    assert.ok(!nombres(r).includes('Groq - Generar Carta'));
  }
});

test('the cron is marked as temporary (D20)', () => {
  assert.match(nodo('cv-server - Aprobadas (cron)').notes, /F1-11b/);
});

test('every button call has an error branch that ends in page -> Stop', () => {
  for (const n of [APROBAR, DESCARTAR]) {
    assert.equal(nodo(n).onError, 'continueErrorOutput', n);
    assert.deepEqual(salidas(n, 1), ['Code - Pagina Error Botones'], n);
  }
  for (const n of ['IF - Aprobar respondió', 'IF - Descartar respondió']) {
    assert.deepEqual(salidas(n, 1), ['Code - Pagina Error Botones'], n);
  }
  assert.deepEqual(salidas('Code - Pagina Error Botones'), ['Respond to Webhook Error Botones']);
  assert.deepEqual(salidas('Respond to Webhook Error Botones'), ['Stop - Error Botones']);
  assert.ok(!alcanzables('Webhook Aprobar').has(APROBAR) && !alcanzables('Webhook Descartar').has(DESCARTAR));
});
