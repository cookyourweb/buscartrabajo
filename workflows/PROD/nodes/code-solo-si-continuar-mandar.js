// Mandar Empresa, tras responder al navegador: solo si la decision es "continue" se envia y se marca;
// con cualquier otra, no sale ningun item y la cadena se para (nada de enviar ni de marcar).
return $input.all().filter((i) => i.json.decision === 'continue');
