// "Descartar" no puede cambiar nada desde un GET (mismo patron que "Aprobar").
//
// El enlace "Descartar" del correo es un GET. Un escaner de correo que lo precarga
// descartaba la oferta sin que nadie pulsara. Diseno: el GET solo MUESTRA una pagina
// con un formulario; el POST lee el estado en Notion y solo descarta si sigue
// "Pendiente" (nunca pisa Aprobado, En proceso, Enviado..., Entrevista...).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../workflows/PROD/', import.meta.url).pathname;
const workflows = readdirSync(DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'secrets.local.json');
const codigo = (f) => readFileSync(join(DIR, 'nodes', f), 'utf8');
const ID = '2f1c3a4b-1111-4222-8333-abcdefabcdef';

const TIPO = (n) => String(n.type).replace('n8n-nodes-base.', '');
const destinos = (wf, nombre) =>
  Object.values(wf.connections[nombre] ?? {}).flatMap((ramas) => ramas.flatMap((r) => (r ?? []).map((d) => d.node)));

function alcanzables(wf, origen, bloqueados = []) {
  const vistos = new Set();
  const pila = [origen];
  while (pila.length) {
    for (const d of destinos(wf, pila.pop())) {
      if (bloqueados.includes(d) || vistos.has(d)) continue;
      vistos.add(d);
      pila.push(d);
    }
  }
  return vistos;
}

// ---- unidad: los nodos de codigo se ejecutan como los ejecuta n8n ----
function ejecutar(fichero, { entrada = {}, extraerId = { id: ID }, nombreExtraer = 'Code - Extraer ID Descartar' } = {}) {
  const $input = { first: () => ({ json: entrada }), all: () => [{ json: entrada }] };
  const $ = (n) => {
    assert.equal(n, nombreExtraer);
    return { first: () => ({ json: extraerId }) };
  };
  return new Function('$input', '$', codigo(fichero))($input, $);
}
const pagina = (estado) => ({ id: ID, properties: { Estado: estado === undefined ? { select: null } : { select: { name: estado } } } });

test('la pagina de confirmacion de Descartar es un formulario POST con el id', () => {
  const html = ejecutar('code-pagina-confirmar-descartar.js', { entrada: { query: { id: ID } } })[0].json.html;
  assert.match(html, /<form method="post" action="">/);
  assert.ok(html.includes(`<input type="hidden" name="id" value="${ID}">`));
  assert.match(html, /¿Descartar esta oferta\?/);
  assert.match(html, /Descartar oferta/);
});

test('la pagina de Descartar escapa el id y sin id valido no hay formulario', () => {
  const malo = '"><script>alert(1)</script>';
  const html = ejecutar('code-pagina-confirmar-descartar.js', { entrada: { query: { id: malo } } })[0].json.html;
  assert.ok(!html.includes('<script') && !html.includes('alert'));
  for (const query of [{}, { id: '' }, { id: '../x' }, { id: 'a"b' }]) {
    assert.ok(!/<form/.test(ejecutar('code-pagina-confirmar-descartar.js', { entrada: { query } })[0].json.html));
  }
});

const respuesta = (estado, motivo = 'estado') => ({ statusCode: 409, body: { motivo, estado_actual: estado } });
const decidir = (entrada) => ejecutar('code-decidir-descarte.js', { entrada })[0].json;

test('Descartar: el 200 de cv-server es "descartada"', () => {
  const r = decidir({ statusCode: 200, body: { cambiado: true } });
  assert.equal(r.decision, 'continue');
  assert.equal(r.id, ID);
  assert.match(r.html, /descartada correctamente/);
});

test('Descartar: ya "Descartado" => stop con "ya estaba descartada"', () => {
  const r = decidir(respuesta('Descartado'));
  assert.equal(r.decision, 'stop');
  assert.match(r.html, /ya estaba descartada/);
});

test('Descartar: cualquier otro estado => stop, nombra el estado y pide cambiarlo a mano', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado a empresa', 'Entrevista', 'Rechazado']) {
    const r = decidir(respuesta(e));
    assert.equal(r.decision, 'stop', e);
    assert.ok(r.html.includes(e), e);
    assert.match(r.html, /Notion/);
    assert.ok(!/descartada correctamente/.test(r.html), e);
    assert.ok(!/ya estaba descartada/.test(r.html), e);
  }
});

