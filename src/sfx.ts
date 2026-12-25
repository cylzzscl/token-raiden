export type SfxKind = "shot" | "laser" | "hit" | "boom" | "medal" | "bomb" | "boss" | "power";

type Note = [OscillatorType, number, number, number, number, number];
const RECIPES: Record<SfxKind, { cd: number; notes: Note[] }> = {
  shot:  { cd: 70,  notes: [["square", 940, 310, 0.04, 0.045, 0]] },
  laser: { cd: 130, notes: [["sawtooth", 520, 820, 0.08, 0.038, 0]] },
  hit:   { cd: 55,  notes: [["square", 260, 95, 0.032, 0.038, 0]] },
  boom:  { cd: 40,  notes: [["sawtooth", 210, 34, 0.2, 0.085, 0], ["triangle", 130, 26, 0.24, 0.08, 0]] },
  medal: { cd: 40,  notes: [["square", 988, 988, 0.042, 0.042, 0], ["square", 1318, 1318, 0.06, 0.042, 0.042]] },
  power: { cd: 80,  notes: [["triangle", 523, 784, 0.07, 0.06, 0], ["square", 784, 1568, 0.11, 0.05, 0.065]] },
  bomb:  { cd: 80,  notes: [["sawtooth", 310, 28, 0.45, 0.12, 0], ["square", 680, 85, 0.34, 0.07, 0.04]] },
  boss:  { cd: 100, notes: [["sawtooth", 330, 460, 0.12, 0.07, 0], ["sawtooth", 460, 280, 0.16, 0.07, 0.13]] },
};

export class SfxSynth {
  enabled = false;
  private ctx: AudioContext | null = null;
  private last: Record<string, number> = {};

  play(kind: SfxKind): void {
    if (!this.enabled) return;
    const now = performance.now(), r = RECIPES[kind];
    if (now - (this.last[kind] || 0) < r.cd) return;
    this.last[kind] = now;
    const ctx = this.ctx || (this.ctx = new AudioContext());
    if (ctx.state === "suspended") void ctx.resume();
    const base = ctx.currentTime;
    for (const [type, f0, f1, dur, vol, off] of r.notes) {
      const osc = ctx.createOscillator(), g = ctx.createGain(), t = base + off;
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }
  }
}
