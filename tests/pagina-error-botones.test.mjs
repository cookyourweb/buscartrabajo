// 22-dic: con el token de Notion invalido, el boton Aprobar dejaba la pestaña en blanco y nadie
// sabia por que. Estos tests fijan que, si Notion falla al leer la oferta, el boton responde una
// pagina que explica el fallo, no hace nada mas, y la ejecucion sigue fallando (correo de error).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const codigo = readFileSync(new URL('../workflows/PROD/nodes/code-pagina-error-botones.js', import.meta.url), 'utf8');
const wf = JSON.parse(readFileSync(new URL('../workflows/PROD/workflow.json', import.meta.url)));
const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));

// n8n: $('Nodo') lanza si ese nodo no se ejecuto en esta ejecucion.
function ejecutar(error, ejecutado) {
  const $input = { first: () => ({ json: error }) };
  const $ = (n) => {
    if (n !== ejecutado) throw new Error(`Referenced node is unexecuted: ${n}`);
    return { first: () => ({ json: { id: 'x' } }) };
  };
  return new Function('$input', '$', codigo)($input, $)[0].json;
}

const err401 = { error: { message: 'Authorization failed - please check your credentials', description: 'API token is invalid.', httpCode: '401' } };
const err404 = { error: { message: 'The resource you are requesting could not be found', description: 'object_not_found', httpCode: '404' } };
const err500 = { error: { message: 'Bad gateway', httpCode: '502' } };

test('reconoce qué botón falló por el nodo Extraer ID que se ejecutó', () => {
  assert.equal(ejecutar(err401, 'Code - Extraer ID').accion, 'aprobar');
  assert.equal(ejecutar(err401, 'Code - Extraer ID Descartar').accion, 'descartar');
  assert.equal(ejecutar(err401, 'Code - Extraer ID Mandar').accion, 'mandar');
  // GET de Mandar (pagina que muestra a quien se envia): oferta borrada => pagina de error, no en blanco.
  assert.match(ejecutar(err404, 'Code - Extraer ID Mandar (GET)').html, /No se pudo preparar el envío a la empresa/);
  assert.match(ejecutar(err401, 'Code - Extraer ID Descartar').html, /No se pudo descartar la oferta/);
});

test('también funciona si n8n no lanza y avisa con isExecuted', () => {
  const $input = { first: () => ({ json: err401 }) };
  const $ = (n) => ({ isExecuted: n === 'Code - Extraer ID Descartar', first: () => ({ json: {} }) });
  assert.equal(new Function('$input', '$', codigo)($input, $)[0].json.accion, 'descartar');
});

test('clave de maquina inválida: lo dice y dónde revisarla', () => {
  const r = ejecutar(err401, 'Code - Extraer ID');
  assert.equal(r.motivo, 'clave-de-maquina');
  assert.match(r.html, /clave de máquina/);
  assert.match(r.html, /Credentials/);
});

test('oferta inexistente, límite y otros fallos tienen su propio mensaje', () => {
  assert.equal(ejecutar(err404, 'Code - Extraer ID').motivo, 'oferta-no-encontrada');
  assert.equal(ejecutar({ error: { httpCode: '429' } }, 'Code - Extraer ID').motivo, 'limite');
  const otro = ejecutar(err500, 'Code - Extraer ID');
  assert.equal(otro.motivo, 'cv-server-no-responde');
  assert.match(otro.html, /código 502/);
  // La respuesta de cv-server llega entera cuando no es 200 ni un 409 normal.
  assert.equal(ejecutar({ statusCode: 404 }, 'Code - Extraer ID').motivo, 'oferta-no-encontrada');
  assert.equal(ejecutar({ statusCode: 409, motivo: 'ambigua' }, 'Code - Extraer ID').motivo, 'oferta-ambigua');
});

test('si no se sabe si la escritura llegó, no afirma que no se ha hecho nada', () => {
  for (const [e, nodo] of [[err500, 'Code - Extraer ID'], [{ error: { message: 'timeout' } }, 'Code - Extraer ID Descartar']]) {
    const { html } = ejecutar(e, nodo);
    assert.match(html, /No puedo confirmar/);
    assert.ok(!/No se ha hecho nada/.test(html));
  }
});

test('cuando es seguro (no llegó a escribir), dice que no se ha hecho nada', () => {
  for (const e of [err401, err404]) {
    assert.match(ejecutar(e, 'Code - Extraer ID').html, /No se ha hecho nada/);
  }
  assert.match(ejecutar(err500, 'Code - Extraer ID Mandar (GET)').html, /No se ha hecho nada/);
});

test('nunca copia el error crudo en la página', () => {
  const secreto = { error: { message: 'fallo en https://n8n.example/webhook/RUTA-SECRETA-123 <script>x</script>', httpCode: '500' } };
  const html = ejecutar(secreto, 'Code - Extraer ID').html;
  assert.ok(!html.includes('RUTA-SECRETA'));
  assert.ok(!html.includes('<script'));
});

// --- cableado en el workflow ---
const LECTORES = ['cv-server - Aprobar', 'cv-server - Descartar', 'cv-server - Leer Oferta Mandar', 'cv-server - Leer Oferta Mandar (GET)', 'cv-server - Bloquear Envio'];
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
  return vistos;
}

test('las llamadas de los botones mandan su error a la página de error', () => {
  for (const n of LECTORES) {
    assert.equal(by[n].onError, 'continueErrorOutput', n);
    assert.deepEqual(salidas(n, 1), ['Code - Pagina Error Botones'], n);
  }
});

test('el camino de error responde HTML 502 y después vuelve a fallar (correo de error)', () => {
  assert.equal(by['Code - Pagina Error Botones'].parameters.jsCode, '@@FILE:nodes/code-pagina-error-botones.js');
  assert.deepEqual(salidas('Code - Pagina Error Botones', 0), ['Respond to Webhook Error Botones']);
  const resp = by['Respond to Webhook Error Botones'];
  assert.equal(resp.type, 'n8n-nodes-base.respondToWebhook');
  assert.equal(resp.parameters.responseBody, '={{ $json.html }}');
  assert.equal(resp.parameters.options.responseCode, 502);
  assert.match(JSON.stringify(resp.parameters.options.responseHeaders), /text\/html; charset=utf-8/);
  assert.deepEqual(salidas('Respond to Webhook Error Botones', 0), ['Stop - Error Botones']);
  assert.equal(by['Stop - Error Botones'].type, 'n8n-nodes-base.stopAndError');
});

test('el camino de error no toca nada: ni Notion, ni Groq, ni cv-server, ni Brevo', () => {
  const alcanza = [...alcanzables('Code - Pagina Error Botones')];
  assert.deepEqual(alcanza.sort(), ['Code - Pagina Error Botones', 'Respond to Webhook Error Botones', 'Stop - Error Botones']);
});
