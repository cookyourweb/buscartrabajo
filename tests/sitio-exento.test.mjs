// La regla 16 (carta de presentación) es para candidaturas de empleo. El 22-nov
// el hook bloqueó un mensaje a un alumno en Tusclases porque no llevaba
// «El detalle está en mi CV». En los portales de clases no se escribe una carta:
// allí el hook no debe aplicar la regla 16 ni la 21.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urlDeLaPestana, esSitioDeClases } from '../scripts/lib/sitio-exento.mjs';

const TRANSCRIPCION = [
  'Tab Context:\\n- Available tabs:\\n  • tabId 111: "LinkedIn" ("https://www.linkedin.com/jobs/view/1")',
  'Tab Context:\\n- Available tabs:\\n  • tabId 222: "Nueva" ("chrome://newtab/")',
  'Tab Context:\\n- Executed on tabId: 222\\n- Available tabs:\\n  • tabId 222: "Alumno IA" ("https://www.tusclasesparticulares.com/alumnos/inteligencia-artificial/x-7273899")',
].join('\n');

test('devuelve la última URL conocida de la pestaña', () => {
  assert.equal(
    urlDeLaPestana(TRANSCRIPCION, 222),
    'https://www.tusclasesparticulares.com/alumnos/inteligencia-artificial/x-7273899',
  );
  assert.equal(urlDeLaPestana(TRANSCRIPCION, 111), 'https://www.linkedin.com/jobs/view/1');
});

test('entiende las comillas escapadas del JSONL de la transcripción', () => {
  const jsonl = JSON.stringify({
    content: 'Tab Context:\n  • tabId 333: "Superprof" ("https://www.superprof.es/dashboard")',
  });
  assert.equal(urlDeLaPestana(jsonl, 333), 'https://www.superprof.es/dashboard');
});

test('sin rastro de la pestaña devuelve null', () => {
  assert.equal(urlDeLaPestana(TRANSCRIPCION, 999), null);
  assert.equal(urlDeLaPestana('', 222), null);
  assert.equal(urlDeLaPestana(TRANSCRIPCION, undefined), null);
});

test('los portales de clases están exentos', () => {
  for (const url of [
    'https://www.tusclasesparticulares.com/alumnos/programacion/madrid/x-1',
    'https://tusclasesparticulares.com/area-profesores/messaging',
    'https://www.superprof.es/dashboard',
    'https://www.classgap.com/es/',
  ]) {
    assert.equal(esSitioDeClases(url), true, url);
  }
});

test('los portales de empleo y los dominios parecidos NO están exentos', () => {
  for (const url of [
    'https://www.linkedin.com/jobs/view/1',
    'https://accenture.wd3.myworkday.com/x',
    'https://boards.greenhouse.io/x',
    'https://tusclasesparticulares.com.evil.example/x',
    'https://superprof.es.example.com/',
    'chrome://newtab/',
    null,
    'no es una url',
  ]) {
    assert.equal(esSitioDeClases(url), false, String(url));
  }
});
