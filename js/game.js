// Silnik gry: czyste zasady, bez sieci i bez ekranu.
// Stan trzyma prowadzący (przeglądarka jednego z graczy) i tylko on go zmienia.

import { CATS, CUSTOM, catOf, parseCustom } from './words.js?v=20';

export const MIN = 3;
export const MAX = 20;
export const MAX_LAPS = 10;
export const OFFLINE_MS = 12000;

/** Zasady katalogu aplikacji Discorda nie pozwalają na treści 18+. */
export const ADULT = 'spicy';

export const DEFAULT_CFG = {
  lang: 'pl',            // język haseł: pl | en
  safe: false,           // pokój z graczami z Discorda: bez kategorii 18+. Raz włączone, zostaje.
  style: 'zdalnie',      // blisko | zdalnie
  kind: 'slowa',         // slowa | rysunek
  cats: CATS.filter((c) => c.id !== 'spicy').map((c) => c.id),
  custom: '',
  imps: 0,               // 0 = dobierz do liczby graczy
  chaos: false,          // specjalne przypadki: impostorów może być od zera do wszystkich
  rare: false,           // true = tylko w co którejś rundzie
  see: { cat: true, assoc: 0, first: false, len: false, mates: false, other: false },
  turn: 30,
  disc: 90,              // czas na rozmowę i głosowanie, 0 = bez limitu
  oneLine: false,
  last: true,            // złapany impostor może jeszcze zgadnąć hasło
};

const CHOICES = {
  lang: ['pl', 'en'],
  style: ['blisko', 'zdalnie'], kind: ['slowa', 'rysunek'], imps: [0, 1, 2, 3, 4, 5],
  turn: [15, 30, 45, 60, 90], disc: [0, 30, 60, 90, 120, 180, 300],
};

export function cleanCfg(patch, base = DEFAULT_CFG) {
  const c = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (CHOICES[k]) { if (CHOICES[k].includes(v)) c[k] = v; }
    else if (k === 'cats' && Array.isArray(v)) c.cats = [...CATS.map((x) => x.id), CUSTOM.id].filter((id) => v.includes(id));
    else if (k === 'custom' && typeof v === 'string') c.custom = v.slice(0, 8000);
    else if (k === 'see' && v && typeof v === 'object') {
      c.see = { ...c.see };
      for (const [x, y] of Object.entries(v)) if (x === 'assoc') { if ([0, 1, 2].includes(y)) c.see.assoc = y; } else if (x in DEFAULT_CFG.see) c.see[x] = !!y;
    } else if (['chaos', 'rare', 'oneLine', 'last'].includes(k)) c[k] = !!v;
  }
  if (patch?.safe) c.safe = true;
  if (c.safe) c.cats = c.cats.filter((id) => id !== ADULT);
  return c;
}

/* ------------------------------------------------------------ losowanie */

export const rnd = (n) => {
  const a = new Uint32Array(1);
  const lim = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
};
export const pick = (a) => a[rnd(a.length)];
export const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const ABC = 'ABCDEFGHJKLMNPRSTUWXYZ';
export const newCode = () => Array.from({ length: 5 }, () => ABC[rnd(ABC.length)]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);

export const autoImps = (n) => (n >= 12 ? 3 : n >= 7 ? 2 : 1);
export const maxImps = (n) => Math.max(1, Math.floor((n - 1) / 2));
export const impsFor = (cfg, n) => Math.min(cfg.imps || autoImps(n), maxImps(n));

export function wordPool(cfg) {
  const pool = [];
  for (const id of cfg.cats) {
    if (id === CUSTOM.id) parseCustom(cfg.custom).forEach((x) => pool.push({ ...x, cat: id }));
    else catOf(id, cfg.lang)?.words.forEach((x) => pool.push({ ...x, cat: id }));
  }
  return pool;
}

