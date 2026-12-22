// Registra el fallo de /buscar-para-usuaria y devuelve el control al bucle
let u = {};
try { u = $('Loop Over Users').item.json || {}; } catch (_) {}
return $input.all().map(i => ({ json: {
  fallo_busqueda: true,
  user_id: u.user_id || u.id || '',
  email_usuario: u.email || u.email_usuario || '',
  error: i.json.error?.message || i.json.error || i.json.message || 'desconocido',
  detalle: i.json.error?.description || '',
  ts: new Date().toISOString(),
} }));
