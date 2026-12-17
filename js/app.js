import { esc, morph } from './dom.js?v=20';
import * as G from './game.js?v=20';
import { CATS, CUSTOM, WORDS, catName, parseCustom } from './words.js?v=20';
import { T, L, setLang } from './i18n.js?v=20';
import { newIdentity, makeVault, idOf } from './net.js?v=20';
import { Room, purgeRooms } from './room.js?v=20';
import { INK, paint, Pen } from './canvas.js?v=20';
import { countStart, countRound, modeOf, counting, setCounting } from './stats.js?v=20';
import { sfx, wake, setSound, snap, cues, drums, DRUM } from './sound.js?v=20';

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
setLang(mem.get('jezyk', null));
const prefs = { name: was.name || '', cfg: {}, names: was.names || [], lcfg: {}, ...mem.get('prefs2', {}) };
const savePrefs = () => mem.set('prefs2', prefs);

const ui = { view: 'dom', on: false, word: '', toast: '', dlg: null, qr: false, sets: false, chatSeen: 0 };
let loud = mem.get('dzwiek', true); // dźwięki włącza i wycisza każdy u siebie
setSound(loud);
let room = null;
let local = mem.get('lokalnie2', null);
if (local?.cfg && !local.cfg.lang) local = null;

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
  const real = await idOf(id.pub); // starsze wersje gry losowały id
  if (id.id !== real) { id.id = real; mem.set('gracz' + slot, id); }
  who = { ...id, vault: await makeVault(id) };
  return who;
}

/* ------------------------------------------------------------ pokój */

const roomUrl = () => (D ? PUBLIC : location.origin + location.pathname + location.search) + '#' + room.code;
const brokers = () => { if (D) return D.brokers; const b = new URLSearchParams(location.search).get('broker'); return b ? b.split(',') : undefined; };

