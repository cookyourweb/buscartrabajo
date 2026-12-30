// F1-7: the 9:00 search talks only to cv-server. Health first (a broken secret shows the same day),
// then the active users, and the e-mail is built from `ofertas_nuevas`, without reading Notion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo } from './lib/n8n.mjs';

const CV = 'https://cv-server-ggd8.onrender.com';
const SALUD = 'cv-server - Salud (busqueda)';
const ACTIVAS = 'cv-server - Usuarias activas';
const BUSCAR = 'CV Server - Buscar para usuaria';
const USUARIAS = [{ usuario_id: 'a'.repeat(32), email: 'ana@acme.test' }, { usuario_id: 'b'.repeat(32), email: 'bea@acme.test' }];
const oferta = (n) => ({ id: String(n).repeat(32), empresa: 'ACME' + n, puesto: 'Dev' + n, link: 'https://acme.test/' + n, salario: '50k', modalidad: 'Remoto' });

const http = (salud = 200) => (nombre) => {
  if (nombre === SALUD) return { status: salud, body: { ok: salud === 200 } };
  if (nombre === ACTIVAS) return { status: 200, body: USUARIAS };
  return { status: 200, body: {} };
};

for (const inicio of ['Schedule Trigger (9am)', 'Manual Trigger']) {
  test(`${inicio}: health first, then the active users of cv-server`, () => {
    const r = correr(inicio, {}, { http: http(), hasta: ['Despertar CV Server (buscar)'] });
    assert.deepEqual(r.llamadas.map((l) => [l.method, l.url]),
      [['GET', CV + '/health'], ['GET', CV + '/maquina/salud'], ['GET', CV + '/maquina/usuarias/activas']]);
    assert.deepEqual(r.salida.get('Despertar CV Server (buscar)').map((u) => [u.user_id, u.email]),
      USUARIAS.map((u) => [u.usuario_id, u.email]));
  });
}

test('a failing health check stops the run, loudly, before anything else', () => {
  const r = correr('Schedule Trigger (9am)', {}, { http: http(503) });
  assert.deepEqual(r.llamadas.map((l) => l.nodo), ['Despertar CV Server (salud busqueda)', SALUD]);
  assert.match(r.roto, /503/);
});

test('health and users go with the machine key', () => {
  for (const n of [SALUD, ACTIVAS]) assert.equal(nodo(n).credentials.httpHeaderAuth.id, 'f4OvDtVAyru10LAJ', n);
});

const tras = (body) => correr(BUSCAR, {}, {
  previos: { 'Loop Over Users': [{ user_id: 'u1', email: 'ana@acme.test' }] },
  http: (nombre) => ({ status: 200, body: nombre === BUSCAR ? body : {} }),
  hasta: ['Loop Over Users'],
});

test('new offers: one summary e-mail to that user, built from ofertas_nuevas, with its buttons', () => {
  const r = tras({ ofertas_nuevas: [oferta(1), oferta(2)], notion_page_ids: ['9'.repeat(32)] });
  assert.equal(r.roto, null);
  assert.deepEqual(r.llamadas.map((l) => l.nodo), [BUSCAR, 'Brevo - Enviar Notificacion']);
  const correo = r.llamadas[1].body;
  assert.deepEqual(correo.to, [{ email: 'ana@acme.test' }]);
  assert.equal(correo.subject, '2 ofertas nuevas: ACME1, ACME2');
  for (const o of [oferta(1), oferta(2)]) {
    for (const dato of [o.empresa, o.puesto, o.salario, o.modalidad, `href="${o.link}"`,
      `@@SECRET:Webhook Aprobar?id=${o.id}`, `@@SECRET:Webhook Descartar?id=${o.id}`]) {
      assert.ok(correo.htmlContent.includes(dato), dato);
    }
  }
  assert.ok(!correo.htmlContent.includes('9'.repeat(32)), 'only the NEW offers are announced');
});

test('no new offers: no e-mail, back to the loop', () => {
  const r = tras({ ofertas_nuevas: [], notion_page_ids: ['9'.repeat(32)] });
  assert.deepEqual(r.llamadas.map((l) => l.nodo), [BUSCAR]);
  assert.ok(r.visitados.includes('Loop Over Users'));
});

test('the search flow no longer has its Notion nodes, nor the orphan "Crear Oferta"', () => {
  for (const n of ['Notion — Query usuarios activos', 'Notion - Obtener Datos Recién Creada', 'Notion - Crear Oferta']) {
    assert.equal(nodo(n), undefined, n);
  }
});
