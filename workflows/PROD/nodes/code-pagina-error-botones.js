// Error page for the buttons (Aprobar, Descartar, Mandar). It comes here when cv-server answered
// something that is not 200 or a normal 409 (`decision: error`), or did not answer at all (the
// error output of the HTTP node). The raw error is NEVER copied into the page: only the HTTP code.
// After answering, "Stop - Error Botones" fails the execution so the error e-mail goes out (R40).
const ACCIONES = [
  ['Code - Extraer ID Mandar (GET)', 'mandar', 'preparar el envío a la empresa'],
  ['Code - Extraer ID Mandar', 'mandar', 'enviar el CV a la empresa'],
  ['Code - Extraer ID Descartar', 'descartar', 'descartar la oferta'],
  ['Code - Extraer ID', 'aprobar', 'aprobar la oferta'],
];
const ejecutado = (nodo) => {
  try {
    const ref = $(nodo);
    if (ref.isExecuted === false) return false;
    ref.first();
    return true;
  } catch (e) {
    return false;  // n8n throws when the node did not run in this execution
  }
};
const [nodoId, accion, verbo] = ACCIONES.find(([n]) => ejecutado(n)) || [null, 'desconocida', 'completar la acción'];

const item = $input.first()?.json ?? {};
const raw = JSON.stringify(item);
const codigo = item.statusCode
  ? String(item.statusCode)
  : (raw.match(/"httpCode"\s*:\s*"?(\d{3})/) || raw.match(/"status(?:Code)?"\s*:\s*"?(\d{3})/) || [])[1] || null;

let motivo;
let explicacion;
if (codigo === '401' || codigo === '403') {
  motivo = 'clave-de-maquina';
  explicacion = 'La clave de máquina de cv-server no es válida. Revisa la credencial «cv-server clave de maquina» en n8n → Credentials.';
} else if (codigo === '404') {
  motivo = 'oferta-no-encontrada';
  explicacion = 'No encuentro esta oferta. Puede que se haya borrado o que el enlace esté mal.';
} else if (item.motivo === 'ambigua') {
  motivo = 'oferta-ambigua';
  explicacion = 'Esta oferta está asignada a varias usuarias y no sé de quién es. Hay que dejar una sola en la ficha.';
} else if (codigo === '429') {
  motivo = 'limite';
  explicacion = 'Hay demasiadas peticiones. Prueba de nuevo en un minuto.';
} else if (codigo === '400' || codigo === '422') {
  motivo = 'peticion-rechazada';
  explicacion = 'El servidor rechazó la petición (código ' + codigo + ').';
} else {
  motivo = 'cv-server-no-responde';
  explicacion = 'El servidor no respondió bien' + (codigo ? ' (código ' + codigo + ')' : '')
    + '. Prueba de nuevo en unos minutos; si estaba dormido, tarda un minuto en arrancar.';
}

// A timeout or a 5xx on a call that writes may have been saved anyway: do not claim otherwise.
const bloqueando = accion === 'mandar' && ejecutado('cv-server - Bloquear Envio');
const incierto = motivo === 'cv-server-no-responde' && (accion === 'aprobar' || accion === 'descartar' || bloqueando);
const resultado = !incierto
  ? '<strong>No se ha hecho nada</strong>: la oferta sigue como estaba.'
  : '<strong>No puedo confirmar si el cambio llegó a guardarse.</strong> No se ha generado ni enviado nada. '
    + 'Antes de volver a pulsar, revisa el estado de la oferta.'
    + (bloqueando ? ' Si quedó en «Enviado a empresa» sin que saliera el correo, devuélvela a «En proceso» a mano.' : '');

const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>No se pudo ' + verbo + '</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px">'
  + '<h1 style="font-size:1.3em">⚠️ No se pudo ' + verbo + '</h1>'
  + '<p>' + explicacion + '</p>'
  + '<p>' + resultado + ' Te llega un correo de error con el detalle.</p>'
  + '</body></html>';

return [{ json: { accion, motivo, codigo, html, resumen: 'Botón ' + accion + ': ' + motivo + (codigo ? ' (HTTP ' + codigo + ')' : '') } }];
