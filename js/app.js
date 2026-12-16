import { esc, morph } from './dom.js';
import * as G from './game.js';
import { CATS, CUSTOM, parseCustom } from './words.js';
import { newIdentity, makeVault } from './net.js';
import { Room, purgeRooms } from './room.js';
import { INK, paint, Pen } from './canvas.js';

const TITLE = 'Impostor';
const $ = (s, el = document) => el.querySelector(s);
const root = $('#app');
const PUBLIC = 'https://adixsus.github.io/impostor/';
const IN_DISCORD = /^\d+\.discordsays\.(com|localhost)$/.test(location.hostname);
let D = null; // połączenie z Discordem, jeśli gra działa jako aktywność

/* ------------------------------------------------------------ pamięć przeglądarki */

const mem = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ks:' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ks:' + k, JSON.stringify(v)); } catch { /* prywatne okno */ } },
};
const was = mem.get('prefs', {});
const prefs = { name: was.name || '', cfg: {}, names: was.names || [], lcfg: {}, ...mem.get('prefs2', {}) };
const savePrefs = () => mem.set('prefs2', prefs);

const ui = { view: 'dom', on: false, word: '', toast: '', dlg: null, qr: false, sets: false, chatSeen: 0 };
let room = null;
let local = mem.get('lokalnie2', null);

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

const roomUrl = () => (D ? PUBLIC : location.origin + location.pathname + location.search) + '#' + room.code;
const brokers = () => { if (D) return D.brokers; const b = new URLSearchParams(location.search).get('broker'); return b ? b.split(',') : undefined; };

async function enter(code, create) {
  if (!crypto?.subtle) return toast('Gra online wymaga adresu https.');
  room?.shut();
  ui.view = 'pokoj'; ui.on = false; ui.qr = false; ui.sets = false; ui.word = '';
  room = { code, status: 'laczenie', S: null, links: 0 };
  history.replaceState(null, '', location.pathname + location.search + '#' + code);
  render();
  const me = await identity();
  const r = new Room({
    code, me: me.id, vault: me.vault, pub: me.pub, name: prefs.name, brokers: brokers(), auto: D && G.cleanCfg(prefs.cfg),
    onChange: () => { if (room === r) { onRoom(); render(); } },
    onEvent: (e) => { if (room === r) onEvent(e); },
  });
  room = r;
  mem.set('ostatni', { code, t: Date.now() });
  render();
  await r.open(!!create, G.cleanCfg({ ...prefs.cfg, ...create }));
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
  if (ui.dlg?.k === 'set') ui.dlg = null;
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
const secs = (n) => (n === 0 ? 'bez limitu' : n < 120 ? `${n} s` : n % 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n / 60} min`);

const BALL = '<img class="ball" src="img/kula.webp" width="180" height="180" alt="">';

const bar = (title, back, extra = '') => `<header class="bar">
  <button class="icon" data-do="${back}" aria-label="Wróć"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <h1>${title}</h1>${extra || '<span class="icon"></span>'}</header>`;

const tile = (attr, emo, title, desc, cls = '') => `<button class="menu ${cls}" ${attr}><span><b>${title}</b><small>${desc}</small></span><i aria-hidden="true">${emo}</i></button>`;

/** Co impostor wie o haśle, jako pary [etykieta, wartość]. */
const clues = (c, nameOf) => [
  c.cat && ['Kategoria', c.cat],
  c.hints?.length && [c.hints.length > 1 ? 'Skojarzenia' : 'Skojarzenie', c.hints.join(', ')],
  c.first && ['Pierwsza litera', c.first],
  c.len && ['Liczba liter', c.len],
  c.mates && ['Razem z Tobą', c.mates.length ? c.mates.map(nameOf).join(', ') : 'nikt'],
].filter(Boolean);
const clueList = (list) => (list.length ? `<dl>${list.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : '<p>Nie dostajesz żadnej wskazówki.</p>');

/** Karta z hasłem: przytrzymaj albo stuknij, żeby odkryć. */
function card(c, on, nameOf) {
  if (!c) return '<div class="card off" data-k="card"><p>Czekam na kartę…</p></div>';
  if (!on) return `<button class="card off" data-k="card" data-hold>${BALL}<p>Przytrzymaj, żeby odkryć kartę</p></button>`;
  if (c.imp) return `<button class="card imp" data-k="card" data-hold><i>🤥</i><strong>Jesteś impostorem</strong>${clueList(clues(c, nameOf))}</button>`;
  return `<button class="card lit" data-k="card" data-hold><i>🤫</i><p>Twoje hasło</p><strong class="${c.word.length > 12 ? 'long' : ''}">${esc(c.word)}</strong><p class="cat">${esc(c.cat)}</p></button>`;
}

/* ------------------------------------------------------------ ustawienia: lista wierszy, każdy otwiera swój panel */

const seg = (key, val, opts) => `<div class="seg" role="group">${opts.map(([v, t]) =>
  `<button data-set="${key}" data-v='${JSON.stringify(v)}' aria-pressed="${v === val}">${t}</button>`).join('')}</div>`;
const row = (label, ctl, note = '') => `<div class="row"><div><span class="lab">${label}</span>${note ? `<small>${note}</small>` : ''}</div>${ctl}</div>`;
const sw = (key, val, label, note) => `<label class="row sw"><div><span class="lab">${label}</span>${note ? `<small>${note}</small>` : ''}</div><input type="checkbox" data-sw="${key}" ${val ? 'checked' : ''}></label>`;

const ALL = CATS.map((c) => c.id);
const SAFE = ALL.filter((x) => x !== 'spicy');
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} i ${a.at(-1)}` : a[0] || '');

const near = () => (D ? 'Na głos' : 'Obok siebie'), far = () => (D ? 'Na piśmie' : 'Na odległość');
const SUM = {
  mode: (c) => `${c.style === 'blisko' ? near() : far()}, ${c.kind === 'rysunek' ? 'rysowanie' : 'słowa'}`,
  cats: (c) => {
    const n = c.cats.length;
    if (!n) return 'Nic nie wybrano';
    if (SAFE.every((x) => c.cats.includes(x))) return `Wszystkie${c.cats.includes('spicy') ? ', także 18+' : ''}`;
    const names = c.cats.map((id) => (id === CUSTOM.id ? CUSTOM : CATS.find((x) => x.id === id)).name);
    return n <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} i ${n - 2} ${pl(n - 2, 'inna', 'inne', 'innych')}`;
  },
  imps: (c, n) => (c.chaos ? (c.rare ? `${G.impsFor(c, Math.max(n, 3))}, czasem losowo` : 'Losowo, od zera do wszystkich') : `${G.impsFor(c, Math.max(n, 3))}${c.imps ? '' : ' (dobrane do liczby osób)'}`),
  see: (c) => {
    const s = c.see;
    if (s.other) return 'Inne hasło i o tym nie wie';
    const a = [s.cat && 'kategorię', s.assoc === 1 && 'skojarzenie', s.assoc === 2 && 'dwa skojarzenia', s.first && 'pierwszą literę', s.len && 'liczbę liter', s.mates && 'innych impostorów'].filter(Boolean);
    const t = list(a);
    return t ? t[0].toUpperCase() + t.slice(1) : 'Nic';
  },
  time: (c, n, on) => `${on && (c.style === 'zdalnie' || c.kind === 'rysunek') ? `${secs(c.turn)} na ruch, ` : ''}${c.disc ? `${secs(c.disc)} na ${on ? 'głosowanie' : 'rozmowę'}` : `${on ? 'głosowanie' : 'rozmowa'} bez limitu`}`,
};

