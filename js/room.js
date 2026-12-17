// Pokój online: kto prowadzi, kto wraca, co zrobić, gdy prowadzący zniknie.

import { openChannel, roundKey, halve, sealRound, openRound, hide, unhide } from './net.js?v=17';
import * as G from './game.js?v=17';

const HB = 3000;
const key = (code) => `ks:pokoj3:${code}`;

export function savedRoom(code) {
  try { const x = JSON.parse(localStorage.getItem(key(code))); return x && Date.now() - x.t < 24 * 3600e3 ? x : null; } catch { return null; }
}
/** Kopie pokoi starsze niż doba kasujemy przy otwarciu gry (tak obiecuje polityka prywatności). */
export function purgeRooms() {
  try {
    // Zapisy z wersji 14 i starszych trzymały hasło otwartym tekstem. Zostawiamy z nich ludzi i punkty.
    Object.keys(localStorage).filter((k) => k.startsWith('ks:pokoj2:')).forEach((k) => {
      try { const x = JSON.parse(localStorage.getItem(k)), n = k.replace('pokoj2', 'pokoj3'); if (!localStorage.getItem(n)) localStorage.setItem(n, JSON.stringify({ t: x.t, S: G.rebuild(x.S) })); } catch { /* uszkodzony wpis */ }
      localStorage.removeItem(k);
    });
    Object.keys(localStorage).filter((k) => /^ks:pokoj3?:/.test(k)).forEach((k) => {
      let t = 0; try { t = JSON.parse(localStorage.getItem(k)).t || 0; } catch { /* uszkodzony wpis */ }
      if (Date.now() - t > 24 * 3600e3) localStorage.removeItem(k);
    });
  } catch { /* brak dostępu do pamięci */ }
}
/** S bez tajemnic, x to hasło i role zamknięte w sejfie urządzenia (tylko u prowadzącego). */
function saveRoom(code, S, x = null) {
  try {
    localStorage.setItem(key(code), JSON.stringify({ t: Date.now(), S, x }));
    const all = Object.keys(localStorage).filter((k) => k.startsWith('ks:pokoj3:'))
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
      code: this.code, me: this.me, vault: this.vault, brokers: this.brokers,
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

  /**
   * Kopia dla dwóch zastępców, żeby gra przeżyła zniknięcie prowadzącego. Hasło i role są zamknięte,
   * a każdy zastępca ma tylko połowę klucza. Druga oddaje swoją dopiero, gdy prowadzący naprawdę zniknął.
   */
  async backup() {
    if (!this.hosting) return;
    const S = this.S, deps = [...this.deps], open = structuredClone(G.openCopy(S)), rid = S.r?.id ?? null;
    const sec = G.secret(S) && S.sec ? structuredClone(S.sec) : null;
    let box = null, half = [];
    if (sec) {
      if (this.rk?.rid !== rid) this.rk = { rid, key: roundKey(), pairs: {} };
      half = this.rk.pairs[deps.join()] ||= halve(this.rk.key); // inna para zastępców, inny podział
      box = await sealRound(this.rk.key, sec);
    }
    for (const [i, id] of deps.entries()) {
      const p = S.ps.find((x) => x.id === id);
      if (p) this.ch.send('d', { t: 'kopia', to: id, box: await this.vault.lock(p.pub, { S: open, rid, box, half: half[i] }) });
    }
    const x = sec ? await hide({ rid, sec }) : null;
    this.hid = { rid, x };
    if (this.hosting && !this.closed) saveRoom(this.code, open, x);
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
        // Trwa runda, a my nie znamy ról: dajemy chwilę temu, kto ją prowadził i może ją odtworzyć w całości.
        if (old && G.secret(old.S) && !old.x && now - this.upSince < this.patience + 4500) return;
        if (old) { if (!this.reviving) this.revive(old); } else if (this.auto) this.hostFresh(this.auto); else { this.status = 'pusto'; this.onChange(); }
      }
    }
  }

  async revive(old) {
    // Kopia bez haseł (zwykły gracz) wystarcza, żeby odtworzyć pokój, ludzi i punkty.
    this.reviving = true;
    const x = old.x ? await unhide(old.x) : null;
    this.reviving = false;
    if (this.closed || this.hosting || this.status !== 'szukam') return;
    const S = G.withSecret({ ...old.S, used: old.S.used || [], ink: old.S.ink || [] }, x && x.rid === old.S.r?.id ? x.sec : null);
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
    const wait = this.byeAt ? [300, 5000][i] ?? 9500 : [9000, 14000][i] ?? 20000;
    if (quiet < wait + (i < 0 ? (parseInt(this.me.slice(0, 2), 16) * 15) : 0)) { this.askAt = 0; return; }
    if (this.taking) return;
    const f = this.full, rid = this.S.r?.id ?? null;
    if (i >= 0 && G.secret(this.S) && f?.rid === rid && f.box) {
      // Prosimy drugiego zastępcę o jego połowę klucza.
      const pal = this.S.ps.find((p) => p.id === this.deps[1 - i] && p.on);
      if (!this.askAt) this.askAt = now;
      if (this.other?.rid === rid) {
        const since = this.heard;
        this.taking = true;
        openRound(f.half, this.other.half, f.box).then((sec) => { this.taking = false; if (!this.hosting && !this.closed && this.heard === since) this.takeOver(sec); });
        return;
      }
      if (pal && now - this.askAt < 2600) {
        if (now - (this.askLast || 0) > 700) { this.askLast = now; this.ch.send('d', { t: 'prosze', to: pal.id, rid }); }
        return;
      }
    }
    this.takeOver(null);
  }

  /** Czy my też widzimy, że prowadzący zniknął. Bez tego nie oddajemy swojej połowy klucza. */
  hostGone() { return !!this.byeAt || Date.now() - Math.max(this.heard, this.upSince) > 6000; }

  takeOver(sec) {
    this.heard = Date.now(); this.byeAt = 0; this.askAt = 0; this.other = null;
    const pubS = structuredClone(this.S), f = this.full?.S;
    const ok = f && f.epoch >= pubS.epoch && f.r?.id === pubS.r?.id;
    // Widok publiczny bywa o ułamek sekundy świeższy niż kopia, więc z kopii bierzemy tylko to, czego w nim nie ma.
    const S = !ok ? { ...pubS, used: f?.used || [], ink: [...this.ink] } : pubS.rev > f.rev ? { ...f, ...pubS, ink: pubS.r ? [...this.ink] : [] } : f;
    const next = G.withSecret(S, ok ? sec : null);
    // Poprzedni prowadzący od razu jest „poza zasięgiem”, żeby nie trafił do zastępców. Gdy wróci, sam się zgłosi.
    const gone = next.ps.find((p) => p.id === next.host && p.id !== this.me);
    if (gone) { gone.on = false; gone.seen = Date.now() - G.OFFLINE_MS; }
    this.become(next, 1);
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
      if (m.t === 'st' || m.t === 'hb') {
        if (m.h !== m.f) return;
        if (better({ e: m.e, r: m.r, h: m.h }, { e: S.epoch, r: S.rev, h: this.me })) { this.demote(); if (m.t === 'hb') return; } else { this.push(); return; }
      } else if (m.t === 'kto') { if (m.e > S.epoch) return; this.push(); return; } else return this.hostRecv(m, now);
    }

    switch (m.t) {
      case 'st': {
        if (m.h !== m.f) return;
        const cur = S && { e: S.epoch, r: S.rev, h: S.host };
        if (cur && !better({ e: m.e, r: m.r, h: m.h }, cur) && !(cur.e === m.e && cur.r === m.r && cur.h === m.h)) return;
        this.heard = now; this.byeAt = 0; this.deps = m.dep; this.behind = false;
        this.takeState(m.s, now);
        return;
      }
      case 'hb':
        if (m.h !== m.f) return;
        if (!S || m.e < S.epoch || (m.e === S.epoch && m.h !== S.host)) { if (!S) this.heard = now; return; }
        this.heard = now; this.byeAt = 0; this.deps = m.dep;
        if (m.e > S.epoch || m.r > S.rev) this.behind = true;
        return;
      case 'kopia':
        if (m.to !== this.me || !S || m.f !== S.host) return;
        this.openBox(m.k, m.box).then((x) => { if (x && x.S.epoch >= (this.full?.S.epoch ?? 0)) { this.full = x; saveRoom(this.code, x.S); } });
        return;
      case 'prosze': { // drugi zastępca chce przejąć pokój
        const p = S?.ps.find((x) => x.id === m.f), f = this.full;
        if (m.to !== this.me || !p || !this.deps.includes(m.f) || f?.rid !== m.rid || !f.half || !this.hostGone()) return;
        this.vault.lock(m.k, { rid: f.rid, half: f.half }).then((box) => this.ch.send('d', { t: 'polowa', to: m.f, box }));
        return;
      }
      case 'polowa':
        if (m.to !== this.me || !this.deps.includes(m.f)) return;
        this.openBox(m.k, m.box).then((x) => { if (x) this.other = x; });
        return;
      case 'karta':
        if (m.to !== this.me || !S) return;
        if (m.f !== S.host) { this.behind = true; return; }
        this.openBox(m.k, m.box).then((x) => { if (x) { this.card = x.card; this.cardFor = x.rid; if (x.vote) this.vote = x.vote; this.onChange(); } });
        return;
      case 'nie':
        if (m.to !== this.me || (S && m.f !== S.host)) return;
        this.status = 'odmowa'; this.why = m.why; this.onChange(); return;
      case 'bye':
        if (S && m.f === S.host) this.byeAt = now;
        return;
      case 'ink': return this.gotLive(m);
      case 'inkt':
        if (S?.r?.id === m.rid && m.f === S.host) { this.ink[m.n] = m.s; this.live.delete(m.n); this.onEvent({ t: 'ink' }); }
        return;
      case 'emo': this.onEvent({ t: 'emo', p: m.f, v: m.v }); return;
    }
  }

  async openBox(pub, box) { try { return await this.vault.open(pub, box); } catch { return null; } }

  takeState(s, now) {
    const old = this.S;
    if (old?.r?.id !== s.r?.id) { this.ink = []; this.live.clear(); this.vote = null; if (this.cardFor !== s.r?.id) this.card = null; }
    this.S = s;
    this.off = s.now - now;
    const meP = s.ps.find((p) => p.id === this.me);
    if (!meP) { if (this.status === 'gra') this.status = 'szukam'; this.hello(); this.onChange(); return; }
    this.queue = this.queue.filter((x) => x.n > meP.ack);
    if (this.status !== 'gra') { this.status = 'gra'; this.upSince = now; }
    if (!this.deps.includes(this.me)) saveRoom(this.code, s);
    this.onChange();
    this.wants(now);
  }

  hostRecv(m, now) {
    const S = this.S;
    const p = S.ps.find((x) => x.id === m.f);
    if (m.t === 'join') {
      const was = p?.on, name = p?.name, pub = p?.pub, av = p?.av, safe = S.cfg.safe;
      const no = G.join(S, { ...m.p, id: m.f, pub: m.k }, now);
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
  bye() { if (this.byeMsg) { this.byeMsg(); this.byeMsg = null; } if (this.hosting) saveRoom(this.code, G.openCopy(this.S), this.hid?.rid === this.S.r?.id ? this.hid.x : null); }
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