/** Losuje hasło i role. used to lista haseł, które już były (modyfikowana w miejscu). */
export function deal(cfg, ids, used) {
  const pool = wordPool(cfg);
  if (!pool.length) return null;
  let free = pool.filter((x) => !used.includes(x.w));
  if (!free.length) {
    const inPool = new Set(pool.map((x) => x.w));
    for (let i = used.length - 1; i >= 0; i--) if (inPool.has(used[i])) used.splice(i, 1);
    free = pool;
  }
  // Najpierw kategoria, potem hasło: duże kategorie nie wypychają małych.
  const cat = pick([...new Set(free.map((x) => x.cat))]);
  const word = pick(free.filter((x) => x.cat === cat));
  used.push(word.w);

  let k = impsFor(cfg, ids.length);
  if (cfg.chaos && (!cfg.rare || !rnd(3))) k = rnd(ids.length + 1);
  const imps = shuffle(ids).slice(0, k);
  let order = shuffle(ids);
  // Impostor na pierwszym miejscu ma najgorzej, więc czasem losujemy jeszcze raz.
  if (imps.includes(order[0]) && rnd(2)) order = shuffle(ids);
  // „Inne hasło”: impostor dostaje podobne słowo i sam nie wie, że ściemnia.
  let fake = null;
  if (cfg.see.other && k) {
    const near = pool.filter((x) => x.w !== word.w && x.cat === cat);
    const from = near.length ? near : pool.filter((x) => x.w !== word.w);
    if (from.length) {
      const one = pick(from).w;
      fake = Object.fromEntries(imps.map((id) => [id, k === ids.length ? pick(from).w : one]));
    }
  }
  return { word: word.w, cat: word.cat, hints: word.h, imps, order, fake };
}

const shape = (w) => { const n = w.split(/[\s-]+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, '').length).filter(Boolean); return n; };

export function cardFor(cfg, d, id) {
  if (!d.imps.includes(id)) return { imp: false, word: d.word, cat: d.cat, lang: cfg.lang };
  if (d.fake?.[id] != null) return { imp: false, word: d.fake[id], cat: d.cat, lang: cfg.lang };
  const s = cfg.see;
  return {
    imp: true, lang: cfg.lang,
    cat: s.cat ? d.cat : null,
    hints: d.hints.slice(0, s.assoc),
    first: s.first ? [...d.word][0].toUpperCase() : null,
    len: s.len ? shape(d.word) : null,
    mates: s.mates ? d.imps.filter((x) => x !== id) : null,
  };
}

/* ------------------------------------------------------------ porównywanie haseł */

export const norm = (s) => String(s || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[^a-z0-9]/g, '');

