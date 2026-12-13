// Uma mesa online: guarda a partida, confere cada jogada, joga pelos lugares do computador e manda o estado a todos.
// Usa a API de WebSocket com hibernação: enquanto ninguém joga, a mesa dorme e não gasta processamento.
import { R, S, IDS, novoJogo, aplicar, escolher } from './motor.js';

const TOLERANCIA = 25000;            // quem cai tem 25 s para voltar antes de o computador assumir o lugar
const LIMPEZA = 2 * 60 * 60 * 1000;  // mesa vazia some depois de 2 horas
const MAX_CONEXOES = 12;

const rnd = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
const idOk = s => typeof s === 'string' && /^[a-z0-9-]{8,40}$/.test(s);
const limpaNome = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Jogador';
const limpaTexto = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 200);
const cfgOk = c => c && (c.n === 2 || c.n === 4) ? { n: c.n, duplas: c.n === 4 && c.duplas === true } : null;
const nivelOk = v => v === 'dificil' ? 'dificil' : 'facil';

// quanto tempo as telas levam para mostrar o sorteio e cada jogada; o computador espera isso antes de jogar
function atrasoInicio(g) {
  const giro = g.jog.length === 4 ? 2800 : 2500, rodadas = g.sorteio.length;
  return 400 + rodadas * (giro + 450) + (rodadas - 1) * 1100 + 1900 + 700 + 900;
}
function atrasoJogada(ant, novo) {
  const u = novo.ult; let t = 1800;
  if (u && u.t === 'roubo') t += 700;
  if (u && u.t === 'coringa') { const c = novo.grades[u.p][u.cel]; t += 2100 + (12 - Math.max(0, R.indexOf(c.r))) * 105 + Math.max(0, S.indexOf(c.s)) * 280; }
  for (const p of novo.jog) t += novo.ics[p].filter(k => !ant.ics[p].includes(k)).length * 1500;
  return t;
}

