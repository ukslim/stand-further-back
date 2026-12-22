import { clamp } from './optics';

/** A lens-barrel ring: an engraved logarithmic scale that slides under a fixed index mark. */
export class Dial {
  private canvas = document.createElement('canvas');
  private out = document.createElement('output');
  private value = 1;
  private min = 1;
  private max = 10;
  private drawn = '';
  private readonly spread = 150; // px per factor of e

  constructor(private el: HTMLElement, label: string, private fmt: (v: number) => string, private ticks: number[], private onInput: (v: number) => void) {
    el.className = 'dial';
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', label);
    const name = document.createElement('span');
    name.textContent = label;
    el.append(name, this.out, this.canvas);

    let last = 0, vel = 0, down = false;
    el.addEventListener('pointerdown', (e) => {
      down = true;
      last = e.clientX;
      vel = 0;
      el.setPointerCapture(e.pointerId);
      el.classList.add('held');
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - last;
      last = e.clientX;
      vel = vel * 0.6 + dx * 0.4;
      this.nudge(-dx);
    });
    const up = () => {
      if (!down) return;
      down = false;
      el.classList.remove('held');
      const glide = () => {
        if (down || Math.abs(vel) < 0.4) return;
        vel *= 0.92;
        this.nudge(-vel);
        requestAnimationFrame(glide);
      };
      glide();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 8, ArrowUp: 8, ArrowLeft: -8, ArrowDown: -8, PageUp: 50, PageDown: -50, Home: -1e5, End: 1e5 }[e.key];
      if (!k) return;
      e.preventDefault();
      e.stopPropagation();
      this.nudge(k);
    });
  }

  private nudge(px: number) {
    this.onInput(clamp(this.value * Math.exp(px / this.spread), this.min, this.max));
  }

  set(v: number, min: number, max: number, ink: string, accent: string) {
    this.value = v;
    this.min = min;
    this.max = max;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = Math.min(2, devicePixelRatio);
    const key = `${v.toFixed(3)}|${min}|${max}|${ink}|${accent}|${w}|${h}`;
    if (key === this.drawn || !w) return;
    this.drawn = key;
    const text = this.fmt(v);
    this.out.textContent = text;
    this.el.setAttribute('aria-valuemin', String(Math.round(min)));
    this.el.setAttribute('aria-valuemax', String(Math.round(max)));
    this.el.setAttribute('aria-valuenow', v < 20 ? v.toFixed(1) : String(Math.round(v)));
    this.el.setAttribute('aria-valuetext', text);

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const g = this.canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '500 13px "Barlow Semi Condensed"';
    g.textAlign = 'center';
    g.fillStyle = g.strokeStyle = ink;
    const at = (t: number) => w / 2 + Math.log(t / v) * this.spread;
    // foreshorten toward the edges, like a scale wrapped round a barrel
    const wrap = (x: number) => { const u = (x - w / 2) / (w / 2); return Math.abs(u) > 1.5 ? null : { x: w / 2 + Math.sin((u * Math.PI) / 3) * (w / 2) * 1.15, a: Math.max(0, Math.cos((u * Math.PI) / 3) ** 2 * 1.3 - 0.3) }; };
    for (let i = 0; i < this.ticks.length; i++) {
      const t = this.ticks[i];
      if (t < min * 0.99 || t > max * 1.01) continue;
      const p = wrap(at(t));
      if (p) {
        g.globalAlpha = p.a;
        g.fillText(this.fmt(t).replace(/ (m|mm)$/, '').replace(/\.?0+(?= km)/, '').replace(/\.0$/, ''), p.x, h - 4);
        g.fillRect(p.x - 0.75, 3, 1.5, 11);
      }
      const nx = this.ticks[i + 1];
      if (!nx || nx > max * 1.01) continue;
      for (let j = 1; j < 5; j++) {
        const q = wrap(at(t + ((nx - t) * j) / 5));
        if (q) {
          g.globalAlpha = q.a * 0.55;
          g.fillRect(q.x - 0.5, 3, 1, 6);
        }
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = accent;
    g.fillRect(w / 2 - 1.25, 0, 2.5, h - 18);
  }
}
