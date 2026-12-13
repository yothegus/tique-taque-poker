// Testa a mesa do servidor sem rede: imita o ambiente do Cloudflare (armazenamento, WebSockets, alarme e relógio).
import { Mesa } from '../src/mesa.js';
import { escolher } from '../src/motor.js';

let agora = 1_800_000_000_000; Date.now = () => agora;
let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA:', m); } };
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));

class WS {
  constructor(nome) { this.nome = nome; this.att = null; this.msgs = []; this.fechado = false; }
  serializeAttachment(a) { this.att = clone(a); } deserializeAttachment() { return clone(this.att); }
  send(s) { if (this.fechado) throw new Error('fechado'); if (s.length > 1 << 20) throw new Error('grande'); this.msgs.push(JSON.parse(s)); }
  close(code) { this.fechado = true; this.code = code; }
  get estado() { for (let i = this.msgs.length - 1; i >= 0; i--) if (this.msgs[i].t === 'estado') return this.msgs[i]; return null; }
}
function novaMesa() {
  const ctx = {
    storage: { m: new Map(), alarme: null, async get(k) { return clone(this.m.get(k)); }, async put(k, v) { this.m.set(k, clone(v)); },
      async setAlarm(t) { this.alarme = t; }, async deleteAlarm() { this.alarme = null; }, async deleteAll() { this.m.clear(); } },
    socks: [], acceptWebSocket(w) { this.socks.push(w); }, getWebSockets() { return this.socks.filter(w => !w.fechado); },
    pendente: null, blockConcurrencyWhile(fn) { this.pendente = fn(); return this.pendente; },
  };
  return { ctx, mesa: new Mesa(ctx, {}) };
}
// "hibernação": recria o objeto a partir do armazenamento, como o Cloudflare faz depois de a mesa dormir
async function acordar(T) { const m = new Mesa(T.ctx, {}); await T.ctx.pendente; T.mesa = m; }
// no Cloudflare, blockConcurrencyWhile segura as mensagens até a mesa carregar; aqui esperamos de propósito
async function pronta(T) { await T.ctx.pendente; return T; }
async function conectar(T, nome, id, extra = {}) { const w = new WS(nome); T.ctx.acceptWebSocket(w); w.serializeAttachment({ cod: 'abc123' }); await T.mesa.webSocketMessage(w, JSON.stringify({ t: 'entrar', d: { id, nome, ...extra } })); return w; }
const env = (T, w, t, d = {}) => T.mesa.webSocketMessage(w, JSON.stringify({ t, d }));
async function rodarAlarme(T) { const a = T.ctx.storage.alarme; if (a == null) return false; agora = Math.max(agora, a); T.ctx.storage.alarme = null; await T.mesa.alarm(); return true; }
const rng = () => Math.random();

// ----- 1. mesa de 4 em duplas, partida inteira, hibernação no meio -----
{
  const T = await pronta(novaMesa());
  const A = await conectar(T, 'Ana', 'ana-000000001', { cfg: { n: 4, duplas: true }, nivel: 'facil' });
  ok(A.estado && A.estado.voce === 'p1' && A.estado.host === true && A.estado.sala.cfg.duplas, 'anfitrião em p1');
  const B = await conectar(T, 'Beto', 'beto-00000001');
  const C = await conectar(T, 'Caio', 'caio-00000001');
  ok(B.estado.voce === 'p2' && C.estado.voce === 'p3', 'lugares em ordem: ' + B.estado.voce + C.estado.voce);
  await env(T, B, 'sentar', { seat: 'p4' });
  ok(B.estado.voce === 'p4', 'Beto trocou de lugar para p4');
  await env(T, B, 'comecar'); ok(B.estado.sala.fase === 'sala', 'só o anfitrião começa');
  await env(T, A, 'comecar');
  ok(A.estado.sala.fase === 'jogo' && A.estado.g && A.estado.g.jog.length === 4, 'partida começou');
  const cli = { p1: A, p4: B, p3: C };
  let passos = 0, hib = false;
  while (T.mesa.s.g.fase === 'jogo' && passos < 400) {
    const g = T.mesa.s.g, w = cli[g.vez];
    if (w) { await env(T, w, 'jogada', { mv: escolher(g, 'facil', rng) }); }
    else { const r = await rodarAlarme(T); ok(r, 'sem alarme para o computador'); if (!r) break; }
    passos++;
    if (passos === 10 && !hib) { await acordar(T); hib = true; }
  }
  ok(T.mesa.s.g.fase === 'fim', 'partida terminou (' + passos + ' passos)');
  const ultimos = [A, B, C].map(w => JSON.stringify(w.estado.g));
  ok(ultimos.every(x => x === ultimos[0]), 'todos receberam o mesmo estado final');
  ok(A.estado.seq > 10, 'seq cresce');
  // jogada fora da vez é recusada
  // revanche: as três pessoas pedem
  const id1 = T.mesa.s.g.id;
  await env(T, A, 'revanche'); await env(T, B, 'revanche'); ok(T.mesa.s.g.id === id1, 'falta o Caio');
  await env(T, C, 'revanche'); ok(T.mesa.s.g.id !== id1 && T.mesa.s.g.fase === 'jogo', 'revanche começou');
  console.log('1. duplas: ok, passos', passos, 'tamanho do estado', JSON.stringify(A.estado).length, 'bytes');
}

