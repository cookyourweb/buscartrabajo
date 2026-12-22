// Idempotencia del POST de Mandar Empresa. Entrada: la pagina de Notion ("Notion - Leer Oferta Mandar").
// Solo continua si hay un "Email empresa" valido, el CV y la carta estan listos y NO se envio ya.
// El destinatario es el de Notion: nunca viene de la peticion. Ante la duda, stop y no se envia nada.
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
const id = $('Code - Extraer ID Mandar').first().json.id;
const mensaje = puedeEnviar
  ? '✅ Enviando la candidatura a ' + esc(email) + '…'
  : motivo + ' No se ha enviado nada.';
return [{ json: { id, decision: puedeEnviar ? 'continue' : 'stop', estado, fechaEnvio: new Date().toISOString(), html: marco('<p>' + mensaje + '</p>') } }];
