// Tras despertar cv-server, recupera las usuarias normalizadas (schedule o webhook interno)
for (const n of ['Code — Normalizar users (schedule)', 'Code — Normalizar (interno)']) {
  try {
    const items = $(n).all();
    if (items.length) return items.map(i => ({ json: i.json }));
  } catch (_) {}
}
return [];
