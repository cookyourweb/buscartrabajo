// POST of "Mandar Empresa", after asking for the lock (`bloquear-envio`, D15). cv-server decides:
// 200 with the attempt = locked, send it; 409 = normal page; anything else = error page.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r = $input.first().json || {};
const cuerpo = r.body || {};
const { id, responderA } = $('Code - Revisar Envio Mandar').first().json;
const bloqueada = r.statusCode === 200 && cuerpo.cambiado === true && !!cuerpo.intento;
const rechazada = r.statusCode === 409 && cuerpo.cambiado === false && cuerpo.motivo !== 'ambigua';
const decision = bloqueada ? 'continue' : rechazada ? 'stop' : 'error';
const oferta = bloqueada ? cuerpo.oferta || {} : {};
const actual = String(cuerpo.estado_actual || '');
const mensaje = bloqueada
  ? '✅ Enviando la candidatura a ' + esc(oferta.emailEmpresa || 'la empresa') + '…'
  : (actual.startsWith('Enviado')
    ? 'Esta candidatura ya se envió a la empresa (estado: ' + esc(actual) + ').'
    : 'No se puede enviar ahora' + (cuerpo.motivo && cuerpo.motivo !== 'estado' ? ': ' + esc(cuerpo.motivo) : actual ? ' (estado: ' + esc(actual) + ')' : '') + '.')
    + ' No se ha enviado nada.';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enviar a la empresa</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + mensaje + '</p></body></html>';
return [{ json: {
  id, decision, responderA, oferta, intento: bloqueada ? cuerpo.intento : null,
  statusCode: r.statusCode ?? null, motivo: cuerpo.motivo ?? null, html,
} }];
