// Idempotencia del POST de Aprobar. Entrada: la pagina de Notion ("Notion - Leer Estado").
// Solo el estado "Pendiente" (el que se escribe al crear la oferta) continua.
// Cualquier otro (Aprobado, En proceso, Enviado..., Descartado), uno desconocido o la
// ausencia de estado => stop: ante la duda no se gasta Groq ni se pisa el estado.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = $('Code - Extraer ID').first().json.id;
const estado = $input.first().json?.properties?.Estado?.select?.name ?? null;
const continuar = estado === 'Pendiente';
// Sin estado (vacio, null, sin select, respuesta rara de Notion) no se sabe nada de la oferta:
// no se dice "ya estaba aprobada", se dice que no se reconoce el estado.
const mensaje = continuar
  ? '✅ Aprobada: generando CV y carta…'
  : estado
    ? 'Esta oferta ya estaba aprobada/procesada (estado: ' + esc(estado) + '). No se ha hecho nada.'
    : 'Estado no reconocido; no se ha hecho nada.';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Aprobar oferta</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + mensaje + '</p></body></html>';
return [{ json: { id, decision: continuar ? 'continue' : 'stop', estado, html } }];
