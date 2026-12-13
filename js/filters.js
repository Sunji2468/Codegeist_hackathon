// One Euro filter: strong smoothing when the hand is still (removes shake), little lag when it moves fast.
export class OneEuro {
  constructor(minCutoff = 0.8, beta = 4, dCutoff = 0.5) { Object.assign(this, { minCutoff, beta, dCutoff }); this.reset(); }
  reset() { this.t = null; this.x = 0; this.dx = 0; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.t === null) { this.t = t; this.x = x; return x; }
    const dt = Math.max(t - this.t, 1e-3);
    this.dx += OneEuro.alpha(this.dCutoff, dt) * ((x - this.x) / dt - this.dx);
    this.x += OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    this.t = t;
    return this.x;
  }
}