function setRows(cfg, n, online, edit) {
  const r = (k, emo, label) => {
    const inner = `<i aria-hidden="true">${emo}</i><span><b>${label}</b><small>${esc(SUM[k](cfg, n, online))}</small></span>`;
    return edit ? `<button class="opt" data-do="sheet" data-s="${k}">${inner}<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>` : `<div class="opt">${inner}</div>`;
  };
  return `<section class="panel opts">${online ? r('mode', '🎮', 'Tryb gry') : ''}${r('cats', '🗂️', 'Kategorie')}${r('imps', '🕵️', 'Impostorzy')}${r('see', '👀', 'Co widzi impostor')}${r('time', '⏱️', 'Czas')}
    ${online ? (edit ? `<label class="opt"><i aria-hidden="true">🎯</i><span><b>Ostatnia szansa</b><small>Złapany impostor może zgadnąć hasło i wygrać</small></span><input type="checkbox" data-sw="last" ${cfg.last ? 'checked' : ''}></label>`
    : `<div class="opt"><i aria-hidden="true">🎯</i><span><b>Ostatnia szansa</b><small>${cfg.last ? 'Złapany impostor może zgadnąć hasło' : 'Wyłączona'}</small></span></div>`) : ''}</section>`;
}

const SHEET = {
  mode: (c) => `<h2>Tryb gry</h2>
    <div class="tiles">${[['style', 'blisko', D ? '🎙️' : '👥', near(), D ? 'Mówicie na kanale' : 'Mówicie na głos'], ['style', 'zdalnie', D ? '⌨️' : '📡', far(), 'Piszecie, jest czat'], ['kind', 'slowa', '💬', 'Słowa', 'Jedno słowo w kolejce'], ['kind', 'rysunek', '🎨', 'Rysowanie', 'Wspólna kartka']]
    .map(([k, v, e, t, d]) => `<button class="pickt" data-set="${k}" data-v='"${v}"' aria-pressed="${c[k] === v}"><i>${e}</i><b>${t}</b><small>${d}</small></button>`).join('')}</div>
    ${c.kind === 'rysunek' ? sw('oneLine', c.oneLine, 'Tylko jedna kreska', 'Każdy dorysowuje jedno pociągnięcie') : ''}`,
  cats: (c) => {
    const own = parseCustom(c.custom).length, n = G.wordPool(c).length;
    return `<h2>Kategorie</h2><p class="sub">${n} ${pl(n, 'hasło', 'hasła', 'haseł')} w puli</p>
      <div class="three"><button class="btn sm" data-do="cats-all">Wszystkie</button><button class="btn sm" data-do="cats-none">Żadne</button><button class="btn sm" data-do="cats-rand">Losuj 5</button></div>
      <div class="cats">${[...CATS, CUSTOM].map((x) => `<button class="cat" data-cat="${x.id}" aria-pressed="${c.cats.includes(x.id)}"><i>${x.icon}</i><span>${x.name}${x.id === CUSTOM.id && own ? ` (${own})` : ''}</span></button>`).join('')}</div>
      ${c.cats.includes(CUSTOM.id) ? `<label class="field" data-k="own"><span class="lab">Wasze hasła, po jednym w wierszu</span><small>Skojarzenia dla impostora możesz dopisać po kresce, np. Kraków | smok | obwarzanek</small>
        <textarea id="custom" rows="5" placeholder="ciocia Basia | imieniny">${esc(c.custom)}</textarea></label>` : ''}`;
  },
  imps: (c, n) => {
    const m = G.maxImps(Math.max(n, 3));
    return `<h2>Impostorzy</h2>
      ${row('Ilu impostorów', seg('imps', Math.min(c.imps, m), [[0, `Auto (${G.autoImps(Math.max(n, 3))})`], ...Array.from({ length: Math.min(5, m) }, (_, i) => [i + 1, i + 1])]), m === 1 ? 'Więcej niż jeden dopiero od 5 osób' : '')}
      ${sw('chaos', c.chaos, 'Specjalne przypadki', 'Liczba impostorów jest losowa: może nie być żadnego, a mogą być wszyscy')}
      ${c.chaos ? row('Jak często', seg('rare', c.rare, [[false, 'W każdej rundzie'], [true, 'Czasem']]), 'W głosowaniu pojawi się odpowiedź „Nie ma impostora”') : ''}`;
  },
  see: (c) => {
    const s = c.see, d = { word: 'hot dog', cat: 'Jedzenie', hints: ['stacja', 'bułka'], imps: ['x', 'y'], fake: s.other ? { x: 'hamburger' } : null };
    return `<h2>Co widzi impostor</h2>
      <div class="tiles"><button class="pickt" data-see="other" data-v="false" aria-pressed="${!s.other}"><i>🤥</i><b>Wie, kim jest</b><small>Nie zna hasła, dostaje wskazówki</small></button><button class="pickt" data-see="other" data-v="true" aria-pressed="${s.other}"><i>🫣</i><b>Nic nie wie</b><small>Dostaje podobne, ale inne hasło</small></button></div>
      ${s.other ? '' : `${sw('see.cat', s.cat, 'Kategoria')}
      ${row('Skojarzenia', `<div class="seg" role="group">${[[0, 'Brak'], [1, 'Jedno'], [2, 'Dwa']].map(([v, t]) => `<button data-see="assoc" data-v="${v}" aria-pressed="${s.assoc === v}">${t}</button>`).join('')}</div>`)}
      ${sw('see.first', s.first, 'Pierwsza litera hasła')}${sw('see.len', s.len, 'Liczba liter')}${sw('see.mates', s.mates, 'Pozostali impostorzy', 'Gdy jest ich więcej, znają się nawzajem')}`}
      <div class="demo"><small>Karta impostora, gdy hasło to „hot dog”</small>${card(G.cardFor(c, d, 'x'), true, () => 'Ola').replace('<button', '<div').replace('</button>', '</div>').replace(' data-hold', '').replace('data-k="card"', '')}</div>`;
  },
  time: (c, n, online) => `<h2>Czas</h2>
    ${online && (c.style === 'zdalnie' || c.kind === 'rysunek') ? row('Na jeden ruch', seg('turn', c.turn, [15, 30, 45, 60, 90].map((x) => [x, secs(x)]))) : ''}
    ${row(online ? 'Na rozmowę i głosowanie' : 'Na rozmowę', seg('disc', c.disc, [0, 30, 60, 90, 120, 180, 300].map((x) => [x, x ? secs(x) : 'Bez limitu'])))}`,
};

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
  if (D) {
    return `<main class="home"><div class="hero"><span class="cord"></span>${BALL}<h1>${TITLE}</h1><p>Wszyscy znają hasło. Prawie wszyscy.</p></div>
      <nav class="stack">${tile('data-do="kanal"', '🎉', 'Wejdź do gry', 'Pokój tego kanału', 'main')}${tile('data-do="zasady"', '❓', 'Jak grać?', 'Zasady w minutę')}</nav></main>`;
  }
  const last = mem.get('ostatni', null);
  const back = last && Date.now() - last.t < 12 * 3600e3 ? last.code : null;
  return `<main class="home"><div class="hero"><span class="cord"></span>${BALL}<h1>Impostor</h1><p>Wszyscy znają hasło. Prawie wszyscy.</p></div>
    <nav class="stack">
      ${back ? tile('data-do="wroc"', '🔁', `Wróć do pokoju ${back}`, 'Twoje miejsce i punkty czekają', 'main') : ''}
      ${tile('data-do="nowy"', '🎉', 'Załóż pokój', 'Każdy gra na swoim telefonie', back ? '' : 'main')}
      ${tile('data-do="dolacz"', '🔑', 'Dołącz do pokoju', 'Wpisz kod od znajomych')}
      ${tile('data-do="lokalnie"', '📱', 'Jeden telefon', 'Podajecie go sobie z ręki do ręki')}
      ${tile('data-do="zasady"', '❓', 'Jak grać?', 'Zasady w minutę')}
    </nav></main>`;
}