async function enter(code, create) {
  if (!crypto?.subtle) return toast(T('Gra online wymaga adresu https.'));
  room?.shut();
  ui.view = 'pokoj'; ui.on = false; ui.qr = false; ui.sets = false; ui.word = ''; ui.drum = 0; heard = null;
  room = { code, status: 'laczenie', S: null, links: 0 };
  history.replaceState(null, '', location.pathname + location.search + '#' + code);
  render();
  const me = await identity();
  const r = new Room({
    code, me: me.id, vault: me.vault, pub: me.pub, name: prefs.name, av: D ? prefs.av : null, brokers: brokers(), auto: D && G.cleanCfg({ ...prefs.cfg, lang: L(), safe: true }),
    onChange: () => { if (room === r) { onRoom(); render(); } },
    onEvent: (e) => { if (room === r) onEvent(e); },
  });
  room = r;
  mem.set('ostatni', { code, t: Date.now() });
  render();
  await r.open(!!create, G.cleanCfg({ ...prefs.cfg, lang: L(), ...create }));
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

let heard = null, drumT = 0;
/** Gra to, co się właśnie wydarzyło. Przy odsłonięciu ekran czeka na koniec werbla, u wszystkich tak samo. */
function listen(S) {
  const s = snap(S, room.me), old = heard;
  heard = s;
  for (const [id, at] of cues(old, s)) sfx(id, { at });
  if (drums(old, s)) drum();
  if (room.hosting && old?.code === s.code && old.rid === s.rid && old.ph !== 'wynik' && s.ph === 'wynik') countRound(modeOf(S.cfg));
}
function drum() { ui.drum = Date.now() + DRUM * 1000; clearTimeout(drumT); drumT = setTimeout(render, DRUM * 1000 + 20); }
const vDrum = () => `<div class="stage" data-k="drum"><div class="empty drum">${BALL}<h2>${T('Odsłaniamy karty…')}</h2></div></div>`;

let lastKey = '', pen = null;
function onRoom() {
  const S = room.S;
  if (!S) return;
  listen(S);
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
  document.title = mine ? T('Twoja kolej!') : S.phase === 'glosowanie' ? T('Głosowanie') : TITLE;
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
  return p || { name: T('Ktoś'), c: 19 };
};
const noAv = new Set(); // awatary, których nie udało się wczytać
const ava = (p, cls = '') => {
  const av = G.cleanAv(p.av);
  return `<span class="ava ${cls} ${av && !noAv.has(av) ? 'img' : ''}" style="--c:${INK[p.c % 20]}">${esc([...p.name][0]?.toUpperCase() || '?')}${av && !noAv.has(av) ? `<img src="https://cdn.discordapp.com/avatars/${av}.webp?size=96" data-av="${av}" alt="" draggable="false">` : ''}</span>`;
};
const pl = (n, a, b, c) => (L() === 'en' ? T(n === 1 ? a : c) : n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const secs = (n) => (n === 0 ? 'bez limitu' : n < 120 ? `${n} s` : n % 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n / 60} min`);

const BALL = '<img class="ball" src="img/kula.webp" width="180" height="180" alt="">';

// Przycisk pokazujemy tylko tam, gdzie przeglądarka albo Discord na to pozwala.
const FULL = document.fullscreenEnabled && matchMedia('(hover: hover) and (min-width: 700px)').matches;
const bar = (title, back, extra = '') => `<header class="bar">
  <button class="icon" data-do="${back}" aria-label="${T('Wróć')}"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <h1>${title}</h1>${extra || '<span class="icon"></span>'}</header>`;

const soundBtn = () => `<button class="icon" data-do="dzwiek" aria-label="${loud ? T('Wycisz dźwięki') : T('Włącz dźwięki')}"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${loud ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11' : 'M16 9.5l5 5M21 9.5l-5 5'}"/></svg></button>`;

const tile = (attr, emo, title, desc, cls = '') => `<button class="menu ${cls}" ${attr}><span><b>${title}</b><small>${desc}</small></span><i aria-hidden="true">${emo}</i></button>`;

/** Co impostor wie o haśle, jako pary [etykieta, wartość]. */
const clues = (c, nameOf) => [
  c.cat && [T('Kategoria'), catName(c.cat, c.lang)],
  c.hints?.length && [c.hints.length > 1 ? T('Skojarzenia') : T('Skojarzenie'), c.hints.join(', ')],
  c.first && [T('Pierwsza litera'), c.first],
  c.len && [T('Liczba liter'), c.len.length > 1 ? T('{0} słowa: {1}', c.len.length, c.len.join(' + ')) : c.len[0]],
  c.mates && [T('Razem z Tobą'), c.mates.length ? c.mates.map(nameOf).join(', ') : T('nikt')],
].filter(Boolean);
const clueList = (list) => (list.length ? `<dl>${list.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : `<p>${T('Nie dostajesz żadnej wskazówki.')}</p>`);

/** Karta z hasłem: przytrzymaj albo stuknij, żeby odkryć. */
function card(c, on, nameOf) {
  if (!c) return `<div class="card off" data-k="card"><p>${T('Czekam na kartę…')}</p></div>`;
  if (!on) return `<button class="card off" data-k="card" data-hold>${BALL}<p>${T('Przytrzymaj, żeby odkryć kartę')}</p></button>`;
  if (c.imp) return `<button class="card imp" data-k="card" data-hold><i>🤥</i><strong>${T('Jesteś impostorem')}</strong>${clueList(clues(c, nameOf))}</button>`;
  return `<button class="card lit" data-k="card" data-hold><i>🤫</i><p>${T('Twoje hasło')}</p><strong class="${c.word.length > 12 ? 'long' : ''}">${esc(c.word)}</strong><p class="cat">${esc(catName(c.cat, c.lang))}</p></button>`;
}

/* ------------------------------------------------------------ ustawienia: lista wierszy, każdy otwiera swój panel */

const seg = (key, val, opts) => `<div class="seg" role="group">${opts.map(([v, t]) =>
  `<button data-set="${key}" data-v='${JSON.stringify(v)}' aria-pressed="${v === val}">${t}</button>`).join('')}</div>`;
const row = (label, ctl, note = '') => `<div class="row"><div><span class="lab">${label}</span>${note ? `<small>${note}</small>` : ''}</div>${ctl}</div>`;
const sw = (key, val, label, note) => `<label class="row sw"><div><span class="lab">${label}</span>${note ? `<small>${note}</small>` : ''}</div><input type="checkbox" data-sw="${key}" ${val ? 'checked' : ''}></label>`;

const ALL = CATS.map((c) => c.id);
const SAFE = ALL.filter((x) => x !== 'spicy');
const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + T(' i ') + a.at(-1) : a[0] || '');

const near = () => (D ? T('Na głos') : T('Obok siebie')), far = () => (D ? T('Na piśmie') : T('Na odległość'));
const SUM = {
  mode: (c) => `${c.style === 'blisko' ? near() : far()}, ${T(c.kind === 'rysunek' ? 'rysowanie' : 'słowa')}`,
  cats: (c) => {
    const n = c.cats.length;
    if (!n) return T('Nic nie wybrano');
    if (SAFE.every((x) => c.cats.includes(x))) return T('Wszystkie') + (c.cats.includes('spicy') ? T(', także 18+') : '');
    const names = c.cats.map((id) => catName(id, c.lang));
    return n <= 3 ? names.join(', ') : T('{0} i {1} {2}', names.slice(0, 2).join(', '), n - 2, pl(n - 2, 'inna', 'inne', 'innych'));
  },
  imps: (c, n) => (c.chaos ? (c.rare ? G.impsFor(c, Math.max(n, 3)) + T(', czasem losowo') : T('Losowo, od zera do wszystkich')) : `${G.impsFor(c, Math.max(n, 3))}${c.imps ? '' : T(' (dobrane do liczby osób)')}`),
  see: (c) => {
    const s = c.see;
    if (s.other) return T('Inne hasło i o tym nie wie');
    const a = [s.cat && T('kategorię'), s.assoc === 1 && 'skojarzenie', s.assoc === 2 && T('dwa skojarzenia'), s.first && T('pierwszą literę'), s.len && T('liczbę liter'), s.mates && T('innych impostorów')].filter(Boolean);
    const t = list(a);
    return t ? t[0].toUpperCase() + t.slice(1) : T('Nic');
  },
  time: (c, n, on) => `${on && (c.style === 'zdalnie' || c.kind === 'rysunek') ? T('{0} na ruch, ', secs(c.turn)) : ''}${c.disc ? T(on ? '{0} na głosowanie' : '{0} na rozmowę', secs(c.disc)) : T(on ? T('głosowanie bez limitu') : T('rozmowa bez limitu'))}`,
};

const langSeg = () => `<div class="lang" role="group" aria-label="Język / Language">${[['pl', 'PL'], ['en', 'EN']].map(([v, t]) => `<button data-lang="${v}" aria-pressed="${L() === v}" lang="${v}" aria-label="${v === 'pl' ? 'Polski' : 'English'}">${t}</button>`).join('')}</div>`;
function setRows(cfg, n, online, edit) {
  const r = (k, emo, label) => {
    const inner = `<i aria-hidden="true">${emo}</i><span><b>${label}</b><small>${k === 'cats' && cfg.lang !== L() ? `${cfg.lang === 'en' ? 'English' : 'Polski'}: ` : ''}${esc(SUM[k](cfg, n, online))}</small></span>`;
    return edit ? `<button class="opt" data-do="sheet" data-s="${k}">${inner}<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>` : `<div class="opt">${inner}</div>`;
  };
  return `<section class="panel opts">${online ? r('mode', '🎮', T('Tryb gry')) : ''}${r('cats', '🗂️', T('Kategorie'))}${r('imps', '🕵️', T('Impostorzy'))}${r('see', '👀', T('Co widzi impostor'))}${r('time', '⏱️', T('Czas'))}
    ${online ? (edit ? `<label class="opt"><i aria-hidden="true">🎯</i><span><b>${T('Ostatnia szansa')}</b><small>${T('Złapany impostor może zgadnąć hasło i wygrać')}</small></span><input type="checkbox" data-sw="last" ${cfg.last ? 'checked' : ''}></label>`
    : `<div class="opt"><i aria-hidden="true">🎯</i><span><b>${T('Ostatnia szansa')}</b><small>${cfg.last ? T('Złapany impostor może zgadnąć hasło') : T('Wyłączona')}</small></span></div>`) : ''}
    <div class="opt"><i aria-hidden="true">🌐</i><span><b>${T('Język')}</b><small>${T('Tylko na tym urządzeniu')}</small></span>${langSeg()}</div></section>`;
}

const SHEET = {
  mode: (c) => `<h2>${T('Tryb gry')}</h2>
    <div class="tiles">${[['style', 'blisko', D ? '🎙️' : '👥', near(), D ? T('Mówicie na kanale') : T('Mówicie na głos')], ['style', 'zdalnie', D ? '⌨️' : '📡', far(), T('Piszecie, jest czat')], ['kind', 'slowa', '💬', T('Słowa'), T('Jedno słowo w kolejce')], ['kind', 'rysunek', '🎨', T('Rysowanie'), T('Wspólna kartka')]]
    .map(([k, v, e, t, d]) => `<button class="pickt" data-set="${k}" data-v='"${v}"' aria-pressed="${c[k] === v}"><i>${e}</i><b>${t}</b><small>${d}</small></button>`).join('')}</div>
    ${c.kind === 'rysunek' ? sw('oneLine', c.oneLine, T('Tylko jedna kreska'), T('Każdy dorysowuje jedno pociągnięcie')) : ''}`,
  cats: (c) => {
    const own = parseCustom(c.custom).length, n = G.wordPool(c).length;
    return `<h2>${T('Kategorie')}</h2><p class="sub">${T('{0} {1} w puli', n, pl(n, 'hasło', 'hasła', 'haseł'))}</p>
      ${row(T('Język haseł'), seg('lang', c.lang, [['pl', 'Polski'], ['en', 'English']]))}
      <div class="three"><button class="btn sm" data-do="cats-all">${T('Wszystkie')}</button><button class="btn sm" data-do="cats-none">${T('Żadne')}</button><button class="btn sm" data-do="cats-rand">${T('Losuj 5')}</button></div>
      <div class="cats">${[...(WORDS[c.lang] || CATS).filter((x) => !(c.safe && x.id === G.ADULT)), CUSTOM].map((x) => `<button class="cat" data-cat="${x.id}" aria-pressed="${c.cats.includes(x.id)}"><i>${x.icon}</i><span>${catName(x.id, c.lang)}${x.id === CUSTOM.id && own ? ` (${own})` : ''}</span></button>`).join('')}</div>
      ${c.cats.includes(CUSTOM.id) ? `<label class="field" data-k="own"><span class="lab">${T('Wasze hasła, po jednym w wierszu')}</span><small>${T('Skojarzenia dla impostora możesz dopisać po kresce, np. Kraków | smok | obwarzanek')}</small>
        <textarea id="custom" rows="5" placeholder="${T('ciocia Basia | imieniny')}">${esc(c.custom)}</textarea></label>` : ''}`;
  },
  imps: (c, n) => {
    const m = G.maxImps(Math.max(n, 3));
    return `<h2>${T('Impostorzy')}</h2>
      ${row(T('Ilu impostorów'), seg('imps', Math.min(c.imps, m), [[0, `Auto (${G.autoImps(Math.max(n, 3))})`], ...Array.from({ length: Math.min(5, m) }, (_, i) => [i + 1, i + 1])]), m === 1 ? T('Więcej niż jeden dopiero od 5 osób') : '')}
      ${sw('chaos', c.chaos, T('Specjalne przypadki'), T('Liczba impostorów jest losowa: może nie być żadnego, a mogą być wszyscy'))}
      ${c.chaos ? row(T('Jak często'), seg('rare', c.rare, [[false, T('W każdej rundzie')], [true, T('Czasem')]]), T('W głosowaniu pojawi się odpowiedź „Nie ma impostora”')) : ''}`;
  },
  see: (c) => {
    const s = c.see, d = { word: 'hot dog', cat: 'jedzenie', hints: L() === 'en' ? ['stadium', 'bun'] : ['stacja', 'bułka'], imps: ['x', 'y'], fake: s.other ? { x: 'hamburger' } : null };
    return `<h2>${T('Co widzi impostor')}</h2>
      <div class="tiles"><button class="pickt" data-see="other" data-v="false" aria-pressed="${!s.other}"><i>🤥</i><b>${T('Wie, kim jest')}</b><small>${T('Nie zna hasła, dostaje wskazówki')}</small></button><button class="pickt" data-see="other" data-v="true" aria-pressed="${s.other}"><i>🫣</i><b>${T('Nic nie wie')}</b><small>${T('Dostaje podobne, ale inne hasło')}</small></button></div>
      ${s.other ? '' : `${sw('see.cat', s.cat, T('Kategoria'))}
      ${row(T('Skojarzenia'), `<div class="seg" role="group">${[[0, T('Brak')], [1, T('Jedno')], [2, T('Dwa')]].map(([v, t]) => `<button data-see="assoc" data-v="${v}" aria-pressed="${s.assoc === v}">${t}</button>`).join('')}</div>`)}
      ${sw('see.first', s.first, T('Pierwsza litera hasła'))}${sw('see.len', s.len, T('Liczba liter'))}${sw('see.mates', s.mates, T('Pozostali impostorzy'), T('Gdy jest ich więcej, znają się nawzajem'))}`}
      <div class="demo"><small>${T('Karta impostora, gdy hasło to „hot dog”')}</small>${card(G.cardFor(c, d, 'x'), true, () => 'Ola').replace('<button', '<div').replace('</button>', '</div>').replace(' data-hold', '').replace('data-k="card"', '')}</div>`;
  },
  time: (c, n, online) => `<h2>${T('Czas')}</h2>
    ${online && (c.style === 'zdalnie' || c.kind === 'rysunek') ? row(T('Na jeden ruch'), seg('turn', c.turn, [15, 30, 45, 60, 90].map((x) => [x, secs(x)]))) : ''}
    ${row(online ? T('Na rozmowę i głosowanie') : T('Na rozmowę'), seg('disc', c.disc, [0, 30, 60, 90, 120, 180, 300].map((x) => [x, x ? secs(x) : T('Bez limitu')])))}`,
};

const cfgNow = () => (ui.view === 'lokalnie' ? local.cfg : room.S.cfg);
function setCfg(patch) {
  if (ui.view === 'lokalnie') { local.cfg = G.cleanCfg(patch, local.cfg); prefs.lcfg = local.cfg; saveLocal(); } else {
    if ('style' in patch) patch.disc = patch.style === 'blisko' ? 0 : 90;
    prefs.cfg = { ...G.cleanCfg(patch, room.S.cfg), safe: false };
    room.act({ t: 'cfg', v: patch });
  }
  savePrefs(); render();
}

/* ------------------------------------------------------------ ekrany: start */

function vHome() {
  if (D) {
    return `<main class="home">${langSeg()}<div class="hero"><span class="cord"></span>${BALL}<h1>${TITLE}</h1><p>${T('Wszyscy znają hasło. Prawie wszyscy.')}</p></div>
      <nav class="stack">${tile('data-do="kanal"', '🎉', T('Wejdź do gry'), T('Pokój tego kanału'), 'main')}${tile('data-do="zasady"', '❓', T('Jak grać?'), T('Zasady w minutę'))}</nav></main>`;
  }
  const last = mem.get('ostatni', null);
  const back = last && Date.now() - last.t < 12 * 3600e3 ? last.code : null;
  return `<main class="home">${langSeg()}<div class="hero"><span class="cord"></span>${BALL}<h1>${T('Impostor')}</h1><p>${T('Wszyscy znają hasło. Prawie wszyscy.')}</p></div>
    <nav class="stack">
      ${back ? tile('data-do="wroc"', '🔁', T('Wróć do pokoju {0}', back), T('Twoje miejsce i punkty czekają'), 'main') : ''}
      ${tile('data-do="nowy"', '🎉', T('Załóż pokój'), T('Każdy gra na swoim telefonie'), back ? '' : 'main')}
      ${tile('data-do="dolacz"', '🔑', T('Dołącz do pokoju'), T('Wpisz kod od znajomych'))}
      ${tile('data-do="lokalnie"', '📱', T('Jeden telefon'), T('Podajecie go sobie z ręki do ręki'))}
      ${tile('data-do="zasady"', '❓', T('Jak grać?'), T('Zasady w minutę'))}
    </nav><p class="links"><a class="link" href="${L() === 'en' ? 'how-to-play-impostor' : 'jak-grac-w-impostora'}.html">${T('Przewodnik, przykładowe hasła i porady')}</a></p></main>`;
}

const vJoin = () => `<main class="mid">${bar(T('Dołącz do pokoju'), 'home')}<form class="stack" data-form="kod">
  <label class="field"><span class="lab">${T('Kod pokoju')}</span><input id="kod" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE"></label>
  <label class="field"><span class="lab">${T('Twój nick')}</span><input id="nick" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" placeholder="${T('Jak mają Cię widzieć inni?')}"></label>
  <button class="btn main">${T('Wchodzę')}</button></form></main>`;

function vNew() {
  const n = ui.next;
  if (n.step === 1) {
    return `<main class="mid">${bar(T('Nowy pokój'), 'home')}<h2 class="ask">${T('Jak dziś gracie?')}</h2><div class="stack">
      ${tile('data-new="style" data-v="blisko"', '👥', T('Obok siebie'), T('Każdy ma swoją kartę w telefonie, mówicie na głos'))}
      ${tile('data-new="style" data-v="zdalnie"', '📡', T('Na odległość'), T('Podpowiedzi po kolei, czat i głosowanie'))}</div></main>`;
  }
  return `<main class="mid">${bar(T('Nowy pokój'), 'krok')}<h2 class="ask">${T('Co robicie w swojej kolejce?')}</h2><div class="stack">
    ${tile('data-new="kind" data-v="slowa"', '💬', T('Słowa'), T('Każdy daje jedno słowo związane z hasłem'))}
    ${tile('data-new="kind" data-v="rysunek"', '🎨', T('Rysowanie'), T('Każdy dorysowuje coś na wspólnej kartce'))}</div></main>`;
}

// Tylko gdy logowanie przez Discorda się nie udało.
const vWho = () => `<main class="mid"><h2 class="ask">${T('Discord nie podał Twojego nicku')}</h2><div class="stack">
  <button class="btn main" data-do="kanal">${T('Połącz z Discordem jeszcze raz')}</button>
  <p>${T('Zgoda pozwala grze pokazać Twój nick z tego serwera i awatar. Możesz też wpisać nick ręcznie:')}</p>
  <form class="stack" data-form="nick"><input id="nick" maxlength="16" value="${esc((prefs.name || '').slice(0, 16))}" placeholder="${T('Twój nick')}" aria-label="${T('Twój nick')}"><button class="btn">${T('Wchodzę')}</button></form>
  <p class="why">${esc(ui.why || '')}</p></div></main>`;

const vName = () => `<main class="mid">${bar(ui.next.create ? T('Nowy pokój') : T('Pokój {0}', ui.next.code), 'home')}
  <h2 class="ask">${T('Jak mają Cię widzieć inni?')}</h2><form class="stack" data-form="nick">
  <input id="nick" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" placeholder="${T('Twój nick')}" aria-label="${T('Twój nick')}">
  <button class="btn main">${ui.next.create ? T('Załóż pokój') : T('Wchodzę')}</button></form></main>`;

const vRules = () => `<main>${bar(T('Jak grać?'), 'home')}
  <section class="panel text"><h2>${T('🃏 Karty')}</h2><p>${T('Wszyscy dostają to samo hasło. Impostor go nie zna i musi udawać.')}</p>
  <h2>${T('💬 Kolejka')}</h2><p>${T('Każdy po kolei daje jedną podpowiedź: słowo albo rysunek. Zbyt oczywista pomoże impostorowi, zbyt dziwna rzuci podejrzenie na Ciebie.')}</p>
  <h2>${T('🗳️ Głosowanie')}</h2><p>${T('Po każdej kolejce głosujecie. Wskazujesz podejrzaną osobę albo wybierasz „Gramy dalej”. Przy remisie leci następna kolejka.')}</p>
  <h2>${T('🎯 Ostatnia szansa')}</h2><p>${T('Złapany impostor może jeszcze zgadnąć hasło. Jeśli trafi, wygrywa.')}</p>
  <h2>${T('⭐ Specjalne przypadki')}</h2><p>${T('Po włączeniu liczba impostorów jest losowa. Może nie być żadnego, a mogą nimi być wszyscy.')}</p>
  <h2>${T('🏆 Punkty')}</h2><p>${T('Wygrywa impostor: 2 punkty dla niego. Wygrywa ekipa: 1 punkt dla każdego. Za wskazanie impostora jest dodatkowy punkt.')}</p>
  <h2>${T('🔁 Powrót do pokoju')}</h2><p>${T('Po odświeżeniu albo utracie zasięgu wejdź z tym samym linkiem i wracasz na swoje miejsce. Z innego telefonu wpisz ten sam nick.')}</p></section>
  <p class="links legal">${[['terms-of-service.html', T('Regulamin')], ['privacy-policy.html', T('Polityka prywatności')]].map(([f, t]) => (D ? `<button class="link" data-do="dokument" data-f="${f}">${t}</button>` : `<a class="link" href="${f}">${t}</a>`)).join('')}</p></main>`;

/** Regulamin i polityka wewnątrz gry. Na Discordzie przejście na inną stronę zerwałoby połączenie z aktywnością. */
const vDoc = () => {
  const d = ui.doc, sw = `<button class="btn small" data-do="licznik">${counting() ? T('Wyłącz licznik') : T('Włącz licznik')}</button>`;
  return `<main>${bar(d.title, 'zasady')}<section class="panel text doc">${d.html ? d.html.replace(/<button class="licz"[^>]*><\/button>/g, sw) : `<p>${d.err ? T('Nie udało się wczytać. Spróbuj ponownie za chwilę.') : T('Wczytuję…')}</p>`}</section></main>`;
};
async function openDoc(f) {
  const d = ui.doc = { title: f.startsWith('terms') ? T('Regulamin') : T('Polityka prywatności') };
  ui.view = 'dokument'; render(); scrollTo(0, 0);
  try {
    const r = await fetch(f, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const a = new DOMParser().parseFromString(await r.text(), 'text/html').getElementById(L() === 'en' ? 'en' : 'pl');
    a.querySelector('h1').remove();
    d.html = a.innerHTML;
  } catch (e) { console.warn(e); d.err = true; }
  render();
}

/* ------------------------------------------------------------ ekrany: pokój */

function vRoom() {
  const S = room.S;
  if (room.status === 'odmowa') {
    const t = { ban: T('Gospodarz wyprosił Cię z tego pokoju.'), pelny: T('W pokoju jest już {0} osób.', G.MAX) }[room.why];
    return `<main class="mid">${bar(T('Pokój {0}', room.code), 'home')}<div class="empty"><p>${t}</p><button class="btn main" data-do="nowy">${T('Załóż własny pokój')}</button></div></main>`;
  }
  if (room.status === 'pusto') {
    return `<main class="mid">${bar(T('Pokój {0}', room.code), 'home')}<div class="empty">${BALL}<h2>${T('Nikogo tu teraz nie ma')}</h2>
      <p>${T('Sprawdź kod albo otwórz pokój na nowo. Kod i link zostaną te same, a gdy ktoś wejdzie, zobaczysz go od razu.')}</p>
      <button class="btn main" data-do="otworz">${T('Otwórz pokój {0}', room.code)}</button></div></main>`;
  }
  if (!S || room.status !== 'gra') {
    const slow = Date.now() - ui.t0 > 9000 && !room.links;
    return `<main class="mid">${bar(T('Pokój {0}', room.code), 'home')}<div class="empty">${BALL}<p>${slow ? T('Nie mogę się połączyć. Sprawdź internet. Próbuję dalej…') : room.links ? T('Szukam pokoju…') : T('Łączę…')}</p></div></main>`;
  }
  const boss = S.boss === room.me;
  const inR = S.r?.order.includes(room.me);
  const wait = Date.now() < ui.drum && ['wynik', 'ostatnia'].includes(S.phase);
  const body = { lobby: vLobby, karty: vCards, kolejka: vTurns, rysowanie: vDraw, rozmowa: vTalk, glosowanie: vVote, ostatnia: vLast, wynik: vResult }[S.phase](S, boss, inR);
  const chat = S.cfg.style === 'zdalnie' && S.phase !== 'karty';
  return `<main class="room ${chat ? 'with-chat' : ''} ${S.phase === 'rysowanie' ? 'draw' : ''}">${bar(T('Pokój {0}', room.code), 'ask-leave', `${soundBtn()}${FULL ? `<button class="icon" data-do="full" aria-label="${document.fullscreenElement ? T('Zamknij pełny ekran') : T('Pełny ekran')}"><svg viewBox="0 0 24 24"><path d="${document.fullscreenElement ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}"/></svg></button>` : ''}<button class="icon" data-do="invite" aria-label="${T('Zaproś')}"><svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="4"/><path d="M3 20c.6-4 3.4-6 7-6s6.4 2 7 6M19 7v6M16 10h6"/></svg></button>`)}
    ${room.links ? '' : `<p class="note bad" data-k="net">${T('Brak połączenia. Łączę ponownie…')}</p>`}
    ${S.r && !inR && S.phase !== 'wynik' ? `<p class="note" data-k="spec">${T('Ta runda już trwa. Wchodzisz od następnej.')}</p>` : ''}
    ${wait ? vDrum() : `<div class="stage" data-k="stage-${S.phase}">${body}</div>`}${chat ? vChat(S) : ''}</main>`;
}

const people = (S, boss) => `<ul class="people">${S.ps.map((p) => `<li data-k="${p.id}" class="${p.on ? '' : 'gone'}">${ava(p)}<span><b>${esc(p.name)}</b>
  <small>${[p.on ? '' : T('poza zasięgiem'), p.id === S.boss ? T('gospodarz') : '', p.id === room.me ? T('to Ty') : '', p.score ? T('{0} pkt', p.score) : ''].filter(Boolean).join(', ')}</small></span>
  ${boss && p.id !== room.me ? `<button class="icon sm" data-do="kick" data-id="${p.id}" aria-label="${T('Wyproś: {0}', esc(p.name))}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`).join('')}</ul>`;

function invite() {
  const url = roomUrl();
  return `<section class="invite"><div class="codebig" aria-label="${T('Kod pokoju')}">${[...room.code].map((c) => `<span>${c}</span>`).join('')}</div>
    <div class="two"><button class="btn" data-do="share">${D ? T('Zaproś na kanał') : navigator.share && matchMedia('(pointer:coarse)').matches ? T('Wyślij link') : T('Kopiuj link')}</button><button class="btn" data-do="qr">${ui.qr ? T('Ukryj kod QR') : T('Kod QR')}</button></div>
    ${ui.qr ? `<div class="qr" data-k="qr" data-keep data-url="${esc(url)}"></div>` : ''}</section>`;
}

function vLobby(S, boss) {
  const on = S.ps.filter((p) => p.on).length;
  const pool = G.wordPool(S.cfg).length;
  return `${invite()}
    <section><div class="head"><h2>${T('Gracze')}</h2><span>${T('{0} z {1}', on, G.MAX)}</span>${boss && S.ps.some((p) => p.score) ? `<button class="link" data-do="zero">${T('Wyzeruj punkty')}</button>` : ''}</div>${people(S, boss)}</section>
    <section><div class="head"><h2>${T('Ustawienia')}</h2></div>${setRows(S.cfg, on, true, boss)}</section>
    <div class="sticky">${boss ? `<button class="btn main" data-do="start" ${on < G.MIN || !pool ? 'disabled' : ''}>${on < G.MIN ? T('Czekam na graczy ({0} z {1})', on, G.MIN) : !pool ? T('Wybierz kategorię') : T('Zaczynamy!')}</button>` : `<p class="wait">${T('Grę zaczyna {0}', esc(person(S.boss).name))}</p>`}</div>`;
}

const timer = (S) => (S.r?.end ? `<div class="timer" data-k="timer" data-end="${S.r.end}"><i></i><span></span></div>` : '');
const countImps = (S) => (S.cfg.see.other ? T('Ktoś może mieć inne hasło niż reszta') : S.r.k === null ? T('Impostorów może być zero, kilku albo wszyscy') : T('{0} {1} na {2} {3}', S.r.k, pl(S.r.k, 'impostor', 'impostorów', 'impostorów'), S.r.order.length, pl(S.r.order.length, 'osobę', 'osoby', 'osób')));
const nameOf = (id) => person(id).name;
const strip = () => {
  const c = room.card;
  if (!c) return '';
  if (!ui.on) return `<button class="strip" data-hold data-k="strip"><b>${T('Pokaż moją kartę')}</b></button>`;
  return c.imp ? `<button class="strip imp" data-hold data-k="strip"><b>${T('Jesteś impostorem')}</b><span>${clues(c, nameOf).map(([a, b]) => `${a}: ${esc(b)}`).join('<br>')}</span></button>`
    : `<button class="strip lit" data-hold data-k="strip"><b>${esc(c.word)}</b><span>${esc(catName(c.cat, c.lang))}</span></button>`;
};
const missed = (S) => (S.r.miss ? `<p class="miss" data-k="miss${S.r.idx}">⏭️ ${T('{0}: pominięte', esc(nameOf(S.r.miss)))}</p>` : '');
const skipped = (S, id) => S.r.skips?.some((x) => x.p === id && x.lap === S.r.lap);
const lapHead = (S, t) => `<div class="title"><h2>${t}</h2><p>${S.r.note ? (S.r.note === 'remis' ? T('Remis w głosowaniu. ') : T('Gramy dalej. ')) : ''}${T('Kolejka {0}. {1}.', S.r.lap, countImps(S))}</p>${missed(S)}</div>`;

function vCards(S, boss, inR) {
  const r = S.r;
  const ready = r.ready.includes(room.me) || room.waiting?.('gotowe');
  const left = r.order.filter((id) => !r.ready.includes(id) && !r.gone.includes(id));
  return `<div class="title"><h2>${T('Twoja karta')}</h2><p>${countImps(S)}</p></div>${inR ? card(room.card, ui.on, nameOf) : ''}
    <div class="sticky">${timer(S)}${inR && !ready ? `<button class="btn main" data-do="gotowe" ${ui.seen === r.id ? '' : 'disabled'}>${ui.seen === r.id ? T('Gotowe') : T('Najpierw sprawdź kartę')}</button>`
    : `<p class="wait">${T('Czekamy: {0}', esc(left.map(nameOf).join(', ')))}</p>${boss ? `<button class="link" data-do="dalej">${T('Zacznij bez czekania')}</button>` : ''}`}</div>`;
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
    return w.length ? `<li data-k="${id}">${ava(person(id), 'sm')}<span>${esc(nameOf(id))}</span><b>${w.map((x) => (x.w ? esc(x.w) : `<i>${T('pominięte')}</i>`)).join(', ')}</b></li>` : '';
  }).join('')}</ul>`;
}

function vTurns(S, boss) {
  const r = S.r, cur = G.turnOf(r), mine = cur === room.me;
  return `${lapHead(S, mine ? T('Twoja kolej!') : T('Teraz {0}', esc(nameOf(cur))))}${strip()}${order(S)}${hints(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('slowo') ? `<p class="wait">${T('Wysyłam…')}</p>` : `<form class="say" data-form="slowo" data-k="say${r.idx}"><input id="slowo" maxlength="30" autocomplete="off" placeholder="${T('Jedno słowo')}" aria-label="${T('Twoje słowo')}"><button class="btn main">${T('Wyślij')}</button></form>`)
    : boss ? `<button class="link" data-do="dalej">${T('Pomiń tę osobę')}</button>` : ''}</div>`;
}

const sheet = (S) => `<div class="sheet" data-k="sheet"><canvas id="cv" data-keep class="${S.phase === 'rysowanie' && G.turnOf(S.r) === room.me ? 'mine' : ''}"></canvas></div>
  <ul class="legend">${S.r.order.map((id) => `<li style="--c:${INK[person(id).c % 20]}">${esc(nameOf(id))}${skipped(S, id) ? ` <i>(${T('pominięte')})</i>` : ''}</li>`).join('')}</ul>`;

function vDraw(S, boss) {
  const cur = G.turnOf(S.r), mine = cur === room.me;
  return `${lapHead(S, mine ? (S.cfg.oneLine ? T('Dorysuj jedną kreskę') : T('Twoja kolej, rysuj!')) : T('Rysuje {0}', esc(nameOf(cur))))}${strip()}${sheet(S)}
    <div class="sticky">${timer(S)}${mine ? (room.waiting?.('rysunek') ? `<p class="wait">${T('Wysyłam…')}</p>` : `<div class="two"><button class="btn" data-do="cofnij">${T('Cofnij')}</button><button class="btn main" data-do="narysowane">${T('Gotowe')}</button></div>`)
    : boss ? `<button class="link" data-do="dalej">${T('Pomiń tę osobę')}</button>` : ''}</div>`;
}

function vTalk(S, boss) {
  return `${lapHead(S, T('Zaczyna {0}', esc(nameOf(S.r.order[(S.r.lap - 1) % S.r.order.length]))))}<p class="center">${T('Każdy mówi na głos jedno słowo związane z hasłem. Potem głosujecie.')}</p>${strip()}
    <div class="sticky">${boss ? `<div class="two"><button class="btn" data-do="pokaz">${T('Pokaż impostora')}</button><button class="btn main" data-do="dalej">${T('Głosujemy')}</button></div>` : `<p class="wait">${T('Głosowanie zaczyna {0}', esc(nameOf(S.boss)))}</p>`}</div>`;
}

function vVote(S, boss, inR) {
  const r = S.r, my = room.vote;
  const opt = (id, inner, cls = '') => `<button class="pick ${cls}" data-k="${id}" data-vote="${id}" aria-pressed="${my === id}" ${!inR || id === room.me ? 'disabled' : ''}>${inner}</button>`;
  const on = S.ps.filter((p) => p.on && r.order.includes(p.id)).length;
  return `<div class="title"><h2>${T('Kto jest impostorem?')}</h2><p>${inR ? T('Głos możesz zmienić, dopóki wszyscy nie zagłosują') : T('Trwa głosowanie')}</p>${missed(S)}</div>
    <div class="picks">${r.order.filter((id) => !r.gone.includes(id)).map((id) => opt(id, `${ava(person(id))}<span><b>${esc(nameOf(id))}</b><small>${esc((r.words.length ? r.words.filter((w) => w.p === id).map((w) => w.w || T('pominięte')) : skipped(S, id) ? [T('pominięte')] : []).join(', '))}</small></span>${r.voted.includes(id) ? `<em aria-label="${T('głos oddany')}">✓</em>` : ''}`)).join('')}
    ${S.cfg.chaos ? opt('nikt', `<i>😇</i><span><b>${T('Nie ma impostora')}</b></span>`, 'alt') : ''}
    ${r.lap < G.MAX_LAPS ? opt('dalej', `<i>⏭️</i><span><b>${T('Gramy dalej')}</b><small>${T('Jeszcze jedna kolejka')}</small></span>`, 'alt') : ''}</div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}<p class="wait">${T('Głosy: {0} z {1}', r.voted.length, on)}</p>${boss ? `<div class="links"><button class="link" data-do="dalej">${T('Zakończ głosowanie')}</button>${S.cfg.style === 'blisko' ? `<button class="link" data-do="pokaz">${T('Pokaż impostora')}</button>` : ''}</div>` : ''}</div>`;
}

function vLast(S, boss) {
  const r = S.r, mine = r.accused === room.me, n = esc(nameOf(r.accused));
  return `<div class="title"><h2>${mine ? T('Wpadka! Masz ostatnią szansę') : T('{0} to impostor!', n)}</h2><p>${mine ? T('Zgadnij hasło reszty, a wygrasz') : T('Jeśli teraz zgadnie hasło, i tak wygra')}</p></div>${hints(S)}${S.cfg.kind === 'rysunek' ? sheet(S) : ''}
    <div class="sticky">${timer(S)}${mine ? `<form class="say" data-form="zgaduje"><input id="zgaduje" maxlength="40" autocomplete="off" placeholder="${T('Jakie to hasło?')}" aria-label="${T('Hasło')}"><button class="btn main">${T('Zgaduję')}</button></form>` : `<p class="wait">${T('{0} myśli…', n)}</p>${boss ? `<button class="link" data-do="dalej">${T('Nie czekamy')}</button>` : ''}`}</div>`;
}

const END = () => ({
  zlapany: ['🎉', T('Ekipa wygrywa!'), (o) => (o.guess ? T('Impostor strzela: „{0}”. Pudło.', o.guess) : T('Impostor wpada.'))],
  zgadl: ['🤥', T('Impostor wygrywa!'), (o) => T('Wpada, ale zgaduje hasło: „{0}”.', o.guess)],
  uciekl: ['🤥', T('Impostor wygrywa!'), (o, acc) => (acc ? T('Wskazaliście kogoś innego: {0}.', acc) : T('Nikt go nie wskazał.'))],
  'nikt-dobrze': ['😇', T('Ekipa wygrywa!'), () => T('Nie było impostora i nie daliście się nabrać.')],
  'nikt-zle': ['😇', T('Nie było impostora!'), (o, acc) => (acc ? T('A wskazaliście: {0}.', acc) : T('Same niewinne osoby.'))],
  wszyscy: ['🤯', T('Wszyscy byli impostorami!'), () => T('Nikt nie znał hasła. Ładnie udawaliście.')],
  odkryty: ['👀', T('Karty na stół'), () => ''],
  nawial: ['🏃', T('Impostor zwiał!'), () => T('Wyszedł z pokoju, więc runda się kończy.')],
});

function vResult(S, boss) {
  const r = S.r, o = r.out;
  const acc = r.accused && r.accused !== 'nikt' ? nameOf(r.accused) : '';
  const [e, t, d] = END()[o.how];
  const votes = Object.entries(o.votes);
  const on = S.ps.filter((p) => p.on).length;
  const tab = [...S.ps].sort((a, b) => b.score - a.score);
  const fakes = o.fake ? [...new Set(Object.values(o.fake))] : [];
  const vn = (x) => (x === 'nikt' ? T('nie ma impostora') : x === 'dalej' ? T('gramy dalej') : esc(nameOf(x)));
  return `<div class="title end"><i>${e}</i><h2>${t}</h2><p>${esc(d(o, acc))}</p></div>
    <div class="reveal"><div><small>${T('Hasło')}</small><b>${esc(o.word)}</b>${fakes.length ? `<small>${fakes.length > 1 ? T('Inne hasła') : T('Hasło impostora')}: ${esc(fakes.join(', '))}</small>` : ''}</div>
      <div><small>${o.imps.length === 1 ? 'Impostor' : o.imps.length ? T('Impostorzy') : T('Impostorzy: brak')}</small><div class="who">${o.imps.map((id) => `<span>${ava(person(id), 'sm')}${esc(nameOf(id))}</span>`).join('')}</div></div></div>
    ${S.cfg.kind === 'rysunek' ? sheet(S) : hints(S)}
    ${votes.length ? `<section><div class="head"><h2>${T('Głosy')}</h2></div><ul class="votes panel">${votes.map(([a, b]) => `<li><span>${esc(nameOf(a))}</span><b class="${o.imps.includes(b) || (b === 'nikt' && !o.imps.length) ? 'ok' : ''}">${vn(b)}</b></li>`).join('')}</ul></section>` : ''}
    <section><div class="head"><h2>${T('Punkty')}</h2></div><ul class="score panel">${tab.map((p) => `<li data-k="${p.id}">${ava(p, 'sm')}<span>${esc(p.name)}</span>${o.pts[p.id] ? `<em>+${o.pts[p.id]}</em>` : ''}<b>${p.score}</b></li>`).join('')}</ul></section>
    <div class="sticky">${boss ? `<div class="two"><button class="btn" data-do="lobby">${T('Ustawienia')}</button><button class="btn main" data-do="start" ${on < G.MIN ? 'disabled' : ''}>${on < G.MIN ? T('Za mało osób') : T('Następna runda')}</button></div>` : `<p class="wait">${T('Następną rundę zaczyna {0}', esc(nameOf(S.boss)))}</p>`}</div>`;
}

const EMO = ['😂', '🤨', '😱', '👏', '🤥', '🔥'];
function vChat(S) {
  return `<aside class="chat panel" data-k="chat"><h2>${T('Czat')}</h2><div class="msgs" id="msgs">${S.chat.map((m) => (m.sys ? `<p class="sys" data-k="m${m.n}">${esc(typeof m.sys === 'string' ? m.sys : T({ join: '{0} dołącza', back: '{0} wraca z innego urządzenia', kick: '{0} wylatuje z pokoju', left: '{0} wychodzi', miss: '{0}: pominięte' }[m.sys.k] || '{0}', m.sys.n))}</p>` : `<p data-k="m${m.n}"><b style="--c:${INK[m.c % 20]}">${esc(m.nm)}</b>${esc(m.t)}</p>`)).join('')}</div>
    <div class="emo">${EMO.map((e) => `<button data-emo="${e}" aria-label="Reakcja ${e}">${e}</button>`).join('')}</div>
    <form data-form="czat"><input id="czat" maxlength="200" autocomplete="off" placeholder="${T('Napisz coś')}" aria-label="${T('Wiadomość')}"><button class="btn">${T('Wyślij')}</button></form></aside>`;
}

/* ------------------------------------------------------------ jeden telefon */

const saveLocal = () => mem.set('lokalnie2', local);
function openLocal() {
  if (!local) local = { names: prefs.names.length ? prefs.names : ['', '', ''], cfg: G.cleanCfg({ ...prefs.lcfg, lang: L() }, { ...G.DEFAULT_CFG, style: 'blisko', kind: 'slowa', disc: 0 }), ph: 'sklad', used: [] };
  ui.view = 'lokalnie'; ui.on = false; stayAwake(); render();
}
const lraw = (i) => local.names[i].trim() || T('Gracz {0}', i + 1);
const lname = (i) => esc(lraw(i));

function vLocal() {
  const L = local, n = L.names.length;
  if (L.ph === 'sklad') {
    const pool = G.wordPool(L.cfg).length;
    return `<main>${bar(T('Jeden telefon'), 'home')}<div class="stage" data-k="crew">
      <section><div class="head"><h2>${T('Gracze')}</h2><span>${n} ${pl(n, 'osoba', 'osoby', 'osób')}</span></div>
        <div class="names">${L.names.map((x, i) => `<div data-k="n${L.keys?.[i] ?? i}"><input data-name="${i}" maxlength="16" value="${esc(x)}" placeholder="${T('Gracz {0}', i + 1)}" aria-label="${T('Imię gracza {0}', i + 1)}"><button class="icon sm" data-do="del-name" data-i="${i}" aria-label="${T('Usuń')}" ${n <= 3 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}</div>
        <button class="btn" data-do="add-name" ${n >= 20 ? 'disabled' : ''}>${T('Dodaj osobę')}</button></section>
      <section><div class="head"><h2>${T('Ustawienia')}</h2></div>${setRows(L.cfg, n, false, true)}</section>
      <div class="sticky"><button class="btn main" data-do="l-start" ${pool ? '' : 'disabled'}>${pool ? T('Rozdaj karty') : T('Wybierz kategorię')}</button></div></div></main>`;
  }
  if (L.ph === 'podaj') {
    const i = L.i, c = G.cardFor(L.cfg, L.d, i);
    return `<main>${bar(T('Karta {0} z {1}', i + 1, n), 'l-stop', soundBtn())}<div class="stage" data-k="pass${i}"><div class="title"><h2>${lname(i)}</h2><p>${T('Weź telefon i sprawdź kartę tak, żeby nikt nie widział')}</p></div>${card(c, ui.on, lraw)}
      <div class="sticky"><button class="btn main" data-do="l-next" ${ui.seen === L.id + i ? '' : 'disabled'}>${ui.seen !== L.id + i ? T('Najpierw sprawdź kartę') : i + 1 < n ? T('Dalej: {0}', lname(i + 1)) : T('Wszyscy znają karty')}</button></div></div></main>`;
  }
  const k = L.cfg.see.other ? T('Ktoś może mieć inne hasło niż reszta') : L.cfg.chaos ? T('Impostorów może być zero, kilku albo wszyscy') : T('{0} {1} na {2} {3}', L.d.imps.length, pl(L.d.imps.length, 'impostor', 'impostorów', 'impostorów'), n, pl(n, 'osobę', 'osoby', 'osób'));
  if (L.ph === 'gra') {
    return `<main>${bar(T('Gramy'), 'l-stop', soundBtn())}<div class="stage" data-k="play"><div class="title"><h2>${T('Zaczyna {0}', lname(L.d.order[0]))}</h2><p>${k}</p></div>
      <p class="center">${T('Każdy mówi jedno słowo związane z hasłem. Po kolejce wskazujecie impostora albo gracie dalej.')}</p>
      ${L.end ? `<div class="timer big" data-k="timer" data-end="${L.end}" data-len="${L.cfg.disc}"><i></i><span></span></div>` : ''}
      <section><div class="head"><h2>${T('Przypomnij kartę')}</h2></div><div class="peek">${L.names.map((_, i) => `<button class="btn sm" data-do="l-peek" data-i="${i}">${lname(i)}</button>`).join('')}</div></section>
      <div class="sticky"><button class="btn main" data-do="l-reveal">${T('Pokaż impostora')}</button></div></div></main>`;
  }
  if (Date.now() < ui.drum) return `<main>${bar(T('Wynik'), 'l-stop')}${vDrum()}</main>`;
  const d = L.d, fakes = d.fake ? [...new Set(Object.values(d.fake))] : [];
  return `<main>${bar(T('Wynik'), 'l-stop', soundBtn())}<div class="stage" data-k="end"><div class="title end"><i>${d.imps.length === 0 ? '😇' : d.imps.length === n ? '🤯' : '👀'}</i><h2>${d.imps.length === 0 ? T('Nie było impostora!') : d.imps.length === n ? T('Wszyscy byli impostorami!') : d.imps.length === 1 ? T('{0} to impostor!', lname(d.imps[0])) : T('Impostorzy na scenę!')}</h2></div>
    <div class="reveal"><div><small>${T('Hasło')}</small><b>${esc(d.word)}</b>${fakes.length ? `<small>${fakes.length > 1 ? T('Inne hasła') : T('Hasło impostora')}: ${esc(fakes.join(', '))}</small>` : ''}</div>${d.imps.length > 1 ? `<div><small>${T('Impostorzy')}</small><div class="who">${d.imps.map((i) => `<span>${lname(i)}</span>`).join('')}</div></div>` : ''}</div>
    <div class="sticky"><div class="two"><button class="btn" data-do="l-setup">${T('Ustawienia')}</button><button class="btn main" data-do="l-start">${T('Następna runda')}</button></div></div></div></main>`;
}

/* ------------------------------------------------------------ rysowanie ekranu */

function dialog() {
  const d = ui.dlg;
  if (!d) return '';
  if (d.k === 'set') {
    const online = ui.view === 'pokoj';
    if (online && (room.S?.phase !== 'lobby' || room.S.boss !== room.me)) { ui.dlg = null; return ''; }
    const n = online ? room.S.ps.filter((p) => p.on).length : local.names.length;
    return `<div class="veil low" data-k="dlg"><div class="dlg big" role="dialog" aria-modal="true" data-k="set-${d.s}"><div class="scroll">${SHEET[d.s](cfgNow(), n, online)}</div><button class="btn main" data-do="close">${T('Gotowe')}</button></div></div>`;
  }
  const body = {
    leave: () => `<h2>${T('Wychodzisz z pokoju?')}</h2><p>${T('Zwolnisz swoje miejsce i stracisz punkty. Jeśli tylko zamkniesz stronę, miejsce poczeka.')}</p><div class="two"><button class="btn" data-do="close">${T('Zostaję')}</button><button class="btn main" data-do="leave">${T('Wychodzę')}</button></div>${room.S?.boss === room.me && room.S.r ? `<button class="link" data-do="lobby">${T('Przerwij rundę i wróć do ustawień')}</button>` : ''}`,
    invite: () => `<h2>${T('Zaproś do pokoju')}</h2>${invite()}<button class="btn" data-do="close">${T('Zamknij')}</button>`,
    kick: () => `<h2>${T('Wyprosić: {0}?', esc(nameOf(d.id)))}</h2><p>${T('Nie wejdzie już do tego pokoju z tego urządzenia.')}</p><div class="two"><button class="btn" data-do="close">${T('Nie')}</button><button class="btn main" data-do="kick-yes">${T('Wyproś')}</button></div>`,
    peek: () => `<h2>${lname(d.i)}</h2>${card(G.cardFor(local.cfg, local.d, d.i), ui.on, lraw)}<button class="btn" data-do="close">${T('Zamknij')}</button>`,
  }[d.k];
  return `<div class="veil" data-k="dlg"><div class="dlg" role="dialog" aria-modal="true" data-k="d-${d.k}">${body()}</div></div>`;
}

// Schowana karta nie dostaje klatek, więc po chwili rysujemy i bez nich.
let raf = 0, late = 0;
function render() { if (!raf) { raf = requestAnimationFrame(now); late = setTimeout(now, 250); } }
function now() {
  cancelAnimationFrame(raf); clearTimeout(late); raf = 0;
  const msgs = $('#msgs'), stick = !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
  const v = { dom: vHome, nick: vName, dolacz: vJoin, nowy: vNew, kto: vWho, laduje: () => `<main class="mid"><div class="empty">${BALL}<p>${T('Łączę z Discordem…')}</p></div></main>`, zasady: vRules, dokument: vDoc, pokoj: vRoom, lokalnie: vLocal }[ui.view]();
  morph(root, `<div class="view" data-k="${ui.view}">${v}</div>${dialog()}<div class="toast" role="status" data-k="toast">${esc(ui.toast)}</div>`);
  const m = $('#msgs'); if (m && stick) m.scrollTop = m.scrollHeight;
  document.querySelectorAll('.qr').forEach(async (q) => {
    if (q.dataset.done === q.dataset.url) return;
    q.dataset.done = q.dataset.url;
    const { default: qr } = await import('../vendor/qr.js?v=20');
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

// Ostatnie 5 sekund: bicie serca. Najgłośniej u tego, na kogo wszyscy czekają.
let beaten = '';
function beat(end, s, S) {
  const k = `${end}:${s}`;
  if (s < 1 || s > 5 || k === beaten) return;
  beaten = k;
  if (ui.view !== 'pokoj') return sfx('time', { arg: s, vol: 0.7 });
  if (!S?.r || S.phase === 'karty') return;
  const turn = ['kolejka', 'rysowanie'].includes(S.phase) ? G.turnOf(S.r) : S.phase === 'ostatnia' ? S.r.accused : null;
  const voted = S.phase === 'glosowanie' && S.r.voted.includes(room.me);
  sfx('time', { arg: s, vol: turn === room.me ? 1 : turn || voted ? 0.4 : 0.7 });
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
    beat(el.dataset.end, s, S);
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
  dokument: (el) => openDoc(el.dataset.f),
  licznik: () => { setCounting(!counting()); render(); },
  dzwiek: () => { loud = !loud; mem.set('dzwiek', loud); setSound(loud); render(); if (loud) setTimeout(() => sfx('word'), 120); },
  home, kanal: () => channel(),
  full: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => toast(T('Pełny ekran jest tu zablokowany.'))),
  nowy: () => { room?.shut?.(); room = null; ui.next = { step: 1, create: {}, code: G.newCode() }; ui.view = 'nowy'; render(); scrollTo(0, 0); },
  krok: () => { ui.next.step = 1; render(); },
  dolacz: () => { ui.view = 'dolacz'; ui.focus = '#kod'; render(); scrollTo(0, 0); },
  sheet: (el) => { ui.dlg = { k: 'set', s: el.dataset.s }; render(); },
  wroc: () => go({ code: mem.get('ostatni').code }),
  lokalnie: openLocal,
  zasady: () => { ui.view = 'zasady'; render(); scrollTo(0, 0); },
  otworz: () => room.reopen(G.cleanCfg({ ...prefs.cfg, lang: L() })),
  'ask-leave': () => { ui.dlg = { k: 'leave' }; render(); },
  invite: () => { ui.dlg = { k: 'invite' }; render(); },
  close: () => { ui.dlg = null; ui.on = ui.view === 'lokalnie' ? false : ui.on; render(); },
  leave,
  kick: (el) => { ui.dlg = { k: 'kick', id: el.dataset.id }; render(); },
  'kick-yes': () => { const id = ui.dlg.id; ui.dlg = null; room.act({ t: 'wyrzuc', v: id }); render(); },
  async share() {
    if (D) { try { await D.invite(); } catch { toast(T('Nie możesz tu zapraszać. Podaj kod pokoju.')); } return; }
    const url = roomUrl();
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: TITLE, text: T('Dołącz do gry, kod {0}', room.code), url }); } catch { /* anulowane */ } return; }
    try { await navigator.clipboard.writeText(url); toast(T('Link skopiowany')); } catch { toast(T('Kod pokoju: {0}', room.code)); }
  },
  qr: () => { ui.qr = !ui.qr; render(); },
  start: () => room.act({ t: 'start' }),
  lobby: () => { ui.dlg = null; room.act({ t: 'lobby' }); render(); },
  zero: () => room.act({ t: 'zero' }),
  gotowe: () => { ui.on = false; room.act({ t: 'gotowe' }); },
  dalej: () => room.act({ t: 'dalej' }),
  pokaz: () => room.act({ t: 'pokaz' }),
  cofnij: () => pen?.undo(),
  narysowane: () => { if (!pen?.strokes.length) return toast(T('Najpierw coś dorysuj.')); room.act({ t: 'rysunek', i: room.S.r.idx, v: pen.strokes }); },
  'cats-all': () => setCfg({ cats: [...SAFE, ...cfgNow().cats.filter((x) => x === 'spicy' || x === CUSTOM.id)] }),
  'cats-none': () => setCfg({ cats: [] }),
  'cats-rand': () => setCfg({ cats: G.shuffle(SAFE).slice(0, 5) }),
  'add-name': () => { keys(); local.names.push(''); local.keys.push(Math.max(...local.keys) + 1); saveLocal(); ui.focus = `[data-name="${local.names.length - 1}"]`; render(); },
  'del-name': (el) => { keys(); const i = +el.dataset.i; local.names.splice(i, 1); local.keys.splice(i, 1); saveNames(); render(); },
  'l-start': () => {
    saveNames(); sfx('start');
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
  'l-reveal': () => { local.ph = 'wynik'; countRound('telefon'); sfx('reveal'); drum(); saveLocal(); render(); },
  'l-setup': () => { local.ph = 'sklad'; saveLocal(); render(); },
  'l-stop': () => { local.ph = 'sklad'; saveLocal(); render(); },
};
const keys = () => { if (local.keys?.length !== local.names.length) local.keys = local.names.map((_, i) => i); };
const saveNames = () => { prefs.names = local.names; savePrefs(); saveLocal(); };

root.addEventListener('click', (e) => {
  const a = D && e.target.closest('a[href]');
  if (a) { e.preventDefault(); if (/\.html$/.test(a.getAttribute('href'))) openDoc(a.getAttribute('href')); else D.link(a.href); return; }
  if (e.target.classList.contains('veil')) return DO.close();
  const el = e.target.closest('button');
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.do) DO[d.do](el);
  else if (d.new) { ui.next.create[d.new] = d.v; if (d.new === 'style') { ui.next.create.disc = d.v === 'blisko' ? 0 : 90; ui.next.step = 2; render(); } else go(ui.next); }
  else if (d.see) setCfg({ see: { [d.see]: JSON.parse(d.v) } });
  else if (d.lang) {
    setLang(d.lang); mem.set('jezyk', d.lang);
    // Gospodarz, który zmienia język przed grą, zwykle chce też haseł w tym języku.
    if (ui.view === 'lokalnie') { if (local.ph === 'sklad') setCfg({ lang: d.lang }); } else if (room?.S?.phase === 'lobby' && room.S.boss === room.me) setCfg({ lang: d.lang });
    render();
  } else if (d.set) setCfg({ [d.set]: JSON.parse(d.v) });
  else if (d.cat) { const c = cfgNow().cats; setCfg({ cats: c.includes(d.cat) ? c.filter((x) => x !== d.cat) : [...c, d.cat] }); if (d.cat === CUSTOM.id) ui.focus = '#custom'; }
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
    if (c.length < 5) { i.focus(); return toast(T('Kod ma 5 liter.')); }
    if (!n) return $('#nick').focus();
    prefs.name = n.slice(0, 16); savePrefs(); go({ code: c });
  }
  else if (!v) i.focus();
  else if (f === 'nick') { iAm({ name: v.slice(0, 16) }); if (D) go({ code: D.code }); else start(); }
  else if (f === 'slowo') {
    if (room.card && !room.card.imp && G.leaks(v, room.card.word)) return toast(T('To zdradza hasło. Wymyśl coś innego.'));
    if (room.S.r.words.some((w) => G.norm(w.w) === G.norm(v) && w.w)) return toast(T('To słowo już padło.'));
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
  if (!wasOn) sfx('flip');
});
addEventListener('pointerup', () => { if (!held) return; const long = Date.now() - held > 350; held = 0; fromPointer = Date.now(); ui.on = long ? false : !wasOn; render(); });
addEventListener('pointercancel', () => { if (held) { held = 0; ui.on = false; render(); } });
root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
root.addEventListener('click', (e) => { if (e.target.closest('[data-hold]') && Date.now() - fromPointer > 600) { ui.on = !ui.on; if (ui.on) sfx('flip'); seen(); render(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.dlg) DO.close(); });

for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(t, wake, { capture: true, passive: true });
addEventListener('pagehide', () => room?.bye?.());
addEventListener('pageshow', (e) => { if (e.persisted) room?.back?.(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.view !== 'dom') stayAwake(); });
addEventListener('resize', drawSoon);
document.addEventListener('fullscreenchange', () => { render(); drawSoon(); });
root.addEventListener('error', (e) => { const av = e.target.dataset?.av; if (av) { noAv.add(av); render(); } }, true);
addEventListener('hashchange', () => { if (!IN_DISCORD) route(); });

function route() {
  const c = G.cleanCode(location.hash.slice(1));
  if (c.length === 5) { if (room?.code !== c) go({ code: c }); } else if (ui.view !== 'dom' && ui.view === 'pokoj') home(); else render();
}
/** Zapamiętuje, kim jest gracz. Wpisany ręcznie nick oznacza grę bez awatara. */
function iAm({ name, av = null }) { Object.assign(prefs, { name, av }); savePrefs(); }

/** Wejście do pokoju kanału. Nick i awatar bierzemy z Discorda za każdym razem, bo nick zależy od serwera. */
async function channel() {
  ui.view = 'laduje'; render();
  try { iAm(await D.me()); } catch (e) { console.warn(e); ui.why = e.message; ui.view = 'kto'; return render(); }
  go({ code: D.code });
}

purgeRooms();
countStart();
if (IN_DISCORD) {
  ui.view = 'laduje'; render();
  import('./discord.js?v=20').then((m) => m.startDiscord()).then((d) => { D = d; return channel(); })
    .catch((e) => { console.error(e); ui.view = 'laduje'; toast(T('Nie udało się połączyć z Discordem. Zamknij aktywność i otwórz ją ponownie.')); });
} else route();
if (!IN_DISCORD && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
