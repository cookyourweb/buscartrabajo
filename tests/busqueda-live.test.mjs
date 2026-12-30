// La busqueda diaria la hace cv-server, no n8n.
//
// En noviembre de 2026 la busqueda salio de n8n (se quedaba sin memoria en Render) y paso a
// cv-server (POST /buscar-para-usuaria, una usuaria por llamada). Ese cambio se hizo en la
// interfaz de n8n y no se exporto a git hasta el 22-dic: importar el workflow.json viejo
// habria devuelto PROD a la busqueda que se quedaba sin memoria.
//
// Este test fija la cadena real, para que un import o un merge no la pierda en silencio.
// Solo mira workflow.json: los IGVSEBCp1sFMXYYB-* son instantaneas historicas del 1-nov.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wf = JSON.parse(readFileSync(new URL('../workflows/PROD/workflow.json', import.meta.url)));
const nodo = (nombre) => wf.nodes.find((n) => n.name === nombre);
const destinos = (nombre) =>
  Object.values(wf.connections[nombre] ?? {}).flatMap((ramas) => ramas.flatMap((r) => (r ?? []).map((d) => d.node)));

function alcanzables(origen) {
  const vistos = new Set();
  const pila = [origen];
  while (pila.length) {
    for (const d of destinos(pila.pop())) if (!vistos.has(d)) { vistos.add(d); pila.push(d); }
  }
  return vistos;
}

const BUSCAR = 'CV Server - Buscar para usuaria';

test('el nodo de busqueda llama a cv-server /buscar-para-usuaria por POST', () => {
  const n = nodo(BUSCAR);
  assert.ok(n, `falta el nodo "${BUSCAR}"`);
  assert.equal(n.type, 'n8n-nodes-base.httpRequest');
  assert.equal(n.parameters.method, 'POST');
  assert.match(String(n.parameters.url), /\/buscar-para-usuaria$/);
});

test('las dos entradas (9:00 y el webhook "Buscar para user") llegan a la busqueda en cv-server', () => {
  for (const origen of ['Schedule Trigger (9am)', 'Webhook — Buscar para user']) {
    assert.ok(nodo(origen), `falta "${origen}"`);
    const r = alcanzables(origen);
    for (const paso of ['Despertar CV Server (buscar)', 'Esperar arranque (buscar)', 'Code - Recuperar usuarias', BUSCAR]) {
      assert.ok(r.has(paso), `"${origen}" ya no llega a "${paso}"`);
    }
  }
});

test('la busqueda tiene salida de exito y de fallo', () => {
  const [exito, fallo] = (wf.connections[BUSCAR]?.main ?? []).map((r) => (r ?? []).map((d) => d.node));
  assert.deepEqual(exito, ['Code - Ofertas creadas (endpoint)']);
  assert.deepEqual(fallo, ['Code - Registrar fallo búsqueda']);
  assert.ok(destinos('Code - Ofertas creadas (endpoint)').includes('IF - Hay ofertas nuevas'));
});

test('no vuelve la busqueda vieja dentro de n8n', () => {
  for (const viejo of ['Groq - Generar Ofertas', 'Formatear ofertas', 'Buscar en Tecnoempleo', 'Buscar en Adzuna',
    'Buscar en Remotive', 'Wait - Rate Limit Groq', 'Notion - Ofertas existentes']) {
    assert.equal(nodo(viejo), undefined, `reaparecio "${viejo}": ¿se importo un workflow viejo?`);
  }
});
