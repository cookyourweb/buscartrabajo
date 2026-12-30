// 26-dic in production: both scheduled runs died on their first node with 503 while Render was still
// cold-starting cv-server. n8n caps a node retry at 5 tries, 5 s apart (~20 s), so retry alone cannot
// cover a cold start: each scheduled flow wakes cv-server and waits before its first cv-server call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wf, nodo, salidas, correr } from './lib/n8n.mjs';

const CV = 'https://cv-server-ggd8.onrender.com';
const http = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
const metodo = (n) => n.parameters.method || 'GET';
const url = (n) => String(n.parameters.url).replace(/^=/, '');
const espera = (n) => Math.min(5000, n.waitBetweenTries ?? 1000);
const intentos = (n) => (n.retryOnFail ? Math.min(5, n.maxTries ?? 3) : 1);

const ESCRITURA = (n) => ['POST', 'PUT'].includes(metodo(n)) || /\/acciones\/|\/documentos/.test(url(n));
// Writes that already retried before this test, all safe to run twice (D31: the revert is retried;
// the rest generate or search). Nothing else may join this list without that argument.
const ESCRITURAS_CON_REINTENTO = [
  'CV Server - Buscar para usuaria', 'CV Server - Generar CV', 'CV Server - Puntuar Ofertas',
  'Groq - Generar Carta', 'cv-server - Guardar Documentos', 'cv-server - Revertir Envio',
];

test('no action POST or PUT is retried (D31): a repeated write might run twice', () => {
  assert.deepEqual(http.filter((n) => ESCRITURA(n) && n.retryOnFail).map((n) => n.name).sort(),
    [...ESCRITURAS_CON_REINTENTO].sort());
});

test('the writes that decide or send have no retry at all', () => {
  const prohibidas = http.filter((n) => /\/acciones\/(aprobar|descartar|bloquear-envio)|api\.brevo\.com/.test(url(n)));
  assert.equal(prohibidas.length, 9);
  for (const n of prohibidas) assert.ok(!n.retryOnFail, n.name);
});

const LECTURAS = http.filter((n) => metodo(n) === 'GET' && url(n).startsWith(CV + '/maquina/'));

test('every cv-server read retries as much as n8n allows and waits long enough for one answer', () => {
  assert.equal(LECTURAS.length, 6);
  for (const n of LECTURAS) {
    assert.deepEqual([n.retryOnFail, n.maxTries, n.waitBetweenTries], [true, 5, 5000], n.name);
    assert.ok(n.parameters.options.timeout >= 90000, n.name);
  }
});

/** The nodes from `inicio` up to and including `fin`, following the single main output. */
function cadena(inicio, fin) {
  const pasos = [];
  for (let n = inicio; n !== fin; pasos.push(nodo(n))) {
    [n] = salidas(n);
    assert.ok(n && pasos.length < 6, `${inicio} does not reach ${fin}`);
  }
  return pasos;
}

for (const [inicio, salud] of [
  ['Schedule Trigger (9am)', 'cv-server - Salud (busqueda)'],
  ['Manual Trigger', 'cv-server - Salud (busqueda)'],
  ['Cron - Revisar Aprobadas', 'cv-server - Salud (cron)'],
]) {
  test(`${inicio}: cv-server is woken and given at least 90 s before the health check gives up`, () => {
    const pasos = cadena(inicio, salud);
    const [despertar, pausa] = pasos;
    assert.deepEqual([metodo(despertar), url(despertar), despertar.onError], ['GET', CV + '/health', 'continueRegularOutput']);
    assert.ok(despertar.parameters.options.timeout >= 90000);
    assert.equal(pausa.type, 'n8n-nodes-base.wait');
    const margen = pasos.reduce((ms, n) => ms + (n.type === 'n8n-nodes-base.wait'
      ? n.parameters.amount * 1000 : (intentos(n) - 1) * espera(n)), 0);
    assert.ok(margen >= 90000, `${margen} ms`);
  });

  test(`${inicio}: a 503 on the wake-up ping does not stop the run`, () => {
    const r = correr(inicio, {}, {
      http: (nombre) => (url(nodo(nombre)) === CV + '/health' ? { status: 503, body: {} } : { status: 200, body: {} }),
      hasta: [salud],
    });
    assert.equal(r.roto, null);
    assert.equal(r.llamadas[0].url, CV + '/health');
    assert.ok(r.visitados.includes(salud));
  });
}
