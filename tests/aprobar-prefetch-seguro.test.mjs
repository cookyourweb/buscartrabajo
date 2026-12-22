// "Aprobar" no puede hacer trabajo desde un GET.
//
// El enlace "Aprobar" del correo es un GET. Los escaneres de correo (Safe Links, antivirus
// corporativos) precargan los enlaces, y el GET lanzaba solo la generacion de carta
// (Groq) y CV (cv-server) y cambiaba el estado en Notion: coste y estados cambiados sin
// que nadie pulsara, o dos veces.
//
// Diseno: el GET solo MUESTRA una pagina con un formulario; el POST del formulario
// hace el trabajo, y antes de marcar nada comprueba en Notion que la oferta sigue
// pendiente (idempotencia).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../workflows/PROD/', import.meta.url).pathname;
const workflows = readdirSync(DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'secrets.local.json');

const TIPO = (n) => String(n.type).replace('n8n-nodes-base.', '');
const destinos = (wf, nombre) =>
  Object.values(wf.connections[nombre] ?? {}).flatMap((ramas) => ramas.flatMap((r) => (r ?? []).map((d) => d.node)));

/** Nodos alcanzables desde `origen` (sin incluirlo), sin pasar por `bloqueados`. */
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

test('hay workflows versionados que comprobar', () => {
  assert.ok(workflows.length >= 1);
});

for (const f of workflows) {
  const wf = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  const nodo = (n) => wf.nodes.find((x) => x.name === n);

  test(`${f}: el GET de Aprobar solo responde, sin efectos (solo nodos respond/code)`, () => {
    const get = nodo('Webhook Aprobar');
    assert.ok(get, 'falta Webhook Aprobar');
    assert.ok((get.parameters.httpMethod ?? 'GET') === 'GET');
    const abajo = [...alcanzables(wf, 'Webhook Aprobar')];
    assert.ok(abajo.some((n) => TIPO(nodo(n)) === 'respondToWebhook'), 'el GET no responde');
    for (const n of abajo) {
      assert.ok(['code', 'respondToWebhook'].includes(TIPO(nodo(n))), `el GET llega a ${n} (${nodo(n).type})`);
    }
    for (const prohibido of ['Notion - Marcar Aprobado', 'Notion - Marcar En Proceso', 'Groq - Generar Carta', 'Despertar CV Server']) {
      assert.ok(!abajo.includes(prohibido), `el GET llega a ${prohibido}`);
    }
  });

  test(`${f}: existe un webhook POST en el mismo path que el GET`, () => {
    const get = nodo('Webhook Aprobar');
    const post = nodo('Webhook Aprobar (POST)');
    assert.ok(post, 'falta Webhook Aprobar (POST)');
    assert.ok(post.type.endsWith('webhook'));
    assert.equal(post.parameters.httpMethod, 'POST');
    assert.equal(post.parameters.path, get.parameters.path);
    assert.equal(post.parameters.responseMode, 'responseNode');
    assert.notEqual(post.webhookId, get.webhookId);
  });

  test(`${f}: en el POST, leer el estado y decidir van ANTES de marcar Aprobado`, () => {
    const sinComprobar = alcanzables(wf, 'Webhook Aprobar (POST)', ['Notion - Leer Estado', 'Code - Decidir Aprobacion']);
    assert.ok(!sinComprobar.has('Notion - Marcar Aprobado'), 'hay un camino al marcado sin comprobar el estado');
    assert.ok(!sinComprobar.has('Notion - Marcar En Proceso'));
    const conComprobar = alcanzables(wf, 'Webhook Aprobar (POST)');
    for (const n of ['Notion - Leer Estado', 'Code - Decidir Aprobacion', 'Notion - Marcar Aprobado', 'Groq - Generar Carta']) {
      assert.ok(conComprobar.has(n), `el POST no llega a ${n}`);
    }
  });

  test(`${f}: el POST responde antes de marcar, y "Leer Estado" solo lee`, () => {
    const sinRespuesta = alcanzables(wf, 'Webhook Aprobar (POST)', ['Respond to Webhook Aprobar (POST)']);
    assert.ok(!sinRespuesta.has('Notion - Marcar Aprobado'), 'se marca sin haber respondido');
    const leer = nodo('Notion - Leer Estado');
    assert.ok(!leer.parameters.method || leer.parameters.method === 'GET');
    assert.ok(/api\.notion\.com\/v1\/pages\//.test(leer.parameters.url));
    assert.ok(!leer.parameters.sendBody);
    assert.deepEqual(leer.credentials, nodo('Notion - Obtener Datos Oferta').credentials);
  });

  test(`${f}: la respuesta es HTML utf-8`, () => {
    for (const n of ['Respond to Webhook Aprobar', 'Respond to Webhook Aprobar (POST)']) {
      const cab = nodo(n).parameters.options?.responseHeaders?.entries ?? [];
      assert.ok(cab.some((h) => /content-type/i.test(h.name) && /text\/html; charset=utf-8/i.test(h.value)), n);
    }
  });

  test(`${f}: el otro camino a Marcar Aprobado (Extraer IDs Aprobadas) sigue igual`, () => {
    assert.deepEqual(destinos(wf, 'Extraer IDs Aprobadas'), ['Notion - Marcar Aprobado']);
  });

  test(`${f}: el codigo inline coincide con nodes/*.js`, () => {
    for (const [n, fichero] of [
      ['Code - Pagina Confirmar Aprobar', 'code-pagina-confirmar-aprobar.js'],
      ['Code - Decidir Aprobacion', 'code-decidir-aprobacion.js'],
      ['Code - Solo si Continuar', 'code-solo-si-continuar.js'],
      ['Code - Extraer ID', 'code-extraer-id.js'],
    ]) {
      const esperado = readFileSync(join(DIR, 'nodes', fichero), 'utf8').replaceAll('@@SECRET:', '@@SECRET:');
      const real = nodo(n).parameters.jsCode;
      assert.ok(real === esperado || real === `@@FILE:nodes/${fichero}`, `${n} no coincide con ${fichero}`);
    }
  });
}
