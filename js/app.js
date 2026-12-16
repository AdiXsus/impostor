import { esc, morph } from './dom.js';
import * as G from './game.js';
import { CATS, CUSTOM, parseCustom } from './words.js';
import { newIdentity, makeVault } from './net.js';
import { Room, savedRoom } from './room.js';
import { INK, paint, Pen } from './canvas.js';

const $ = (s, el = document) => el.querySelector(s);
const root = $('#app');

/* ------------------------------------------------------------ pamięć przeglądarki */

const mem = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ks:' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ks:' + k, JSON.stringify(v)); } catch { /* prywatne okno */ } },
};
const prefs = { name: '', cfg: {}, names: [], lcfg: {}, ...mem.get('prefs', {}) };
const savePrefs = () => mem.set('prefs', prefs);

const ui = { view: 'dom', on: false, word: '', toast: '', dlg: null, qr: false, sets: false, chatSeen: 0 };
let room = null;
let local = mem.get('lokalnie', null);

/* ------------------------------------------------------------ tożsamość: każda karta przeglądarki to osobny gracz */

let who = null;
async function identity() {
  if (who) return who;
  let slot = 0;
  if (navigator.locks) {
    const grab = (n) => new Promise((ok) => {
      navigator.locks.request('ks-gracz-' + n, { ifAvailable: true }, (l) => { ok(!!l); return l ? new Promise(() => {}) : undefined; });
    });
    const mine = Number(sessionStorage.getItem('ks:slot') ?? 0);
    let got = false;
    for (let i = 0; i < 12 && !got; i++) { got = await grab(mine); if (!got) { if (!sessionStorage.getItem('ks:slot')) break; await new Promise((r) => setTimeout(r, 120)); } }
    slot = mine;
    for (let n = 0; !got && n < 30; n++) { if (await grab(n)) { slot = n; got = true; } }
    try { sessionStorage.setItem('ks:slot', slot); } catch { /* nic */ }
  }
  let id = mem.get('gracz' + slot, null);
  if (!id?.priv) { id = await newIdentity(); mem.set('gracz' + slot, id); }
  who = { ...id, vault: await makeVault(id) };
  return who;
}

/* ------------------------------------------------------------ pokój */

const brokers = () => { const b = new URLSearchParams(location.search).get('broker'); return b ? b.split(',') : undefined; };

async function enter(code, create) {
  if (!crypto?.subtle) return toast('Gra online wymaga adresu https.');
  room?.shut();
  ui.view = 'pokoj'; ui.on = false; ui.qr = false; ui.sets = false; ui.word = '';
  room = { code, status: 'laczenie', S: null, links: 0 };
  history.replaceState(null, '', location.pathname + location.search + '#' + code);
  render();
  const me = await identity();
  const r = new Room({
    code, me: me.id, vault: me.vault, pub: me.pub, name: prefs.name, brokers: brokers(),
    onChange: () => { if (room === r) { onRoom(); render(); } },
    onEvent: (e) => { if (room === r) onEvent(e); },
  });
  room = r;
  mem.set('ostatni', { code, t: Date.now() });
  render();
  await r.open(create, { ...G.DEFAULT_CFG, ...prefs.cfg });
  stayAwake();
}

function leave() {
  room?.leave?.(); room = null;
  mem.set('ostatni', null);
  home();
}
function home() {
  room?.shut?.(); room = null;
  ui.view = 'dom'; ui.dlg = null;
  history.replaceState(null, '', location.pathname + location.search);
  document.title = TITLE; render();
}

const TITLE = 'Kto ściemnia?';
let lastKey = '', pen = null;
function onRoom() {
  const S = room.S;
  if (!S) return;
  const r = S.r;
  const key = S.phase + (r?.id || '') + (r && ['kolejka', 'rysowanie'].includes(S.phase) ? r.idx : '');
  if (key === lastKey) return;
  lastKey = key;
  ui.word = '';
  if (S.phase === 'karty') ui.on = false;
  if (S.phase === 'kolejka' && S.cfg.style === 'zdalnie') ui.on = true;
  pen?.off(); pen = null;
  const mine = r && ['kolejka', 'rysowanie'].includes(S.phase) && G.turnOf(r) === room.me;
  if (mine || S.phase === 'karty' || S.phase === 'glosowanie') navigator.vibrate?.(mine ? [60, 60, 60] : 40);
  document.title = mine ? 'Twoja kolej!' : S.phase === 'glosowanie' ? 'Głosowanie' : TITLE;
  scrollTo(0, 0);
}

function onEvent(e) {
  if (e.t === 'ink') drawSoon();
  if (e.t === 'emo') floatEmo(e);
}