function dist(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
export function sameWord(guess, word) {
  const a = norm(guess), b = norm(word);
  if (!a) return false;
  return a === b || dist(a, b) <= (b.length >= 10 ? 2 : b.length >= 6 ? 1 : 0);
}
/** Czy podpowiedź zdradza hasło wprost (cywil nie może go napisać). */
export function leaks(hint, word) {
  const a = norm(hint), b = norm(word);
  return a.length > 2 && (a.includes(b) || b === a || (b.length >= 6 && a.startsWith(b.slice(0, -1))));
}

/* ------------------------------------------------------------ stan pokoju */

export function newRoom(code, hostId, cfg, now) {
  return {
    code, epoch: 1, rev: 1, host: hostId, owner: hostId, boss: hostId, now,
    cfg: cleanCfg(cfg), ps: [], ban: [], phase: 'lobby', r: null, sec: null, nr: 0, chat: [], cn: 0, used: [], ink: [],
  };
}

const P = (S, id) => S.ps.find((p) => p.id === id);
const inRound = (S) => S.r.order.filter((id) => P(S, id) && !S.r.gone.includes(id));
const active = (S) => inRound(S).filter((id) => P(S, id).on);
export const turnOf = (r) => r.order[r.idx % r.order.length];
const say = (S, o) => { S.chat.push({ n: ++S.cn, ...o }); if (S.chat.length > 60) S.chat.splice(0, S.chat.length - 60); };
const cleanText = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Awatar z Discorda: „id/skrót”. Wszystko inne odrzucamy. */
export const cleanAv = (x) => (/^\d{15,22}\/(a_)?[0-9a-f]{32}$/.test(x) ? x : null);

/** Zwraca null, gdy gracz wszedł (albo wrócił), lub powód odmowy. */
export function join(S, { id, name, pub, safe, av }, now) {
  if (S.ban.includes(id)) return 'ban';
  if (safe && !S.cfg.safe) S.cfg = cleanCfg({ safe: true }, S.cfg);
  name = cleanText(name, 20) || 'Player';
  let p = P(S, id);
  if (!p) {
    // Ten sam nick, a tamten jest offline: to ta sama osoba z innego telefonu. Dostaje swoje miejsce.
    const ghost = S.ps.find((x) => !x.on && norm(x.name) === norm(name) && norm(name));
    if (ghost) { swapId(S, ghost.id, id); p = P(S, id); p.ack = 0; say(S, { sys: { k: 'back', n: p.name } }); }
  }
  if (p) {
    p.pub = pub; p.seen = now; p.av = cleanAv(av);
    if (S.r?.who[id]) S.r.who[id].av = p.av;
    if (!p.on) p.on = true;
    // Na Discordzie nick zależy od serwera, więc przy każdym wejściu bierzemy aktualny.
    if (p.name !== name) p.name = uniq(S, name, id);
    if (S.r?.who[id]) S.r.who[id].name = p.name;
    return null;
  }
  if (S.ps.length >= MAX) return 'pelny';
  const taken = new Set(S.ps.map((x) => x.c));
  let c = 0; while (taken.has(c)) c++;
  S.ps.push({ id, name: uniq(S, name, id), av: cleanAv(av), pub, c, on: true, seen: now, score: 0, ack: 0 });
  say(S, { sys: { k: 'join', n: P(S, id).name } });
  return null;
}
function uniq(S, name, id) {
  let n = name, i = 2;
  while (S.ps.some((p) => p.id !== id && norm(p.name) === norm(n) && p.name.toLowerCase() === n.toLowerCase())) n = `${name.slice(0, 13)} ${i++}`;
  return n;
}
function swapId(S, a, b) {
  const f = (x) => (x === a ? b : x);
  P(S, a).id = b;
  S.owner = f(S.owner); S.boss = f(S.boss);
  S.chat.forEach((m) => { if (m.p) m.p = f(m.p); });
  if (!S.r) return;
  const r = S.r;
  for (const k of ['order', 'ready', 'voted', 'gone']) r[k] = r[k].map(f);
  r.words.forEach((w) => { w.p = f(w.p); });
  r.skips?.forEach((x) => { x.p = f(x.p); });
  if (r.miss) r.miss = f(r.miss);
  if (r.accused) r.accused = f(r.accused);
  r.who[b] = r.who[a]; delete r.who[a];
  const fixVotes = (v) => Object.fromEntries(Object.entries(v).map(([x, y]) => [f(x), f(y)]));
  const fixKeys = (v) => v && Object.fromEntries(Object.entries(v).map(([x, y]) => [f(x), y]));
  if (S.sec) { S.sec.imps = S.sec.imps.map(f); S.sec.votes = fixVotes(S.sec.votes); S.sec.fake = fixKeys(S.sec.fake); }
  if (r.out) { r.out.imps = r.out.imps.map(f); r.out.votes = fixVotes(r.out.votes); r.out.pts = fixKeys(r.out.pts); r.out.fake = fixKeys(r.out.fake); }
}

function phase(S, name, now, secs) {
  S.phase = name;
  S.r.end = secs ? now + secs * 1000 : 0;
}

function startRound(S, now) {
  const ids = S.ps.filter((p) => p.on).map((p) => p.id);
  if (ids.length < MIN) return;
  const d = deal(S.cfg, ids, S.used);
  if (!d) return;
  if (S.used.length > 400) S.used.splice(0, S.used.length - 400);
  S.nr++;
  S.ink = [];
  S.sec = { word: d.word, cat: d.cat, hints: d.hints, imps: d.imps, fake: d.fake, votes: {} };
  S.r = {
    id: `${S.nr}-${rnd(1e6)}`, order: d.order, idx: 0, lap: 1, note: null,
    k: S.cfg.chaos ? null : d.imps.length,
    who: Object.fromEntries(d.order.map((id) => [id, { name: P(S, id).name, c: P(S, id).c, av: P(S, id).av }])),
    ready: [], voted: [], gone: [], words: [], accused: null, end: 0, out: null,
  };
  phase(S, 'karty', now, S.cfg.style === 'zdalnie' ? 45 : 0);
}

/** Jedna kolejka: każdy daje jedną podpowiedź, a zaraz po niej jest głosowanie. */
function afterCards(S, now) {
  if (S.cfg.style === 'blisko' && S.cfg.kind === 'slowa') return phase(S, 'rozmowa', now, 0);
  phase(S, S.cfg.kind === 'rysunek' ? 'rysowanie' : 'kolejka', now, S.cfg.turn + 2);
  advance(S, now);
}
function vote(S, now) { S.r.voted = []; S.sec.votes = {}; phase(S, 'glosowanie', now, S.cfg.disc); }

function advance(S, now) {
  const r = S.r;
  while (r.idx < r.order.length * r.lap && (r.gone.includes(turnOf(r)) || !P(S, turnOf(r)))) {
    if (S.phase === 'rysowanie') S.ink[r.idx] = [];
    r.idx++;
  }
  if (r.idx >= r.order.length * r.lap) return vote(S, now);
  r.end = now + (S.cfg.turn + 2) * 1000;
}

function endTurn(S, now, word) {
  const r = S.r, id = turnOf(r);
  const empty = S.phase === 'rysowanie' ? !(S.ink[r.idx] = cleanStrokes(word || [])).length : !word;
  // Kto nie zdążył albo został pominięty, jest podpisany, żeby nikt nie szukał jego podpowiedzi.
  r.miss = empty && !r.gone.includes(id) && P(S, id) ? id : null;
  if (r.miss) { (r.skips ||= []).push({ p: id, lap: r.lap }); say(S, { sys: { k: 'miss', n: P(S, id).name } }); }
  if (S.phase !== 'rysowanie') r.words.push({ p: turnOf(r), w: word || null, lap: Math.floor(r.idx / r.order.length) });
  r.idx++;
  advance(S, now);
}

export function cleanStrokes(s) {
  if (!Array.isArray(s)) return [];
  let left = 1400;
  return s.slice(0, 60).map((st) => {
    const pts = (Array.isArray(st) ? st : []).slice(0, left - (left % 2)).map((v) => Math.max(0, Math.min(1000, v | 0)));
    left -= pts.length;
    return pts.length % 2 ? pts.slice(0, -1) : pts;
  }).filter((x) => x.length);
}

function tally(S, now) {
  const r = S.r, { votes, imps } = S.sec;
  const cnt = {};
  Object.values(votes).forEach((v) => { cnt[v] = (cnt[v] || 0) + 1; });
  const top = Math.max(0, ...Object.values(cnt));
  const lead = Object.keys(cnt).filter((x) => cnt[x] === top);
  r.accused = top && lead.length === 1 && lead[0] !== 'dalej' ? lead[0] : null;
  // Remis albo „gramy dalej”: następna kolejka z tym samym hasłem.
  if (!r.accused && r.lap < MAX_LAPS) { r.note = lead[0] === 'dalej' && lead.length === 1 ? 'dalej' : 'remis'; r.lap++; r.voted = []; S.sec.votes = {}; return afterCards(S, now); }
  const caught = imps.includes(r.accused) && imps.length < r.order.length;
  if (caught && S.cfg.last && P(S, r.accused)?.on) return phase(S, 'ostatnia', now, 40);
  finish(S, caught ? 'zlapany' : imps.length === 0 ? (r.accused === 'nikt' ? 'nikt-dobrze' : 'nikt-zle') : imps.length === r.order.length ? 'wszyscy' : 'uciekl');
}

function finish(S, how, guess = null) {
  const r = S.r, { imps, votes, word, cat, fake } = S.sec;
  const pts = {};
  const add = (id, n) => { if (n) pts[id] = (pts[id] || 0) + n; };
  if (how === 'nikt-dobrze' || how === 'nikt-zle') r.order.forEach((id) => add(id, votes[id] === 'nikt' ? 1 : 0));
  if (['zlapany', 'uciekl', 'zgadl'].includes(how)) {
    r.order.forEach((id) => {
      if (imps.includes(id)) add(id, how === 'zlapany' ? (id === r.accused ? 0 : 1) : 2);
      else add(id, (how === 'zlapany' ? 1 : 0) + (imps.includes(votes[id]) ? 1 : 0));
    });
  }
  Object.entries(pts).forEach(([id, n]) => { const p = P(S, id); if (p) p.score += n; });
  r.out = { how, imps, votes, word, cat, pts, guess, fake };
  r.end = 0;
  S.phase = 'wynik';
}

/** Wykonuje ruch gracza. Zwraca true, gdy coś się zmieniło. */
export function act(S, id, a, now) {
  const p = P(S, id);
  if (!p || !a) return false;
  const boss = S.boss === id;
  const r = S.r;
  const plays = r && r.order.includes(id) && !r.gone.includes(id);
  const ph = S.phase;
  switch (a.t) {
    case 'cfg':
      if (!boss || ph !== 'lobby') return false;
      S.cfg = cleanCfg(a.v, S.cfg); return true;
    case 'nazwa':
      if (ph !== 'lobby') return false;
      p.name = uniq(S, cleanText(a.v, 16) || p.name, id); return true;
    case 'start':
      if (!boss || !['lobby', 'wynik'].includes(ph)) return false;
      startRound(S, now); return true;
    case 'lobby':
      if (!boss) return false;
      S.phase = 'lobby'; S.r = null; S.sec = null; S.ink = []; return true;
    case 'zero':
      if (!boss) return false;
      S.ps.forEach((x) => { x.score = 0; }); return true;
    case 'gotowe':
      if (ph !== 'karty' || !plays || r.ready.includes(id)) return false;
      r.ready.push(id);
      if (active(S).every((x) => r.ready.includes(x))) afterCards(S, now);
      return true;
    case 'dalej':
      if (!boss) return false;
      if (ph === 'karty') afterCards(S, now);
      else if (ph === 'kolejka' || ph === 'rysowanie') endTurn(S, now, null);
      else if (ph === 'rozmowa') vote(S, now);
      else if (ph === 'glosowanie') tally(S, now);
      else if (ph === 'ostatnia') finish(S, 'zlapany');
      else return false;
      return true;
    case 'pokaz':
      if (!boss || !(ph === 'rozmowa' || (ph === 'glosowanie' && S.cfg.style === 'blisko'))) return false;
      S.sec.votes = {}; finish(S, 'odkryty'); return true;
    case 'slowo': {
      const w = cleanText(a.v, 30);
      if (ph !== 'kolejka' || turnOf(r) !== id || !w || a.i !== r.idx) return false;
      endTurn(S, now, w); return true;
    }
    case 'rysunek':
      if (ph !== 'rysowanie' || turnOf(r) !== id || a.i !== r.idx) return false;
      endTurn(S, now, a.v); return true;
    case 'czat': {
      const t = cleanText(a.v, 200);
      if (!t) return false;
      say(S, { p: id, c: p.c, nm: p.name, t }); return true;
    }
    case 'glos':
      if (ph !== 'glosowanie' || !plays || a.v === id) return false;
      if (a.v !== 'nikt' && a.v !== 'dalej' && (!r.order.includes(a.v) || r.gone.includes(a.v))) return false;
      if (a.v === 'nikt' && !S.cfg.chaos) return false;
      S.sec.votes[id] = a.v;
      if (!r.voted.includes(id)) r.voted.push(id);
      if (active(S).every((x) => r.voted.includes(x))) tally(S, now);
      return true;
    case 'zgaduje':
      if (ph !== 'ostatnia' || r.accused !== id) return false;
      { const g = cleanText(a.v, 40); finish(S, sameWord(g, S.sec.word) ? 'zgadl' : 'zlapany', g); }
      return true;
    case 'wyrzuc':
      if (!boss || a.v === id || !P(S, a.v)) return false;
      S.ban.push(a.v); drop(S, a.v, now, 'kick'); return true;
    case 'wychodze':
      drop(S, id, now, 'left'); return true;
    default: return false;
  }
}

function drop(S, id, now, txt) {
  const p = P(S, id);
  if (!p) return;
  say(S, { sys: { k: txt, n: p.name } });
  S.ps = S.ps.filter((x) => x.id !== id);
  fixBoss(S, now);
  if (!S.r || S.phase === 'wynik' || S.phase === 'lobby' || !S.r.order.includes(id)) return;
  const mine = turnOf(S.r) === id;
  S.r.gone.push(id);
  const left = inRound(S);
  const imps = S.sec.imps;
  if (left.length < 2) { S.phase = 'lobby'; S.r = null; S.sec = null; return; }
  if (imps.length && imps.every((x) => S.r.gone.includes(x))) return finish(S, 'nawial');
  if (S.phase === 'ostatnia' && S.r.accused === id) return finish(S, 'zlapany');
  if ((S.phase === 'kolejka' || S.phase === 'rysowanie') && mine) return endTurn(S, now, null);
  settle(S, now);
}

/** Dopina etap, gdy wszyscy obecni już zrobili swoje (np. ktoś stracił zasięg). */
function settle(S, now) {
  if (!S.r) return false;
  const on = active(S);
  if (!on.length) return false;
  if (S.phase === 'karty' && S.r.ready.length && on.every((x) => S.r.ready.includes(x))) { afterCards(S, now); return true; }
  if (S.phase === 'glosowanie' && S.r.voted.length && on.every((x) => S.r.voted.includes(x))) { tally(S, now); return true; }
  return false;
}

function fixBoss(S, now) {
  const o = P(S, S.owner);
  const ok = (p) => p && (p.on || now - p.seen < 25000);
  let b = ok(o) ? S.owner : S.boss;
  if (!ok(P(S, b))) b = (S.ps.find((p) => p.on) || S.ps[0])?.id ?? S.boss;
  if (!o && S.ps.length) S.owner = b;
  if (b !== S.boss) { S.boss = b; return true; }
  return false;
}

/** Wołane co chwilę przez prowadzącego: zegary i obecność. */
export function tick(S, now, live) {
  let ch = false;
  for (const p of S.ps) {
    if (p.id === S.host) { p.seen = now; if (!p.on) { p.on = true; ch = true; } }
    const on = now - p.seen < OFFLINE_MS;
    if (p.on && !on) { p.on = false; ch = true; }
  }
  const n = S.ps.length;
  S.ps = S.ps.filter((p) => p.on || now - p.seen < 45 * 60000 || (S.r && S.r.order.includes(p.id)));
  if (S.ps.length !== n) ch = true;
  if (fixBoss(S, now)) ch = true;
  const r = S.r;
  if (!r || S.phase === 'wynik' || S.phase === 'lobby') return ch;
  const late = r.end && now >= r.end;
  if (S.phase === 'kolejka' || S.phase === 'rysowanie') {
    const p = P(S, turnOf(r));
    if (late || !p || (!p.on && now - p.seen > OFFLINE_MS + 6000)) { endTurn(S, now, S.phase === 'rysowanie' ? live?.(r.idx) : null); return true; }
  } else if (late) {
    if (S.phase === 'karty') afterCards(S, now);
    else if (S.phase === 'glosowanie') tally(S, now);
    else if (S.phase === 'ostatnia') finish(S, 'zlapany');
    return true;
  }
  return settle(S, now) || ch;
}

/** To, co widzą wszyscy. Bez hasła, ról i głosów, dopóki runda trwa. */
export function publicView(S) {
  const { sec, ink, used, ...pub } = S;
  return pub;
}

/** Odtwarza pokój, gdy zniknął prowadzący i nikt nie ma pełnego stanu. Runda przepada, ludzie i punkty zostają. */
export function rebuild(pub) {
  const S = structuredClone(pub);
  if (S.phase !== 'wynik') { S.phase = 'lobby'; S.r = null; }
  return { ...S, sec: null, used: S.used || [], ink: [] };
}

/** Czy w tym stanie jest coś do ukrycia. Po odsłonięciu kart już nie. */
export const secret = (S) => !!S.r && S.phase !== 'lobby' && S.phase !== 'wynik';
/** Stan bez hasła, ról i głosów. Tyle wolno pokazać zastępcom i zapisać otwartym tekstem. */
export function openCopy(S) {
  const hidden = secret(S) && S.sec ? S.sec.word : null;
  return { ...S, sec: null, used: (S.used || []).filter((w) => w !== hidden) };
}
/** Odwrotność openCopy: dokłada tajemnicę, gdy udało się ją odzyskać. Bez niej przepada tylko runda. */
export function withSecret(S, sec) {
  if (!secret(S)) return { ...S, sec: null };
  if (!sec) return rebuild(S);
  const used = S.used.includes(sec.word) ? S.used : [...S.used, sec.word];
  const r = S.phase === 'glosowanie' ? { ...S.r, voted: S.r.voted.filter((id) => sec.votes[id]) } : S.r;
  return { ...S, sec, used, r };
}
