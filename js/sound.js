// Dźwięki gry Impostor. Wszystko liczy przeglądarka, nie ma żadnych plików do pobrania.
// Każdy dźwięk to funkcja (k, t): k = zestaw instrumentów, t = chwila startu w sekundach.

const N = { A2: 110, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196, A3: 220, Bb3: 233.08, B3: 246.94, C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, G4: 392, Gs4: 415.3, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, A6: 1760 };

const noiseOf = new WeakMap();
function noiseBuf(ctx) {
  let b = noiseOf.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseOf.set(ctx, b);
  }
  return b;
}

/** Instrumenty podpięte pod dane wyjście. */
function kit(ctx, out) {
  const env = (t, v, a, d) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(out);
    return g;
  };
  const osc = (type, f, t, len, to, dest, det = 0) => {
    const o = ctx.createOscillator();
    o.type = type; o.detune.value = det;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(dest); o.start(t); o.stop(t + len + 0.05);
    return o;
  };
  const k = {
    /** Zwykły ton, może zjechać albo wjechać do `to`. */
    tone: (t, f, d, v = 0.3, { to, type = 'sine', a = 0.004 } = {}) => osc(type, f, t, a + d, to, env(t, v, a, d)),
    /** Drewniana marimba, główna barwa gry. */
    mar(t, f, v = 0.3, d = 0.34) {
      k.tone(t, f, d, v); k.tone(t, f * 3.93, d * 0.22, v * 0.3); k.tone(t, f * 2, d * 0.5, v * 0.12, { type: 'triangle' });
    },
    /** Szum przez filtr: kartka, oklaski, talerz. */
    hiss(t, f, d, v = 0.3, { to, q = 1, type = 'bandpass', a = 0.003 } = {}) {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
      s.buffer = noiseBuf(ctx); s.loop = true; b.type = type; b.Q.value = q;
      b.frequency.setValueAtTime(f, t);
      if (to) b.frequency.exponentialRampToValueAtTime(to, t + a + d);
      s.connect(b).connect(env(t, v, a, d));
      s.start(t, (f % 97) / 97); s.stop(t + a + d + 0.05);
    },
    /** Akord z syntezatora, jak w disco. */
    stab(t, fs, d = 0.28, v = 0.16, { open = 3200, type = 'sawtooth', a = 0.006 } = {}) {
      const b = ctx.createBiquadFilter();
      b.type = 'lowpass'; b.Q.value = 3;
      b.frequency.setValueAtTime(open, t); b.frequency.exponentialRampToValueAtTime(420, t + a + d);
      b.connect(env(t, v, a, d));
      for (const f of fs) { osc(type, f, t, a + d, null, b, -6); osc(type, f, t, a + d, null, b, 6); }
    },
    kick: (t, v = 0.8) => { k.tone(t, 150, 0.2, v, { to: 46, a: 0.002 }); k.hiss(t, 2400, 0.012, v * 0.2); },
    clap(t, v = 0.4) { for (const x of [0, 0.011, 0.023]) k.hiss(t + x, 1500, 0.02, v * 0.7, { q: 1.4 }); k.hiss(t + 0.032, 1400, 0.13, v, { q: 1.2 }); },
    hat: (t, v = 0.14) => k.hiss(t, 8200, 0.045, v, { type: 'highpass' }),
    crash: (t, v = 0.34, d = 1.3) => { k.hiss(t, 5200, d, v, { type: 'highpass' }); k.hiss(t, 3100, d * 0.5, v * 0.5, { q: 0.7 }); },
  };
  return k;
}

