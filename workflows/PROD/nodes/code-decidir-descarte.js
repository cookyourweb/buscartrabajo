// Draws the page for the answer of cv-server to `descartar` (POST of the Descartar button).
// cv-server decides (D14): 200 = discarded now, 409 `estado` = normal page, anything else = `error`.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = $('Code - Extraer ID Descartar').first().json.id;
const r = $input.first().json || {};
const cuerpo = r.body || {};
const descartada = r.statusCode === 200 && cuerpo.cambiado === true;
const rechazada = r.statusCode === 409 && cuerpo.motivo === 'estado';
const estado = rechazada ? cuerpo.estado_actual || null : null;
const decision = descartada ? 'continue' : rechazada ? 'stop' : 'error';
const mensaje = descartada
  ? '✅ Oferta descartada correctamente'
  : estado === 'Descartado'
    ? 'Esta oferta ya estaba descartada. No se ha hecho nada.'
    : estado
      ? 'Esta oferta está en estado: ' + esc(estado) + '. No se ha descartado; si de verdad quieres descartarla, cámbialo a mano en Notion.'
      : 'Estado no reconocido; no se ha hecho nada.';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Descartar oferta</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + mensaje + '</p></body></html>';
return [{ json: { id, decision, estado, statusCode: r.statusCode ?? null, motivo: cuerpo.motivo ?? null, html } }];
