// Protege contra lo que pasó el 17-22 dic: el token de Notion se rotó, la credencial
// de n8n quedó inválida (y luego borrada) y el flujo de git seguía apuntando a ella.
// Un import desde git habría vuelto a romper producción en silencio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wf = JSON.parse(readFileSync(new URL('../workflows/PROD/workflow.json', import.meta.url)));
const inv = JSON.parse(readFileSync(new URL('../workflows/PROD/credenciales/n8n.json', import.meta.url)));

const usos = wf.nodes.flatMap((n) =>
  Object.entries(n.credentials || {}).map(([tipo, c]) => ({ nodo: n.name, tipo, id: c.id, nombre: c.name })),
);
const clave = (t, id) => `${t}:${id}`;
const vigentes = new Map(inv.credenciales.map((c) => [clave(c.tipo, c.id), c]));

test('cada credencial que usa un nodo está en el inventario, con el mismo nombre', () => {
  const malos = usos
    .filter((u) => vigentes.get(clave(u.tipo, u.id))?.nombre !== u.nombre)
    .map((u) => `${u.nodo} → ${u.tipo} ${u.id} «${u.nombre}»`);
  assert.deepEqual(malos, [], 'Nodos con credencial fuera del inventario (¿rotada o borrada en n8n?)');
});

test('ningún nodo usa una credencial retirada', () => {
  const retiradas = new Set(inv.retiradas.map((c) => c.id));
  const malos = usos.filter((u) => retiradas.has(u.id)).map((u) => u.nodo);
  assert.deepEqual(malos, []);
});

test('el inventario no tiene credenciales que ya nadie usa', () => {
  const usadas = new Set(usos.map((u) => clave(u.tipo, u.id)));
  const sobran = [...vigentes.keys()].filter((k) => !usadas.has(k));
  assert.deepEqual(sobran, []);
});

test('todos los nodos de Notion comparten una única credencial', () => {
  const ids = new Set(usos.filter((u) => u.tipo === 'notionApi').map((u) => u.id));
  assert.equal(ids.size, 1, `Hay ${ids.size} credenciales de Notion distintas`);
});
