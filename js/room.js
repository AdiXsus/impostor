// Pokój online: kto prowadzi, kto wraca, co zrobić, gdy prowadzący zniknie.

import { openChannel } from './net.js?v=11';
import * as G from './game.js?v=11';

const HB = 3000;
const key = (code) => `ks:pokoj2:${code}`;

export function savedRoom(code) {
  try { const x = JSON.parse(localStorage.getItem(key(code))); return x && Date.now() - x.t < 24 * 3600e3 ? x : null; } catch { return null; }
}
/** Kopie pokoi starsze niż doba kasujemy przy otwarciu gry (tak obiecuje polityka prywatności). */
export function purgeRooms() {
  try {
    Object.keys(localStorage).filter((k) => /^ks:pokoj2?:/.test(k)).forEach((k) => {
      let t = 0; try { t = JSON.parse(localStorage.getItem(k)).t || 0; } catch { /* uszkodzony wpis */ }
      if (Date.now() - t > 24 * 3600e3) localStorage.removeItem(k);
    });
  } catch { /* brak dostępu do pamięci */ }
}
function saveRoom(code, S, pub = false) {
  try {
    localStorage.setItem(key(code), JSON.stringify({ t: Date.now(), S, pub }));
    const all = Object.keys(localStorage).filter((k) => k.startsWith('ks:pokoj2:'))
      .map((k) => [k, (() => { try { return JSON.parse(localStorage.getItem(k)).t || 0; } catch { return 0; } })()]).sort((a, b) => b[1] - a[1]);
    all.slice(6).forEach(([k]) => localStorage.removeItem(k));
  } catch { /* prywatne okno albo brak miejsca */ }
}

const better = (a, b) => a.e !== b.e ? a.e > b.e : a.r !== b.r ? a.r > b.r : a.h < b.h;

export class Room {
  /** status: laczenie | szukam | pusto | gra | odmowa */
  constructor({ code, me, vault, pub, name, av, brokers, auto, onChange, onEvent }) {
    // auto: ustawienia dla pokoju kanału na Discordzie. Gdy nikogo nie ma, otwieramy go bez pytania.
    Object.assign(this, { code, me, vault, pub, name, av, brokers, auto, onChange, onEvent });
    this.patience = auto ? 2500 + Math.random() * 2500 : 5000;
    this.status = 'laczenie';
    this.S = null; this.hosting = false;
    this.card = null; this.cardFor = null; this.vote = null;
    this.ink = []; this.live = new Map();
    this.queue = []; this.lastN = 0; this.off = 0;
    this.full = null; this.deps = [];
    this.heard = 0; this.upSince = 0; this.links = 0; this.byeAt = 0;
    this.lastTick = Date.now();
  }

  async open(create, cfg) {
    this.create = create ? cfg : null;
    this.ch = await openChannel({
      code: this.code, me: this.me, brokers: this.brokers,
      onMessage: (m) => this.recv(m),
      onStatus: (n, up) => {
        const was = this.links;
        this.links = n;
        if (!was && n) { this.upSince = Date.now(); this.firstUp(); }
        else if (up && !this.hosting) this.hello();
        if (!!was !== !!n) this.onChange();
      },
    });
    if (this.closed) return this.ch.close();
    this.timer = setInterval(() => this.beat(), 500);
    this.prepBye();
  }

  firstUp() {
    if (this.hosting) { this.careful = Date.now() + 2500; this.ch.send('d', { t: 'kto', e: this.S.epoch, r: this.S.rev }); return; }
    if (this.status === 'laczenie') {
      if (this.create) { this.hostFresh(this.create); return; }
      this.status = 'szukam'; this.onChange();
    }
    this.hello();
  }

  hello() {
    this.lastHello = Date.now();
    this.ch?.send('g', { t: 'join', p: { name: this.name, pub: this.pub, safe: !!this.auto, av: this.av } });
  }

  /* ---------------------------------------------------- prowadzenie */

  hostFresh(cfg) { this.become(G.newRoom(this.code, this.me, cfg, Date.now())); }

