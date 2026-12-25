// A very small n8n: runs a branch of workflow.json with fake HTTP answers, so the tests check what
// the workflow DOES (which calls go out, with what body), not only how its nodes are wired.
// It models only what these branches use: code, if, httpRequest, respondToWebhook, stopAndError.
import { readFileSync } from 'node:fs';

const PROD = new URL('../../workflows/PROD/', import.meta.url);
export const leer = (f) => readFileSync(new URL(f, PROD), 'utf8');
export const wf = JSON.parse(leer('workflow.json'));
export const nodo = (n) => wf.nodes.find((x) => x.name === n);
export const salidas = (n, i = 0) => (wf.connections[n]?.main?.[i] || []).map((d) => d.node);
export const codigo = (n) => {
  const c = nodo(n).parameters.jsCode;
  return c.startsWith('@@FILE:') ? leer(c.slice(7)) : c;
};

export function alcanzables(desde, bloqueados = []) {
  const vistos = new Set();
  const pila = [desde];
  while (pila.length) {
    for (const rama of wf.connections[pila.pop()]?.main || []) {
      for (const { node } of rama || []) {
        if (!vistos.has(node) && !bloqueados.includes(node)) { vistos.add(node); pila.push(node); }
      }
    }
  }
  return vistos;
}

/**
 * Run from `inicio` with `entrada`. `http(nombre, peticion)` answers `{status, body}` or
 * `{caido: true}` (timeout). `previos` are outputs of nodes outside the branch; `hasta` stops there.
 */
export function correr(inicio, entrada, { http = () => ({ status: 200, body: {} }), previos = {}, hasta = [] } = {}) {
  const hechos = new Map(Object.entries(previos));
  const r = { llamadas: [], paginas: [], stops: [], roto: null, visitados: [], salida: hechos };
  const $ = (n) => {
    if (!nodo(n)) throw new Error(`$('${n}'): no existe`);
    const items = hechos.get(n);
    const primero = () => {
      if (!items) throw new Error(`Referenced node is unexecuted: ${n}`);
      return { json: items[0] };
    };
    return { isExecuted: !!items, first: primero, all: () => (items || []).map((json) => ({ json })), get item() { return primero(); } };
  };
  const evaluar = (valor, json) => {
    if (typeof valor !== 'string' || !valor.startsWith('=')) return valor;
    const expr = (e) => new Function('$json', '$', `return (${e});`)(json, $);
    const unica = /^=\{\{((?:(?!\{\{)[\s\S])*)\}\}$/.exec(valor);
    return unica ? expr(unica[1]) : valor.slice(1).replace(/\{\{([\s\S]*?)\}\}/g, (_, e) => expr(e));
  };

  const cola = [[inicio, [entrada]]];
  let pasos = 0;
  while (cola.length && !r.roto) {
    const [nombre, items] = cola.shift();
    const n = nodo(nombre);
    if (!n) throw new Error(`no existe el nodo ${nombre}`);
    if (++pasos > 60) throw new Error('bucle');
    const tipo = n.type.split('.').pop();
    let ramas = [items];
    r.visitados.push(nombre);
    if (hasta.includes(nombre)) { hechos.set(nombre, items); continue; }
    try {
      if (tipo === 'code') {
        const $input = { first: () => ({ json: items[0] }), all: () => items.map((json) => ({ json })) };
        ramas = [new Function('$input', '$', 'console', codigo(nombre))($input, $, { log() {} }).map((i) => i.json)];
      } else if (tipo === 'if') {
        const [c] = n.parameters.conditions.conditions;
        const izq = evaluar(c.leftValue, items[0]);
        const cumple = { equals: izq === c.rightValue, notEquals: izq !== c.rightValue, notEmpty: !!izq }[c.operator.operation];
        if (cumple === undefined) throw new Error(`operador no modelado: ${c.operator.operation}`);
        ramas = cumple ? [items, []] : [[], items];
      } else if (tipo === 'httpRequest') {
        const p = n.parameters;
        const completa = p.options?.response?.response ?? {};
        const peticion = { method: p.method || 'GET', url: evaluar(p.url, items[0]) };
        const cuerpo = evaluar(p.jsonBody ?? p.body, items[0]);
        if (p.sendBody) peticion.body = JSON.parse(cuerpo);
        r.llamadas.push({ nodo: nombre, ...peticion });
        const res = http(nombre, peticion);
        if (res.caido || (res.status >= 400 && !completa.neverError)) {
          const error = { error: { message: res.caido ? 'timeout' : 'fallo', httpCode: res.caido ? undefined : String(res.status) } };
          if (n.onError === 'continueErrorOutput') ramas = [[], [error]];
          else if (n.onError === 'continueRegularOutput' || n.continueOnFail) ramas = [[error]];
          else throw new Error(`HTTP ${res.status ?? 'timeout'}`);
        } else if (completa.fullResponse) ramas = [[{ statusCode: res.status, body: res.body }]];
        else ramas = [Array.isArray(res.body) ? res.body : [res.body]];
      } else if (tipo === 'respondToWebhook') {
        r.paginas.push(evaluar(n.parameters.responseBody, items[0]));
      } else if (tipo === 'stopAndError') {
        r.stops.push(evaluar(n.parameters.errorMessage, items[0]));
      }
    } catch (error) {
      if (n.onError === 'continueErrorOutput') ramas = [[], [{ error: error.message }]];
      else { r.roto = `${nombre}: ${error.message}`; break; }
    }
    ramas.forEach((salida, i) => {
      if (!salida.length) return;
      if (i === 0 || !hechos.has(nombre)) hechos.set(nombre, salida);
      for (const d of salidas(nombre, i)) cola.push([d, salida]);
    });
  }
  return r;
}
