// The answer of /buscar-para-usuaria -> one item per NEW offer, with the data the e-mail needs
// (`ofertas_nuevas`, R41): nothing is read back from the store.
// With no new offer, one item without id (the IF sends it back to the loop).
const r = $input.first().json || {};
let usuaria = {};
try { usuaria = $('Loop Over Users').item.json || {}; } catch (_) {}
const email = usuaria.email || usuaria.email_usuario || r.email || '';
const userId = usuaria.user_id || usuaria.id || r.usuario_id || '';

const out = (r.ofertas_nuevas || []).filter((o) => o && o.id)
  .map((o) => ({ json: { ...o, email_usuario: email, user_id: userId } }));
if (!out.length) out.push({ json: { id: '', sin_ofertas: true, email_usuario: email, user_id: userId, respuesta: r } });
return out;