  become(S, bump = 0) {
    const now = Date.now();
    const left = S.r?.end ? Math.max(6000, S.r.end - (S.now || now)) : 0;
    S.cfg = G.cleanCfg(S.cfg); // pokój zapisany w starszej wersji gry może nie mieć nowych ustawień
    S.epoch += bump; S.rev++; S.host = this.me; S.now = now;
    if (S.r?.end) S.r.end = now + left;
    S.ps.forEach((p) => { if (p.on) p.seen = now; else p.seen = Math.min(p.seen, now); });
    this.S = S; this.hosting = true; this.status = 'gra'; this.off = 0; this.byeAt = 0; this.full = null;
    this.ink = S.ink || (S.ink = []);
    G.join(S, { id: this.me, name: this.name, pub: this.pub, safe: !!this.auto, av: this.av }, now);
    const q = this.queue; this.queue = [];
    q.forEach((x) => G.act(S, this.me, x.a, now));
    this.changed();
  }

  demote() { this.hosting = false; this.full = null; this.heard = Date.now(); this.hello(); }

  changed() {
    const S = this.S;
    S.rev++; S.now = Date.now();
    this.ink = S.ink;
    this.mine();
    if (!this.sendT) this.sendT = setTimeout(() => { this.sendT = 0; this.push(); }, 40);
    this.onChange();
  }

  push() {
    if (!this.hosting) return;
    const S = this.S;
    S.now = Date.now();
    this.deps = S.ps.filter((p) => p.on && p.id !== this.me).slice(0, 2).map((p) => p.id);
    this.ch.send('d', { t: 'st', e: S.epoch, r: S.rev, h: this.me, dep: this.deps, s: G.publicView(S) });
    this.deal();
    if (!this.fullT) this.fullT = setTimeout(() => { this.fullT = 0; this.backup(); }, 250);
  }

  /** Karty: każdemu osobno, zamknięte jego kluczem. */
  deal() {
    const S = this.S;
    if (!S.sec || this.dealt === S.r.id) return;
    this.dealt = S.r.id;
    S.r.order.forEach((id) => this.sendCard(id));
  }

  async sendCard(id) {
    const S = this.S, p = S.ps.find((x) => x.id === id);
    if (!S.sec || !p || id === this.me || !S.r.order.includes(id)) return;
    const rid = S.r.id;
    const box = await this.vault.lock(p.pub, { rid, card: G.cardFor(S.cfg, S.sec, id), vote: S.sec.votes[id] ?? null });
    this.ch.send('d', { t: 'karta', to: id, box });
  }

  /** Kopia całego stanu dla dwóch zastępców, żeby gra przeżyła zniknięcie prowadzącego. */
  async backup() {
    if (!this.hosting) return;
    const S = this.S;
    saveRoom(this.code, S);
    for (const id of this.deps) {
      const p = S.ps.find((x) => x.id === id);
      if (p) this.ch.send('d', { t: 'kopia', to: id, e: S.epoch, r: S.rev, box: await this.vault.lock(p.pub, S) });
    }
  }

  mine() {
    const S = this.S;
    if (!this.hosting) return;
    if (S.sec && S.r.order.includes(this.me)) { this.card = G.cardFor(S.cfg, S.sec, this.me); this.cardFor = S.r.id; this.vote = S.sec.votes[this.me] ?? null; }
    else if (!S.r) { this.card = null; this.cardFor = null; }
  }

  /* ---------------------------------------------------- puls */