const vJoin = () => `<main class="mid">${bar('Dołącz do pokoju', 'home')}<form class="stack" data-form="kod">
  <label class="field"><span class="lab">Kod pokoju</span><input id="kod" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE"></label>
  <label class="field"><span class="lab">Twój nick</span><input id="nick" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" placeholder="Jak mają Cię widzieć inni?"></label>
  <button class="btn main">Wchodzę</button></form></main>`;

function vNew() {
  const n = ui.next;
  if (n.step === 1) {
    return `<main class="mid">${bar('Nowy pokój', 'home')}<h2 class="ask">Jak dziś gracie?</h2><div class="stack">
      ${tile('data-new="style" data-v="blisko"', '👥', 'Obok siebie', 'Każdy ma swoją kartę w telefonie, mówicie na głos')}
      ${tile('data-new="style" data-v="zdalnie"', '📡', 'Na odległość', 'Podpowiedzi po kolei, czat i głosowanie')}</div></main>`;
  }
  return `<main class="mid">${bar('Nowy pokój', 'krok')}<h2 class="ask">Co robicie w swojej kolejce?</h2><div class="stack">
    ${tile('data-new="kind" data-v="slowa"', '💬', 'Słowa', 'Każdy daje jedno słowo związane z hasłem')}
    ${tile('data-new="kind" data-v="rysunek"', '🎨', 'Rysowanie', 'Każdy dorysowuje coś na wspólnej kartce')}</div></main>`;
}

const vWho = () => `<main class="mid"><h2 class="ask">Kim jesteś?</h2><div class="stack">
  <div class="cats">${ui.people.map((n, i) => `<button class="cat" data-me="${esc(n)}">${ava({ name: n, c: i })}<span>${esc(n)}</span></button>`).join('')}</div>
  <form class="stack" data-form="nick"><input id="nick" maxlength="16" value="" placeholder="${ui.people.length ? 'albo wpisz inny nick' : 'Twój nick'}" aria-label="Twój nick"><button class="btn">Wchodzę</button></form></div></main>`;

const vName = () => `<main class="mid">${bar(ui.next.create ? 'Nowy pokój' : `Pokój ${ui.next.code}`, 'home')}
  <h2 class="ask">Jak mają Cię widzieć inni?</h2><form class="stack" data-form="nick">
  <input id="nick" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" placeholder="Twój nick" aria-label="Twój nick">
  <button class="btn main">${ui.next.create ? 'Załóż pokój' : 'Wchodzę'}</button></form></main>`;

const vRules = () => `<main>${bar('Jak grać?', 'home')}
  <section class="panel text"><h2>🃏 Karty</h2><p>Wszyscy dostają to samo hasło. Impostor go nie zna i musi udawać.</p>
  <h2>💬 Kolejka</h2><p>Każdy po kolei daje jedną podpowiedź: słowo albo rysunek. Zbyt oczywista pomoże impostorowi, zbyt dziwna rzuci podejrzenie na Ciebie.</p>
  <h2>🗳️ Głosowanie</h2><p>Po każdej kolejce głosujecie. Wskazujesz podejrzaną osobę albo wybierasz „Gramy dalej”. Przy remisie leci następna kolejka.</p>
  <h2>🎯 Ostatnia szansa</h2><p>Złapany impostor może jeszcze zgadnąć hasło. Jeśli trafi, wygrywa.</p>
  <h2>⭐ Specjalne przypadki</h2><p>Po włączeniu liczba impostorów jest losowa. Może nie być żadnego, a mogą nimi być wszyscy.</p>
  <h2>🏆 Punkty</h2><p>Wygrywa impostor: 2 punkty dla niego. Wygrywa ekipa: 1 punkt dla każdego. Za wskazanie impostora jest dodatkowy punkt.</p>
  <h2>🔁 Powrót do pokoju</h2><p>Po odświeżeniu albo utracie zasięgu wejdź z tym samym linkiem i wracasz na swoje miejsce. Z innego telefonu wpisz ten sam nick.</p></section>${D ? '' : '<p class="links legal"><a class="link" href="terms-of-service.html">Regulamin</a><a class="link" href="privacy-policy.html">Polityka prywatności</a></p>'}</main>`;

