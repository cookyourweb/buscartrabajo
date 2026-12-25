// F1-7: Mandar is "lock, then Brevo, and on failure revert" (D15, R37). Nothing is sent unless
// cv-server allowed it and locked it; the reply goes to the account of the owner of the offer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo, salidas } from './lib/n8n.mjs';

const CV = 'https://cv-server-ggd8.onrender.com';
const ID = '2f1c3a4b111142228333abcdefabcdef';
const INTENTO = '00000000-0000-4000-8000-000000000001';
const LEER_GET = 'cv-server - Leer Oferta Mandar (GET)';
const LEER = 'cv-server - Leer Oferta Mandar';
const BLOQUEAR = 'cv-server - Bloquear Envio';
const REVERTIR = 'cv-server - Revertir Envio';
const BREVO = 'Brevo - Email Confirmación';
const OFERTA = {
  id: ID, empresa: 'ACME <S.L.>', puesto: 'Lead "AI"', estado: 'En proceso', emailEmpresa: 'rrhh@empresa.example',
  carta: 'Hola, esta es mi carta.', cv: 'https://drive.google.com/file/d/abc/view', nombreContacto: 'Grace',
};
const leida = (cambios = {}) => ({ status: 200, body: { oferta: OFERTA, puede_enviar: true, motivo: null, email_usuaria: 'ana@acme.test', ...cambios } });
const bloqueada = { status: 200, body: { cambiado: true, intento: INTENTO, oferta: { ...OFERTA, estado: 'Enviado a empresa' } } };

const servidor = (cambios = {}) => (nombre) => cambios[nombre] ?? ({
  [LEER_GET]: leida(), [LEER]: leida(), [BLOQUEAR]: bloqueada,
  [REVERTIR]: { status: 200, body: { cambiado: true } }, [BREVO]: { status: 201, body: { messageId: 'x' } },
}[nombre] ?? { status: 200, body: {} });

const abrir = (cambios) => correr('Webhook Mandar Empresa', { query: { id: ID } }, { http: servidor(cambios) });
const enviar = (cambios, entrada = { body: { id: ID } }) => correr('Webhook Mandar Empresa (POST)', entrada, { http: servidor(cambios) });
const nombres = (r) => r.llamadas.map((l) => l.nodo);

test('GET: one read of cv-server, a page with the recipient and a POST button', () => {
  const r = abrir();
  assert.deepEqual(r.llamadas.map((l) => [l.method, l.url]), [['GET', `${CV}/maquina/ofertas/${ID}`]]);
  assert.match(r.paginas[0], /<form method="post" action="">/);
  assert.ok(r.paginas[0].includes('rrhh@empresa.example'));
  assert.ok(r.paginas[0].includes('ACME &lt;S.L.&gt;') && !r.paginas[0].includes('<S.L.>'));
});

test('GET: a missing offer is a clear message and then Stop and Error, never a blank page', () => {
  const r = abrir({ [LEER_GET]: { status: 404, body: {} } });
  assert.match(r.paginas[0], /No encuentro esta oferta/);
  assert.match(r.paginas[0], /No se ha hecho nada/);
  assert.equal(r.stops.length, 1);
});

for (const [caso, cambios, texto] of [
  ['puede_enviar=false', { puede_enviar: false, motivo: 'falta la carta' }, /todavía no están listos/],
  ['already sent', { puede_enviar: false, motivo: 'estado', oferta: { ...OFERTA, estado: 'Enviado a empresa' } }, /ya se envió/],
  ['no company e-mail', { puede_enviar: false, motivo: 'falta un email de empresa valido', oferta: { ...OFERTA, emailEmpresa: '' } }, /Email empresa/],
  ['no account e-mail to reply to', { email_usuaria: null }, /a qué correo/],
  ['an old cv-server without email_usuaria', { email_usuaria: undefined }, /a qué correo/],
]) {
  test(`${caso}: no button on the GET, and the POST neither locks nor sends`, () => {
    const pagina = abrir({ [LEER_GET]: leida(cambios) }).paginas[0];
    assert.match(pagina, texto);
    assert.ok(!/<form/.test(pagina));
    const r = enviar({ [LEER]: leida(cambios) });
    assert.deepEqual(nombres(r), [LEER]);
    assert.match(r.paginas[0], texto);
    assert.match(r.paginas[0], /No se ha enviado nada/);
    assert.deepEqual([r.stops, r.roto], [[], null]);
  });
}

