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
const REVERTIR = 'Notion - Revertir Enviado Mandar';
const STOP = 'Stop - Fallo Envio Mandar';

// Evalua el jsonBody de n8n ("={{ JSON.stringify({...}) }}") con $json vacio.
const cuerpo = (n) => JSON.parse(new Function('$json', 'return ' + by[n].parameters.jsonBody.replace(/^=\{\{/, '').replace(/\}\}$/, ''))({}));

test('Brevo ya no traga el error: su salida de error va a revertir el estado', () => {
  assert.ok(!by[BREVO].continueOnFail, 'continueOnFail escondia el fallo');
  assert.equal(by[BREVO].onError, 'continueErrorOutput');
  assert.deepEqual(salidas(BREVO, 1), [REVERTIR]);
});

test('revertir devuelve la oferta a "En proceso" y borra la fecha de envío', () => {
  const r = by[REVERTIR];
  assert.equal(r.type, 'n8n-nodes-base.httpRequest');
  assert.equal(r.parameters.method, 'PATCH');
  assert.match(r.parameters.url, /api\.notion\.com\/v1\/pages\/\{\{ \$\('Code - Solo si Continuar Mandar'\)\.first\(\)\.json\.id \}\}$/);
  assert.deepEqual(by[REVERTIR].credentials, by['Notion - Marcar Enviado a empresa'].credentials);
  const b = cuerpo(REVERTIR);
  assert.equal(b.properties.Estado.select.name, 'En proceso');
  assert.equal(b.properties['Fecha Envio Empresa'].date, null);
});

test('"En proceso" es justo el estado que permite volver a pulsar Mandar', () => {
  const decidir = readFileSync(new URL('../workflows/PROD/nodes/code-decidir-envio-mandar.js', import.meta.url), 'utf8');
  assert.match(decidir, /'En proceso'/);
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
  assert.ok(!abajo.has('Notion - Marcar Enviado a empresa'));
});

test('el envío correcto no dispara nada más (la salida normal de Brevo sigue vacía)', () => {
  assert.deepEqual(salidas(BREVO, 0), []);
});
