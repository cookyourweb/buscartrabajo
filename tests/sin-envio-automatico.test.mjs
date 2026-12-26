// El envio a la empresa NO puede colgar de un GET.
//
// El webhook "Mandar Empresa" era un GET con efectos secundarios (mandaba carta + CV
// a la empresa, sin confirmacion ni idempotencia). Los escaneres de correo (Safe Links,
// antivirus corporativos) precargan los enlaces, asi que una candidatura podia salir
// sin que nadie pulsara, o salir dos veces.
//
// Diseno: se CONSERVA el envio (para cuando hay email de contacto), pero el GET solo
// MUESTRA una pagina con el destinatario y un boton; el POST del boton lee la oferta de
// Notion, comprueba que se puede enviar (email valido, CV y carta listos, no enviada ya)
// y solo entonces envia y marca "Enviado a empresa".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../workflows/PROD/', import.meta.url).pathname;
// _importar.json es generado y esta en .gitignore: no es lo que se versiona.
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

const ENVIO = ['Code - Preparar Confirmación', 'Brevo - Email Confirmación'];
// Los IGVSEBCp1sFMXYYB-* son instantaneas historicas del 1-nov, aun con nodos de Notion.
const NOMBRES = (f) => (f === 'workflow.json'
  ? { marcado: 'cv-server - Bloquear Envio', comprobar: ['cv-server - Leer Oferta Mandar', 'Code - Revisar Envio Mandar'],
    leerGet: /^=?https:\/\/cv-server-ggd8\.onrender\.com\/maquina\/ofertas\// }
  : { marcado: 'Notion - Marcar Enviado a empresa', comprobar: ['Notion - Leer Oferta Mandar', 'Code - Decidir Envio Mandar'],
    leerGet: /^=?https:\/\/api\.notion\.com\/v1\/pages\// });

test('hay workflows versionados que comprobar', () => {
  assert.ok(workflows.length >= 1);
});

for (const f of workflows) {
  const wf = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  const nodo = (n) => wf.nodes.find((x) => x.name === n);
  const webhooks = wf.nodes.filter((n) => TIPO(n) === 'webhook');
  const { marcado: MARCADO, comprobar: COMPROBAR, leerGet } = NOMBRES(f);

  test(`${f}: ningun camino desde un webhook GET llega a enviar ni a marcar`, () => {
    for (const w of webhooks.filter((x) => (x.parameters.httpMethod ?? 'GET') === 'GET')) {
      const abajo = alcanzables(wf, w.name);
      for (const prohibido of [...ENVIO, MARCADO]) {
        assert.ok(!abajo.has(prohibido), `${w.name} (GET) llega a ${prohibido}`);
      }
    }
  });

  test(`${f}: el GET de Mandar solo lee la oferta y responde (sin escrituras)`, () => {
    const get = nodo('Webhook Mandar Empresa');
    assert.ok(get, 'falta Webhook Mandar Empresa');
    assert.ok((get.parameters.httpMethod ?? 'GET') === 'GET');
    const abajo = [...alcanzables(wf, 'Webhook Mandar Empresa')].map(nodo);
    assert.ok(abajo.some((n) => TIPO(n) === 'respondToWebhook'), 'el GET no responde');
    for (const n of abajo) {
      // stopAndError no escribe: solo falla la ejecucion para que llegue el correo de error.
      assert.ok(['code', 'if', 'respondToWebhook', 'httpRequest', 'stopAndError'].includes(TIPO(n)), `${n.name}: ${n.type}`);
      if (TIPO(n) === 'httpRequest') {
        assert.ok(!n.parameters.method || n.parameters.method === 'GET', `${n.name} no es GET`);
        assert.ok(!n.parameters.sendBody, `${n.name} manda body`);
        assert.ok(leerGet.test(n.parameters.url), n.name);
      }
    }
  });

  test(`${f}: existe un webhook POST en el mismo path que el GET`, () => {
    const get = nodo('Webhook Mandar Empresa');
    const post = nodo('Webhook Mandar Empresa (POST)');
    assert.ok(post, 'falta Webhook Mandar Empresa (POST)');
    assert.ok(post.type.endsWith('webhook'));
    assert.equal(post.parameters.httpMethod, 'POST');
    assert.equal(post.parameters.path, get.parameters.path);
    assert.equal(post.parameters.responseMode, 'responseNode');
    assert.notEqual(post.webhookId, get.webhookId);
  });

  test(`${f}: en el POST, leer la oferta y decidir van ANTES de enviar y de marcar`, () => {
    const sinComprobar = alcanzables(wf, 'Webhook Mandar Empresa (POST)', COMPROBAR);
    for (const n of [...ENVIO, MARCADO]) {
      assert.ok(!sinComprobar.has(n), `hay un camino a ${n} sin comprobar el estado`);
    }
    const conComprobar = alcanzables(wf, 'Webhook Mandar Empresa (POST)');
    for (const n of [...COMPROBAR, MARCADO, ...ENVIO]) {
      assert.ok(conComprobar.has(n), `el POST no llega a ${n}`);
    }
  });

  test(`${f}: el POST responde antes de enviar, y no envia sin pasar por el filtro`, () => {
    const sinRespuesta = alcanzables(wf, 'Webhook Mandar Empresa (POST)', ['Respond to Webhook Mandar Empresa (POST)']);
    const sinFiltro = alcanzables(wf, 'Webhook Mandar Empresa (POST)', ['Code - Solo si Continuar Mandar']);
    for (const n of ENVIO) assert.ok(!sinRespuesta.has(n) && !sinFiltro.has(n), n);
    // Hoy el cerrojo lo pone cv-server y el filtro exige su intento: sin cerrojo no hay envio.
    if (f === 'workflow.json') {
      const filtro = readFileSync(join(DIR, 'nodes', 'code-solo-si-continuar-mandar.js'), 'utf8');
      const pasan = new Function('$input', filtro)({ all: () => [{ json: { decision: 'continue' } }] });
      assert.equal(pasan.length, 0, 'deja enviar sin intento');
    }
  });

  test(`${f}: la respuesta es HTML utf-8`, () => {
    for (const n of ['Respond to Webhook Mandar Empresa', 'Respond to Webhook Mandar Empresa (POST)']) {
      const cab = nodo(n).parameters.options?.responseHeaders?.entries ?? [];
      assert.ok(cab.some((h) => /content-type/i.test(h.name) && /text\/html; charset=utf-8/i.test(h.value)), n);
    }
  });

  test(`${f}: ninguna conexion apunta a un nodo inexistente`, () => {
    const nombres = new Set(wf.nodes.map((n) => n.name));
    for (const [origen, c] of Object.entries(wf.connections)) {
      assert.ok(nombres.has(origen), `conexion desde nodo inexistente: ${origen}`);
      for (const ramas of Object.values(c))
        for (const rama of ramas)
          for (const dest of rama || [])
            assert.ok(nombres.has(dest.node), `${origen} -> ${dest.node} no existe`);
    }
  });

  // Los IGVSEBCp1sFMXYYB-* son instantaneas historicas del 1-nov: el codigo de hoy es el de workflow.json.
  if (f !== 'workflow.json') continue;

  test(`${f}: el destinatario sale de cv-server, nunca de la peticion`, () => {
    const codigo = (n) => readFileSync(join(DIR, nodo(n).parameters.jsCode.slice(7)), 'utf8');
    for (const n of ['Code - Preparar Confirmación', 'Code - Revisar Envio Mandar', 'Code - Decidir Envio Mandar', 'Code - Pagina Confirmar Mandar']) {
      assert.ok(!/query|\.body\?\.(email|to)\b|\$input\.first\(\)\.json\.email/.test(codigo(n)), `${n} lee la peticion`);
    }
    assert.match(codigo('Code - Preparar Confirmación'), /to: \[\{ email: emailEmpresa \}\]/);
    assert.match(codigo('Code - Extraer ID Mandar'), /\[0-9a-fA-F-\]/);
  });

  test(`${f}: el codigo inline coincide con nodes/*.js`, () => {
    for (const [n, fichero] of [
      ['Code - Extraer ID Mandar (GET)', 'code-extraer-id-mandar-get.js'],
      ['Code - Pagina Confirmar Mandar', 'code-pagina-confirmar-mandar.js'],
      ['Code - Extraer ID Mandar', 'code-extraer-id-mandar.js'],
      ['Code - Decidir Envio Mandar', 'code-decidir-envio-mandar.js'],
      ['Code - Revisar Envio Mandar', 'code-revisar-envio-mandar.js'],
      ['Code - Solo si Continuar Mandar', 'code-solo-si-continuar-mandar.js'],
      ['Code - Preparar Confirmación', 'code-preparar-confirmacion.js'],
      ['Code - Preparar Email Carta+CV', 'code-preparar-email-carta-cv.js'],
    ]) {
      const esperado = readFileSync(join(DIR, 'nodes', fichero), 'utf8');
      const real = nodo(n).parameters.jsCode;
      assert.ok(real === esperado || real === `@@FILE:nodes/${fichero}`, `${n} no coincide con ${fichero}`);
    }
  });
}
