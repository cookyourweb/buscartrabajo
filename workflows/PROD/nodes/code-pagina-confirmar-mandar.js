// GET of the "Mandar Empresa" link: ONLY shows a page with the recipient and a button. No effects
// (mail scanners prefetch links; sending hangs from the POST). Input: the answer of
// GET /maquina/ofertas/{id}. Same rule as "Code - Revisar Envio Mandar".
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emailValido = (s) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(String(s || '').trim());
const r = $input.first().json || {};
const cuerpo = r.body || {};
const leida = r.statusCode === 200 && !!cuerpo.oferta;
const oferta = cuerpo.oferta || {};
const responderA = [cuerpo.email_usuaria, oferta.emailEnviado].find(emailValido);
const estado = oferta.estado ? ' (estado: ' + esc(oferta.estado) + ')' : '';
let motivo = null;
if (cuerpo.puede_enviar !== true) {
  if (cuerpo.motivo === 'estado' && String(oferta.estado || '').startsWith('Enviado')) motivo = 'Esta candidatura ya se envió a la empresa' + estado + '.';
  else if (cuerpo.motivo === 'falta un email de empresa valido') motivo = 'La oferta no tiene un «Email empresa» válido.';
  else motivo = 'El CV y la carta todavía no están listos' + estado + '.';
} else if (!responderA) motivo = 'No sé a qué correo debe contestar la empresa: la oferta no tiene usuaria.';
const titulo = (oferta.empresa || 'la empresa') + (oferta.puesto ? ' — ' + oferta.puesto : '');
const id = $('Code - Extraer ID Mandar (GET)').first().json.id;
const contenido = !motivo
  ? '<p>Se enviarán tu carta y el enlace a tu CV a <b>' + esc(oferta.emailEmpresa) + '</b> para:</p>'
    + '<p><b>' + esc(titulo) + '</b></p>'
    + '<form method="post" action="">'
    + '<input type="hidden" name="id" value="' + esc(id) + '">'
    + '<button type="submit" style="background:#22C55E;color:white;padding:12px 24px;border:0;border-radius:6px;font-weight:bold;font-size:16px;cursor:pointer">Enviar a la empresa</button>'
    + '</form>'
  : '<p><b>' + esc(titulo) + '</b></p><p>' + motivo + ' No se enviará nada desde este enlace.</p>';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enviar a la empresa</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px">' + contenido + '</body></html>';
return [{ json: { decision: leida ? 'continue' : 'error', statusCode: r.statusCode ?? null, motivo: cuerpo.motivo ?? null, html } }];
