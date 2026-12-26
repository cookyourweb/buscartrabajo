// The cron asked to approve. 409 `estado` = the button got there first: nothing to do, no alert.
// Any other failure throws, so the Error Trigger mails it.
const r = $input.first().json || {};
if (r.statusCode === 200 && r.body?.cambiado) {
  return [{ json: { id: $('Extraer IDs Aprobadas').first().json.id, oferta: r.body.oferta } }];
}
if (r.statusCode === 409 && r.body?.motivo === 'estado') return [];
throw new Error('Cron aprobar: HTTP ' + r.statusCode + (r.body?.motivo ? ' (' + r.body.motivo + ')' : ''));
