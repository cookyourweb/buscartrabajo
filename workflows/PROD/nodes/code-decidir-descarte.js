// Idempotencia del POST de Descartar. Entrada: la pagina de Notion ("Notion - Leer Estado Descartar").
// Solo el estado "Pendiente" continua (se descarta). "Descartado" ya esta hecho. Cualquier otro
// estado (Aprobado, En proceso, Enviado..., Entrevista...) NO se pisa: se avisa y se para.
// Sin estado reconocible => stop: ante la duda no se toca nada.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = $('Code - Extraer ID Descartar').first().json.id;
const estado = $input.first().json?.properties?.Estado?.select?.name ?? null;
const continuar = estado === 'Pendiente';
const mensaje = continuar
  ? '✅ Oferta descartada correctamente'
  : estado === 'Descartado'
    ? 'Esta oferta ya estaba descartada. No se ha hecho nada.'
    : estado
      ? 'Esta oferta está en estado: ' + esc(estado) + '. No se ha descartado; si de verdad quieres descartarla, cámbialo a mano en Notion.'
      : 'Estado no reconocido; no se ha hecho nada.';
const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Descartar oferta</title></head>'
  + '<body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><p>' + mensaje + '</p></body></html>';
return [{ json: { id, decision: continuar ? 'continue' : 'stop', estado, html } }];