const SOUNDS = {
  /** Ktoś dołącza */
  join: (k, t) => { k.mar(t, N.E5); k.mar(t + 0.1, N.A5, 0.34, 0.42); },
  /** Ktoś wychodzi */
  leave: (k, t) => { k.mar(t, N.A4, 0.26); k.mar(t + 0.12, N.E4, 0.28, 0.42); },
  /** Rozdanie kart */
  start: (k, t) => {
    for (let i = 0; i < 5; i++) k.hiss(t + i * 0.085, 2600 + i * 420, 0.05, 0.4, { q: 1.6, to: 5200 });
    k.kick(t + 0.5); k.stab(t + 0.5, [N.A3, N.C4, N.E4, N.G4], 0.16);
    k.hat(t + 0.62); k.stab(t + 0.75, [N.A3, N.C4, N.E4, N.G4], 0.1, 0.11);
    k.kick(t + 0.87); k.clap(t + 0.87, 0.34); k.stab(t + 0.87, [N.D4, N.F4, N.A4, N.C5], 0.5, 0.17);
  },
  /** Odkrycie karty; zawsze taki sam, żeby nie zdradzał roli */
  flip: (k, t) => { k.hiss(t, 900, 0.13, 0.5, { to: 5200, q: 1.1, a: 0.03 }); k.hiss(t + 0.15, 2600, 0.035, 0.5, { q: 2 }); k.tone(t + 0.15, 420, 0.06, 0.16, { to: 210 }); },
  /** Twoja kolej */
  turn: (k, t) => { k.mar(t, N.A5, 0.36); k.mar(t + 0.11, N.C6, 0.36); k.mar(t + 0.22, N.E6, 0.4, 0.75); k.tone(t + 0.22, N.A6, 0.5, 0.06); },
  /** Bicie serca, n = ile sekund zostało */
  time: (k, t, n = 5) => {
    const f = 88 + (5 - n) * 9, v = 0.7 + (5 - n) * 0.06, gap = n < 3 ? [0, 0.5] : [0];
    for (const x of gap) { k.tone(t + x, f * 1.7, 0.16, v, { to: f * 0.7 }); k.tone(t + x, f * 3.4, 0.11, 0.3, { to: f * 1.5, type: 'triangle' }); k.tone(t + x + 0.17, f * 1.4, 0.16, v * 0.7, { to: f * 0.6 }); k.tone(t + x + 0.17, f * 2.9, 0.05, 0.14, { to: f, type: 'triangle' }); }
    k.tone(t, [0, N.G4, N.F4, N.E4, N.D4, N.C4][n], 0.8, 0.07, { type: 'triangle', a: 0.12 });
  },
  /** Ktoś napisał słowo */
  word: (k, t) => { k.tone(t, 280, 0.055, 0.5, { to: 940 }); k.mar(t + 0.06, N.D5, 0.24, 0.24); },
  /** Ktoś skończył rysować */
  drawn: (k, t) => { for (const [x, f, g] of [[0, 2600, 4200], [0.1, 4000, 2400], [0.2, 2500, 4600]]) k.hiss(t + x, f, 0.07, 0.34, { to: g, q: 3, a: 0.015 }); k.mar(t + 0.32, N.D5, 0.26, 0.28); },
  /** Pominięte */
  skip: (k, t) => {
    const wah = (x, f, to, d) => { k.stab(t + x, [f], d, 0.3, { open: 1500, a: 0.04 }); k.tone(t + x, f, d, 0.16, { to, type: 'triangle', a: 0.03 }); };
    wah(0, N.D4, N.Cs4, 0.2); wah(0.25, N.Cs4, N.C4, 0.2); wah(0.5, N.C4, N.A3, 0.55);
  },
  /** Wiadomość na czacie */
  chat: (k, t) => { k.tone(t, 1250, 0.035, 0.2); k.tone(t + 0.045, 1680, 0.045, 0.16); },
  /** Głosowanie */
  vote: (k, t) => {
    k.kick(t, 0.7); k.kick(t + 0.18, 0.7); k.kick(t + 0.36, 0.95);
    for (const [m, v, d] of [[1, 0.34, 1.5], [1.48, 0.2, 1.2], [2.09, 0.16, 0.9], [2.74, 0.1, 0.6], [4.1, 0.06, 0.35]]) k.tone(t + 0.36, 196 * m, d, v);
    k.hiss(t + 0.36, 3000, 0.4, 0.1);
  },
  /** Ktoś oddał głos */
  ballot: (k, t) => { k.tone(t, 190, 0.1, 0.8, { to: 70, a: 0.002 }); k.hiss(t, 1300, 0.04, 0.5, { q: 0.9 }); k.hiss(t + 0.09, 3400, 0.02, 0.18, { q: 2 }); },
  /** Ostatnia szansa impostora */
  last: (k, t) => {
    k.stab(t, [N.A2, N.Eb4 / 2], 0.5, 0.3, { open: 1300 }); k.stab(t + 0.55, [N.A2, N.Eb4 / 2], 0.16, 0.22, { open: 1100 });
    for (let i = 0; i < 14; i++) k.stab(t + 0.75 + i * 0.075, [N.A3, N.Eb4], 0.06, 0.06 + i * 0.011, { open: 1200 + i * 190 });
  },
  /** Werbel przed odsłonięciem */
  reveal: (k, t) => {
    const n = 30;
    for (let i = 0; i < n; i++) { const x = (i / n) * 1.35, v = 0.1 + 0.34 * (i / n) ** 1.6; k.hiss(t + x, 1900, 0.05, v, { q: 0.8 }); k.tone(t + x, 190, 0.04, v * 0.5, { to: 150 }); }
    k.kick(t + 1.4, 0.9); k.crash(t + 1.4); k.stab(t + 1.4, [N.A3, N.E4, N.A4], 0.5, 0.16);
  },
  /** Wygrywają gracze */
  caught: (k, t) => {
    const br = (x, fs, d, v = 0.17) => k.stab(t + x, fs, d, v, { open: 4200, a: 0.02 });
    br(0, [N.C4, N.E4, N.G4], 0.1); br(0.15, [N.C4, N.E4, N.G4], 0.1); br(0.3, [N.C4, N.E4, N.G4], 0.1);
    br(0.45, [N.F4, N.A4, N.C5], 0.28); br(0.78, [N.G4, N.B4, N.D5], 0.2); br(1.02, [N.C4, N.G4, N.C5, N.E5], 1.0, 0.18);
    k.kick(t + 0.45, 0.6); k.kick(t + 1.02); k.crash(t + 1.02, 0.24, 1.1);
  },
  /** Wygrywa impostor */
  escaped: (k, t) => {
    const org = (x, fs, d) => { k.stab(t + x, fs, d, 0.17, { type: 'square', open: 1700, a: 0.02 }); };
    org(0, [N.A2, N.A3, N.C4, N.E4], 0.2); org(0.27, [N.A2, N.A3, N.C4, N.E4], 0.12);
    org(0.45, [N.A2, N.Gs4 / 2, N.D4, N.F4], 0.34); org(0.88, [N.A2 / 2, N.A3, N.C4, N.Eb4, N.A4], 1.3);
    k.tone(t + 0.88, 70, 1.1, 0.4, { to: 48 });
  },
};

