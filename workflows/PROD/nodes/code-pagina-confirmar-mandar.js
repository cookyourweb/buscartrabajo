// GET del enlace "Mandar Empresa": SOLO muestra una pagina con el destinatario y un boton. Sin efectos.
// Los escaneres de correo precargan los GET; el envio cuelga del POST. Entrada: la pagina de Notion
// ("Notion - Leer Oferta Mandar (GET)"). Misma regla que "Code - Decidir Envio Mandar".
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pagina = $input.first().json;
const p = pagina?.properties ?? {};
const estado = p.Estado?.select?.name ?? null;
const email = String(p['Email empresa']?.email ?? '').trim();
const emailValido = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email);
const carta = (p['Carta Enviada']?.rich_text ?? []).map((t) => t.plain_text || t.text?.content || '').join('').trim();
const cvListo = /^https?:\/\//i.test(String(p['Link CV Drive']?.url ?? ''));
const yaEnviada = typeof estado === 'string' && estado.startsWith('Enviado');
// "CV y carta listos" = Estado "En proceso" (lo pone Aprobar) + carta y link del CV guardados en Notion
// (los guarda el ultimo paso de generacion). Solo asi se envia lo que ella ya puede haber revisado.
let motivo = null;
if (yaEnviada) motivo = 'Esta candidatura ya se envió a la empresa (estado: ' + esc(estado) + ').';
else if (!emailValido) motivo = 'La oferta no tiene un «Email empresa» válido.';
else if (estado !== 'En proceso' || !carta || !cvListo) motivo = 'El CV y la carta todavía no están listos' + (estado ? ' (estado: ' + esc(estado) + ')' : '') + '.';
const puedeEnviar = motivo === null;
const titulo = (p.Empresa?.title?.[0]?.plain_text || p.Empresa?.title?.[0]?.text?.content || 'la empresa')
  + (p.Puesto?.rich_text?.[0]?.plain_text || p.Puesto?.rich_text?.[0]?.text?.content ? ' — ' + (p.Puesto.rich_text[0].plain_text || p.Puesto.rich_text[0].text.content) : '');
const marco = (cuerpo) => '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enviar a la empresa</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px">' + cuerpo + '</body></html>';
const id = $('Code - Extraer ID Mandar (GET)').first().json.id;
const cuerpo = puedeEnviar
  ? '<p>Se enviarán tu carta y el enlace a tu CV a <b>' + esc(email) + '</b> para:</p>'
    + '<p><b>' + esc(titulo) + '</b></p>'
    + '<form method="post" action="">'
    + '<input type="hidden" name="id" value="' + esc(id) + '">'
    + '<button type="submit" style="background:#22C55E;color:white;padding:12px 24px;border:0;border-radius:6px;font-weight:bold;font-size:16px;cursor:pointer">Enviar a la empresa</button>'
    + '</form>'
  : '<p><b>' + esc(titulo) + '</b></p><p>' + motivo + ' No se enviará nada desde este enlace.</p>';
return [{ json: { html: marco(cuerpo) } }];
