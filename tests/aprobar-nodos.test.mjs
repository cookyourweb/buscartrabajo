// Los nodos de codigo de "Aprobar" no son modulos: son el cuerpo de una funcion que n8n
// ejecuta con `$input` y `$` en el ambito. Aqui se ejecutan igual, con datos falsos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const codigo = (f) => readFileSync(new URL(`../workflows/PROD/nodes/${f}`, import.meta.url), 'utf8');
const ID = '2f1c3a4b-1111-4222-8333-abcdefabcdef';

function ejecutar(fichero, { entrada = {}, extraerId = { id: ID } } = {}) {
  const $input = { first: () => ({ json: entrada }), all: () => [{ json: entrada }] };
  const $ = (n) => {
    assert.equal(n, 'Code - Extraer ID');
    return { first: () => ({ json: extraerId }), item: { json: extraerId } };
  };
  return new Function('$input', '$', codigo(fichero))($input, $);
}

const respuesta = (estado, motivo = 'estado') => ({ statusCode: 409, body: { motivo, estado_actual: estado } });
const aprobada = { statusCode: 200, body: { cambiado: true, oferta: { id: ID, empresa: 'ACME' } } };
const decidir = (entrada) => ejecutar('code-decidir-aprobacion.js', { entrada })[0].json;

test('solo el 200 de cv-server continua, y lleva la oferta', () => {
  const r = decidir(aprobada);
  assert.equal(r.decision, 'continue');
  assert.equal(r.id, ID);
  assert.equal(r.oferta.empresa, 'ACME');
  assert.match(r.html, /Aprobada/);
});

test('un 409 por estado es stop', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado', 'Enviado a empresa', 'Entrevista', 'Oferta recibida', 'Rechazado', 'Descartado', 'Inventado', undefined]) {
    assert.equal(decidir(respuesta(e)).decision, 'stop', String(e));
  }
});

test('solo los estados de una oferta ya aprobada dicen "ya estaba aprobada"', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado', 'Enviado a empresa', 'Entrevista', 'Oferta recibida', 'Rechazado']) {
    assert.match(decidir(respuesta(e)).html, /ya estaba aprobada\/procesada/, e);
  }
});

test('Descartado o un estado que no conocemos (p. ej. Caducada, de panel-puente): mensaje neutro', () => {
  for (const e of ['Descartado', 'Caducada', 'Inventado']) {
    const r = decidir(respuesta(e));
    assert.doesNotMatch(r.html, /ya estaba aprobada/, e);
    assert.match(r.html, new RegExp('Esta oferta está en estado «' + e + '»; no se ha hecho nada'), e);
  }
});

test('sin estado NO dice "ya estaba aprobada": estado no reconocido', () => {
  for (const e of [undefined, null, '']) {
    const r = decidir(respuesta(e));
    assert.equal(r.decision, 'stop');
    assert.match(r.html, /Estado no reconocido; no se ha hecho nada/);
    assert.ok(!/ya estaba aprobada/.test(r.html));
  }
});

test('cualquier otra respuesta de cv-server es error, nunca continua', () => {
  for (const entrada of [{}, { statusCode: 200, body: {} }, { statusCode: 404 }, { statusCode: 503 }, respuesta(undefined, 'ambigua')]) {
    assert.equal(decidir(entrada).decision, 'error', JSON.stringify(entrada));
  }
});

test('el estado se escapa en la pagina', () => {
  assert.ok(!decidir(respuesta('<b>x</b>')).html.includes('<b>x</b>'));
});

test('"Solo si Continuar" deja pasar solo decision=continue', () => {
  const run = (json) => new Function('$input', codigo('code-solo-si-continuar.js'))({ all: () => [{ json }] });
  assert.equal(run({ decision: 'continue', id: ID }).length, 1);
  assert.equal(run({ decision: 'stop', id: ID }).length, 0);
  assert.equal(run({ id: ID }).length, 0);
});

test('Extraer ID lee el body del formulario y, si no, la query', () => {
  const run = (entrada) => new Function('$input', codigo('code-extraer-id.js'))({ first: () => ({ json: entrada }) });
  assert.equal(run({ body: { id: ID }, query: {} })[0].json.id, ID);
  assert.equal(run({ query: { id: ID } })[0].json.id, ID);
  assert.equal(run({ body: { id: ID }, query: { id: '99999999-9999-4999-8999-999999999999' } })[0].json.id, ID);
  assert.throws(() => run({ body: {}, query: {} }));
  assert.throws(() => run({ body: { id: '../../x' } }));
});