/* ------------------------------------------------------------ ekrany: pokój */

function vRoom() {
  const S = room.S;
  if (room.status === 'odmowa') {
    const t = { ban: 'Gospodarz wyprosił Cię z tego pokoju.', pelny: `W pokoju jest już ${G.MAX} osób.` }[room.why];
    return `<main class="mid">${bar(`Pokój ${room.code}`, 'home')}<div class="empty"><p>${t}</p><button class="btn main" data-do="nowy">Załóż własny pokój</button></div></main>`;
  }
  if (room.status === 'pusto') {
    return `<main class="mid">${bar(`Pokój ${room.code}`, 'home')}<div class="empty">${BALL}<h2>Nikogo tu teraz nie ma</h2>
      <p>Sprawdź kod albo otwórz pokój na nowo. Kod i link zostaną te same, a gdy ktoś wejdzie, zobaczysz go od razu.</p>
      <button class="btn main" data-do="otworz">Otwórz pokój ${room.code}</button></div></main>`;
  }
  if (!S || room.status !== 'gra') {
    const slow = Date.now() - ui.t0 > 9000 && !room.links;
    return `<main class="mid">${bar(`Pokój ${room.code}`, 'home')}<div class="empty">${BALL}<p>${slow ? 'Nie mogę się połączyć. Sprawdź internet. Próbuję dalej…' : room.links ? 'Szukam pokoju…' : 'Łączę…'}</p></div></main>`;
  }
  const boss = S.boss === room.me;
  const inR = S.r?.order.includes(room.me);
  const body = { lobby: vLobby, karty: vCards, kolejka: vTurns, rysowanie: vDraw, rozmowa: vTalk, glosowanie: vVote, ostatnia: vLast, wynik: vResult }[S.phase](S, boss, inR);
  const chat = S.cfg.style === 'zdalnie' && S.phase !== 'karty';
  return `<main class="room ${chat ? 'with-chat' : ''}">${bar(`Pokój ${room.code}`, 'ask-leave', `<button class="icon" data-do="invite" aria-label="Zaproś"><svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="4"/><path d="M3 20c.6-4 3.4-6 7-6s6.4 2 7 6M19 7v6M16 10h6"/></svg></button>`)}
    ${room.links ? '' : '<p class="note bad" data-k="net">Brak połączenia. Łączę ponownie…</p>'}
    ${S.r && !inR && S.phase !== 'wynik' ? '<p class="note" data-k="spec">Ta runda już trwa. Wchodzisz od następnej.</p>' : ''}
    <div class="stage" data-k="stage-${S.phase}">${body}</div>${chat ? vChat(S) : ''}</main>`;
}

