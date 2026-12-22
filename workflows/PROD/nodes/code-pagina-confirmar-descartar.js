// GET del enlace "Descartar": SOLO muestra una pagina con un boton. Sin efectos.
// Los escaneres de correo precargan los GET; el cambio en Notion cuelga del POST.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = String($input.first().json.query?.id ?? '');
const valido = /^[0-9a-fA-F-]{32,36}$/.test(id);
const cuerpo = valido
  ? '<p>¿Descartar esta oferta?</p>'
    + '<form method="post" action="">'
    + '<input type="hidden" name="id" value="' + esc(id) + '">'
    + '<button type="submit" style="background:#EF4444;color:white;padding:12px 24px;border:0;border-radius:6px;font-weight:bold;font-size:16px;cursor:pointer">Descartar oferta</button>'
    + '</form>'
  : '<p>Enlace no válido: falta el identificador de la oferta.</p>';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Descartar oferta</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px">' + cuerpo + '</body></html>';
return [{ json: { html } }];
