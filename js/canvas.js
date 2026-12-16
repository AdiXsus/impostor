// Wspólna kartka w trybie rysowania.
export const INK = ['#d7263d', '#1c6dd0', '#2e8b57', '#b8560b', '#6b3fa0', '#0b7a75', '#c2388b', '#6d5a1e', '#3b4a9c', '#a3123a',
  '#3f7d20', '#8a3ab9', '#00627a', '#9a4a2c', '#4d4d7a', '#ad1457', '#2f5d50', '#7a3b00', '#5a189a', '#37474f'];

export function paint(cv, layers) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w) return;
  const d = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = Math.max(3, w * 0.011);
  for (const { color, strokes } of layers) {
    g.strokeStyle = color;
    for (const s of strokes) {
      if (!s?.length) continue;
      const x = (i) => (s[i] / 1000) * w, y = (i) => (s[i + 1] / 1000) * h;
      g.beginPath();
      g.moveTo(x(0), y(0));
      if (s.length <= 2) g.lineTo(x(0) + 0.1, y(0));
      for (let i = 2; i < s.length - 2; i += 2) g.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 2)) / 2, (y(i) + y(i + 2)) / 2);
      if (s.length > 2) g.lineTo(x(s.length - 2), y(s.length - 2));
      g.stroke();
    }
  }
}

/** Zbiera kreski palcem, myszą albo rysikiem. */
export class Pen {
  constructor(cv, { one, onChange }) {
    this.strokes = []; this.cv = cv; this.one = one; this.onChange = onChange; this.left = 1400;
    this.h = { pointerdown: (e) => this.down(e), pointermove: (e) => this.move(e), pointerup: () => this.up(), pointercancel: () => this.up() };
    for (const [k, f] of Object.entries(this.h)) cv.addEventListener(k, f);
  }
  at(e) {
    const r = this.cv.getBoundingClientRect();
    const c = (v) => Math.max(0, Math.min(1000, Math.round(v * 1000)));
    return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)];
  }
  down(e) {
    if (this.cur || (e.button && e.pointerType === 'mouse')) return;
    e.preventDefault();
    this.cv.setPointerCapture(e.pointerId);
    if (this.one) { this.strokes = []; this.left = 1400; }
    if (this.left < 2 || this.strokes.length >= 60) return;
    this.cur = this.at(e); this.left -= 2;
    this.strokes.push(this.cur);
    this.onChange();
  }
  move(e) {
    if (!this.cur) return;
    for (const ev of e.getCoalescedEvents?.() || [e]) {
      const [x, y] = this.at(ev), n = this.cur.length;
      if (Math.hypot(x - this.cur[n - 2], y - this.cur[n - 1]) < 7 || this.left < 2) continue;
      this.cur.push(x, y); this.left -= 2;
    }
    this.onChange();
  }
  up() { this.cur = null; this.onChange(true); }
  undo() { const s = this.strokes.pop(); if (s) this.left += s.length; this.cur = null; this.onChange(true); }
  off() { for (const [k, f] of Object.entries(this.h)) this.cv.removeEventListener(k, f); }
}
