// GET /maquina/usuarias/activas -> one item per user (n8n splits the array into items).
return $input.all().map((i) => ({ json: {
  user_id: i.json.usuario_id,
  email: i.json.email || '',
  email_usuario: i.json.email || '',
  source: 'schedule',
} }));
