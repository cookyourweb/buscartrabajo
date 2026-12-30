const _porOferta = $input.all().map((item) => {
  const d = item.json;  // one of `ofertas_nuevas`, plus the mailbox of its user

  // Never a default mailbox: without the user's e-mail the offer of one could reach another.
  const email = d.email_usuario;
  if (!email || !email.includes('@')) throw new Error('usuaria sin email: no se envía el resumen');

  const empresa    = d.empresa || 'Sin nombre';
  const puesto     = d.puesto || '';
  const salario    = d.salario || '';
  const modalidad  = d.modalidad || '';
  const linkOferta = d.link || '';
  const pageId     = d.id;

  const htmlContent = '<div style="font-family:Arial;padding:20px;max-width:600px">'
    + '<h2 style="color:#1F5C8B">' + empresa + '</h2>'
    + '<p><b>Puesto:</b> ' + puesto + '</p>'
    + '<p><b>Salario:</b> ' + salario + '</p>'
    + '<p><b>Modalidad:</b> ' + modalidad + '</p>'
    + (linkOferta ? '<p><a href="' + linkOferta + '" style="color:#1F5C8B;font-weight:bold;text-decoration:underline" target="_blank">🔗 Ver oferta completa</a></p>' : '')
    + '<br><a href="https://n8n-asistente-correo.onrender.com/webhook/@@SECRET:Webhook Aprobar?id=' + pageId
    + '" style="background:#22C55E;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block">Aprobar</a> '
    + '<a href="https://n8n-asistente-correo.onrender.com/webhook/@@SECRET:Webhook Descartar?id=' + pageId
    + '" style="background:#EF4444;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block;margin-left:12px">Descartar</a>'
    + '</div>';

  const brevoBody = JSON.stringify({
    sender: {name: 'Verónica Serna', email: 'veronica@cookyourwebai.es'},
    to: [{email: email}],
    subject: 'Nueva oferta: ' + empresa + ' - ' + puesto,
    htmlContent: htmlContent,
    trackClicks: false,
    trackOpens: false
  });

  return { json: { empresa, puesto, salario, modalidad, pageId, email, linkOferta, htmlContent, brevoBody } };
});

// ── Un único email resumen por usuaria ──
const ofertas = _porOferta.map(i => i.json);
if (!ofertas.length) return [];
const base = JSON.parse(ofertas[0].brevoBody);
const n = ofertas.length;
const empresas = [...new Set(ofertas.map(o => o.empresa))];
const subject = n === 1
  ? base.subject
  : n + ' ofertas nuevas: ' + empresas.slice(0, 3).join(', ') + (empresas.length > 3 ? '…' : '');
const htmlResumen = '<div style="font-family:Arial;max-width:640px;margin:0 auto">'
  + '<h1 style="color:#1F5C8B;padding:20px 20px 0">' + (n === 1 ? 'Tienes 1 oferta nueva' : 'Tienes ' + n + ' ofertas nuevas') + '</h1>'
  + ofertas.map(o => o.htmlContent).join('<hr style="border:none;border-top:1px solid #ddd;margin:0 20px">')
  + '</div>';
const brevoBody = JSON.stringify({ ...base, subject, htmlContent: htmlResumen });
return [{ json: {
  email: ofertas[0].email,
  total: n,
  ofertas: ofertas.map(({ htmlContent, brevoBody, ...resto }) => resto),
  brevoBody,
} }];
