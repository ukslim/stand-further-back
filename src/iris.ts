/** Aperture blades that close over the page between chapters and open on the next one. */
export class Iris {
  /** 0 shut, 1 fully open */
  open = 0;
  private g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;

  constructor(private c: HTMLCanvasElement) {
    this.g = c.getContext('2d')!;
  }
  resize(w: number, h: number) {
    const k = Math.min(1.5, devicePixelRatio);
    this.w = w;
    this.h = h;
    this.c.width = w * k;
    this.c.height = h * k;
    this.g.setTransform(k, 0, 0, k, 0, 0);
  }
  draw() {
    const { g, w, h } = this;
    this.c.style.visibility = this.open >= 1 ? 'hidden' : 'visible';
    if (this.open >= 1) return;
    g.clearRect(0, 0, w, h);
    const n = 8, R = Math.hypot(w, h) / 2, r = this.open * R * 1.12, spin = this.open * 1.1 + 0.3;
    g.save();
    g.translate(w / 2, h / 2);
    const pt = (i: number, rad: number, off = 0) => { const a = spin + ((i + off) / n) * Math.PI * 2; return [Math.cos(a) * rad, Math.sin(a) * rad] as const; };
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pt(i, r), [x1, y1] = pt(i + 1, r), [x2, y2] = pt(i + 1, R * 2.6, 0.75), [x3, y3] = pt(i, R * 2.6, 0.75);
      const shade = 13 + Math.round(9 * (0.5 + 0.5 * Math.sin((i / n) * 6.28 + 0.8)));
      g.fillStyle = `rgb(${shade},${shade},${shade + 9})`;
      g.beginPath();
      g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3);
      g.closePath();
      g.fill();
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 1;
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.14)';
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    g.restore();
  }
}
