// POST del formulario de Mandar Empresa: el id viene en el body (urlencoded); la query es el respaldo.
// Solo se extrae el id: el destinatario NUNCA viene de la peticion, se lee de Notion.
const entrada = $input.first().json;
const id = String(entrada.body?.id || entrada.query?.id || entrada.id || '');
if (!id) throw new Error('No se encontró ID de oferta: ' + JSON.stringify(entrada));
if (!/^[0-9a-fA-F-]{32,36}$/.test(id)) throw new Error('ID de oferta no válido');
return [{ json: { id } }];
