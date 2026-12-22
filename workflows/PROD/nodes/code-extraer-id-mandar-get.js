// GET del enlace "Mandar Empresa": solo se usa para LEER la oferta y mostrarla. Sin efectos.
// El id viene en la query; se valida antes de usarlo en la URL de Notion.
const id = String($input.first().json.query?.id ?? '');
if (!/^[0-9a-fA-F-]{32,36}$/.test(id)) throw new Error('ID de oferta no válido');
return [{ json: { id } }];
