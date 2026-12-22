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

test('Descartar: solo "Pendiente" continua', () => {
  const r = ejecutar('code-decidir-descarte.js', { entrada: pagina('Pendiente') })[0].json;
  assert.equal(r.decision, 'continue');
  assert.equal(r.id, ID);
  assert.match(r.html, /descartada/i);
});

test('Descartar: ya "Descartado" => stop con "ya estaba descartada"', () => {
  const r = ejecutar('code-decidir-descarte.js', { entrada: pagina('Descartado') })[0].json;
  assert.equal(r.decision, 'stop');
  assert.match(r.html, /Esta oferta ya estaba descartada/);
});

test('Descartar: cualquier otro estado => stop, nombra el estado y pide cambiarlo a mano', () => {
  for (const e of ['Aprobado', 'En proceso', 'Enviado', 'Enviado a empresa', 'Entrevista', 'Rechazado']) {
    const r = ejecutar('code-decidir-descarte.js', { entrada: pagina(e) })[0].json;
    assert.equal(r.decision, 'stop', e);
    assert.ok(r.html.includes(`estado: ${e}`) || r.html.includes(`"${e}"`) || r.html.includes(e), e);
    assert.match(r.html, /Notion/);
    assert.match(r.html, /a mano/);
    assert.ok(!/ya estaba descartada/.test(r.html), e);
  }
});

test('Descartar: sin estado o respuesta rara => stop "Estado no reconocido"', () => {
  for (const entrada of [pagina(undefined), {}, { properties: null }, { object: 'error' }, { properties: { Estado: { select: { name: '' } } } }]) {
    const r = ejecutar('code-decidir-descarte.js', { entrada })[0].json;
    assert.equal(r.decision, 'stop');
    assert.match(r.html, /Estado no reconocido; no se ha hecho nada/);
  }
});

test('Descartar: el estado se escapa en la pagina', () => {
  const r = ejecutar('code-decidir-descarte.js', { entrada: pagina('<b>x</b>') })[0].json;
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
    assert.ok(!abajo.includes('Notion - Marcar Descartado'));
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

  test(`${f}: en el POST, leer el estado y decidir van ANTES de Marcar Descartado`, () => {
    const sinComprobar = alcanzables(wf, 'Webhook Descartar (POST)', ['Notion - Leer Estado Descartar', 'Code - Decidir Descarte']);
    assert.ok(!sinComprobar.has('Notion - Marcar Descartado'), 'hay un camino al marcado sin comprobar el estado');
    const conComprobar = alcanzables(wf, 'Webhook Descartar (POST)');
    for (const n of ['Notion - Leer Estado Descartar', 'Code - Decidir Descarte', 'Notion - Marcar Descartado']) {
      assert.ok(conComprobar.has(n), `el POST no llega a ${n}`);
    }
    // y es el UNICO camino al marcado
    for (const [origen, ramas] of Object.entries(wf.connections)) {
      if (Object.values(ramas).flat(2).some((d) => d?.node === 'Notion - Marcar Descartado')) {
        assert.equal(origen, 'Code - Solo si Continuar Descartar', `${origen} llega a Marcar Descartado`);
      }
    }
  });

  test(`${f}: el POST responde antes de marcar, y "Leer Estado Descartar" solo lee`, () => {
    const sinRespuesta = alcanzables(wf, 'Webhook Descartar (POST)', ['Respond to Webhook Descartar (POST)']);
    assert.ok(!sinRespuesta.has('Notion - Marcar Descartado'), 'se marca sin haber respondido');
    const leer = nodo('Notion - Leer Estado Descartar');
    assert.ok(!leer.parameters.method || leer.parameters.method === 'GET');
    assert.ok(/api\.notion\.com\/v1\/pages\//.test(leer.parameters.url));
    assert.ok(!leer.parameters.sendBody);
    assert.deepEqual(leer.credentials, nodo('Notion - Marcar Descartado').credentials);
  });

  test(`${f}: Marcar Descartado usa el id del POST (no la query) y escribe "Descartado"`, () => {
    const p = nodo('Notion - Marcar Descartado').parameters;
    assert.ok(p.url.includes('{{ $json.id }}') && !p.url.includes('query'));
    assert.match(p.jsonBody, /Descartado/);
    assert.equal(p.method, 'PATCH');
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

  test(`${f}: el codigo inline de Descartar coincide con nodes/*.js`, () => {
    for (const [n, fichero] of [
      ['Code - Pagina Confirmar Descartar', 'code-pagina-confirmar-descartar.js'],
      ['Code - Extraer ID Descartar', 'code-extraer-id.js'],
      ['Code - Decidir Descarte', 'code-decidir-descarte.js'],
      ['Code - Solo si Continuar Descartar', 'code-solo-si-continuar.js'],
    ]) {
      const real = nodo(n).parameters.jsCode;
      assert.ok(real === codigo(fichero) || real === `@@FILE:nodes/${fichero}`, `${n} no coincide con ${fichero}`);
    }
  });
}