let lock = null;
async function stayAwake() {
  try { if (!lock && navigator.wakeLock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* nieobsługiwane */ }
}

/* ------------------------------------------------------------ drobiazgi interfejsu */

let toastT;
function toast(t) { ui.toast = t; clearTimeout(toastT); toastT = setTimeout(() => { ui.toast = ''; render(); }, 3200); render(); }

const person = (id) => {
  const p = room.S.ps.find((x) => x.id === id) || room.S.r?.who[id];
  return p || { name: 'Ktoś', c: 19 };
};
const ava = (p, cls = '') => `<span class="ava ${cls}" style="--c:${INK[p.c % 20]}">${esc([...p.name][0]?.toUpperCase() || '?')}</span>`;
const pl = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const secs = (n) => (n === 0 ? 'bez limitu' : n < 60 ? `${n} s` : n % 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n / 60} min`);

const LAMP = (on) => `<svg class="lamp ${on ? 'on' : ''}" viewBox="0 0 240 150" aria-hidden="true">
  <path class="cable" d="M120 0V58"/><path class="shade" d="M96 58h48l34 46H62z"/><path class="rim" d="M62 104h116"/>
  <path class="bulb" d="M98 106a22 22 0 0 0 44 0z"/></svg>`;

const bar = (title, back, extra = '') => `<header class="bar">
  <button class="icon" data-do="${back}" aria-label="Wróć"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <h1>${title}</h1>${extra}</header>`;

/** Karta z hasłem: przytrzymaj albo stuknij, żeby zapalić światło. */
function card(c, on) {
  if (!c) return '<div class="card off" data-k="card"><p>Czekam na kartę…</p></div>';
  if (!on) return `<button class="card off" data-k="card" data-hold>${LAMP(false)}<p>Przytrzymaj, żeby zapalić światło</p></button>`;
  if (c.imp) {
    return `<button class="card imp" data-k="card" data-hold>${LAMP(false)}<strong>Ściemniasz!</strong>
      <p>Nie znasz hasła. Udawaj, że znasz.</p>
      ${c.cat ? `<p class="hint">Kategoria: <b>${esc(c.cat)}</b></p>` : ''}
      ${c.hints?.length ? `<p class="hint">${c.hints.length > 1 ? 'Skojarzenia' : 'Skojarzenie'}: <b>${c.hints.map(esc).join(', ')}</b></p>` : ''}</button>`;
  }
  return `<button class="card lit" data-k="card" data-hold>${LAMP(true)}<strong class="${c.word.length > 14 ? 'long' : ''}">${esc(c.word)}</strong><p class="hint">Kategoria: <b>${esc(c.cat)}</b></p></button>`;
}

/* ------------------------------------------------------------ ustawienia wspólne dla obu trybów */

const seg = (key, val, opts) => `<div class="seg" role="group">${opts.map(([v, t]) =>
  `<button data-set="${key}" data-v='${JSON.stringify(v)}' aria-pressed="${v === val}">${t}</button>`).join('')}</div>`;
const row = (label, ctl, note = '') => `<div class="row"><div><span class="lab">${label}</span>${note ? `<small>${note}</small>` : ''}</div>${ctl}</div>`;
const sw = (key, val, label, note) => `<label class="row sw"><div><span class="lab">${label}</span><small>${note}</small></div><input type="checkbox" data-sw="${key}" ${val ? 'checked' : ''}></label>`;

function cats(cfg) {
  const own = parseCustom(cfg.custom).length;
  const n = G.wordPool(cfg).length;
  return `<section class="block"><div class="head"><h2>Kategorie</h2><span>${n} ${pl(n, 'hasło', 'hasła', 'haseł')}</span>
      <button class="link" data-do="cats-all">${cfg.cats.length >= CATS.length ? 'Odznacz wszystkie' : 'Zaznacz wszystkie'}</button></div>
    <div class="chips">${CATS.map((c) => `<button class="chip" data-cat="${c.id}" aria-pressed="${cfg.cats.includes(c.id)}"><i>${c.icon}</i>${c.name}</button>`).join('')}
      <button class="chip own" data-cat="${CUSTOM.id}" aria-pressed="${cfg.cats.includes(CUSTOM.id)}"><i>${CUSTOM.icon}</i>${CUSTOM.name}${own ? ` (${own})` : ''}</button></div>
    ${cfg.cats.includes(CUSTOM.id) ? `<label class="field" data-k="own"><span class="lab">Po jednym haśle w wierszu. Skojarzenie dla impostora możesz dopisać po kresce: <b>Kraków | smok</b></span>
      <textarea id="custom" rows="5" placeholder="ciocia Basia | imieniny">${esc(cfg.custom)}</textarea></label>` : ''}
    ${n ? '' : '<p class="warn">Wybierz chociaż jedną kategorię.</p>'}</section>`;
}

function rules(cfg, n, online) {
  const m = G.maxImps(Math.max(n, 3));
  return `<section class="block"><h2>Zasady</h2>
    ${row('Impostorzy', seg('imps', Math.min(cfg.imps, m), [[0, `Auto (${G.autoImps(Math.max(n, 3))})`], ...Array.from({ length: Math.min(5, m) }, (_, i) => [i + 1, i + 1])]))}
    ${row('Co widzi impostor', seg('hints', cfg.hints, [[0, 'Nic'], [1, 'Kategorię'], [2, '+ 1 skojarzenie'], [3, '+ 2']]))}
    ${sw('chaos', cfg.chaos, 'Niespodzianki', 'Czasem nikt nie ściemnia, a czasem wszyscy')}
    ${online && (cfg.style === 'zdalnie' || cfg.kind === 'rysunek') ? row('Kolejki', seg('laps', cfg.laps, [[1, 1], [2, 2], [3, 3]])) + row('Czas na ruch', seg('turn', cfg.turn, [15, 30, 45, 60, 90].map((x) => [x, secs(x)]))) : ''}
    ${online && cfg.kind === 'rysunek' ? sw('oneLine', cfg.oneLine, 'Jedna kreska', 'Na turę przypada tylko jedno pociągnięcie') : ''}
    ${row('Czas na rozmowę', seg('disc', cfg.disc, [0, 60, 90, 120, 180, 300].map((x) => [x, x ? secs(x) : 'Bez limitu'])))}
    ${online ? sw('last', cfg.last, 'Ostatnia szansa', 'Złapany impostor wygrywa, jeśli zgadnie hasło') : ''}
  </section>`;
}

const cfgNow = () => (ui.view === 'lokalnie' ? local.cfg : room.S.cfg);
function setCfg(patch) {
  if (ui.view === 'lokalnie') { local.cfg = G.cleanCfg(patch, local.cfg); prefs.lcfg = local.cfg; saveLocal(); } else {
    if ('style' in patch) patch.disc = patch.style === 'blisko' ? 0 : 90;
    prefs.cfg = G.cleanCfg(patch, room.S.cfg);
    room.act({ t: 'cfg', v: patch });
  }
  savePrefs(); render();
}

/* ------------------------------------------------------------ ekrany: start */

function vHome() {
  const last = mem.get('ostatni', null);
  const back = last && Date.now() - last.t < 12 * 3600e3 ? last.code : null;
  return `<main class="home">
    <div class="hero"><svg class="beam" viewBox="0 0 400 420" preserveAspectRatio="none" aria-hidden="true"><path d="M148 0h104L400 420H0z"/></svg>${LAMP(true)}
      <h1>Kto <br>ściemnia?</h1><p>Wszyscy znają hasło. Poza jedną osobą.</p></div>
    <div class="stack">
      ${back ? `<button class="btn main" data-do="wroc">Wróć do pokoju ${back}</button>` : ''}
      <button class="btn ${back ? '' : 'main'}" data-do="nowy">Załóż pokój<small>Każdy gra na swoim telefonie</small></button>
      <form class="code" data-form="kod"><label for="kod">Masz kod?</label><div><input id="kod" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" aria-label="Kod pokoju"><button class="btn">Dołącz</button></div></form>
      <button class="btn" data-do="lokalnie">Jeden telefon<small>Podajecie go sobie z ręki do ręki</small></button>
      <button class="link" data-do="zasady">Jak grać?</button>
    </div></main>`;
}

function vName() {
  return `<main>${bar(ui.next.create ? 'Nowy pokój' : `Pokój ${ui.next.code}`, 'home')}
    <form class="stack" data-form="nick"><label class="field"><span class="lab">Jak mają Cię widzieć inni?</span>
      <input id="nick" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" placeholder="Twój nick" required></label>
      <button class="btn main">${ui.next.create ? 'Załóż pokój' : 'Wchodzę'}</button></form></main>`;
}

const vRules = () => `<main class="text">${bar('Jak grać?', 'home')}
  <section class="block"><p>Każdy dostaje kartę. Na wszystkich jest to samo hasło, tylko impostor widzi, że ściemnia.</p>
  <p>Po kolei mówicie jedno słowo związane z hasłem. Zbyt oczywiste podpowie impostorowi, zbyt dziwne rzuci podejrzenie na Ciebie.</p>
  <p>Potem rozmowa i głosowanie. Złapany impostor ma jeszcze ostatnią szansę: jeśli zgadnie hasło, wygrywa.</p></section>
  <section class="block"><h2>Sposoby gry</h2>
  <p><b>Obok siebie.</b> Siedzicie razem, każdy ma kartę na swoim telefonie. Mówicie na głos.</p>
  <p><b>Na odległość.</b> Podpowiedzi piszecie po kolei, potem jest czat i głosowanie.</p>
  <p><b>Rysowanie.</b> Zamiast mówić, po kolei dorysowujecie coś na wspólnej kartce. Działa w obu wersjach.</p>
  <p><b>Jeden telefon.</b> Bez internetu i bez pokoju. Telefon krąży po stole.</p></section>
  <section class="block"><h2>Punkty</h2><p>Impostor wygrywa: 2 punkty dla niego. Ekipa wygrywa: 1 punkt dla każdego. Kto wskazał impostora, dostaje dodatkowy punkt.</p></section>
  <section class="block"><h2>Pokój się nie kończy</h2><p>Odświeżenie strony, rozładowany telefon, wyjście na chwilę: wejdź z tym samym linkiem i wracasz na swoje miejsce, z punktami. Z innego telefonu wpisz ten sam nick.</p></section></main>`;

/* ------------------------------------------------------------ ekrany: pokój */

function vRoom() {
  const S = room.S;
  if (room.status === 'odmowa') {
    const t = { ban: 'Gospodarz wyprosił Cię z tego pokoju.', pelny: `W pokoju jest już ${G.MAX} osób.` }[room.why];
    return `<main>${bar(`Pokój ${room.code}`, 'home')}<div class="empty"><p>${t}</p><button class="btn main" data-do="nowy">Załóż własny pokój</button></div></main>`;
  }
  if (room.status === 'pusto') {
    return `<main>${bar(`Pokój ${room.code}`, 'home')}<div class="empty">${LAMP(false)}<h2>W tym pokoju jest ciemno</h2>
      <p>Nikogo teraz nie ma. Sprawdź kod albo otwórz pokój na nowo, kod i link zostaną te same. Jeśli ktoś wejdzie, dołączysz automatycznie.</p>
      <button class="btn main" data-do="otworz">Otwórz pokój ${room.code}</button></div></main>`;
  }
  if (!S || room.status !== 'gra') {
    const slow = Date.now() - ui.t0 > 9000 && !room.links;
    return `<main>${bar(`Pokój ${room.code}`, 'home')}<div class="empty">${LAMP(false)}<p>${slow ? 'Nie mogę się połączyć. Sprawdź internet. Próbuję dalej…' : room.links ? 'Szukam pokoju…' : 'Łączę…'}</p></div></main>`;
  }
  const boss = S.boss === room.me;
  const inR = S.r?.order.includes(room.me);
  const body = { lobby: vLobby, karty: vCards, kolejka: vTurns, rysowanie: vDraw, rozmowa: vTalk, glosowanie: vVote, ostatnia: vLast, wynik: vResult }[S.phase](S, boss, inR);
  const chat = S.cfg.style === 'zdalnie' && S.phase !== 'karty';
  return `<main class="room ${chat ? 'with-chat' : ''}">${bar(`Pokój ${room.code}`, 'ask-leave', `<button class="icon" data-do="invite" aria-label="Zaproś"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`)}
    ${room.links ? '' : '<p class="warn net" data-k="net">Brak połączenia. Łączę ponownie…</p>'}
    ${S.r && !inR && S.phase !== 'wynik' ? '<p class="note" data-k="spec">Ta runda już trwa. Wchodzisz od następnej.</p>' : ''}
    <div class="stage" data-k="stage-${S.phase}">${body}</div>${chat ? vChat(S) : ''}</main>`;
}

const people = (S, boss) => `<ul class="people">${S.ps.map((p) => `<li data-k="${p.id}" class="${p.on ? '' : 'gone'}">${ava(p)}<b>${esc(p.name)}</b>
  <span>${p.on ? (p.id === S.boss ? 'gospodarz' : p.id === room.me ? 'to Ty' : '') : 'poza zasięgiem'}</span>
  ${p.score ? `<em>${p.score} pkt</em>` : ''}${boss && p.id !== room.me ? `<button class="icon sm" data-do="kick" data-id="${p.id}" aria-label="Wyproś: ${esc(p.name)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`).join('')}</ul>`;

function invite() {
  const url = location.origin + location.pathname + location.search + '#' + room.code;
  return `<section class="invite"><div class="codebig" aria-label="Kod pokoju">${[...room.code].map((c) => `<span>${c}</span>`).join('')}</div>
    <div class="two"><button class="btn" data-do="share">${navigator.share && matchMedia('(pointer:coarse)').matches ? 'Wyślij link' : 'Kopiuj link'}</button><button class="btn" data-do="qr">${ui.qr ? 'Ukryj kod QR' : 'Pokaż kod QR'}</button></div>
    ${ui.qr ? `<div class="qr" data-k="qr" data-keep data-url="${esc(url)}"></div>` : ''}</section>`;
}

function vLobby(S, boss) {
  const on = S.ps.filter((p) => p.on).length;
  const cfg = S.cfg;
  const pool = G.wordPool(cfg).length;
  const names = cfg.cats.map((id) => (id === CUSTOM.id ? CUSTOM.name : CATS.find((c) => c.id === id).name));
  return `${invite()}
    <section class="block"><div class="head"><h2>W pokoju</h2><span>${on} z ${G.MAX}</span>${boss && S.ps.some((p) => p.score) ? '<button class="link" data-do="zero">Wyzeruj punkty</button>' : ''}</div>${people(S, boss)}</section>
    ${boss ? `<section class="block"><h2>Jak gracie?</h2>
      <div class="tiles">${[['style', 'blisko', 'Obok siebie', 'Mówicie na głos'], ['style', 'zdalnie', 'Na odległość', 'Czat i kolejka'], ['kind', 'slowa', 'Słowa', 'Jedno słowo na turę'], ['kind', 'rysunek', 'Rysowanie', 'Wspólna kartka']]
    .map(([k, v, t, d]) => `<button class="tile" data-set="${k}" data-v='"${v}"' aria-pressed="${cfg[k] === v}"><b>${t}</b><small>${d}</small></button>`).join('')}</div></section>
      ${cats(cfg)}${rules(cfg, on, true)}
      <div class="sticky"><button class="btn main" data-do="start" ${on < G.MIN || !pool ? 'disabled' : ''}>${on < G.MIN ? `Czekam na graczy (minimum ${G.MIN})` : !pool ? 'Wybierz kategorię' : 'Zaczynamy'}</button></div>`
    : `<section class="block"><h2>Ustawienia</h2><p>${cfg.style === 'blisko' ? 'Obok siebie' : 'Na odległość'}, ${cfg.kind === 'rysunek' ? 'rysowanie' : 'słowa'}. Kategorie: ${names.length === CATS.length ? 'wszystkie' : esc(names.join(', '))}.${cfg.chaos ? ' Niespodzianki włączone.' : ''}</p></section>
      <div class="sticky"><p class="wait">Rundę zaczyna ${esc(person(S.boss).name)}</p></div>`}`;
}

const timer = (S) => (S.r?.end ? `<div class="timer" data-k="timer" data-end="${S.r.end}"><i></i><span></span></div>` : '');
const countImps = (S) => (S.r.k === null ? 'Liczba impostorów: niespodzianka' : `${S.r.k} ${pl(S.r.k, 'impostor', 'impostorów', 'impostorów')} na ${S.r.order.length} ${pl(S.r.order.length, 'osobę', 'osoby', 'osób')}`);
const strip = () => (room.card ? `<button class="strip ${ui.on ? (room.card.imp ? 'imp' : 'lit') : ''}" data-hold data-k="strip">${ui.on ? (room.card.imp ? `<b>Ściemniasz</b>${room.card.cat ? `<span>${esc([room.card.cat, ...(room.card.hints || [])].join(', '))}</span>` : ''}` : `<b>${esc(room.card.word)}</b><span>${esc(room.card.cat)}</span>`) : '<b>Pokaż moją kartę</b>'}</button>` : '');

function vCards(S, boss, inR) {
  const r = S.r;
  const ready = r.ready.includes(room.me) || room.waiting?.('gotowe');
  const left = r.order.filter((id) => !r.ready.includes(id) && !r.gone.includes(id));
  return `<p class="lead">${countImps(S)}</p>${inR ? card(room.card, ui.on) : ''}
    <div class="sticky">${timer(S)}${inR && !ready ? `<button class="btn main" data-do="gotowe" ${ui.seen === r.id ? '' : 'disabled'}>${ui.seen === r.id ? 'Mam, gotowe' : 'Najpierw sprawdź kartę'}</button>`
    : `<p class="wait">Czekamy: ${esc(left.map((id) => person(id).name).join(', '))}</p>${boss ? '<button class="link" data-do="dalej">Zacznij bez czekania</button>' : ''}`}</div>`;
}

function order(S) {
  const r = S.r, cur = G.turnOf(r);
  const i = r.idx % r.order.length;
  return `<ol class="order">${r.order.map((id, j) => `<li class="${id === cur ? 'now' : j < i ? 'done' : ''} ${r.gone.includes(id) ? 'gone' : ''}">${ava(person(id), 'sm')}<span>${esc(person(id).name)}</span></li>`).join('')}</ol>`;
}

function hints(S) {
  const r = S.r;
  if (!r.words.length) return '';
  return `<ul class="said">${r.order.map((id) => {
    const w = r.words.filter((x) => x.p === id);
    return w.length ? `<li data-k="${id}">${ava(person(id), 'sm')}<span>${esc(person(id).name)}</span><b>${w.map((x) => (x.w ? esc(x.w) : '<i>cisza</i>')).join(', ')}</b></li>` : '';
  }).join('')}</ul>`;
}

function vTurns(S, boss) {
  const r = S.r, cur = G.turnOf(r), mine = cur === room.me;
  return `<p class="lead">Kolejka ${Math.floor(r.idx / r.order.length) + 1} z ${r.laps}. ${countImps(S)}</p>${strip()}${order(S)}${hints(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('slowo') ? '<p class="wait">Wysyłam…</p>' : `<form class="say" data-form="slowo" data-k="say${r.idx}"><input id="slowo" maxlength="30" autocomplete="off" placeholder="Twoje skojarzenie" aria-label="Twoje skojarzenie"><button class="btn main">Wyślij</button></form>`)
    : `<p class="wait">Teraz ${esc(person(cur).name)}</p>${boss ? '<button class="link" data-do="dalej">Pomiń tę osobę</button>' : ''}`}</div>`;
}

const sheet = (S) => `<div class="sheet" data-k="sheet"><canvas id="cv" data-keep class="${S.phase === 'rysowanie' && G.turnOf(S.r) === room.me ? 'mine' : ''}"></canvas></div>
  <ul class="legend">${S.r.order.map((id) => `<li style="--c:${INK[person(id).c % 20]}">${esc(person(id).name)}</li>`).join('')}</ul>`;

function vDraw(S, boss) {
  const r = S.r, cur = G.turnOf(r), mine = cur === room.me;
  return `<p class="lead">Kolejka ${Math.floor(r.idx / r.order.length) + 1} z ${r.laps}. ${mine ? (S.cfg.oneLine ? 'Dorysuj jedną kreskę.' : 'Dorysuj coś związanego z hasłem.') : countImps(S)}</p>${strip()}${sheet(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('rysunek') ? '<p class="wait">Wysyłam…</p>' : '<div class="two"><button class="btn" data-do="cofnij">Cofnij</button><button class="btn main" data-do="narysowane">Gotowe</button></div>')
    : `<p class="wait">Rysuje ${esc(person(cur).name)}</p>${boss ? '<button class="link" data-do="dalej">Pomiń tę osobę</button>' : ''}`}</div>`;
}

function vTalk(S, boss, inR) {
  const r = S.r, near = S.cfg.style === 'blisko';
  const said = r.skip.includes(room.me), need = Math.floor(S.ps.filter((p) => p.on && r.order.includes(p.id)).length / 2) + 1;
  return `<h2 class="big">${near ? (S.cfg.kind === 'rysunek' ? 'Kto rysował w ciemno?' : `Zaczyna ${esc(person(r.order[0]).name)}`) : 'Kto ściemnia?'}</h2>
    <p class="lead">${near && S.cfg.kind !== 'rysunek' ? 'Po kolei mówicie jedno słowo. ' : ''}${countImps(S)}</p>
    ${strip()}${S.cfg.kind === 'rysunek' ? sheet(S) : near ? '' : hints(S)}
    <div class="sticky">${timer(S)}${boss && near ? '<div class="two"><button class="btn" data-do="pokaz">Pokaż impostora</button><button class="btn main" data-do="dalej">Głosujemy</button></div>'
    : `${inR ? `<button class="btn ${said ? '' : 'main'}" data-do="skip">${said ? 'Jednak jeszcze pogadajmy' : 'Chcę głosować'} (${r.skip.length} z ${need})</button>` : ''}${boss ? '<button class="link" data-do="dalej">Głosujmy od razu</button>' : ''}`}</div>`;
}

function vVote(S, boss, inR) {
  const r = S.r, my = room.vote;
  const opt = (id, inner) => `<button class="pick" data-k="${id}" data-vote="${id}" aria-pressed="${my === id}" ${!inR || id === room.me ? 'disabled' : ''}>${inner}</button>`;
  const on = S.ps.filter((p) => p.on && r.order.includes(p.id)).length;
  return `<h2 class="big">Kto ściemnia?</h2><p class="lead">${inR ? 'Wskaż jedną osobę. Głos możesz zmienić, dopóki inni wybierają.' : 'Trwa głosowanie.'}</p>
    <div class="picks">${r.order.filter((id) => !r.gone.includes(id)).map((id) => opt(id, `${ava(person(id))}<b>${esc(person(id).name)}</b><small>${esc(r.words.filter((w) => w.p === id && w.w).map((w) => w.w).join(', '))}</small>${r.voted.includes(id) ? '<em>głos oddany</em>' : ''}`)).join('')}
    ${S.cfg.chaos ? opt('nikt', `<span class="ava none">0</span><b>Nikt nie ściemnia</b><small></small>`) : ''}</div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}<p class="wait">Głosy: ${r.voted.length} z ${on}</p>${boss ? '<button class="link" data-do="dalej">Zakończ głosowanie</button>' : ''}</div>`;
}

function vLast(S, boss) {
  const r = S.r, mine = r.accused === room.me, p = person(r.accused);
  return `<h2 class="big">${mine ? 'Masz ostatnią szansę' : `${esc(p.name)} ściemnia!`}</h2><p class="lead">${mine ? 'Zgadnij hasło, a wygrasz.' : 'Jeśli teraz zgadnie hasło, i tak wygra.'}</p>${hints(S)}${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}${mine ? '<form class="say" data-form="zgaduje"><input id="zgaduje" maxlength="40" autocomplete="off" placeholder="Jakie to hasło?" aria-label="Hasło"><button class="btn main">Zgaduję</button></form>' : `<p class="wait">${esc(p.name)} myśli…</p>${boss ? '<button class="link" data-do="dalej">Nie czekamy</button>' : ''}`}</div>`;
}

const END = {
  zlapany: ['Ekipa wygrywa', (n, o) => (o.guess ? `Impostor strzela: „${o.guess}”. Pudło.` : 'Impostor wpada.')],
  zgadl: ['Impostor wygrywa', (n, o) => `Wpada, ale zgaduje hasło: „${o.guess}”.`],
  uciekl: ['Impostor wygrywa', (n, o, acc) => (acc ? `Podejrzenie padło na kogoś innego: ${acc}.` : 'Głosy się rozłożyły i nikt nie wpada.')],
  'nikt-dobrze': ['Ekipa wygrywa', () => 'Nikt nie ściemniał i nie daliście się nabrać.'],
  'nikt-zle': ['Nikt nie ściemniał', (n, o, acc) => (acc ? `A oskarżenie padło na: ${acc}.` : 'Same niewinne osoby.')],
  wszyscy: ['Wszyscy ściemniali', () => 'Nikt nie znał hasła. Ładnie udawaliście.'],
  odkryty: ['Światło zapalone', () => ''],
  nawial: ['Impostor zwiał', () => 'Wyszedł z pokoju, więc runda się kończy.'],
};

function vResult(S, boss) {
  const r = S.r, o = r.out;
  const acc = r.accused && r.accused !== 'nikt' ? person(r.accused).name : '';
  const [t, d] = END[o.how];
  const votes = Object.entries(o.votes);
  const on = S.ps.filter((p) => p.on).length;
  const tab = [...S.ps].sort((a, b) => b.score - a.score);
  return `<h2 class="big">${t}</h2><p class="lead">${esc(d(0, o, acc))}</p>
    <div class="reveal"><p>Hasło: <b>${esc(o.word)}</b></p><p>${o.imps.length ? (o.imps.length === 1 ? 'Ściemniała jedna osoba' : 'Ściemniali') : 'Nikt nie ściemniał'}</p>
      <div class="who">${o.imps.map((id) => `<span>${ava(person(id))}${esc(person(id).name)}</span>`).join('')}</div></div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : hints(S)}
    ${votes.length ? `<section class="block"><h2>Głosy</h2><ul class="votes">${votes.map(([a, b]) => `<li>${esc(person(a).name)} wskazuje: <b class="${o.imps.includes(b) || (b === 'nikt' && !o.imps.length) ? 'ok' : ''}">${b === 'nikt' ? 'nikt' : esc(person(b).name)}</b></li>`).join('')}</ul></section>` : ''}
    <section class="block"><h2>Punkty</h2><ul class="score">${tab.map((p) => `<li data-k="${p.id}">${ava(p, 'sm')}<span>${esc(p.name)}</span>${o.pts[p.id] ? `<em>+${o.pts[p.id]}</em>` : ''}<b>${p.score}</b></li>`).join('')}</ul></section>
    <div class="sticky">${boss ? `<div class="two"><button class="btn" data-do="lobby">Ustawienia</button><button class="btn main" data-do="start" ${on < G.MIN ? 'disabled' : ''}>${on < G.MIN ? 'Za mało osób' : 'Następna runda'}</button></div>` : `<p class="wait">Następną rundę zaczyna ${esc(person(S.boss).name)}</p>`}</div>`;
}

const EMO = ['😂', '🤨', '😱', '👏', '🤥', '🔥'];
function vChat(S) {
  return `<aside class="chat" data-k="chat"><h2>Czat</h2><div class="msgs" id="msgs">${S.chat.map((m) => (m.sys ? `<p class="sys" data-k="m${m.n}">${esc(m.sys)}</p>` : `<p data-k="m${m.n}" class="${m.p === room.me ? 'me' : ''}"><b style="--c:${INK[m.c % 20]}">${esc(m.nm)}</b>${esc(m.t)}</p>`)).join('')}</div>
    <div class="emo">${EMO.map((e) => `<button data-emo="${e}" aria-label="Reakcja ${e}">${e}</button>`).join('')}</div>
    <form data-form="czat"><input id="czat" maxlength="200" autocomplete="off" placeholder="Napisz coś" aria-label="Wiadomość"><button class="btn">Wyślij</button></form></aside>`;
}

/* ------------------------------------------------------------ jeden telefon */

const saveLocal = () => mem.set('lokalnie', local);
function openLocal() {
  if (!local) local = { names: prefs.names.length ? prefs.names : ['', '', ''], cfg: G.cleanCfg({ ...prefs.lcfg }, { ...G.DEFAULT_CFG, style: 'blisko', kind: 'slowa', disc: 0 }), ph: 'sklad', used: [] };
  ui.view = 'lokalnie'; ui.on = false; stayAwake(); render();
}
const lname = (i) => esc(local.names[i].trim() || `Gracz ${i + 1}`);

function vLocal() {
  const L = local, n = L.names.length;
  if (L.ph === 'sklad') {
    const pool = G.wordPool(L.cfg).length;
    return `<main>${bar('Jeden telefon', 'home')}
      <section class="block"><div class="head"><h2>Kto gra?</h2><span>${n} ${pl(n, 'osoba', 'osoby', 'osób')}</span></div>
        <div class="names">${L.names.map((x, i) => `<div data-k="n${L.keys?.[i] ?? i}"><input data-name="${i}" maxlength="16" value="${esc(x)}" placeholder="Gracz ${i + 1}" aria-label="Imię gracza ${i + 1}"><button class="icon sm" data-do="del-name" data-i="${i}" aria-label="Usuń" ${n <= 3 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}</div>
        <button class="btn" data-do="add-name" ${n >= 20 ? 'disabled' : ''}>Dodaj osobę</button></section>
      ${cats(L.cfg)}${rules(L.cfg, n, false)}
      <div class="sticky"><button class="btn main" data-do="l-start" ${pool ? '' : 'disabled'}>Rozdaj karty</button></div></main>`;
  }
  if (L.ph === 'podaj') {
    const i = L.i, c = G.cardFor(L.cfg, L.d, i);
    return `<main>${bar(`Karta ${i + 1} z ${n}`, 'l-stop')}<div class="stage" data-k="pass${i}"><h2 class="big">${lname(i)}</h2><p class="lead">Weź telefon i sprawdź kartę tak, żeby nikt nie widział.</p>${card(c, ui.on)}
      <div class="sticky"><button class="btn main" data-do="l-next" ${ui.seen === L.id + i ? '' : 'disabled'}>${ui.seen !== L.id + i ? 'Najpierw sprawdź kartę' : i + 1 < n ? `Dalej, podaj: ${lname(i + 1)}` : 'Wszyscy znają karty'}</button></div></div></main>`;
  }
  if (L.ph === 'gra') {
    const k = L.cfg.chaos ? 'Liczba impostorów: niespodzianka' : `${L.d.imps.length} ${pl(L.d.imps.length, 'impostor', 'impostorów', 'impostorów')} na ${n} ${pl(n, 'osobę', 'osoby', 'osób')}`;
    return `<main>${bar('Gramy', 'l-stop')}<div class="stage" data-k="play"><h2 class="big">Zaczyna ${lname(L.d.order[0])}</h2><p class="lead">Po kolei mówicie jedno słowo związane z hasłem, potem wskazujecie podejrzaną osobę. ${k}.</p>
      ${L.end ? `<div class="timer big" data-k="timer" data-end="${L.end}" data-len="${L.cfg.disc}"><i></i><span></span></div>` : ''}
      <div class="peek">${L.names.map((_, i) => `<button class="btn" data-do="l-peek" data-i="${i}">${lname(i)}: przypomnij kartę</button>`).join('')}</div>
      <div class="sticky"><button class="btn main" data-do="l-reveal">Pokaż, kto ściemniał</button></div></div></main>`;
  }
  const d = L.d;
  return `<main>${bar('Wynik', 'l-stop')}<div class="stage" data-k="end"><h2 class="big">${d.imps.length === 0 ? 'Nikt nie ściemniał' : d.imps.length === n ? 'Wszyscy ściemniali' : d.imps.length === 1 ? `${lname(d.imps[0])} ściemnia!` : 'Ściemniali'}</h2>
    <div class="reveal"><p>Hasło: <b>${esc(d.word)}</b></p>${d.imps.length > 1 ? `<div class="who">${d.imps.map((i) => `<span>${lname(i)}</span>`).join('')}</div>` : ''}</div>
    <div class="sticky"><div class="two"><button class="btn" data-do="l-setup">Ustawienia</button><button class="btn main" data-do="l-start">Następna runda</button></div></div></div></main>`;
}

/* ------------------------------------------------------------ rysowanie ekranu */

function dialog() {
  const d = ui.dlg;
  if (!d) return '';
  const body = {
    leave: () => `<h2>Wychodzisz z pokoju?</h2><p>Zwolnisz swoje miejsce i stracisz punkty. Jeśli tylko zamkniesz stronę, miejsce poczeka.</p><div class="two"><button class="btn" data-do="close">Zostaję</button><button class="btn warnb" data-do="leave">Wychodzę</button></div>${room.S?.boss === room.me && room.S.r ? '<button class="link" data-do="lobby">Przerwij rundę i wróć do ustawień</button>' : ''}`,
    invite: () => `<h2>Zaproś do pokoju</h2>${invite()}<button class="btn" data-do="close">Zamknij</button>`,
    kick: () => `<h2>Wyprosić: ${esc(person(d.id).name)}?</h2><p>Nie wejdzie już do tego pokoju z tego urządzenia.</p><div class="two"><button class="btn" data-do="close">Nie</button><button class="btn warnb" data-do="kick-yes">Wyproś</button></div>`,
    peek: () => `<h2>${lname(d.i)}</h2>${card(G.cardFor(local.cfg, local.d, d.i), ui.on)}<button class="btn" data-do="close">Zamknij</button>`,
  }[d.k];
  return `<div class="veil" data-k="dlg"><div class="dlg" role="dialog" aria-modal="true">${body()}</div></div>`;
}

let raf = 0;
function render() { if (!raf) raf = requestAnimationFrame(now); }
function now() {
  raf = 0;
  const msgs = $('#msgs'), stick = !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
  const v = { dom: vHome, nick: vName, zasady: vRules, pokoj: vRoom, lokalnie: vLocal }[ui.view]();
  morph(root, `<div class="view" data-k="${ui.view}">${v}</div>${dialog()}<div class="toast" role="status" data-k="toast">${esc(ui.toast)}</div>`);
  const m = $('#msgs'); if (m && stick) m.scrollTop = m.scrollHeight;
  document.querySelectorAll('.qr').forEach(async (q) => {
    if (q.dataset.done === q.dataset.url) return;
    q.dataset.done = q.dataset.url;
    const { default: qr } = await import('../vendor/qr.js');
    const c = qr(0, 'M'); c.addData(q.dataset.url); c.make();
    q.innerHTML = c.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  });
  const cv = $('#cv');
  if (cv) {
    const S = room.S, mine = S.phase === 'rysowanie' && G.turnOf(S.r) === room.me;
    if (mine && (!pen || pen.cv !== cv)) {
      let t = 0; const n = S.r.idx;
      const send = () => { t = 0; if (room.S?.r?.idx === n && pen) room.drawLive(n, pen.strokes); };
      pen = new Pen(cv, { one: S.cfg.oneLine, onChange: (end) => { drawSoon(); if (end) { clearTimeout(t); send(); } else if (!t) t = setTimeout(send, 110); } });
    }
    drawSoon();
  }
  const f = ui.focus; if (f) { ui.focus = null; $(f)?.focus(); }
  clock();
}

let drawR = 0;
function drawSoon() {
  if (drawR) return;
  drawR = requestAnimationFrame(() => {
    drawR = 0;
    const cv = $('#cv'), S = room?.S;
    if (!cv || !S?.r) return;
    const layers = [];
    const total = S.r.order.length * S.r.laps;
    for (let i = 0; i < total; i++) {
      const strokes = i === S.r.idx && pen ? pen.strokes : room.ink[i] || room.live.get(i)?.filter(Boolean);
      if (strokes?.length) layers.push({ color: INK[person(S.r.order[i % S.r.order.length]).c % 20], strokes });
    }
    paint(cv, layers);
  });
}

function clock() {
  document.querySelectorAll('.timer').forEach((el) => {
    const off = ui.view === 'pokoj' ? room.off : 0;
    const left = Math.max(0, (Number(el.dataset.end) - (Date.now() + off)) / 1000);
    const S = room?.S;
    const len = Number(el.dataset.len) || { karty: 45, kolejka: S?.cfg.turn, rysowanie: S?.cfg.turn, rozmowa: S?.cfg.disc, glosowanie: 60, ostatnia: 40 }[S?.phase] || 60;
    const s = Math.ceil(Math.min(left, len));
    $('span', el).textContent = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s;
    $('i', el).style.transform = `scaleX(${Math.min(1, left / len)})`;
    el.classList.toggle('low', left <= 8);
  });
}
setInterval(() => { clock(); if (ui.view === 'pokoj' && room && room.status !== 'gra') render(); }, 250);

function floatEmo({ p, v }) {
  if (document.querySelectorAll('.fly').length > 12) return;
  const el = document.createElement('div');
  el.className = 'fly'; el.style.left = `${12 + Math.random() * 70}%`;
  el.innerHTML = `${esc(v).slice(0, 8)}<small>${esc(room.S ? person(p).name : '')}</small>`;
  document.body.append(el);
  setTimeout(() => el.remove(), 1900);
}

/* ------------------------------------------------------------ zdarzenia */

function go(next) { ui.next = next; ui.t0 = Date.now(); if (prefs.name) start(); else { ui.view = 'nick'; ui.focus = '#nick'; render(); } }
function start() { const n = ui.next; ui.t0 = Date.now(); enter(n.code, n.create); }

const DO = {
  home, nowy: () => go({ create: true, code: G.newCode() }),
  wroc: () => go({ code: mem.get('ostatni').code }),
  lokalnie: openLocal,
  zasady: () => { ui.view = 'zasady'; render(); scrollTo(0, 0); },
  otworz: () => room.reopen({ ...G.DEFAULT_CFG, ...prefs.cfg }),
  'ask-leave': () => { ui.dlg = { k: 'leave' }; render(); },
  invite: () => { ui.dlg = { k: 'invite' }; render(); },
  close: () => { ui.dlg = null; ui.on = ui.view === 'lokalnie' ? false : ui.on; render(); },
  leave,
  kick: (el) => { ui.dlg = { k: 'kick', id: el.dataset.id }; render(); },
  'kick-yes': () => { const id = ui.dlg.id; ui.dlg = null; room.act({ t: 'wyrzuc', v: id }); render(); },
  async share() {
    const url = location.origin + location.pathname + location.search + '#' + room.code;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: TITLE, text: `Dołącz do gry, kod ${room.code}`, url }); } catch { /* anulowane */ } return; }
    try { await navigator.clipboard.writeText(url); toast('Link skopiowany'); } catch { toast(`Kod pokoju: ${room.code}`); }
  },
  qr: () => { ui.qr = !ui.qr; render(); },
  start: () => room.act({ t: 'start' }),
  lobby: () => { ui.dlg = null; room.act({ t: 'lobby' }); render(); },
  zero: () => room.act({ t: 'zero' }),
  gotowe: () => { ui.on = false; room.act({ t: 'gotowe' }); },
  dalej: () => room.act({ t: 'dalej' }),
  pokaz: () => room.act({ t: 'pokaz' }),
  skip: () => room.act({ t: 'skip' }),
  cofnij: () => pen?.undo(),
  narysowane: () => { if (!pen?.strokes.length) return toast('Najpierw coś dorysuj.'); room.act({ t: 'rysunek', i: room.S.r.idx, v: pen.strokes }); },
  'cats-all': () => { const c = cfgNow(), own = c.cats.includes(CUSTOM.id) ? [CUSTOM.id] : []; setCfg({ cats: c.cats.filter((x) => x !== CUSTOM.id).length >= CATS.length ? own : [...CATS.map((x) => x.id), ...own] }); },
  'add-name': () => { keys(); local.names.push(''); local.keys.push(Math.max(...local.keys) + 1); saveLocal(); ui.focus = `[data-name="${local.names.length - 1}"]`; render(); },
  'del-name': (el) => { keys(); const i = +el.dataset.i; local.names.splice(i, 1); local.keys.splice(i, 1); saveNames(); render(); },
  'l-start': () => {
    saveNames();
    const d = G.deal(local.cfg, local.names.map((_, i) => i), local.used);
    if (!d) return;
    Object.assign(local, { d, i: 0, ph: 'podaj', id: String(Date.now()), end: 0 });
    ui.on = false; saveLocal(); render(); scrollTo(0, 0);
  },
  'l-next': () => {
    ui.on = false;
    if (++local.i >= local.names.length) { local.ph = 'gra'; local.end = local.cfg.disc ? Date.now() + local.cfg.disc * 1000 : 0; }
    saveLocal(); render(); scrollTo(0, 0);
  },
  'l-peek': (el) => { ui.on = false; ui.dlg = { k: 'peek', i: +el.dataset.i }; render(); },
  'l-reveal': () => { local.ph = 'wynik'; saveLocal(); render(); },
  'l-setup': () => { local.ph = 'sklad'; saveLocal(); render(); },
  'l-stop': () => { local.ph = 'sklad'; saveLocal(); render(); },
};
const keys = () => { if (local.keys?.length !== local.names.length) local.keys = local.names.map((_, i) => i); };
const saveNames = () => { prefs.names = local.names; savePrefs(); saveLocal(); };

root.addEventListener('click', (e) => {
  if (e.target.classList.contains('veil')) return DO.close();
  const el = e.target.closest('button');
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.do) DO[d.do](el);
  else if (d.set) setCfg({ [d.set]: JSON.parse(d.v) });
  else if (d.cat) { const c = cfgNow().cats; setCfg({ cats: c.includes(d.cat) ? c.filter((x) => x !== d.cat) : [...c, d.cat] }); if (d.cat === CUSTOM.id) ui.focus = '#custom'; }
  else if (d.vote) room.act({ t: 'glos', v: d.vote });
  else if (d.emo) room.emo(d.emo);
});

root.addEventListener('change', (e) => { if (e.target.dataset.sw) setCfg({ [e.target.dataset.sw]: e.target.checked }); });
let customT;
root.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.name) { local.names[+t.dataset.name] = t.value; saveNames(); }
  if (t.id === 'kod') t.value = G.cleanCode(t.value);
  if (t.id === 'custom') { const v = t.value; clearTimeout(customT); customT = setTimeout(() => setCfg({ custom: v }), 400); }
});

root.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.dataset.form, i = $('input', e.target), v = i.value.trim();
  if (f === 'kod') { const c = G.cleanCode(v); if (c.length < 5) return toast('Kod ma 5 liter.'); go({ code: c }); }
  else if (!v) i.focus();
  else if (f === 'nick') { prefs.name = v.slice(0, 16); savePrefs(); start(); }
  else if (f === 'slowo') {
    if (room.card && !room.card.imp && G.leaks(v, room.card.word)) return toast('To zdradza hasło. Wymyśl coś innego.');
    if (room.S.r.words.some((w) => G.norm(w.w) === G.norm(v) && w.w)) return toast('To słowo już padło.');
    room.act({ t: 'slowo', v, i: room.S.r.idx });
  } else if (f === 'zgaduje') room.act({ t: 'zgaduje', v });
  else if (f === 'czat') { room.act({ t: 'czat', v }); i.value = ''; }
});

// Karta: przytrzymanie świeci, dopóki trzymasz; krótkie stuknięcie przełącza.
let held = 0, wasOn = false, fromPointer = 0;
const seen = () => { ui.seen = ui.view === 'lokalnie' ? local.id + local.i : room?.S?.r?.id; };
root.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('[data-hold]')) return;
  held = Date.now(); wasOn = ui.on; ui.on = true; seen(); render();
});
addEventListener('pointerup', () => { if (!held) return; const long = Date.now() - held > 350; held = 0; fromPointer = Date.now(); ui.on = long ? false : !wasOn; render(); });
addEventListener('pointercancel', () => { if (held) { held = 0; ui.on = false; render(); } });
root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
root.addEventListener('click', (e) => { if (e.target.closest('[data-hold]') && Date.now() - fromPointer > 600) { ui.on = !ui.on; seen(); render(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.dlg) DO.close(); });

addEventListener('pagehide', () => room?.bye?.());
addEventListener('pageshow', (e) => { if (e.persisted) room?.back?.(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.view !== 'dom') stayAwake(); });
addEventListener('resize', drawSoon);
addEventListener('hashchange', route);

function route() {
  const c = G.cleanCode(location.hash.slice(1));
  if (c.length === 5) { if (room?.code !== c) go({ code: c }); } else if (ui.view !== 'dom' && ui.view === 'pokoj') home(); else render();
}
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