  beat() {
    const now = Date.now();
    const gap = now - this.lastTick;
    this.lastTick = now;
    if (gap > 6000) { // telefon był uśpiony: najpierw słuchamy, czy ktoś nas nie zastąpił
      this.careful = now + 3000; this.upSince = this.heard = now; this.byeAt = 0;
      if (this.hosting) { this.S.ps.forEach((p) => { if (p.on) p.seen = now; }); this.ch.send('d', { t: 'kto', e: this.S.epoch, r: this.S.rev }); } else this.hello();
    }
    if (this.hosting) {
      if (now < this.careful || !this.links) return;
      const before = this.S.phase + (this.S.r?.idx ?? '');
      const ch = G.tick(this.S, now, (i) => this.liveStrokes(i));
      if (ch) { if (before.startsWith('rysowanie')) this.sendInk(before); this.changed(); }
      if (now - (this.lastHb || 0) > HB) { this.lastHb = now; this.ch.send('d', { t: 'hb', e: this.S.epoch, r: this.S.rev, h: this.me, dep: this.deps }); }
      return;
    }
    if (!this.links) return;
    if (this.status === 'gra') {
      if (now - (this.lastHb || 0) > 4000) { this.lastHb = now; this.ch.send('g', { t: 'puls' }); }
      if (this.queue.length && now - (this.lastQ || 0) > 1500) this.flush();
      this.wants(now);
      this.succession(now);
    } else if (this.status === 'szukam' || this.status === 'pusto') {
      if (now - (this.lastHello || 0) > 1500) this.hello();
      if (this.status === 'szukam' && now - this.upSince > this.patience && now - this.heard > this.patience) {
        const old = savedRoom(this.code);
        if (old) this.revive(old); else if (this.auto) this.hostFresh(this.auto); else { this.status = 'pusto'; this.onChange(); }
      }
    }
  }

  revive(old) {
    // Kopia bez haseł (zwykły gracz) wystarcza, żeby odtworzyć pokój, ludzi i punkty.
    const S = old.pub ? G.rebuild(old.S) : old.S;
    if (Date.now() - old.t > 30 * 60000 && S.phase !== 'lobby') { S.phase = 'lobby'; S.r = null; S.sec = null; S.ink = []; }
    S.ps.forEach((p) => { if (p.id !== this.me) { p.on = false; p.seen = old.t; } });
    this.become(S, 1);
  }

  /** Nikogo nie ma, a gracz chce otworzyć ten sam pokój od nowa. */
  reopen(cfg) { this.hostFresh(cfg); }

  succession(now) {
    const base = Math.max(this.heard, this.upSince);
    const i = this.deps.indexOf(this.me);
    const quiet = this.byeAt ? now - this.byeAt : now - base;
    const wait = this.byeAt ? [300, 3000][i] ?? 9000 : [9000, 13000][i] ?? 19000;
    if (quiet < wait + (i < 0 ? (parseInt(this.me.slice(0, 2), 16) * 15) : 0)) return;
    this.heard = now; this.byeAt = 0;
    const pubS = this.S;
    if (this.full && this.full.epoch >= pubS.epoch && this.full.r?.id === pubS.r?.id) {
      // Widok publiczny bywa o ułamek sekundy świeższy niż kopia, więc z kopii bierzemy tylko to, czego w nim nie ma.
      const S = pubS.rev > this.full.rev ? { ...this.full, ...structuredClone(pubS), ink: pubS.r ? [...this.ink] : [] } : this.full;
      if (S.sec && S.r && S.phase === 'glosowanie') S.r.voted = S.r.voted.filter((id) => S.sec.votes[id]);
      this.become(S, 1);
    }
    else this.become(G.rebuild(pubS), 1);
  }

  wants(now) {
    const S = this.S, r = S.r;
    if (now - (this.lastWant || 0) < 1200) return;
    const need = {};
    if (this.behind) need.st = 1;
    if (r && S.phase !== 'wynik' && r.order.includes(this.me) && this.cardFor !== r.id) need.card = 1;
    if (r && S.cfg.kind === 'rysunek') {
      const done = r.idx;
      const miss = []; for (let i = 0; i < done && miss.length < 8; i++) if (!this.ink[i]) miss.push(i);
      if (miss.length) need.ink = miss;
    }
    if (Object.keys(need).length) { this.lastWant = now; this.ch.send('g', { t: 'daj', ...need }); }
  }

  /* ---------------------------------------------------- odbiór */