const people = (S, boss) => `<ul class="people">${S.ps.map((p) => `<li data-k="${p.id}" class="${p.on ? '' : 'gone'}">${ava(p)}<span><b>${esc(p.name)}</b>
  <small>${[p.on ? '' : 'poza zasięgiem', p.id === S.boss ? 'gospodarz' : '', p.id === room.me ? 'to Ty' : '', p.score ? `${p.score} pkt` : ''].filter(Boolean).join(', ')}</small></span>
  ${boss && p.id !== room.me ? `<button class="icon sm" data-do="kick" data-id="${p.id}" aria-label="Wyproś: ${esc(p.name)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`).join('')}</ul>`;

function invite() {
  const url = roomUrl();
  return `<section class="invite"><div class="codebig" aria-label="Kod pokoju">${[...room.code].map((c) => `<span>${c}</span>`).join('')}</div>
    <div class="two"><button class="btn" data-do="share">${D ? 'Zaproś na kanał' : navigator.share && matchMedia('(pointer:coarse)').matches ? 'Wyślij link' : 'Kopiuj link'}</button><button class="btn" data-do="qr">${ui.qr ? 'Ukryj kod QR' : 'Kod QR'}</button></div>
    ${ui.qr ? `<div class="qr" data-k="qr" data-keep data-url="${esc(url)}"></div>` : ''}</section>`;
}

function vLobby(S, boss) {
  const on = S.ps.filter((p) => p.on).length;
  const pool = G.wordPool(S.cfg).length;
  return `${invite()}
    <section><div class="head"><h2>Gracze</h2><span>${on} z ${G.MAX}</span>${boss && S.ps.some((p) => p.score) ? '<button class="link" data-do="zero">Wyzeruj punkty</button>' : ''}</div>${people(S, boss)}</section>
    <section><div class="head"><h2>Ustawienia</h2></div>${setRows(S.cfg, on, true, boss)}</section>
    <div class="sticky">${boss ? `<button class="btn main" data-do="start" ${on < G.MIN || !pool ? 'disabled' : ''}>${on < G.MIN ? `Czekam na graczy (${on} z ${G.MIN})` : !pool ? 'Wybierz kategorię' : 'Zaczynamy!'}</button>` : `<p class="wait">Grę zaczyna ${esc(person(S.boss).name)}</p>`}</div>`;
}

const timer = (S) => (S.r?.end ? `<div class="timer" data-k="timer" data-end="${S.r.end}"><i></i><span></span></div>` : '');
const countImps = (S) => (S.cfg.see.other ? 'Ktoś może mieć inne hasło niż reszta' : S.r.k === null ? 'Impostorów może być zero, kilku albo wszyscy' : `${S.r.k} ${pl(S.r.k, 'impostor', 'impostorów', 'impostorów')} na ${S.r.order.length} ${pl(S.r.order.length, 'osobę', 'osoby', 'osób')}`);
const nameOf = (id) => person(id).name;
const strip = () => {
  const c = room.card;
  if (!c) return '';
  if (!ui.on) return '<button class="strip" data-hold data-k="strip"><b>Pokaż moją kartę</b></button>';
  return c.imp ? `<button class="strip imp" data-hold data-k="strip"><b>Jesteś impostorem</b><span>${clues(c, nameOf).map(([a, b]) => `${a}: ${esc(b)}`).join('<br>')}</span></button>`
    : `<button class="strip lit" data-hold data-k="strip"><b>${esc(c.word)}</b><span>${esc(c.cat)}</span></button>`;
};
const lapHead = (S, t) => `<div class="title"><h2>${t}</h2><p>${S.r.note ? (S.r.note === 'remis' ? 'Remis w głosowaniu. ' : 'Gramy dalej. ') : ''}Kolejka ${S.r.lap}. ${countImps(S)}.</p></div>`;

function vCards(S, boss, inR) {
  const r = S.r;
  const ready = r.ready.includes(room.me) || room.waiting?.('gotowe');
  const left = r.order.filter((id) => !r.ready.includes(id) && !r.gone.includes(id));
  return `<div class="title"><h2>Twoja karta</h2><p>${countImps(S)}</p></div>${inR ? card(room.card, ui.on, nameOf) : ''}
    <div class="sticky">${timer(S)}${inR && !ready ? `<button class="btn main" data-do="gotowe" ${ui.seen === r.id ? '' : 'disabled'}>${ui.seen === r.id ? 'Gotowe' : 'Najpierw sprawdź kartę'}</button>`
    : `<p class="wait">Czekamy: ${esc(left.map(nameOf).join(', '))}</p>${boss ? '<button class="link" data-do="dalej">Zacznij bez czekania</button>' : ''}`}</div>`;
}

function order(S) {
  const r = S.r, cur = G.turnOf(r), i = r.idx % r.order.length;
  return `<ol class="order">${r.order.map((id, j) => `<li class="${id === cur ? 'now' : j < i ? 'done' : ''} ${r.gone.includes(id) ? 'gone' : ''}">${ava(person(id), 'sm')}<span>${esc(nameOf(id))}</span></li>`).join('')}</ol>`;
}

function hints(S) {
  const r = S.r;
  if (!r.words.length) return '';
  return `<ul class="said panel">${r.order.map((id) => {
    const w = r.words.filter((x) => x.p === id);
    return w.length ? `<li data-k="${id}">${ava(person(id), 'sm')}<span>${esc(nameOf(id))}</span><b>${w.map((x) => (x.w ? esc(x.w) : '<i>cisza</i>')).join(', ')}</b></li>` : '';
  }).join('')}</ul>`;
}

function vTurns(S, boss) {
  const r = S.r, cur = G.turnOf(r), mine = cur === room.me;
  return `${lapHead(S, mine ? 'Twoja kolej!' : `Teraz ${esc(nameOf(cur))}`)}${strip()}${order(S)}${hints(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('slowo') ? '<p class="wait">Wysyłam…</p>' : `<form class="say" data-form="slowo" data-k="say${r.idx}"><input id="slowo" maxlength="30" autocomplete="off" placeholder="Jedno słowo" aria-label="Twoje słowo"><button class="btn main">Wyślij</button></form>`)
    : boss ? '<button class="link" data-do="dalej">Pomiń tę osobę</button>' : ''}</div>`;
}

const sheet = (S) => `<div class="sheet" data-k="sheet"><canvas id="cv" data-keep class="${S.phase === 'rysowanie' && G.turnOf(S.r) === room.me ? 'mine' : ''}"></canvas></div>
  <ul class="legend">${S.r.order.map((id) => `<li style="--c:${INK[person(id).c % 20]}">${esc(nameOf(id))}</li>`).join('')}</ul>`;

function vDraw(S, boss) {
  const cur = G.turnOf(S.r), mine = cur === room.me;
  return `${lapHead(S, mine ? (S.cfg.oneLine ? 'Dorysuj jedną kreskę' : 'Twoja kolej, rysuj!') : `Rysuje ${esc(nameOf(cur))}`)}${strip()}${sheet(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('rysunek') ? '<p class="wait">Wysyłam…</p>' : '<div class="two"><button class="btn" data-do="cofnij">Cofnij</button><button class="btn main" data-do="narysowane">Gotowe</button></div>')
    : boss ? '<button class="link" data-do="dalej">Pomiń tę osobę</button>' : ''}</div>`;
}

function vTalk(S, boss) {
  return `${lapHead(S, `Zaczyna ${esc(nameOf(S.r.order[(S.r.lap - 1) % S.r.order.length]))}`)}<p class="center">Każdy mówi na głos jedno słowo związane z hasłem. Potem głosujecie.</p>${strip()}
    <div class="sticky">${boss ? '<div class="two"><button class="btn" data-do="pokaz">Pokaż impostora</button><button class="btn main" data-do="dalej">Głosujemy</button></div>' : `<p class="wait">Głosowanie zaczyna ${esc(nameOf(S.boss))}</p>`}</div>`;
}

function vVote(S, boss, inR) {
  const r = S.r, my = room.vote;
  const opt = (id, inner, cls = '') => `<button class="pick ${cls}" data-k="${id}" data-vote="${id}" aria-pressed="${my === id}" ${!inR || id === room.me ? 'disabled' : ''}>${inner}</button>`;
  const on = S.ps.filter((p) => p.on && r.order.includes(p.id)).length;
  return `<div class="title"><h2>Kto jest impostorem?</h2><p>${inR ? 'Głos możesz zmienić, dopóki wszyscy nie zagłosują' : 'Trwa głosowanie'}</p></div>
    <div class="picks">${r.order.filter((id) => !r.gone.includes(id)).map((id) => opt(id, `${ava(person(id))}<span><b>${esc(nameOf(id))}</b><small>${esc(r.words.filter((w) => w.p === id && w.w).map((w) => w.w).join(', '))}</small></span>${r.voted.includes(id) ? '<em aria-label="głos oddany">✓</em>' : ''}`)).join('')}
    ${S.cfg.chaos ? opt('nikt', '<i>😇</i><span><b>Nie ma impostora</b></span>', 'alt') : ''}
    ${r.lap < G.MAX_LAPS ? opt('dalej', '<i>⏭️</i><span><b>Gramy dalej</b><small>Jeszcze jedna kolejka</small></span>', 'alt') : ''}</div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}<p class="wait">Głosy: ${r.voted.length} z ${on}</p>${boss ? `<div class="links"><button class="link" data-do="dalej">Zakończ głosowanie</button>${S.cfg.style === 'blisko' ? '<button class="link" data-do="pokaz">Pokaż impostora</button>' : ''}</div>` : ''}</div>`;
}

function vLast(S, boss) {
  const r = S.r, mine = r.accused === room.me, n = esc(nameOf(r.accused));
  return `<div class="title"><h2>${mine ? 'Wpadka! Masz ostatnią szansę' : `${n} to impostor!`}</h2><p>${mine ? 'Zgadnij hasło reszty, a wygrasz' : 'Jeśli teraz zgadnie hasło, i tak wygra'}</p></div>${hints(S)}${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}${mine ? '<form class="say" data-form="zgaduje"><input id="zgaduje" maxlength="40" autocomplete="off" placeholder="Jakie to hasło?" aria-label="Hasło"><button class="btn main">Zgaduję</button></form>' : `<p class="wait">${n} myśli…</p>${boss ? '<button class="link" data-do="dalej">Nie czekamy</button>' : ''}`}</div>`;
}

const END = {
  zlapany: ['🎉', 'Ekipa wygrywa!', (o) => (o.guess ? `Impostor strzela: „${o.guess}”. Pudło.` : 'Impostor wpada.')],
  zgadl: ['🤥', 'Impostor wygrywa!', (o) => `Wpada, ale zgaduje hasło: „${o.guess}”.`],
  uciekl: ['🤥', 'Impostor wygrywa!', (o, acc) => (acc ? `Wskazaliście kogoś innego: ${acc}.` : 'Nikt go nie wskazał.')],
  'nikt-dobrze': ['😇', 'Ekipa wygrywa!', () => 'Nie było impostora i nie daliście się nabrać.'],
  'nikt-zle': ['😇', 'Nie było impostora!', (o, acc) => (acc ? `A wskazaliście: ${acc}.` : 'Same niewinne osoby.')],
  wszyscy: ['🤯', 'Wszyscy byli impostorami!', () => 'Nikt nie znał hasła. Ładnie udawaliście.'],
  odkryty: ['👀', 'Karty na stół', () => ''],
  nawial: ['🏃', 'Impostor zwiał!', () => 'Wyszedł z pokoju, więc runda się kończy.'],
};

function vResult(S, boss) {
  const r = S.r, o = r.out;
  const acc = r.accused && r.accused !== 'nikt' ? nameOf(r.accused) : '';
  const [e, t, d] = END[o.how];
  const votes = Object.entries(o.votes);
  const on = S.ps.filter((p) => p.on).length;
  const tab = [...S.ps].sort((a, b) => b.score - a.score);
  const fakes = o.fake ? [...new Set(Object.values(o.fake))] : [];
  const vn = (x) => (x === 'nikt' ? 'nie ma impostora' : x === 'dalej' ? 'gramy dalej' : esc(nameOf(x)));
  return `<div class="title end"><i>${e}</i><h2>${t}</h2><p>${esc(d(o, acc))}</p></div>
    <div class="reveal"><div><small>Hasło</small><b>${esc(o.word)}</b>${fakes.length ? `<small>${fakes.length > 1 ? 'Inne hasła' : 'Hasło impostora'}: ${esc(fakes.join(', '))}</small>` : ''}</div>
      <div><small>${o.imps.length === 1 ? 'Impostor' : o.imps.length ? 'Impostorzy' : 'Impostorzy: brak'}</small><div class="who">${o.imps.map((id) => `<span>${ava(person(id), 'sm')}${esc(nameOf(id))}</span>`).join('')}</div></div></div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : hints(S)}
    ${votes.length ? `<section><div class="head"><h2>Głosy</h2></div><ul class="votes panel">${votes.map(([a, b]) => `<li><span>${esc(nameOf(a))}</span><b class="${o.imps.includes(b) || (b === 'nikt' && !o.imps.length) ? 'ok' : ''}">${vn(b)}</b></li>`).join('')}</ul></section>` : ''}
    <section><div class="head"><h2>Punkty</h2></div><ul class="score panel">${tab.map((p) => `<li data-k="${p.id}">${ava(p, 'sm')}<span>${esc(p.name)}</span>${o.pts[p.id] ? `<em>+${o.pts[p.id]}</em>` : ''}<b>${p.score}</b></li>`).join('')}</ul></section>
    <div class="sticky">${boss ? `<div class="two"><button class="btn" data-do="lobby">Ustawienia</button><button class="btn main" data-do="start" ${on < G.MIN ? 'disabled' : ''}>${on < G.MIN ? 'Za mało osób' : 'Następna runda'}</button></div>` : `<p class="wait">Następną rundę zaczyna ${esc(nameOf(S.boss))}</p>`}</div>`;
}

const EMO = ['😂', '🤨', '😱', '👏', '🤥', '🔥'];
function vChat(S) {
  return `<aside class="chat panel" data-k="chat"><h2>Czat</h2><div class="msgs" id="msgs">${S.chat.map((m) => (m.sys ? `<p class="sys" data-k="m${m.n}">${esc(m.sys)}</p>` : `<p data-k="m${m.n}"><b style="--c:${INK[m.c % 20]}">${esc(m.nm)}</b>${esc(m.t)}</p>`)).join('')}</div>
    <div class="emo">${EMO.map((e) => `<button data-emo="${e}" aria-label="Reakcja ${e}">${e}</button>`).join('')}</div>
    <form data-form="czat"><input id="czat" maxlength="200" autocomplete="off" placeholder="Napisz coś" aria-label="Wiadomość"><button class="btn">Wyślij</button></form></aside>`;
}

/* ------------------------------------------------------------ jeden telefon */

const saveLocal = () => mem.set('lokalnie2', local);
function openLocal() {
  if (!local) local = { names: prefs.names.length ? prefs.names : ['', '', ''], cfg: G.cleanCfg({ ...prefs.lcfg }, { ...G.DEFAULT_CFG, style: 'blisko', kind: 'slowa', disc: 0 }), ph: 'sklad', used: [] };
  ui.view = 'lokalnie'; ui.on = false; stayAwake(); render();
}
const lraw = (i) => local.names[i].trim() || `Gracz ${i + 1}`;
const lname = (i) => esc(lraw(i));

function vLocal() {
  const L = local, n = L.names.length;
  if (L.ph === 'sklad') {
    const pool = G.wordPool(L.cfg).length;
    return `<main>${bar('Jeden telefon', 'home')}<div class="stage" data-k="crew">
      <section><div class="head"><h2>Gracze</h2><span>${n} ${pl(n, 'osoba', 'osoby', 'osób')}</span></div>
        <div class="names">${L.names.map((x, i) => `<div data-k="n${L.keys?.[i] ?? i}"><input data-name="${i}" maxlength="16" value="${esc(x)}" placeholder="Gracz ${i + 1}" aria-label="Imię gracza ${i + 1}"><button class="icon sm" data-do="del-name" data-i="${i}" aria-label="Usuń" ${n <= 3 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}</div>
        <button class="btn" data-do="add-name" ${n >= 20 ? 'disabled' : ''}>Dodaj osobę</button></section>
      <section><div class="head"><h2>Ustawienia</h2></div>${setRows(L.cfg, n, false, true)}</section>
      <div class="sticky"><button class="btn main" data-do="l-start" ${pool ? '' : 'disabled'}>${pool ? 'Rozdaj karty' : 'Wybierz kategorię'}</button></div></div></main>`;
  }
  if (L.ph === 'podaj') {
    const i = L.i, c = G.cardFor(L.cfg, L.d, i);
    return `<main>${bar(`Karta ${i + 1} z ${n}`, 'l-stop')}<div class="stage" data-k="pass${i}"><div class="title"><h2>${lname(i)}</h2><p>Weź telefon i sprawdź kartę tak, żeby nikt nie widział</p></div>${card(c, ui.on, lraw)}
      <div class="sticky"><button class="btn main" data-do="l-next" ${ui.seen === L.id + i ? '' : 'disabled'}>${ui.seen !== L.id + i ? 'Najpierw sprawdź kartę' : i + 1 < n ? `Dalej: ${lname(i + 1)}` : 'Wszyscy znają karty'}</button></div></div></main>`;
  }
  const k = L.cfg.see.other ? 'Ktoś może mieć inne hasło niż reszta' : L.cfg.chaos ? 'Impostorów może być zero, kilku albo wszyscy' : `${L.d.imps.length} ${pl(L.d.imps.length, 'impostor', 'impostorów', 'impostorów')} na ${n} ${pl(n, 'osobę', 'osoby', 'osób')}`;
  if (L.ph === 'gra') {
    return `<main>${bar('Gramy', 'l-stop')}<div class="stage" data-k="play"><div class="title"><h2>Zaczyna ${lname(L.d.order[0])}</h2><p>${k}</p></div>
      <p class="center">Każdy mówi jedno słowo związane z hasłem. Po kolejce wskazujecie impostora albo gracie dalej.</p>
      ${L.end ? `<div class="timer big" data-k="timer" data-end="${L.end}" data-len="${L.cfg.disc}"><i></i><span></span></div>` : ''}
      <section><div class="head"><h2>Przypomnij kartę</h2></div><div class="peek">${L.names.map((_, i) => `<button class="btn sm" data-do="l-peek" data-i="${i}">${lname(i)}</button>`).join('')}</div></section>
      <div class="sticky"><button class="btn main" data-do="l-reveal">Pokaż impostora</button></div></div></main>`;
  }
  const d = L.d, fakes = d.fake ? [...new Set(Object.values(d.fake))] : [];
  return `<main>${bar('Wynik', 'l-stop')}<div class="stage" data-k="end"><div class="title end"><i>${d.imps.length === 0 ? '😇' : d.imps.length === n ? '🤯' : '👀'}</i><h2>${d.imps.length === 0 ? 'Nie było impostora!' : d.imps.length === n ? 'Wszyscy byli impostorami!' : d.imps.length === 1 ? `${lname(d.imps[0])} to impostor!` : 'Impostorzy na scenę!'}</h2></div>
    <div class="reveal"><div><small>Hasło</small><b>${esc(d.word)}</b>${fakes.length ? `<small>${fakes.length > 1 ? 'Inne hasła' : 'Hasło impostora'}: ${esc(fakes.join(', '))}</small>` : ''}</div>${d.imps.length > 1 ? `<div><small>Impostorzy</small><div class="who">${d.imps.map((i) => `<span>${lname(i)}</span>`).join('')}</div></div>` : ''}</div>
    <div class="sticky"><div class="two"><button class="btn" data-do="l-setup">Ustawienia</button><button class="btn main" data-do="l-start">Następna runda</button></div></div></div></main>`;
}

