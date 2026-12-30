// F1-7 (R24): the published workflow never talks to Notion; every read and write goes through
// cv-server with the machine key. This is what lets the store change without touching n8n.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wf, leer, codigo } from './lib/n8n.mjs';

const CV = 'https://cv-server-ggd8.onrender.com';
const http = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
const url = (n) => String(n.parameters.url).replace(/^=/, '');

test('0 nodes of type Notion', () => {
  assert.deepEqual(wf.nodes.filter((n) => /notion/i.test(n.type) || /^Notion\b/.test(n.name)).map((n) => n.name), []);
});

test('0 calls to api.notion.com, in nodes or in code', () => {
  assert.ok(!JSON.stringify(wf).includes('api.notion.com'));
  for (const n of wf.nodes.filter((x) => x.type === 'n8n-nodes-base.code')) {
    assert.ok(!codigo(n.name).includes('api.notion.com'), n.name);
  }
});

test('0 notionApi credentials', () => {
  assert.deepEqual(wf.nodes.filter((n) => n.credentials?.notionApi || n.parameters.nodeCredentialType === 'notionApi').map((n) => n.name), []);
});

test('every HTTP node calls cv-server or Brevo, and cv-server with the machine key', () => {
  for (const n of http) {
    if (url(n).startsWith(CV)) {
      if (url(n) === CV + '/health') continue;  // the wake-up ping is public
      assert.equal(n.credentials?.httpHeaderAuth?.id, 'f4OvDtVAyru10LAJ', n.name);
      assert.equal(n.parameters.genericAuthType, 'httpHeaderAuth', n.name);
    } else {
      assert.equal(url(n), 'https://api.brevo.com/v3/smtp/email', n.name);
    }
  }
});

test('every $(\'X\') of every code node and expression names an existing node', () => {
  const nombres = new Set(wf.nodes.map((n) => n.name));
  for (const n of wf.nodes) {
    const texto = JSON.stringify(n.parameters) + (n.type === 'n8n-nodes-base.code' ? codigo(n.name) : '');
    for (const [, ref] of texto.matchAll(/\$\(\\?'([^'\\]+)\\?'\)/g)) assert.ok(nombres.has(ref), `${n.name} -> ${ref}`);
  }
});

test('the credential inventory no longer counts Notion as used, only as pending deletion', () => {
  const inv = JSON.parse(leer('credenciales/n8n.json'));
  assert.ok(!inv.credenciales.some((c) => c.tipo === 'notionApi'));
  assert.deepEqual(inv.pendientes_de_borrar.map((c) => c.nombre), ['Notion account 5']);
});