  recv(m) {
    if (this.closed) return;
    const now = Date.now();
    const S = this.S;

    if (this.hosting) {
      if ((m.t === 'st' || m.t === 'hb') && m.h) {
        if (better({ e: m.e, r: m.r, h: m.h }, { e: S.epoch, r: S.rev, h: this.me })) { this.demote(); if (m.t === 'hb') return; } else { this.push(); return; }
      } else if (m.t === 'kto') { if (m.e > S.epoch) return; this.push(); return; } else return this.hostRecv(m, now);
    }

    switch (m.t) {
      case 'st': {
        const cur = S && { e: S.epoch, r: S.rev, h: S.host };
        if (cur && !better({ e: m.e, r: m.r, h: m.h }, cur) && !(cur.e === m.e && cur.r === m.r && cur.h === m.h)) return;
        this.heard = now; this.byeAt = 0; this.deps = m.dep; this.behind = false;
        this.takeState(m.s, now);
        return;
      }
      case 'hb':
        if (!S || m.e < S.epoch || (m.e === S.epoch && m.h !== S.host)) { if (!S) this.heard = now; return; }
        this.heard = now; this.byeAt = 0; this.deps = m.dep;
        if (m.e > S.epoch || m.r > S.rev) this.behind = true;
        return;
      case 'kopia':
        if (m.to !== this.me || !S) return;
        this.openBox(m.f, m.box).then((x) => { if (x && x.epoch >= (this.full?.epoch ?? 0)) { this.full = x; saveRoom(this.code, x); } });
        return;
      case 'karta':
        if (m.to !== this.me) return;
        this.openBox(m.f, m.box).then((x) => { if (x) { this.card = x.card; this.cardFor = x.rid; if (x.vote) this.vote = x.vote; this.onChange(); } });
        return;
      case 'nie':
        if (m.to !== this.me) return;
        this.status = 'odmowa'; this.why = m.why; this.onChange(); return;
      case 'bye':
        if (S && m.f === S.host) this.byeAt = now;
        return;
      case 'ink': return this.gotLive(m);
      case 'inkt':
        if (S?.r?.id === m.rid) { this.ink[m.n] = m.s; this.live.delete(m.n); this.onEvent({ t: 'ink' }); }
        return;
      case 'emo': this.onEvent({ t: 'emo', p: m.f, v: m.v }); return;
    }
  }

  async openBox(from, box) {
    const p = this.S?.ps.find((x) => x.id === from);
    if (!p) { this.behind = true; return null; }
    try { return await this.vault.open(p.pub, box); } catch { return null; }
  }

  takeState(s, now) {
    const old = this.S;
    if (old?.r?.id !== s.r?.id) { this.ink = []; this.live.clear(); this.vote = null; if (this.cardFor !== s.r?.id) this.card = null; }
    this.S = s;
    this.off = s.now - now;
    const meP = s.ps.find((p) => p.id === this.me);
    if (!meP) { if (this.status === 'gra') this.status = 'szukam'; this.hello(); this.onChange(); return; }
    this.queue = this.queue.filter((x) => x.n > meP.ack);
    if (this.status !== 'gra') { this.status = 'gra'; this.upSince = now; }
    if (!this.deps.includes(this.me)) saveRoom(this.code, s, true);
    this.onChange();
    this.wants(now);
  }

  hostRecv(m, now) {
    const S = this.S;
    const p = S.ps.find((x) => x.id === m.f);
    if (m.t === 'join') {
      const was = p?.on, name = p?.name, pub = p?.pub, av = p?.av, safe = S.cfg.safe;
      const no = G.join(S, { id: m.f, ...m.p }, now);
      if (no) { this.ch.send('d', { t: 'nie', to: m.f, why: no }); return; }
      const q = S.ps.find((x) => x.id === m.f);
      if (!was || name !== q.name || pub !== q.pub || av !== q.av || safe !== S.cfg.safe) this.changed(); else this.push();
      this.sendCard(m.f);
      return;
    }
    if (!p) { if (m.t === 'puls' || m.t === 'act') this.push(); return; }
    if (m.t === 'bye') { p.seen = now - G.OFFLINE_MS; if (p.on) { p.on = false; this.changed(); } return; }
    p.seen = now;
    let ch = false;
    if (!p.on) { p.on = true; ch = true; }
    if (m.t === 'act') {
      const before = S.phase + (S.r?.idx ?? '');
      for (const x of m.q) if (x.n > p.ack) { p.ack = x.n; G.act(S, m.f, x.a, now); }
      ch = true;
      if (before.startsWith('rysowanie')) this.sendInk(before);
    } else if (m.t === 'daj') {
      if (m.st) this.push();
      if (m.card) this.sendCard(m.f);
      m.ink?.forEach((n) => S.ink[n] && this.ch.send('d', { t: 'inkt', rid: S.r?.id, n, s: S.ink[n] }));
    } else if (m.t === 'ink') this.gotLive(m);
    else if (m.t === 'emo') this.onEvent({ t: 'emo', p: m.f, v: m.v });
    if (ch) this.changed();
  }