// Wyrównana głośność.
const LEVEL = { join: 0.81, leave: 0.69, start: 0.64, flip: 3.27, turn: 0.93, time: 0.79, word: 1.12, drawn: 1.01, skip: 0.73, chat: 1.45, vote: 0.59, ballot: 0.79, last: 0.75, reveal: 0.59, caught: 0.72, escaped: 0.39 };

/* ------------------------------------------------------------ odtwarzanie */

let ctx = null, master = null, on = true;

/** Przeglądarki pozwalają grać dopiero po pierwszym dotknięciu, więc wołamy to z kliknięć. */
export function wake() {
  if (!on) return;
  try {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // nie wycisza muzyki ani rozmowy na iPhonie
      ctx = new A();
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -10; c.ratio.value = 6;
      master = ctx.createGain(); master.gain.value = 0.9;
      master.connect(c).connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
  } catch { ctx = null; }
}
export function setSound(v) { on = v; if (on) wake(); else ctx?.suspend()?.catch?.(() => {}); }

export function sfx(id, { at = 0, vol = 1, arg } = {}) {
  globalThis.sfxLog?.push(id); // podgląd dla testów
  if (!on || ctx?.state !== 'running' || !SOUNDS[id]) return;
  const g = ctx.createGain();
  g.gain.value = LEVEL[id] * vol;
  g.connect(master);
  SOUNDS[id](kit(ctx, g), ctx.currentTime + 0.02 + at, arg);
  setTimeout(() => g.disconnect(), (at + 6) * 1000);
}

/* ------------------------------------------------------------ kiedy co gra */

const TURNS = ['kolejka', 'rysowanie'];
export const DRUM = 1.4; // tyle trwa werbel, zanim pokażemy karty

/** Skrót stanu pokoju, z którego widać, co się właśnie wydarzyło. */
export function snap(S, me) {
  const r = S.r;
  return {
    code: S.code, ph: S.phase, rid: r?.id, idx: r?.idx ?? 0, n: S.ps.length,
    skips: r?.skips?.length || 0, votes: r?.voted.length || 0, how: r?.out?.how,
    mine: !!r && TURNS.includes(S.phase) && r.order[r.idx % r.order.length] === me,
    chat: S.chat.reduce((a, m) => (m.sys || m.p === me ? a : Math.max(a, m.n)), -1),
    gone: r?.gone.length || 0,
  };
}

/** Porównuje dwa skróty i zwraca dźwięki do zagrania: [nazwa, opóźnienie]. */
export function cues(a, b) {
  if (!a || a.code !== b.code) return [];
  const out = [], turns = TURNS.includes(b.ph), was = TURNS.includes(a.ph), same = a.rid === b.rid;
  if (b.n > a.n) out.push(['join', 0]);
  else if (b.n < a.n) out.push(['leave', 0]);
  if (b.chat > a.chat && b.ph !== 'karty') out.push(['chat', 0]);
  let t = 0;
  if (b.rid && !same && b.ph === 'karty') out.push(['start', 0]);
  if (same && was && b.idx > a.idx && b.gone === a.gone) {
    if (b.skips > a.skips) { out.push(['skip', 0]); t = 0.95; } else { out.push([a.ph === 'kolejka' ? 'word' : 'drawn', 0]); t = 0.4; }
  }
  if (same && b.ph === 'glosowanie') {
    if (a.ph !== b.ph) out.push(['vote', t]);
    else if (b.votes > a.votes) out.push(['ballot', 0]);
  }
  if (turns && b.mine && !(a.mine && same && a.idx === b.idx)) out.push(['turn', t]);
  if (same && b.ph !== a.ph && ['ostatnia', 'wynik'].includes(b.ph)) {
    let d = 0;
    if (drums(a, b)) { out.push(['reveal', 0]); d = DRUM + 0.55; }
    if (b.ph === 'ostatnia') out.push(['last', d]);
    else if (['zlapany', 'nikt-dobrze', 'nawial'].includes(b.how)) out.push(['caught', d]);
    else if (b.how !== 'odkryty') out.push(['escaped', d]);
  }
  return out;
}
/** Czy przed pokazaniem wyniku gramy werbel (wtedy ekran też chwilę czeka). */
export const drums = (a, b) => !!a && a.code === b.code && a.rid === b.rid && ['glosowanie', 'rozmowa'].includes(a.ph) && ['ostatnia', 'wynik'].includes(b.ph) && b.how !== 'nawial';
