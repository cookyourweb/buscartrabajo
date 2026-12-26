// The application e-mail to the company, from what cv-server returned when it locked the offer
// (the letter as last edited). Runs only after the lock: if it throws, the lock is reverted.
const { oferta, responderA, id: pageId } = $input.first().json;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const empresa = oferta.empresa || '';
const puesto = oferta.puesto || '';
const emailEmpresa = String(oferta.emailEmpresa || '').trim();
const linkCV = oferta.cv || '';
const carta = oferta.carta || '';
if (!emailEmpresa.includes('@') || !responderA || !carta.trim()) {
  throw new Error('faltan datos para enviar la candidatura');
}

const html = '<div style="font-family:Arial;padding:20px;max-width:600px">'
  + (oferta.nombreContacto ? '<p>Estimado/a ' + esc(oferta.nombreContacto) + ',</p>' : '')
  + '<div style="line-height:1.6;white-space:pre-wrap">' + esc(carta) + '</div>'
  + (linkCV ? '<br><br><a href="' + esc(linkCV) + '" style="background:#1F5C8B;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block">📄 Ver mi CV</a>' : '')
  + '</div>';
const brevoBody = JSON.stringify({
  sender: { name: 'Verónica Serna', email: 'veronica@cookyourwebai.es' },
  to: [{ email: emailEmpresa }],
  replyTo: { email: responderA, name: 'Verónica Serna' },
  subject: 'Candidatura: ' + puesto + (empresa ? ' — ' + empresa : ''),
  htmlContent: html,
  trackClicks: false,
  trackOpens: false
});

return [{ json: { empresa, puesto, pageId, emailEmpresa, brevoBody } }];