  /* ---------------------------------------------------- ruchy gracza */

  act(a) {
    const now = Date.now();
    if (this.hosting) {
      const before = this.S.phase + (this.S.r?.idx ?? '');
      if (G.act(this.S, this.me, a, now)) { if (before.startsWith('rysowanie')) this.sendInk(before); this.changed(); }
      return;
    }
    if (a.t === 'glos') this.vote = a.v;
    const ack = this.S?.ps.find((p) => p.id === this.me)?.ack || 0;
    this.lastN = Math.max(now, this.lastN + 1, ack + 1);
    this.queue.push({ n: this.lastN, a });
    this.flush();
    this.onChange();
  }

  flush() { this.lastQ = Date.now(); this.ch.send('g', { t: 'act', q: this.queue.slice(0, 20) }); }
  waiting(t) { return this.queue.some((x) => x.a.t === t); }

  emo(v) { this.ch.send('d', { t: 'emo', v }); this.onEvent({ t: 'emo', p: this.me, v }); }

  /* ---------------------------------------------------- rysowanie na żywo */

  gotLive(m) {
    const r = this.S?.r;
    if (!r || this.S.phase !== 'rysowanie' || m.n !== r.idx || G.turnOf(r) !== m.f) return;
    const l = this.live.get(m.n) || [];
    l.length = Math.min(l.length, m.u);
    l[m.k] = m.p;
    this.live.set(m.n, l);
    this.onEvent({ t: 'ink' });
  }
  liveStrokes(i) { return [...(this.live.get(i) || [])].filter(Boolean); }
  drawLive(n, strokes) {
    this.live.set(n, strokes);
    const k = strokes.length - 1;
    this.ch.send('d', { t: 'ink', n, k: Math.max(k, 0), u: strokes.length, p: strokes[k] || [] });
  }
  sendInk(before) {
    const n = parseInt(before.slice(9), 10);
    const S = this.S;
    if (!S.r || S.ink[n] === undefined) return;
    this.live.delete(n);
    this.ch.send('d', { t: 'inkt', rid: S.r.id, n, s: S.ink[n] });
  }

  /* ---------------------------------------------------- wyjście */

  async prepBye() { this.byeMsg = await this.ch.prepare('gd', { t: 'bye' }); }
  bye() { if (this.byeMsg) { this.byeMsg(); this.byeMsg = null; } if (this.hosting) saveRoom(this.code, this.S); }
  back() { if (!this.closed && this.ch) { this.ch.wake(); this.prepBye(); if (!this.hosting) this.hello(); } }

  leave() {
    if (this.closed) return;
    if (this.hosting) {
      G.act(this.S, this.me, { t: 'wychodze' }, Date.now());
      if (this.S.ps.length) { this.S.rev++; this.push(); clearTimeout(this.fullT); this.backup().then(() => this.ch.send('d', { t: 'bye' })).then(() => this.shut()); } else this.shut();
      try { localStorage.removeItem(key(this.code)); } catch { /* nic */ }
    } else { if (this.status === 'gra') this.act({ t: 'wychodze' }); try { localStorage.removeItem(key(this.code)); } catch { /* nic */ } this.shut(); }
    this.closed = true;
  }
  shut() { clearInterval(this.timer); clearTimeout(this.sendT); clearTimeout(this.fullT); this.ch?.close(); this.closed = true; }
}
