// En qué web se está escribiendo. El hook de la carta solo recibe el texto y el
// tabId, no la URL; la URL sale de la transcripción de la sesión, donde cada
// resultado de Chrome deja «tabId N: "título" ("url")».
//
// Los portales de clases particulares quedan fuera de las reglas 16 y 21:
// allí no se escribe una candidatura sino un mensaje a un alumno (22-nov).

const SITIOS_DE_CLASES = ['tusclasesparticulares.com', 'superprof.es', 'classgap.com'];

export function urlDeLaPestana(transcripcion, tabId) {
  if (!transcripcion || tabId === undefined || tabId === null) return null;
  const id = String(tabId).replace(/\D/g, '');
  if (!id) return null;
  // Las comillas pueden venir tal cual o escapadas (\") dentro del JSONL.
  const patron = new RegExp(`tabId ${id}: \\\\?"[^\\n]*?\\(\\\\?"([^"\\\\]+)\\\\?"\\)`, 'g');
  let ultima = null;
  for (const m of transcripcion.matchAll(patron)) ultima = m[1];
  return ultima;
}

export function esSitioDeClases(url) {
  if (!url) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return SITIOS_DE_CLASES.some((d) => host === d || host.endsWith(`.${d}`));
}
