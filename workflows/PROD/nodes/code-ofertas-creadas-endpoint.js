// Convierte la respuesta de /buscar-para-usuaria en 1 item por página Notion creada.
// Si no hay ofertas nuevas devuelve 1 item sin id (el IF lo manda de vuelta al bucle).
const r = $input.first().json || {};
let usuaria = {};
try { usuaria = $('Loop Over Users').item.json || {}; } catch (_) {}
const email = usuaria.email || usuaria.email_usuario || r.email || '';
const userId = usuaria.user_id || usuaria.id || r.usuario_id || '';

const isPageId = (s) => typeof s === 'string' && /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(s);
const keys = ['ofertas_creadas', 'creadas', 'ofertas', 'nuevas', 'resultados', 'results', 'pages', 'items', 'page_ids', 'notion_ids'];
let arr = Array.isArray(r) ? r : null;
if (!arr) for (const k of keys) if (Array.isArray(r[k])) { arr = r[k]; break; }
arr = arr || [];

const out = [];
for (const o of arr) {
  const id = isPageId(o) ? o
    : [o?.notion_page_id, o?.page_id, o?.notion_id, o?.notion?.id, o?.id].find(isPageId);
  if (id) out.push({ json: { id, email_usuario: email, user_id: userId } });
}
if (!out.length) out.push({ json: { id: '', sin_ofertas: true, email_usuario: email, user_id: userId, respuesta: r } });
return out;