test('POST: read, lock, answer, send, in that order; recipient and replyTo from cv-server', () => {
  const r = enviar(undefined, { body: { id: ID, email: 'intruso@x.test' }, query: { to: 'intruso@x.test' } });
  assert.equal(r.roto, null);
  assert.deepEqual(nombres(r), [LEER, BLOQUEAR, BREVO]);
  assert.deepEqual([r.llamadas[1].method, r.llamadas[1].url], ['POST', `${CV}/maquina/ofertas/${ID}/acciones/bloquear-envio`]);
  assert.match(r.paginas[0], /Enviando la candidatura a rrhh@empresa\.example/);
  const correo = r.llamadas[2].body;
  assert.deepEqual(correo.to, [{ email: 'rrhh@empresa.example' }]);
  assert.equal(correo.replyTo.email, 'ana@acme.test', 'replies go to the user, never to the company itself');
  assert.equal(correo.subject, 'Candidatura: Lead "AI" — ACME <S.L.>');
  assert.ok(correo.htmlContent.includes('Hola, esta es mi carta.') && correo.htmlContent.includes(OFERTA.cv));
  assert.ok(!JSON.stringify(r.llamadas).includes('intruso'));
  assert.ok(r.visitados.indexOf('Respond to Webhook Mandar Empresa (POST)') < r.visitados.indexOf(BREVO));
  assert.deepEqual(r.stops, []);
});

test('POST: a page without owner replies to the e-mail stored on the offer', () => {
  const r = enviar({ [LEER]: leida({ email_usuaria: null, oferta: { ...OFERTA, emailEnviado: 'vieja@acme.test' } }) });
  assert.equal(r.llamadas.at(-1).body.replyTo.email, 'vieja@acme.test');
});

test('POST: the lock refuses (409, second click) -> normal page, nothing sent, no alert', () => {
  const r = enviar({ [BLOQUEAR]: { status: 409, body: { cambiado: false, estado_actual: 'Enviado a empresa', motivo: 'estado' } } });
  assert.deepEqual(nombres(r), [LEER, BLOQUEAR]);
  assert.match(r.paginas[0], /ya se envió/);
  assert.deepEqual([r.stops, r.roto], [[], null]);
});

test('POST: Brevo fails -> revert with the attempt of the lock, then Stop and Error', () => {
  for (const fallo of [{ status: 400, body: {} }, { caido: true }]) {
    const r = enviar({ [BREVO]: fallo });
    assert.deepEqual(nombres(r), [LEER, BLOQUEAR, BREVO, REVERTIR]);
    assert.deepEqual([r.llamadas[3].method, r.llamadas[3].url, r.llamadas[3].body],
      ['POST', `${CV}/maquina/ofertas/${ID}/acciones/revertir-envio`, { intento: INTENTO }]);
    assert.match(r.stops[0], /Brevo no pudo enviar.*revert ok/);
  }
});

test('POST: if the revert also fails, the alert says to check it by hand', () => {
  const r = enviar({ [BREVO]: { status: 400, body: {} }, [REVERTIR]: { status: 503, body: {} } });
  assert.match(r.stops[0], /FALLÓ/);
});

test('POST: if the e-mail cannot be built after locking, revert too', () => {
  const r = enviar({ [BLOQUEAR]: { status: 200, body: { cambiado: true, intento: INTENTO, oferta: { ...OFERTA, emailEmpresa: '' } } } });
  assert.deepEqual(nombres(r), [LEER, BLOQUEAR, REVERTIR]);
  assert.equal(r.stops.length, 1);
});

for (const [caso, cambios] of [
  ['the read 404', { [LEER]: { status: 404, body: {} } }],
  ['the read times out', { [LEER]: { caido: true } }],
  ['the lock 503', { [BLOQUEAR]: { status: 503, body: {} } }],
  ['the lock times out', { [BLOQUEAR]: { caido: true } }],
  ['the offer is ambiguous', { [LEER]: { status: 409, body: { motivo: 'ambigua' } } }],
]) {
  test(`POST: ${caso} -> generic page, Stop and Error, nothing sent`, () => {
    const r = enviar(cambios);
    assert.match(r.paginas[0], /No se pudo enviar el CV/);
    assert.equal(r.stops.length, 1);
    assert.ok(!nombres(r).includes(BREVO));
  });
}

test('POST: an unconfirmed lock warns that the offer may have stayed as sent', () => {
  assert.match(enviar({ [BLOQUEAR]: { caido: true } }).paginas[0], /Enviado a empresa/);
  assert.match(enviar({ [LEER]: { caido: true } }).paginas[0], /No se ha hecho nada/);
});

test('the lock is never retried; reads and the revert are', () => {
  assert.ok(!nodo(BLOQUEAR).retryOnFail);
  for (const n of [LEER_GET, LEER, REVERTIR]) assert.ok(nodo(n).retryOnFail, n);
});

test('every button call of Mandar has an error branch to the page', () => {
  for (const n of [LEER_GET, LEER, BLOQUEAR]) {
    assert.equal(nodo(n).onError, 'continueErrorOutput', n);
    assert.deepEqual(salidas(n, 1), ['Code - Pagina Error Botones'], n);
  }
});
