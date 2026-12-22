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

const pagina = (estado) => ({ id: ID, properties: { Estado: estado === undefined ? { select: null } : { select: { name: estado } } } });

test('la pagina de confirmacion es un formulario POST sin action, con el id', () => {
  const html = ejecutar('code-pagina-confirmar-aprobar.js', { entrada: { query: { id: ID } } })[0].json.html;
  assert.match(html, /<form method="post" action="">/);
  assert.ok(html.includes(`<input type="hidden" name="id" value="${ID}">`));
  assert.match(html, /Aprobar y generar CV/);
  assert.match(html, /¿Aprobar esta oferta y generar CV y carta\?/);
});

test('la pagina escapa el id: no se puede inyectar HTML', () => {
  const malo = '"><script>alert(1)</script>';
  const html = ejecutar('code-pagina-confirmar-aprobar.js', { entrada: { query: { id: malo } } })[0].json.html;
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('alert'));
});

test('sin id valido no hay formulario', () => {
  for (const query of [{}, { id: '' }, { id: '../x' }, { id: 'a"b' }]) {
    const html = ejecutar('code-pagina-confirmar-aprobar.js', { entrada: { query } })[0].json.html;
    assert.ok(!/<form/.test(html));
  }
});

test('solo el estado pendiente continua', () => {
  const r = ejecutar('code-decidir-aprobacion.js', { entrada: pagina('Pendiente') })[0].json;
  assert.equal(r.decision, 'continue');
  assert.equal(r.id, ID);
  assert.match(r.html, /Aprobada/);
});

test('Aprobado, estados posteriores, Descartado, desconocido o sin estado: stop', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado', 'Enviado a empresa', 'Entrevista', 'Oferta recibida', 'Rechazado', 'Descartado', 'Inventado', undefined]) {
    const r = ejecutar('code-decidir-aprobacion.js', { entrada: pagina(e) })[0].json;
    assert.equal(r.decision, 'stop', String(e));
  }
});

test('solo los estados de una oferta ya aprobada dicen "ya estaba aprobada"', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado', 'Enviado a empresa', 'Entrevista', 'Oferta recibida', 'Rechazado']) {
    assert.match(ejecutar('code-decidir-aprobacion.js', { entrada: pagina(e) })[0].json.html, /ya estaba aprobada\/procesada/, e);
  }
});

test('Descartado o un estado que no conocemos (p. ej. Caducada, de panel-puente): mensaje neutro', () => {
  for (const e of ['Descartado', 'Caducada', 'Inventado']) {
    const r = ejecutar('code-decidir-aprobacion.js', { entrada: pagina(e) })[0].json;
    assert.equal(r.decision, 'stop', e);
    assert.doesNotMatch(r.html, /ya estaba aprobada/, e);
    assert.match(r.html, new RegExp('Esta oferta está en estado «' + e + '»; no se ha hecho nada'), e);
  }
});

test('sin estado (vacio, null o sin select) NO dice "ya estaba aprobada": estado no reconocido', () => {
  for (const entrada of [pagina(undefined), {}, { properties: null }, { object: 'error' }, { properties: { Estado: { select: { name: '' } } } }]) {
    const r = ejecutar('code-decidir-aprobacion.js', { entrada })[0].json;
    assert.equal(r.decision, 'stop');
    assert.match(r.html, /Estado no reconocido; no se ha hecho nada/);
    assert.ok(!/ya estaba aprobada/.test(r.html));
  }
});

test('una respuesta de Notion rara (sin properties) es stop', () => {
  for (const entrada of [{}, { properties: null }, { object: 'error' }]) {
    assert.equal(ejecutar('code-decidir-aprobacion.js', { entrada })[0].json.decision, 'stop');
  }
});

test('el estado se escapa en la pagina', () => {
  const r = ejecutar('code-decidir-aprobacion.js', { entrada: pagina('<b>x</b>') })[0].json;
  assert.ok(!r.html.includes('<b>x</b>'));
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