// ----- 2. queda, computador assume, volta; quem chega no meio; mesa cheia -----
{
  const T = await pronta(novaMesa());
  const A = await conectar(T, 'Ana', 'ana-000000002', { cfg: { n: 4, duplas: false } });
  const B = await conectar(T, 'Beto', 'beto-00000002');
  await env(T, A, 'comecar');
  // Beto cai
  B.close(1006); await T.mesa.webSocketClose(B, 1006);
  ok(T.mesa.s.seats.p2.on === false, 'Beto marcado como fora');
  ok(T.ctx.storage.alarme != null, 'alarme agendado');
  agora += 26000; await T.mesa.alarm();
  ok(T.mesa.s.seats.p2.t === 'b' && T.mesa.s.seats.p2.id === 'beto-00000002', 'computador guarda o lugar do Beto');
  ok(A.msgs.some(m => m.t === 'aviso' && /caiu/.test(m.txt)), 'aviso de queda');
  // Duda chega no meio: assume p3 (computador livre), não o lugar do Beto
  const D = await conectar(T, 'Duda', 'duda-00000002');
  ok(D.estado && D.estado.voce === 'p3', 'Duda assumiu um computador livre: ' + (D.estado && D.estado.voce));
  // Beto volta
  const B2 = await conectar(T, 'Beto', 'beto-00000002');
  ok(B2.estado.voce === 'p2' && T.mesa.s.seats.p2.t === 'p', 'Beto retomou o lugar');
  const E = await conectar(T, 'Eva', 'eva-000000002');
  const F = await conectar(T, 'Fabio', 'fabio-0000002');
  ok(E.estado && E.estado.voce === 'p4', 'Eva no último computador');
  ok(F.msgs.some(m => m.t === 'cheia') && F.fechado, 'mesa cheia recusa o sexto');
  // mesma pessoa em outra aba: a antiga sai
  const A2 = await conectar(T, 'Ana', 'ana-000000002');
  ok(A.fechado && A.msgs.some(m => m.t === 'substituida') && A2.estado.voce === 'p1', 'outra aba substitui a antiga');
  // jogada de quem não está na vez
  const g = T.mesa.s.g, fora = [A2, B2, D, E].find(w => w.estado.voce !== g.vez);
  const n0 = g.n; await env(T, fora, 'jogada', { mv: { t: 'place', slot: 0, cell: 0 } }); ok(T.mesa.s.g.n === n0, 'jogada fora da vez ignorada');
  console.log('2. quedas e entradas: ok');
}

// ----- 3. sala: anfitrião sai, outro assume; tirar; mudar o tipo de partida -----
{
  const T = await pronta(novaMesa());
  const A = await conectar(T, 'Ana', 'ana-000000003', { cfg: { n: 2 } });
  const B = await conectar(T, 'Beto', 'beto-00000003');
  const C = await conectar(T, 'Caio', 'caio-00000003');
  ok(C.msgs.some(m => m.t === 'cheia'), 'mesa de 2 cheia');
  await env(T, A, 'config', { cfg: { n: 4, duplas: true }, nivel: 'dificil' });
  ok(T.mesa.s.cfg.n === 4 && T.mesa.s.seats.p3.nv === 'dificil', 'virou mesa de 4 com computador difícil');
  await env(T, B, 'config', { cfg: { n: 2 } }); ok(T.mesa.s.cfg.n === 4, 'só o anfitrião muda o tipo');
  await env(T, A, 'sair'); ok(T.mesa.s.host === 'beto-00000003', 'Beto virou anfitrião');
  ok(B.estado.host === true, 'Beto recebeu o aviso de anfitrião');
  const D = await conectar(T, 'Duda', 'duda-00000003');
  await env(T, B, 'tirar', { seat: D.estado.voce }); ok(D.fechado && D.msgs.some(m => m.t === 'removido'), 'anfitrião tirou a Duda');
  // mesa vazia some depois de 2 horas
  B.close(1000); await T.mesa.webSocketClose(B, 1000);
  agora += 26000; await T.mesa.alarm();
  agora += 2 * 3600 * 1000; await rodarAlarme(T);
  ok(T.mesa.s === null && T.ctx.storage.m.size === 0, 'mesa vazia apagada');
  console.log('3. sala: ok');
}

// ----- 4. muitas partidas de 2 e de 4 só com computadores e uma pessoa -----
{
  let partidas = 0;
  for (const cfg of [{ n: 2 }, { n: 4, duplas: false }, { n: 4, duplas: true }]) for (let k = 0; k < 15; k++) {
    const T = await pronta(novaMesa()); const A = await conectar(T, 'Ana', 'ana-00000004' + k, { cfg, nivel: k % 2 ? 'dificil' : 'facil' });
    await env(T, A, 'comecar'); let p = 0;
    while (T.mesa.s.g.fase === 'jogo' && p < 300) { const g = T.mesa.s.g; if (g.vez === 'p1') await env(T, A, 'jogada', { mv: escolher(g, 'dificil', rng) }); else if (!(await rodarAlarme(T))) { ok(false, 'travou'); break; } p++; }
    ok(T.mesa.s.g.fase === 'fim', 'terminou ' + JSON.stringify(cfg)); partidas++;
  }
  console.log('4. partidas completas:', partidas);
}
console.log(falhas ? 'FALHAS: ' + falhas : 'TUDO OK');
process.exit(falhas ? 1 : 0);