export class Mesa {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.s = null;
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get('s')) || null; });
  }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Esperado WebSocket', { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_CONEXOES) return new Response('Mesa lotada', { status: 429 });
    const cod = new URL(req.url).pathname.split('/').pop();
    const par = new WebSocketPair(), [cliente, servidor] = Object.values(par);
    this.ctx.acceptWebSocket(servidor);
    servidor.serializeAttachment({ cod });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  // ---------- mensagens ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 8000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const d = m.d && typeof m.d === 'object' ? m.d : {}, a = ws.deserializeAttachment() || {};
    if (m.t === 'entrar') return this.entrar(ws, a, d);
    const s = this.s; if (!s || !a.id) return;
    const lug = a.seat, me = s.seats[lug];
    if (!me || me.t !== 'p' || me.id !== a.id) return;
    const souHost = s.host === a.id, agora = Date.now();
    switch (m.t) {
      case 'sync': this.enviar(ws, this.visao(a)); return;
      case 'config': {
        if (!souHost || s.fase !== 'sala') return;
        const c = cfgOk(d.cfg); if (!c) return; s.nivel = nivelOk(d.nivel);
        const pessoas = IDS.filter(p => s.seats[p] && s.seats[p].t === 'p').map(p => s.seats[p]);
        if (pessoas.length > c.n) { this.enviar(ws, { t: 'aviso', txt: 'Há mais pessoas na mesa do que lugares nesse modo.', toast: true }); return; }
        const novos = {}; IDS.slice(0, c.n).forEach((p, i) => { novos[p] = pessoas[i] || { t: 'b', nv: s.nivel }; });
        s.cfg = c; s.seats = novos; this.reatarLugares(); break;
      }
      case 'sentar': {
        if (s.fase !== 'sala') return; const alvo = s.seats[d.seat];
        if (!alvo || alvo.t !== 'b' || alvo.id) return;
        s.seats[d.seat] = me; s.seats[lug] = { t: 'b', nv: s.nivel }; this.reatarLugares(); break;
      }
      case 'tirar': {
        if (!souHost || s.fase !== 'sala') return; const alvo = s.seats[d.seat];
        if (!alvo || alvo.t !== 'p' || alvo.id === a.id) return;
        s.seats[d.seat] = { t: 'b', nv: s.nivel };
        for (const w of this.ctx.getWebSockets()) { const b = w.deserializeAttachment() || {}; if (b.id === alvo.id) { w.serializeAttachment({ cod: b.cod }); this.enviar(w, { t: 'removido' }); try { w.close(4002, 'removido'); } catch {} } }
        this.aviso(`${alvo.nome} saiu da mesa.`); break;
      }
      case 'comecar': if (!souHost || s.fase !== 'sala') return; this.iniciar(); break;
      case 'jogada': {
        const g = s.g; if (s.fase !== 'jogo' || !g || g.fase !== 'jogo' || g.vez !== lug) return;
        let novo; try { novo = aplicar(g, d.mv, rnd); } catch { this.enviar(ws, this.visao(a)); return; }
        s.botEm = agora + atrasoJogada(g, novo); s.g = novo; break;
      }
      case 'chat': {
        const txt = limpaTexto(d.t); if (!txt || agora - (a.chatT || 0) < 500) return;
        ws.serializeAttachment({ ...a, chatT: agora }); this.todos({ t: 'chat', de: lug, txt }); return;
      }
      case 'atencao': {
        if (agora - (a.atenT || 0) < 10000) return;
        ws.serializeAttachment({ ...a, atenT: agora }); this.todos({ t: 'atencao', de: lug }); return;
      }
      case 'revanche': {
        if (s.fase !== 'jogo' || !s.g || s.g.fase !== 'fim') return;
        s.rev[lug] = true; this.aviso(`${me.nome} quer a revanche.`);
        break;
      }
      case 'sair': {
        s.seats[lug] = { t: 'b', nv: s.fase === 'jogo' ? 'facil' : s.nivel };
        ws.serializeAttachment({ cod: a.cod }); try { ws.close(1000, 'saiu'); } catch {}
        this.aviso(s.fase === 'jogo' && s.g && s.g.fase === 'jogo' ? `${me.nome} saiu da mesa. O computador assume o lugar.` : `${me.nome} saiu da mesa.`, true);
        if (souHost) this.passarHost();
        break;
      }
      default: return;
    }
    this.talvezRevanche(); await this.publicar(); await this.agendar();
  }

  async entrar(ws, a, d) {
    if (!idOk(d.id)) { this.enviar(ws, { t: 'aviso', txt: 'Identificação inválida.' }); return; }
    const nome = limpaNome(d.nome), agora = Date.now();
    if (!this.s || !this.s.seats) {
      const cfg = cfgOk(d.cfg) || { n: 2, duplas: false }, nv = nivelOk(d.nivel);
      this.s = { cod: a.cod, fase: 'sala', cfg, nivel: nv, host: d.id, seats: {}, g: null, rev: {}, seq: 0, botEm: 0, vaziaEm: 0 };
      for (const p of IDS.slice(0, cfg.n)) this.s.seats[p] = p === 'p1' ? { t: 'p', id: d.id, nome, on: true } : { t: 'b', nv };
    }
    const s = this.s, ST = s.seats;
    let k = Object.keys(ST).find(p => ST[p].id === d.id);
    if (k) {
      const ant = ST[k]; ST[k] = { t: 'p', id: d.id, nome, on: true };
      if (ant.t === 'b') this.aviso(`${nome} voltou e retomou o lugar.`, true);
    } else {
      // um lugar do computador que não está guardado para ninguém (na sala ou no meio da partida)
      k = IDS.find(p => ST[p] && ST[p].t === 'b' && !ST[p].id);
      if (!k) { this.enviar(ws, { t: 'cheia' }); try { ws.close(4000, 'cheia'); } catch {} return; }
      ST[k] = { t: 'p', id: d.id, nome, on: true };
      this.aviso(s.fase === 'jogo' && s.g && s.g.fase === 'jogo' ? `${nome} entrou e assumiu o lugar de um computador.` : `${nome} entrou na mesa.`, true);
    }
    // a mesma pessoa aberta em outra aba: a aba antiga deixa a mesa
    for (const w of this.ctx.getWebSockets()) {
      if (w === ws) continue; const b = w.deserializeAttachment() || {};
      if (b.id === d.id) { w.serializeAttachment({ cod: b.cod }); this.enviar(w, { t: 'substituida' }); try { w.close(4001, 'outra aba'); } catch {} }
    }
    ws.serializeAttachment({ cod: a.cod, id: d.id, seat: k });
    s.vaziaEm = 0;
    if (!this.hostPresente()) s.host = d.id;
    this.reatarLugares();
    await this.publicar(); await this.agendar();
  }

  async webSocketClose(ws, code) { await this.saiuConexao(ws); try { ws.close(code === 1005 ? 1000 : code, 'fim'); } catch {} }
  async webSocketError(ws) { await this.saiuConexao(ws); }
  async saiuConexao(ws) {
    const a = ws.deserializeAttachment() || {}, s = this.s;
    ws.serializeAttachment({ cod: a.cod });
    if (!s || !a.id) return;
    const x = s.seats[a.seat];
    const outra = this.ctx.getWebSockets().some(w => w !== ws && (w.deserializeAttachment() || {}).id === a.id);
    if (x && x.t === 'p' && x.id === a.id && !outra) { x.on = false; x.ate = Date.now() + TOLERANCIA; }
    if (!this.conectados().length) s.vaziaEm = Date.now();
    await this.publicar(); await this.agendar();
  }

  // ---------- tempo: computador, quem caiu, limpeza ----------
  async alarm() {
    const s = this.s; if (!s) return;
    const agora = Date.now();
    if (s.vaziaEm && !this.conectados().length && agora - s.vaziaEm >= LIMPEZA) { await this.ctx.storage.deleteAll(); this.s = null; return; }
    let mudou = false;
    for (const p of Object.keys(s.seats)) {
      const x = s.seats[p];
      if (x.t === 'p' && !x.on && x.ate && x.ate <= agora) {
        const emJogo = s.fase === 'jogo' && s.g && s.g.fase === 'jogo';
        s.seats[p] = emJogo ? { t: 'b', nv: 'facil', id: x.id, nome: x.nome } : { t: 'b', nv: s.nivel };
        this.aviso(emJogo ? `${x.nome} caiu. O computador joga no lugar até a volta.` : `${x.nome} saiu da mesa.`, true);
        if (s.host === x.id) this.passarHost();
        mudou = true;
      }
    }
    const g = s.g;
    if (s.fase === 'jogo' && g && g.fase === 'jogo' && s.seats[g.vez].t === 'b' && agora >= (s.botEm || 0) && this.pessoaOnline()) {
      const mv = escolher(g, s.seats[g.vez].nv, rnd);
      if (mv) { const novo = aplicar(g, mv, rnd); s.botEm = agora + atrasoJogada(g, novo); s.g = novo; mudou = true; }
    }
    if (this.talvezRevanche()) mudou = true;
    if (mudou) await this.publicar();
    await this.agendar();
  }
  async agendar() {
    const s = this.s; if (!s) return;
    const agora = Date.now(); let t = Infinity;
    for (const x of Object.values(s.seats)) if (x.t === 'p' && !x.on && x.ate) t = Math.min(t, x.ate);
    const g = s.g;
    if (s.fase === 'jogo' && g && g.fase === 'jogo' && s.seats[g.vez].t === 'b' && this.pessoaOnline()) t = Math.min(t, Math.max(s.botEm || 0, agora + 200));
    if (s.vaziaEm && !this.conectados().length) t = Math.min(t, s.vaziaEm + LIMPEZA);
    if (t < Infinity) await this.ctx.storage.setAlarm(t); else await this.ctx.storage.deleteAlarm();
  }

  // ---------- apoio ----------
  // fim de partida: quando todas as pessoas pediram revanche, começa outra na mesma mesa
  talvezRevanche() {
    const s = this.s, g = s && s.g;
    if (!s || s.fase !== 'jogo' || !g || g.fase !== 'fim' || !this.pessoaOnline()) return false;
    if (!Object.keys(s.seats).every(p => s.seats[p].t !== 'p' || s.rev[p])) return false;
    this.aviso('Revanche! Nova partida na mesma mesa.'); this.iniciar(); return true;
  }
  iniciar() { const s = this.s; s.g = novoJogo(rnd, s.cfg); s.fase = 'jogo'; s.rev = {}; s.botEm = Date.now() + atrasoInicio(s.g); }
  conectados() { return this.ctx.getWebSockets().filter(w => (w.deserializeAttachment() || {}).id); }
  pessoaOnline() { return Object.values(this.s.seats).some(x => x.t === 'p' && x.on); }
  hostPresente() { const s = this.s; return Object.values(s.seats).some(x => x.t === 'p' && x.id === s.host && x.on); }
  passarHost() { const s = this.s, prox = IDS.map(p => s.seats[p]).find(x => x && x.t === 'p' && x.on && x.id !== s.host) || IDS.map(p => s.seats[p]).find(x => x && x.t === 'p'); if (prox) s.host = prox.id; }
  // depois de mudar lugares, cada conexão precisa saber em que lugar está
  reatarLugares() {
    const ST = this.s.seats;
    for (const w of this.ctx.getWebSockets()) {
      const b = w.deserializeAttachment() || {}; if (!b.id) continue;
      const k = Object.keys(ST).find(p => ST[p].t === 'p' && ST[p].id === b.id);
      if (k) { if (k !== b.seat) w.serializeAttachment({ ...b, seat: k }); }
    }
  }
  visao(a) {
    const s = this.s, seats = {};
    for (const p of Object.keys(s.seats)) {
      const x = s.seats[p];
      seats[p] = x.t === 'p' ? { t: 'p', nome: x.nome, on: !!x.on } : x.id ? { t: 'b', nv: x.nv, nome: x.nome, guardado: true } : { t: 'b', nv: x.nv };
    }
    return { t: 'estado', seq: s.seq, voce: a.seat, host: s.host === a.id, sala: { cod: s.cod, fase: s.fase, cfg: s.cfg, nivel: s.nivel, seats }, g: s.g, rev: s.rev };
  }
  async publicar() { if (!this.s) return; this.s.seq++; await this.salvar(); this.transmitir(); }
  transmitir() { const s = this.s; if (!s) return; for (const w of this.ctx.getWebSockets()) { const a = w.deserializeAttachment() || {}; if (a.id && a.seat) this.enviar(w, this.visao(a)); } }
  todos(msg) { for (const w of this.conectados()) this.enviar(w, msg); }
  aviso(txt, toast) { this.todos({ t: 'aviso', txt, toast: !!toast }); }
  enviar(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch {} }
  salvar() { return this.s ? this.ctx.storage.put('s', this.s) : Promise.resolve(); }
}
