// Draws the page for the answer of cv-server to `aprobar` (POST of the Aprobar button).
// cv-server decides (D14); n8n never looks at the state to choose what to do.
// 200 = approved now, 409 `estado` = normal page, anything else = `error` (error page + alert).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = $('Code - Extraer ID').first().json.id;
const r = $input.first().json || {};
const cuerpo = r.body || {};
const aprobada = r.statusCode === 200 && cuerpo.cambiado === true;
const rechazada = r.statusCode === 409 && cuerpo.motivo === 'estado';
const estado = rechazada ? cuerpo.estado_actual || null : null;
const decision = aprobada ? 'continue' : rechazada ? 'stop' : 'error';
// "Ya estaba aprobada" only for the states that come after approving. Descartado or a state we do
// not know gets a neutral message. "Enviado..." goes by prefix.
const PROCESADOS = ['Aprobado', 'En proceso', 'Entrevista', 'Oferta recibida', 'Rechazado'];
const procesado = (e) => PROCESADOS.includes(e) || e.startsWith('Enviado');
const mensaje = aprobada
  ? '✅ Aprobada: generando CV y carta…'
  : estado
    ? (procesado(estado)
      ? 'Esta oferta ya estaba aprobada/procesada (estado: ' + esc(estado) + '). No se ha hecho nada.'
      : 'Esta oferta está en estado «' + esc(estado) + '»; no se ha hecho nada.')
    : 'Estado no reconocido; no se ha hecho nada.';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Aprobar oferta</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + mensaje + '</p></body></html>';
return [{ json: {
  id, decision, estado, statusCode: r.statusCode ?? null, motivo: cuerpo.motivo ?? null,
  oferta: aprobada ? cuerpo.oferta : null, html,
} }];