test('Descartar: sin estado => "Estado no reconocido"; respuesta rara => error', () => {
  assert.match(decidir(respuesta(null)).html, /Estado no reconocido/);
  for (const entrada of [{}, { statusCode: 200, body: {} }, { statusCode: 500 }, respuesta(undefined, 'ambigua')]) {
    assert.equal(decidir(entrada).decision, 'error', JSON.stringify(entrada));
  }
});

test('Descartar: el estado se escapa en la pagina', () => {
  const r = decidir(respuesta('<b>x</b>'));
  assert.equal(r.decision, 'stop');
  assert.ok(!r.html.includes('<b>x</b>'));
});

// ---- estructura: los tres workflows versionados ----
test('hay workflows versionados que comprobar', () => {
  assert.ok(workflows.length >= 1);
});

for (const f of workflows) {
  const wf = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  const nodo = (n) => wf.nodes.find((x) => x.name === n);

  test(`${f}: el GET de Descartar solo responde, sin Notion ni httpRequest`, () => {
    const get = nodo('Webhook Descartar');
    assert.ok(get, 'falta Webhook Descartar');
    assert.ok((get.parameters.httpMethod ?? 'GET') === 'GET');
    const abajo = [...alcanzables(wf, 'Webhook Descartar')];
    assert.ok(abajo.some((n) => TIPO(nodo(n)) === 'respondToWebhook'), 'el GET no responde');
    for (const n of abajo) {
      assert.ok(['code', 'respondToWebhook'].includes(TIPO(nodo(n))), `el GET llega a ${n} (${nodo(n).type})`);
      assert.ok(!/notion/i.test(n), `el GET llega a ${n}`);
    }
  });

  test(`${f}: existe un webhook POST de Descartar en el mismo path`, () => {
    const get = nodo('Webhook Descartar');
    const post = nodo('Webhook Descartar (POST)');
    assert.ok(post, 'falta Webhook Descartar (POST)');
    assert.ok(post.type.endsWith('webhook'));
    assert.equal(post.parameters.httpMethod, 'POST');
    assert.equal(post.parameters.path, get.parameters.path);
    assert.equal(post.parameters.responseMode, 'responseNode');
    assert.notEqual(post.webhookId, get.webhookId);
  });

  test(`${f}: el marcador del path sigue siendo exactamente "Webhook Descartar" en ambos`, () => {
    for (const n of ['Webhook Descartar', 'Webhook Descartar (POST)']) {
      assert.equal(nodo(n).parameters.path, '@@SECRET:Webhook Descartar');
    }
  });

  test(`${f}: las respuestas de Descartar son HTML utf-8`, () => {
    for (const n of ['Respond to Webhook Descartar', 'Respond to Webhook Descartar (POST)']) {
      const cab = nodo(n).parameters.options?.responseHeaders?.entries ?? [];
      assert.ok(cab.some((h) => /content-type/i.test(h.name) && /text\/html; charset=utf-8/i.test(h.value)), n);
      assert.equal(nodo(n).parameters.responseBody, '={{ $json.html }}');
    }
  });

  test(`${f}: sin conexiones colgantes a nodos que no existen`, () => {
    const nombres = new Set(wf.nodes.map((n) => n.name));
    for (const [origen, ramas] of Object.entries(wf.connections)) {
      assert.ok(nombres.has(origen), `conexion desde nodo inexistente ${origen}`);
      for (const d of Object.values(ramas).flat(2)) assert.ok(nombres.has(d.node), `${origen} -> ${d.node} no existe`);
    }
  });

  // Los IGVSEBCp1sFMXYYB-* son instantaneas historicas del 1-nov: el codigo de hoy es el de workflow.json.
  if (f !== 'workflow.json') continue;

  test(`${f}: el codigo inline de Descartar coincide con nodes/*.js`, () => {
    for (const [n, fichero] of [
      ['Code - Pagina Confirmar Descartar', 'code-pagina-confirmar-descartar.js'],
      ['Code - Extraer ID Descartar', 'code-extraer-id.js'],
      ['Code - Decidir Descarte', 'code-decidir-descarte.js'],
    ]) {
      const real = nodo(n).parameters.jsCode;
      assert.ok(real === codigo(fichero) || real === `@@FILE:nodes/${fichero}`, `${n} no coincide con ${fichero}`);
    }
  });
}
