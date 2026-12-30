// Tras responder al navegador: si la decision no es "continue", no sale ningun item y la cadena se para.
return $input.all().filter((i) => i.json.decision === 'continue');
