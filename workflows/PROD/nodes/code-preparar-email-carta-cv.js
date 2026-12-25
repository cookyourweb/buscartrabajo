const { id: pageId, oferta } = $('Code - Datos Oferta').first().json;
const empresa = oferta.empresa || '';
const puesto = oferta.puesto || '';
const nombreContacto = oferta.nombreContacto || '';
const emailContacto = oferta.emailEmpresa || '';

const cartaText = $('Groq - Generar Carta').first().json.carta || '';

const cv = $('CV Server - Generar CV').first().json;
const linkCV = cv.link || null;
const cvMaster = cv.cv_master_url || '';

// The owner's account e-mail, as cv-server resolved it from the offer. Never a default mailbox:
// that would send one user's letter to another.
const emailDestino = cv.email;
if (!emailDestino) throw new Error('cv-server no devolvió el email de la usuaria');

// What gets stored on the offer. An empty part is left out: it never erases what is there.
const documentos = {};
if (cartaText.trim()) documentos.carta = cartaText.slice(0, 50000);
if (/^https:\/\//i.test(linkCV || '')) {
  documentos.link_cv = linkCV;
  if (cvMaster) documentos.cv_usado = cvMaster;
}

// While Notion is the source the id is the page id (32 hex): link to edit the letter there.
const notionPageUrl = /^[0-9a-f]{32}$/i.test(pageId) ? 'https://www.notion.so/' + pageId : '';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Enlace a la oferta: solo http/https, para abrir el formulario de la empresa.
const linkOfertaRaw = String(oferta.enlace || '').trim();
const linkOferta = /^https?:\/\//i.test(linkOfertaRaw) ? linkOfertaRaw : '';
// Solo se ofrece "Enviar a empresa" si hay un email de contacto valido (la pagina a la que lleva lo vuelve a comprobar).
const hayEmailEmpresa = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(String(emailContacto).trim());

const htmlContent = '<div style="font-family:Arial;padding:20px;max-width:600px">'
  + '<h2 style="color:#1F5C8B">📝 Carta y CV listos</h2>'
  + '<h3>' + empresa + ' — ' + puesto + '</h3>'
  + '<p>Tu carta y CV ya están generados. <b>Revisalos y editalos si querés:</b></p>'
  + '<div style="padding:16px;line-height:1.6;white-space:pre-wrap;background:#f9f9f9;border-radius:6px">' + cartaText + '</div>'
  + '<p style="margin-top:16px">'
  + (notionPageUrl ? '<a href="' + notionPageUrl + '" style="color:#1F5C8B;font-weight:bold;text-decoration:underline" target="_blank">✏️ Editar la carta en Notion</a>&nbsp;&nbsp;|&nbsp;&nbsp;' : '')
  + (linkCV ? '<a href="' + linkCV + '" style="color:#1F5C8B;font-weight:bold;text-decoration:underline" target="_blank">✏️ Editar el CV en Drive</a>' : '')
  + '</p>'
  + (linkOferta ? '<p><a href="' + esc(linkOferta) + '" style="background:#1F5C8B;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold" target="_blank">🔗 Abrir oferta</a></p>' : '')
  + (hayEmailEmpresa
    ? '<p style="color:#666;font-size:13px">Esta oferta trae un email de contacto. Si la carta y el CV están como querés, el botón te lleva a una página donde confirmas el envío:</p>'
      + '<a href="https://n8n-asistente-correo.onrender.com/webhook/@@SECRET:Webhook Mandar Empresa?id=' + pageId + '" style="background:#22C55E;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold">🚀 Enviar a empresa</a>'
    : '<p style="color:#666;font-size:13px">Esta oferta no trae email de contacto: aplica desde el formulario o portal de la empresa.</p>')
  + '</div>';

const brevoBody = JSON.stringify({
  sender: { name: 'Verónica Serna', email: 'veronica@cookyourwebai.es' },
  to: [{ email: emailDestino }],
  subject: 'CV y carta listos: ' + puesto + ' — ' + empresa,
  htmlContent: htmlContent,
  trackClicks: false,
  trackOpens: false
});

return [{
  json: { empresa, puesto, pageId, cartaText, linkCV, documentos, emailDestino, htmlContent, brevoBody }
}];
