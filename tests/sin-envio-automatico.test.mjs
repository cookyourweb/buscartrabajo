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
const MARCADO = 'Notion - Marcar Enviado a empresa';
const COMPROBAR = ['Notion - Leer Oferta Mandar', 'Code - Decidir Envio Mandar'];

test('hay workflows versionados que comprobar', () => {
  assert.ok(workflows.length >= 1);
});

for (const f of workflows) {
  const wf = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  const nodo = (n) => wf.nodes.find((x) => x.name === n);
  const webhooks = wf.nodes.filter((n) => TIPO(n) === 'webhook');

  test(`${f}: ningun camino desde un webhook GET llega a enviar ni a marcar`, () => {
    for (const w of webhooks.filter((x) => (x.parameters.httpMethod ?? 'GET') === 'GET')) {
      const abajo = alcanzables(wf, w.name);
      for (const prohibido of [...ENVIO, MARCADO]) {
        assert.ok(!abajo.has(prohibido), `${w.name} (GET) llega a ${prohibido}`);
      }
    }
  });

  test(`${f}: el GET de Mandar solo lee de Notion y responde (sin escrituras)`, () => {
    const get = nodo('Webhook Mandar Empresa');
    assert.ok(get, 'falta Webhook Mandar Empresa');
    assert.ok((get.parameters.httpMethod ?? 'GET') === 'GET');
    const abajo = [...alcanzables(wf, 'Webhook Mandar Empresa')].map(nodo);
    assert.ok(abajo.some((n) => TIPO(n) === 'respondToWebhook'), 'el GET no responde');
    for (const n of abajo) {
      // stopAndError no escribe: solo falla la ejecucion para que llegue el correo de error.
      assert.ok(['code', 'respondToWebhook', 'httpRequest', 'stopAndError'].includes(TIPO(n)), `${n.name}: ${n.type}`);
      if (TIPO(n) === 'httpRequest') {
        assert.ok(!n.parameters.method || n.parameters.method === 'GET', `${n.name} no es GET`);
        assert.ok(!n.parameters.sendBody, `${n.name} manda body`);
        assert.ok(/^=?https:\/\/api\.notion\.com\/v1\/pages\//.test(n.parameters.url), n.name);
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

  test(`${f}: el POST responde antes de marcar y de enviar`, () => {
    const sinRespuesta = alcanzables(wf, 'Webhook Mandar Empresa (POST)', ['Respond to Webhook Mandar Empresa (POST)']);
    for (const n of [...ENVIO, MARCADO]) assert.ok(!sinRespuesta.has(n), `${n} sin haber respondido`);
    assert.ok(alcanzables(wf, 'Webhook Mandar Empresa (POST)', ['Code - Solo si Continuar Mandar']).has(MARCADO) === false,
      'se marca sin pasar por el filtro "Solo si Continuar"');
  });

  test(`${f}: leer la oferta solo lee, con las credenciales de Notion de siempre`, () => {
    for (const n of ['Notion - Leer Oferta Mandar', 'Notion - Leer Oferta Mandar (GET)']) {
      const leer = nodo(n);
      assert.ok(leer, `falta ${n}`);
      assert.ok(!leer.parameters.method || leer.parameters.method === 'GET');
      assert.ok(/api\.notion\.com\/v1\/pages\//.test(leer.parameters.url));
      assert.ok(!leer.parameters.sendBody);
      assert.deepEqual(leer.credentials, nodo('Notion - Leer Oferta Mandar').credentials);
    }
  });

  test(`${f}: el destinatario sale de la lectura de Notion, nunca de la query`, () => {
    const prep = nodo('Code - Preparar Confirmación').parameters.jsCode;
    const inline = prep.startsWith('@@FILE:') ? readFileSync(join(DIR, prep.slice(7)), 'utf8') : prep;
    assert.match(inline, /\$\('Notion - Obtener Datos Mandar'\)/);
    assert.match(inline, /p\['Email empresa'\]\?\.email/);
    for (const n of ['Code - Preparar Confirmación', 'Code - Decidir Envio Mandar', 'Code - Pagina Confirmar Mandar']) {
      const c = nodo(n).parameters.jsCode;
      const src = c.startsWith('@@FILE:') ? readFileSync(join(DIR, c.slice(7)), 'utf8') : c;
      if (n !== 'Code - Pagina Confirmar Mandar') assert.ok(!/query|\$input\.first\(\)\.json\.(body|email)/.test(src), `${n} lee la query/body`);
      assert.ok(!/query\??\.(email|to|destinatario)/i.test(src), `${n} usa un email de la query`);
    }
    // El unico webhook que alimenta al nodo de envio es el POST, y su id se valida.
    assert.match(nodo('Code - Extraer ID Mandar').parameters.jsCode, /^@@FILE:|\[0-9a-fA-F-\]/);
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

  test(`${f}: el codigo inline coincide con nodes/*.js`, () => {
    for (const [n, fichero] of [
      ['Code - Extraer ID Mandar (GET)', 'code-extraer-id-mandar-get.js'],
      ['Code - Pagina Confirmar Mandar', 'code-pagina-confirmar-mandar.js'],
      ['Code - Extraer ID Mandar', 'code-extraer-id-mandar.js'],
      ['Code - Decidir Envio Mandar', 'code-decidir-envio-mandar.js'],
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