/* ------------------------------------------------------------ rysowanie ekranu */

function dialog() {
  const d = ui.dlg;
  if (!d) return '';
  if (d.k === 'set') {
    const online = ui.view === 'pokoj';
    if (online && (room.S?.phase !== 'lobby' || room.S.boss !== room.me)) { ui.dlg = null; return ''; }
    const n = online ? room.S.ps.filter((p) => p.on).length : local.names.length;
    return `<div class="veil low" data-k="dlg"><div class="dlg big" role="dialog" aria-modal="true" data-k="set-${d.s}"><div class="scroll">${SHEET[d.s](cfgNow(), n, online)}</div><button class="btn main" data-do="close">Gotowe</button></div></div>`;
  }
  const body = {
    leave: () => `<h2>Wychodzisz z pokoju?</h2><p>Zwolnisz swoje miejsce i stracisz punkty. Jeśli tylko zamkniesz stronę, miejsce poczeka.</p><div class="two"><button class="btn" data-do="close">Zostaję</button><button class="btn main" data-do="leave">Wychodzę</button></div>${room.S?.boss === room.me && room.S.r ? '<button class="link" data-do="lobby">Przerwij rundę i wróć do ustawień</button>' : ''}`,
    invite: () => `<h2>Zaproś do pokoju</h2>${invite()}<button class="btn" data-do="close">Zamknij</button>`,
    kick: () => `<h2>Wyprosić: ${esc(nameOf(d.id))}?</h2><p>Nie wejdzie już do tego pokoju z tego urządzenia.</p><div class="two"><button class="btn" data-do="close">Nie</button><button class="btn main" data-do="kick-yes">Wyproś</button></div>`,
    peek: () => `<h2>${lname(d.i)}</h2>${card(G.cardFor(local.cfg, local.d, d.i), ui.on, lraw)}<button class="btn" data-do="close">Zamknij</button>`,
  }[d.k];
  return `<div class="veil" data-k="dlg"><div class="dlg" role="dialog" aria-modal="true" data-k="d-${d.k}">${body()}</div></div>`;
}

