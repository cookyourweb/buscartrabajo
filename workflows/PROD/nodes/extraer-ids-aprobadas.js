// GET /maquina/ofertas?estado=Aprobado -> the id of ONE approved offer (temporary, D20).
// One offer per run: several at once ran n8n out of memory (8-oct-2026).
return $input.all().map((i) => i.json).filter((o) => o.id).slice(0, 1).map((o) => ({ json: { id: o.id } }));
