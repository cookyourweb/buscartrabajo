// POST del formulario de Aprobar: el id viene en el body (urlencoded); la query es el respaldo.
const entrada = $input.first().json;
const id = String(entrada.body?.id || entrada.query?.id || entrada.id || '');
if (!id) throw new Error('No se encontró ID de oferta: ' + JSON.stringify(entrada));
if (!/^[0-9a-fA-F-]{32,36}$/.test(id)) throw new Error('ID de oferta no válido');
console.log('✅ Oferta aprobada - ID:', id);
return [{ json: { id } }];
