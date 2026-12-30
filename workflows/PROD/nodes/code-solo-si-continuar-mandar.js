// Mandar Empresa, after answering the browser: only an offer that cv-server LOCKED goes on
// ("continue" with the attempt of the lock). Anything else emits no item: nothing is sent.
return $input.all().filter((i) => i.json.decision === 'continue' && i.json.intento);
