// POST of "Mandar Empresa", BEFORE locking. Input: GET /maquina/ofertas/{id}.
// `continue` = ask for the lock; `stop` = normal page, nothing to send; `error` = error page.
// The reply goes to the account e-mail of the owner; a page without owner uses the e-mail stored
// on the offer; with neither, nothing is sent. Never the address of the request.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emailValido = (s) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(String(s || '').trim());
const r = $input.first().json || {};
const cuerpo = r.body || {};
const leida = r.statusCode === 200 && !!cuerpo.oferta;
const oferta = cuerpo.oferta || {};
const responderA = [cuerpo.email_usuaria, oferta.emailEnviado].find(emailValido) || '';
const estado = oferta.estado ? ' (estado: ' + esc(oferta.estado) + ')' : '';
let motivo = null;
if (cuerpo.puede_enviar !== true) {
  if (cuerpo.motivo === 'estado' && String(oferta.estado || '').startsWith('Enviado')) motivo = 'Esta candidatura ya se envió a la empresa' + estado + '.';
  else if (cuerpo.motivo === 'falta un email de empresa valido') motivo = 'La oferta no tiene un «Email empresa» válido.';
  else motivo = 'El CV y la carta todavía no están listos' + estado + '.';
} else if (!responderA) motivo = 'No sé a qué correo debe contestar la empresa: la oferta no tiene usuaria.';
const decision = !leida ? 'error' : motivo ? 'stop' : 'continue';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enviar a la empresa</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + motivo + ' No se ha enviado nada.</p></body></html>';
return [{ json: {
  id: $('Code - Extraer ID Mandar').first().json.id,
  decision, responderA, statusCode: r.statusCode ?? null, motivo: cuerpo.motivo ?? null, html,
} }];