// Schowana karta nie dostaje klatek, więc po chwili rysujemy i bez nich.
let raf = 0, late = 0;
function render() { if (!raf) { raf = requestAnimationFrame(now); late = setTimeout(now, 250); } }
function now() {
  cancelAnimationFrame(raf); clearTimeout(late); raf = 0;
  const msgs = $('#msgs'), stick = !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
  const v = { dom: vHome, nick: vName, dolacz: vJoin, nowy: vNew, kto: vWho, laduje: () => `<main class="mid"><div class="empty">${BALL}<p>Łączę z Discordem…</p></div></main>`, zasady: vRules, pokoj: vRoom, lokalnie: vLocal }[ui.view]();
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
    const total = Math.max(S.r.idx + 1, room.ink.length);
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
    const len = Number(el.dataset.len) || { karty: 45, kolejka: S?.cfg.turn, rysowanie: S?.cfg.turn, glosowanie: S?.cfg.disc, ostatnia: 40 }[S?.phase] || 60;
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

function go(next) { ui.next = next; ui.t0 = Date.now(); ui.dlg = null; if (prefs.name) start(); else { ui.view = 'nick'; ui.focus = '#nick'; render(); } }
function start() { const n = ui.next; ui.t0 = Date.now(); enter(n.code, n.create); }

const DO = {
  home, kanal: () => channel(),
  nowy: () => { room?.shut?.(); room = null; ui.next = { step: 1, create: {}, code: G.newCode() }; ui.view = 'nowy'; render(); scrollTo(0, 0); },
  krok: () => { ui.next.step = 1; render(); },
  dolacz: () => { ui.view = 'dolacz'; ui.focus = '#kod'; render(); scrollTo(0, 0); },
  sheet: (el) => { ui.dlg = { k: 'set', s: el.dataset.s }; render(); },
  wroc: () => go({ code: mem.get('ostatni').code }),
  lokalnie: openLocal,
  zasady: () => { ui.view = 'zasady'; render(); scrollTo(0, 0); },
  otworz: () => room.reopen(G.cleanCfg(prefs.cfg)),
  'ask-leave': () => { ui.dlg = { k: 'leave' }; render(); },
  invite: () => { ui.dlg = { k: 'invite' }; render(); },
  close: () => { ui.dlg = null; ui.on = ui.view === 'lokalnie' ? false : ui.on; render(); },
  leave,
  kick: (el) => { ui.dlg = { k: 'kick', id: el.dataset.id }; render(); },
  'kick-yes': () => { const id = ui.dlg.id; ui.dlg = null; room.act({ t: 'wyrzuc', v: id }); render(); },
  async share() {
    if (D) { try { await D.invite(); } catch { toast('Nie możesz tu zapraszać. Podaj kod pokoju.'); } return; }
    const url = roomUrl();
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
  cofnij: () => pen?.undo(),
  narysowane: () => { if (!pen?.strokes.length) return toast('Najpierw coś dorysuj.'); room.act({ t: 'rysunek', i: room.S.r.idx, v: pen.strokes }); },
  'cats-all': () => setCfg({ cats: [...SAFE, ...cfgNow().cats.filter((x) => x === 'spicy' || x === CUSTOM.id)] }),
  'cats-none': () => setCfg({ cats: [] }),
  'cats-rand': () => setCfg({ cats: G.shuffle(SAFE).slice(0, 5) }),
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
  else if (d.new) { ui.next.create[d.new] = d.v; if (d.new === 'style') { ui.next.create.disc = d.v === 'blisko' ? 0 : 90; ui.next.step = 2; render(); } else go(ui.next); }
  else if (d.see) setCfg({ see: { [d.see]: JSON.parse(d.v) } });
  else if (d.set) setCfg({ [d.set]: JSON.parse(d.v) });
  else if (d.cat) { const c = cfgNow().cats; setCfg({ cats: c.includes(d.cat) ? c.filter((x) => x !== d.cat) : [...c, d.cat] }); if (d.cat === CUSTOM.id) ui.focus = '#custom'; }
  else if (d.me) { prefs.name = d.me; savePrefs(); channel(); }
  else if (d.vote) room.act({ t: 'glos', v: d.vote });
  else if (d.emo) room.emo(d.emo);
});

root.addEventListener('change', (e) => { const k = e.target.dataset.sw, v = e.target.checked; if (k) setCfg(k.startsWith('see.') ? { see: { [k.slice(4)]: v } } : { [k]: v }); });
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
  if (f === 'kod') {
    const c = G.cleanCode(v), n = $('#nick').value.trim();
    if (c.length < 5) { i.focus(); return toast('Kod ma 5 liter.'); }
    if (!n) return $('#nick').focus();
    prefs.name = n.slice(0, 16); savePrefs(); go({ code: c });
  }
  else if (!v) i.focus();
  else if (f === 'nick') { prefs.name = v.slice(0, 16); savePrefs(); if (D) channel(); else start(); }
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
addEventListener('hashchange', () => { if (!IN_DISCORD) route(); });

function route() {
  const c = G.cleanCode(location.hash.slice(1));
  if (c.length === 5) { if (room?.code !== c) go({ code: c }); } else if (ui.view !== 'dom' && ui.view === 'pokoj') home(); else render();
}
/** Wejście do pokoju kanału. Za pierwszym razem pytamy, kim jesteś. */
async function channel() {
  if (!prefs.name) {
    ui.people = await D.people();
    if (ui.people.length !== 1) { ui.view = 'kto'; return render(); }
    [prefs.name] = ui.people; savePrefs();
  }
  go({ code: D.code });
}

purgeRooms();
if (IN_DISCORD) {
  ui.view = 'laduje'; render();
  import('./discord.js').then((m) => m.startDiscord()).then((d) => { D = d; return channel(); })
    .catch((e) => { console.error(e); ui.view = 'laduje'; toast('Nie udało się połączyć z Discordem. Zamknij aktywność i otwórz ją ponownie.'); });
} else route();
if (!IN_DISCORD && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
