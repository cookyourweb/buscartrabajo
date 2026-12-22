// Pagina de error para los botones (POST) de Aprobar, Descartar y Mandar Empresa.
// Entrada: la salida de ERROR del nodo que lee la oferta en Notion (onError = continueErrorOutput).
// Antes, si Notion fallaba, el navegador quedaba en blanco (22-dic: token de Notion rotado el 17 y
// n8n sin actualizar, 5 dias sin funcionar). Ahora se explica que paso y que NO se ha hecho nada.
// El error crudo NUNCA se copia en la pagina (puede traer rutas o datos internos): solo el codigo HTTP.
// Despues de responder, "Stop - Error Botones" vuelve a fallar la ejecucion para que llegue el correo de error.
const ACCIONES = [
  ['Code - Extraer ID Mandar (GET)', 'mandar', 'preparar el envío a la empresa'],
  ['Code - Extraer ID Mandar', 'mandar', 'enviar el CV a la empresa'],
  ['Code - Extraer ID Descartar', 'descartar', 'descartar la oferta'],
  ['Code - Extraer ID', 'aprobar', 'aprobar la oferta'],
];
let accion = 'desconocida';
let verbo = 'completar la acción';
for (const [nodo, clave, texto] of ACCIONES) {
  try {
    const ref = $(nodo);
    if (ref.isExecuted === false) continue;
    ref.first();
    accion = clave;
    verbo = texto;
    break;
  } catch (e) {
    // n8n lanza si el nodo no se ejecuto en esta ejecucion: no es este boton.
  }
}

const raw = JSON.stringify($input.first()?.json ?? {});
const codigo = (raw.match(/"httpCode"\s*:\s*"?(\d{3})/) || raw.match(/"status(?:Code)?"\s*:\s*"?(\d{3})/) || [])[1] || null;
const auth = codigo === '401' || codigo === '403' || /token is invalid|Authorization failed|unauthorized/i.test(raw);
const noExiste = !auth && (codigo === '404' || /object_not_found|Could not find (?:page|block)/i.test(raw));
const limite = !auth && !noExiste && (codigo === '429' || /rate.?limit/i.test(raw));

let motivo;
let explicacion;
if (auth) {
  motivo = 'credencial-notion';
  explicacion = 'n8n no puede conectar con Notion: la credencial de Notion no es válida (¿se rotó el token?). '
    + 'Revisá la credencial de Notion en n8n → Credentials.';
} else if (noExiste) {
  motivo = 'oferta-no-encontrada';
  explicacion = 'No encuentro esta oferta en Notion. Puede que se haya borrado o que el enlace esté mal.';
} else if (limite) {
  motivo = 'limite-notion';
  explicacion = 'Notion está limitando las peticiones. Probá de nuevo en un minuto.';
} else {
  motivo = 'notion-no-responde';
  explicacion = 'Notion no respondió bien' + (codigo ? ' (código ' + codigo + ')' : '') + '. Probá de nuevo en unos minutos.';
}

const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>No se pudo ' + verbo + '</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px">'
  + '<h1 style="font-size:1.3em">⚠️ No se pudo ' + verbo + '</h1>'
  + '<p>' + explicacion + '</p>'
  + '<p><strong>No se ha hecho nada</strong>: la oferta sigue como estaba. Te llega un correo de error con el detalle.</p>'
  + '</body></html>';

return [{ json: { accion, motivo, codigo, html, resumen: 'Botón ' + accion + ': ' + motivo + (codigo ? ' (HTTP ' + codigo + ')' : '') } }];
