// Mandar Empresa marca "Enviado a empresa" ANTES de enviar (hace de candado contra el doble clic).
// Antes, Brevo tenia continueOnFail: si el envio fallaba, la oferta quedaba "Enviado a empresa"
// sin haber salido nada, y nadie se enteraba. Ahora, si Brevo falla, el estado vuelve a
// "En proceso" (se puede volver a pulsar) y la ejecucion falla para que llegue el correo de error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wf = JSON.parse(readFileSync(new URL('../workflows/PROD/workflow.json', import.meta.url)));
const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
const salidas = (n, i) => (wf.connections[n]?.main?.[i] || []).map((e) => e.node);
function alcanzables(desde) {
  const vistos = new Set();
  const cola = [desde];
  while (cola.length) {
    const n = cola.shift();
    if (vistos.has(n)) continue;
    vistos.add(n);
    for (const out of wf.connections[n]?.main || []) for (const e of out || []) cola.push(e.node);
  }
  vistos.delete(desde);
  return vistos;
}

const BREVO = 'Brevo - Email Confirmación';
const REVERTIR = 'cv-server - Revertir Envio';
const STOP = 'Stop - Fallo Envio Mandar';

test('Brevo ya no traga el error: su salida de error va a revertir el estado', () => {
  assert.ok(!by[BREVO].continueOnFail, 'continueOnFail escondia el fallo');
  assert.equal(by[BREVO].onError, 'continueErrorOutput');
  assert.deepEqual(salidas(BREVO, 1), [REVERTIR]);
});

test('revertir pide la accion a cv-server con la misma credencial que el cerrojo', () => {
  const r = by[REVERTIR];
  assert.equal(r.type, 'n8n-nodes-base.httpRequest');
  assert.equal(r.parameters.method, 'POST');
  assert.match(r.parameters.url, /\/maquina\/ofertas\/\{\{ \$\('Code - Solo si Continuar Mandar'\)\.first\(\)\.json\.id \}\}\/acciones\/revertir-envio$/);
  assert.match(r.parameters.jsonBody, /intento: \$\('Code - Solo si Continuar Mandar'\)\.first\(\)\.json\.intento/);
  assert.deepEqual(r.credentials, by['cv-server - Bloquear Envio'].credentials);
});

test('después de revertir, la ejecución falla (correo de error), aunque el revert falle', () => {
  assert.equal(by[REVERTIR].onError, 'continueRegularOutput', 'si el revert falla, igual tiene que avisar');
  assert.deepEqual(salidas(REVERTIR, 0), [STOP]);
  assert.equal(by[STOP].type, 'n8n-nodes-base.stopAndError');
  assert.match(by[STOP].parameters.errorMessage, /Brevo no pudo enviar/);
});

test('el camino de fallo no reintenta el envío ni vuelve a marcar "Enviado"', () => {
  const abajo = alcanzables(REVERTIR);
  assert.deepEqual([...abajo], [STOP]);
  assert.ok(!abajo.has(BREVO));
  assert.ok(!abajo.has('cv-server - Bloquear Envio'));
});

test('el envío correcto no dispara nada más (la salida normal de Brevo sigue vacía)', () => {
  assert.deepEqual(salidas(BREVO, 0), []);
});
