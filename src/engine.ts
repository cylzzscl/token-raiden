import { AGENTS, CHIP_W, CHIP_H, AgentId, drawBendingLaser, drawCyberBoss, drawCyberObstacle, drawDrop, drawSynergyArc, drawVectorJet } from "./sprites";
import { SfxSynth } from "./sfx";

export type SpecialEvent = "skill" | "mcp" | "new_session";
export type ViewMode = "dome" | "cockpit" | "orb";
export interface TokenPulse {
  agent: AgentId; kind: "preheat" | "usage";
  input_delta: number; output_delta: number; cache_delta: number; byte_energy: number; today_total: number;
  event?: SpecialEvent;
}
interface Fighter {
  agent: AgentId; slot: number; x: number; y: number; vx: number; vy: number; bank: number; energy: number;
  missiles: number; shield: number; fireCd: number; seekToggle: number; laserX: number; laserY: number; lastSeen: number; enterT: number; exitT: number;
  powerLv: number; skillT: number; mcpT: number; muzzleT: number;
  tx: Float32Array; ty: Float32Array;
  tHead: number; tCd: number;
}
interface CanopyGeom { cx: number; rx: number; feathRx: number; feathRy: number; bellyY: number; }

const MAX_B = 96, MAX_O = 40, MAX_P = 180, MAX_D = 40, MAX_S = 45, TR = 8;
const P_COLS = ["#FEF08A", "#FB923C", "#F43F5E", "#E879F9", "#38BDF8", "#2DD4BF", "#FFFFFF"];
const PULSE_MS = 2500, LOCK_DEPTH = 0.26;
const FLOW = [0.85, 1.55, 2.5, 3.8];
const BIT_CHARS = ["0", "1", "✦", "1", "0", "◇"];

const byEnergy = (a: Fighter, b: Fighter) => b.energy - a.energy || b.lastSeen - a.lastSeen;

export class RaidenEngine {
  private canvas: HTMLCanvasElement; private ctx: CanvasRenderingContext2D; private sfx: SfxSynth;
  private onEvent: (ev: "boss_kill" | "charge_skill" | "callout", text?: string, slot?: number) => void;
  private w = 1280; private h = 600; private dpr = 1; private morph = 0;
  viewMode: ViewMode = "dome"; cockpitOpen = false; manualPilot: [number, number] | null = null;
  grazeCount = 0; cacheRatio = 0; tps = 0;
  gear = 0; maxSkillT = 0; maxMcpT = 0;

  private fighters: Fighter[] = [];
  private active: Fighter[] = [];
  private field = { cx: 0, rx: 0, feathRx: 0, feathRy: 0, bellyY: 0 };
  private boss = { active: false, x: 640, y: -40, vx: 68, hp: 0, ghostHp: 0, maxHp: 1100, hitFlash: 0, hitCd: 0, warnT: 0 };
  private demoBoss = false; private demoLeft = 0; private hitStop = 0; private bombWave = 0; private bombX = 640; private bombY = 260;
  private shake = 0; private flashA = 0; private spawnCd = 0.8;
  private tpsWindow: Array<[number, number]> = [];
  private lastTick = 0; private rafId = 0;

  private bAct = new Uint8Array(MAX_B); private bx = new Float32Array(MAX_B); private by = new Float32Array(MAX_B);
  private bvx = new Float32Array(MAX_B); private bvy = new Float32Array(MAX_B); private bdmg = new Float32Array(MAX_B);
  private bKind = new Uint8Array(MAX_B); private bCol = new Uint8Array(MAX_B); private bTgt = new Int16Array(MAX_B);
  private bxH = new Float32Array(MAX_B * TR); private byH = new Float32Array(MAX_B * TR); private bSlot = new Uint8Array(MAX_B);
  private oAct = new Uint8Array(MAX_O); private ox = new Float32Array(MAX_O); private oy = new Float32Array(MAX_O);
  private ovx = new Float32Array(MAX_O); private ovy = new Float32Array(MAX_O); private grazed = new Uint8Array(MAX_O);
  private oHp = new Float32Array(MAX_O); private oKind = new Uint8Array(MAX_O); private oFlash = new Float32Array(MAX_O);
  private pAct = new Uint8Array(MAX_P); private px = new Float32Array(MAX_P); private py = new Float32Array(MAX_P);
  private pvx = new Float32Array(MAX_P); private pvy = new Float32Array(MAX_P); private pLife = new Float32Array(MAX_P);
  private pMax = new Float32Array(MAX_P); private pCol = new Uint8Array(MAX_P); private pSize = new Float32Array(MAX_P);
  private pKind = new Uint8Array(MAX_P);
  private dAct = new Uint8Array(MAX_D); private dx = new Float32Array(MAX_D); private dy = new Float32Array(MAX_D);
  private dKind = new Uint8Array(MAX_D);
  private sx = new Float32Array(MAX_S); private sy = new Float32Array(MAX_S); private sz = new Float32Array(MAX_S);

  constructor(canvas: HTMLCanvasElement, sfx: SfxSynth, onEvent: (ev: "boss_kill" | "charge_skill" | "callout", text?: string, slot?: number) => void) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d")!; this.sfx = sfx; this.onEvent = onEvent;
    this.syncSize(true);
    window.addEventListener("resize", () => this.syncSize(false));
    this.ensureFighter("agy", -Infinity);
  }

  syncSize(initStars = false): void {
    const cw = Math.max(140, this.canvas.clientWidth || window.innerWidth || 1280);
    const ch = Math.max(140, this.canvas.clientHeight || window.innerHeight || 600);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!initStars && cw === this.w && ch === this.h && dpr === this.dpr) return;
    this.w = cw; this.h = ch; this.dpr = dpr;
    const g = this.geom();
    for (const f of this.fighters) {
      f.x = g.cx; f.y = this.viewMode === "orb" ? 80 : g.bellyY - 76;
      f.vx = f.vy = f.muzzleT = 0; f.tx.fill(f.x); f.ty.fill(f.y);
    }
    this.bAct.fill(0); this.oAct.fill(0);
    this.canvas.width = Math.round(cw * dpr); this.canvas.height = Math.round(ch * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < MAX_S; i++) {
      this.sx[i] = Math.random() * cw; this.sy[i] = Math.random() * ch;
      if (initStars) this.sz[i] = 0.7 + Math.random() * 1.6;
    }
  }

  start(): void {
    this.lastTick = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      if (document.hidden) return;
      const cruise = !this.gear && !this.manualPilot && !this.morph && !this.cockpitOpen && this.viewMode !== "cockpit";
      if (now - this.lastTick < (cruise ? 65 : 15)) return;
      const dt = Math.min(cruise ? 0.1 : 0.05, (now - this.lastTick) / 1000);
      this.lastTick = now;
      this.step(dt, now); this.render(now);
    };
    this.rafId = requestAnimationFrame(loop);
  }
  stop(): void { cancelAnimationFrame(this.rafId); }

  private geom(): CanopyGeom {
    const m = this.morph, cx = this.w * 0.5;
    const rx = this.w * (0.31 + 0.145 * m);
    const bellyY = this.h * (0.58 + 0.36 * m);
    const g = this.field;
    g.cx = cx; g.rx = rx; g.bellyY = bellyY;
    g.feathRx = Math.min(this.w * 0.492, rx * 1.14); g.feathRy = Math.min(this.h * 0.985, bellyY * 1.12);
    return g;
  }

  private floorAt(g: CanopyGeom, x: number): number {
    const u = Math.max(-1, Math.min(1, (x - g.cx) / Math.max(1, g.rx)));
    const sideY = this.h * (0.72 * this.morph);
    return sideY + (g.bellyY - sideY) * Math.pow(Math.max(0, 1 - u * u), 0.62 + 0.18 * this.morph);
  }

  private ensureFighter(agent: AgentId, now: number): Fighter {
    const ex = this.fighters.find((f) => f.agent === agent && f.exitT <= 0);
    if (ex) { ex.lastSeen = now; return ex; }
    const g = this.geom(), live = this.fighters.filter((f) => f.exitT <= 0);
    if (live.length >= 4) live.sort((a, b) => a.lastSeen - b.lastSeen)[0].exitT = 0.55;
    const sx = g.cx, sy = g.bellyY - 64;
    const f: Fighter = {
      agent, slot: 0, x: sx, y: sy, vx: 0, vy: 0, bank: 0, energy: 0, missiles: 0, shield: 0, fireCd: 0, seekToggle: 0, laserX: 0, laserY: 0,
      lastSeen: now, enterT: 0.48, exitT: 0, powerLv: 1, skillT: 0, mcpT: 0, muzzleT: 0,
      tx: new Float32Array(TR).fill(sx), ty: new Float32Array(TR).fill(sy),
      tHead: 0, tCd: 0,
    };
    this.fighters.push(f);
    this.onEvent("callout", `SORTIE ▸ ${AGENTS[agent]?.code || "AGENT"}`);
    return f;
  }

  triggerSpecialEvent(ev: SpecialEvent, agent: AgentId = "agy"): void {
    const g = this.geom(), f = this.ensureFighter(agent, performance.now());
    f.energy = Math.max(f.energy, 48);
    const kind = ev === "skill" ? 2 : ev === "mcp" ? 3 : 4;
    const dx = g.cx + (Math.random() - 0.5) * g.rx * 0.8, dy = 72 + Math.random() * 34;
    this.spawnDrop(dx, dy, kind); this.spawnRing(dx, dy, kind === 2 ? 3 : kind === 3 ? 4 : 0, 28);
    this.spawnObstacle(g, 1.6);
    this.onEvent("charge_skill", undefined, ev === "skill" ? 1 : ev === "mcp" ? 2 : 3);
    this.onEvent("callout", ev === "skill" ? "⚡ SKILL +1 [Alt+1]" : ev === "mcp" ? "🛸 FUNNEL +1 [Alt+2]" : "💥 SUPERNOVA +1 [Alt+3]");
  }

  // Player-triggered active skills (1: Plasma Overclock Storm, 2: 4-Wing Funnel Laser Matrix, 3: Supernova Homing Purge)
  triggerPlayerSkill(slot: 1 | 2 | 3): boolean {
    if (slot === 3) return this.triggerBomb();
    const g = this.geom(), lead = this.active[0] ?? this.fighters[0];
    lead.energy = Math.max(lead.energy, 65);
    for (let k = 0; k < 5; k++) this.spawnObstacle(g, 2.2);

    if (slot === 1) {
      lead.skillT = 9.0; this.shake = Math.max(this.shake, 4.5); this.sfx.play("power");
      this.spawnRing(lead.x, lead.y, 3, 56);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        this.spawnBullet(lead.x, lead.y, Math.cos(a) * 260, Math.sin(a) * 220, 18, 2, 3, this.pickTarget(lead.x, lead.y, k));
      }
      this.onEvent("callout", "⚡ SKILL 1 · PLASMA OVERDRIVE STORM!");
    } else {
      lead.mcpT = 11.0; this.shake = Math.max(this.shake, 4.0); this.sfx.play("power");
      this.spawnRing(lead.x, lead.y, 4, 62);
      for (let k = 0; k < 10; k++) {
        const s = k % 2 === 0 ? -1 : 1;
        this.spawnBullet(lead.x + s * 28, lead.y, s * (160 + k * 18), -120, 16, 2, 4, this.pickTarget(lead.x, lead.y, k));
      }
      this.onEvent("callout", "🛸 SKILL 2 · 4-WING FUNNEL LASER MATRIX!");
    }
    return true;
  }

  feedPulse(p: TokenPulse): void {
    if (!p.event && !(p.input_delta || p.output_delta || p.cache_delta || p.byte_energy)) return;
    const now = performance.now(), f = this.ensureFighter(p.agent, now);
    if (p.event) this.triggerSpecialEvent(p.event, p.agent);
    if (p.kind === "preheat") { f.energy = Math.max(f.energy, Math.min(30, p.byte_energy)); return; }
    const tot = p.input_delta + p.output_delta + p.cache_delta;
    if (tot > 0) this.tpsWindow.push([now, tot]);
    f.energy = Math.min(100, f.energy + Math.min(50, p.output_delta * 0.05 + p.input_delta * 0.015 + 10));
    if (p.input_delta > 60) f.missiles = Math.min(20, f.missiles + Math.ceil(p.input_delta / 400));
    if (p.cache_delta > 0) f.shield = Math.min(1, f.shield + Math.min(0.6, p.cache_delta / 8000));
    if (tot > 0) this.cacheRatio = Math.round(this.cacheRatio * 0.6 + (p.cache_delta / tot) * 40);
  }

  spawnBoss(label = "WARNING // CONTEXT DREADNOUGHT", hp = 1150): void {
    if (this.boss.active || this.viewMode === "orb") return;
    const g = this.geom();
    this.boss = { active: true, x: g.cx, y: 92, vx: 66, hp, ghostHp: hp, maxHp: hp, hitFlash: 0, hitCd: 0, warnT: 2.6 };
    this.shake = Math.max(this.shake, 4.0); this.sfx.play("boss"); this.onEvent("callout", label);
  }

  triggerBomb(): boolean {
    if (this.bombWave > 0.15) return false;
    const g = this.geom(), lead = this.fighters.find((f) => f.exitT <= 0);
    this.bombX = this.viewMode === "orb" ? this.w * 0.5 : (lead ? lead.x : g.cx);
    this.bombY = this.viewMode === "orb" ? 74 : (lead ? Math.max(g.bellyY * 0.4, lead.y - 80) : g.bellyY * 0.48);
    this.bombWave = 1.0; this.shake = 10; this.flashA = 0.24; this.hitStop = 0.045;
    this.sfx.play("bomb"); this.spawnBurst(this.bombX, this.bombY, 32, 0, 1.7);
    // Launch 24 omnidirectional Itano-Circus homing star-seekers
    if (this.viewMode !== "orb") {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        this.spawnBullet(this.bombX, this.bombY, Math.cos(a) * 320, Math.sin(a) * 280, 26, 2, k % 2 === 0 ? 0 : 4, this.pickTarget(this.bombX, this.bombY, k));
      }
    }
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) {
      this.oAct[i] = 0; this.spawnRing(this.ox[i], this.oy[i], 0, 44);
      this.spawnBurst(this.ox[i], this.oy[i], 9, 0); this.spawnDrop(this.ox[i], this.oy[i], 0);
    }
    if (this.boss.active) { this.boss.hp -= 380; this.boss.hitFlash = 0.18; if (this.boss.hp <= 0) this.killBoss(); }
    this.onEvent("callout", "💥 SKILL 3 · SUPERNOVA HOMING PURGE!");
    return true;
  }

  startDemo(): void {
    if (!this.boss.active && this.viewMode !== "orb") this.demoBoss = true;
    this.demoLeft = 5.8; this.spawnBoss("DEMO // DREADNOUGHT OVERLOAD", 320);
    const now = performance.now(), g = this.geom();
    (["claude", "agy", "codex", "cursor"] as AgentId[]).forEach((a) => {
      const f = this.ensureFighter(a, now); f.energy = 80; f.missiles = 10; f.shield = 0.9;
    });
    for (let k = 0; k < 8; k++) this.spawnObstacle(g, 2.4);
    this.spawnDrop(g.cx - g.rx * 0.3, 110, 2); this.spawnDrop(g.cx + g.rx * 0.3, 124, 3);
  }

  triggerCountdownClear(): void {
    this.spawnBoss("FINAL FIREWALL · QUOTA 0!", 90); this.triggerBomb(); this.onEvent("callout", "MISSION COMPLETE · OVERBURN!");
  }

  private killBoss(): void {
    this.demoBoss = this.boss.active = false; this.hitStop = 0.14; this.shake = 12; this.flashA = 0.3; this.sfx.play("boom");
    this.spawnRing(this.boss.x, this.boss.y, 3, 110); this.spawnRing(this.boss.x, this.boss.y, 0, 74);
    this.spawnBurst(this.boss.x, this.boss.y, 44, 1, 1.9);
    for (let i = 0; i < 18; i++) this.spawnDrop(this.boss.x + (Math.random() - 0.5) * 120, this.boss.y + (Math.random() - 0.5) * 44, 0);
    this.onEvent("boss_kill");
  }

  private step(dt: number, now: number): void {
    this.shake = Math.max(0, this.shake - dt * 24); this.flashA = Math.max(0, this.flashA - dt * 1.7);
    const prevMorph = this.morph;
    const targetM = (this.viewMode === "cockpit" || this.cockpitOpen || this.manualPilot || this.demoLeft > 0) ? 1 : 0;
    this.morph += (targetM - this.morph) * Math.min(1, dt * (targetM > this.morph ? 6.5 : 9.5));
    if (Math.abs(targetM - this.morph) < 0.002) this.morph = targetM;
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    this.demoLeft = Math.max(0, this.demoLeft - dt);
    if (this.demoBoss && !this.demoLeft) this.demoBoss = this.boss.active = false;
    while (this.tpsWindow.length && now - this.tpsWindow[0][0] > PULSE_MS) this.tpsWindow.shift();
    let total = 0;
    for (const pulse of this.tpsWindow) total += pulse[1];
    this.tps = this.demoLeft ? 5200 : Math.round(total * 1000 / PULSE_MS);

    // Only a recent pulse from this agent (or an explicit skill/demo) arms its guns.
    const active = this.active;
    active.length = 0;
    let latest: Fighter | undefined, armed = 0;
    for (const f of this.fighters) if (!f.exitT && (!latest || f.lastSeen >= latest.lastSeen)) latest = f;
    this.maxSkillT = this.maxMcpT = 0;
    for (let idx = this.fighters.length - 1; idx >= 0; idx--) {
      const f = this.fighters[idx];
      f.skillT = Math.max(0, f.skillT - dt); f.mcpT = Math.max(0, f.mcpT - dt);
      f.muzzleT = Math.max(0, f.muzzleT - dt); f.enterT = Math.max(0, f.enterT - dt);
      f.shield = Math.max(0, f.shield - dt * 0.08);
      if (!this.demoLeft && !f.skillT && !f.mcpT && now - f.lastSeen > PULSE_MS) {
        f.energy = f.missiles = f.muzzleT = 0;
        if (!f.exitT && f !== latest) f.exitT = 0.55;
      }
      if (f.exitT > 0) {
        f.bank = f.x < this.w / 2 ? -1 : 1; f.x += f.bank * 260 * dt; f.y -= 80 * dt;
        if ((f.exitT -= dt) <= 0) this.fighters.splice(idx, 1);
        continue;
      }
      if (f.energy || this.demoLeft || f.skillT || f.mcpT) armed++;
      this.maxSkillT = Math.max(this.maxSkillT, f.skillT); this.maxMcpT = Math.max(this.maxMcpT, f.mcpT);
      f.slot = active.length; active.push(f);
    }
    const combatActive = armed > 0;
    if (armed > 1) active.sort(byEnergy);
    const gear = !combatActive ? 0 : this.tps > 4000 ? 3 : this.tps > 800 ? 2 : 1;
    if (!gear && this.gear) {
      this.bAct.fill(0);
      for (let i = 0; i < MAX_O; i++) this.ovy[i] = Math.min(this.ovy[i], 44);
    }
    if (gear && !this.gear) this.spawnCd = 0;
    this.gear = gear;
    const spd = FLOW[gear];
    if (this.bombWave > 0) this.bombWave = Math.max(0, this.bombWave - dt * 1.5);

    if (this.viewMode === "orb") { this.stepOrb(dt, now, gear); return; }

    const g = this.geom();
    for (let i = 0; i < MAX_S; i++) {
      this.sy[i] += this.sz[i] * 30 * spd * dt;
      if (this.sy[i] > g.feathRy) { this.sy[i] = 0; this.sx[i] = g.cx + (Math.random() - 0.5) * g.feathRx * 2; }
    }
    if ((this.spawnCd -= dt) <= 0) {
      this.spawnCd = combatActive ? 0.62 - gear * 0.11 : 1.85 + Math.random() * 0.65;
      this.spawnObstacle(g, spd);
    }

    const spacing = Math.min(133, g.rx * 1.16 / Math.max(1, active.length - 1));
    const sway = Math.min(150, g.rx * (armed > 1 ? 0.09 : 0.48)) * Math.sin(now * 0.00044);
    for (let rank = 0; rank < active.length; rank++) {
      const f = active[rank];
      f.y += (this.morph - prevMorph) * (this.h * 0.36 - 22);
      if (this.manualPilot && !rank) {
        const tx = g.cx + (this.manualPilot[0] - 0.5) * g.rx * 1.85;
        const ty = Math.min(this.floorAt(g, tx) - 40, Math.max(58, this.manualPilot[1] * g.bellyY));
        f.vx = (tx - f.x) * 12; f.vy = (ty - f.y) * 12;
      } else {
        const offset = (f.slot - (active.length - 1) / 2) * spacing;
        const center = g.cx + offset + (armed > 1 ? sway : 0);
        const radius = armed > 1 ? spacing / 2 - 30 : g.rx * 0.7;
        this.steer(f, g, center, radius, sway, dt, now);
      }
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.bank += (Math.max(-1, Math.min(1, f.vx / 175)) - f.bank) * Math.min(1, dt * 12);
      if ((f.tCd -= dt) <= 0) {
        f.tCd = 0.026; f.tHead = (f.tHead + 1) & (TR - 1);
        f.tx[f.tHead] = f.x; f.ty[f.tHead] = f.y;
      }
      if ((f.fireCd -= dt) <= 0 && (f.energy || f.skillT || f.mcpT || this.demoLeft)) {
        f.fireCd = (f.skillT ? 0.32 : 0.64 - gear * 0.085) * (1 + (armed - 1) * 0.32);
        this.fireWeapon(f, (AGENTS[f.agent] || AGENTS.custom).weapon, gear, now);
      }
    }
    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) {
      const a = active[0], b = active[1], minX = Math.min(a.x, b.x) - 14, maxX = Math.max(a.x, b.x) + 14, midY = (a.y + b.y) * 0.5;
      for (let i = 0; i < MAX_O; i++) if (this.oAct[i] && this.ox[i] >= minX && this.ox[i] <= maxX && Math.abs(this.oy[i] - midY) < 30) this.damageObstacle(i, 110 * dt);
    }
    if (gear && this.boss.active) {
      this.boss.hitFlash = Math.max(0, this.boss.hitFlash - dt); this.boss.hitCd = Math.max(0, this.boss.hitCd - dt);
      this.boss.warnT = Math.max(0, this.boss.warnT - dt);
      this.boss.ghostHp += (Math.max(0, this.boss.hp) - this.boss.ghostHp) * Math.min(1, dt * 4.2);
      this.boss.x += this.boss.vx * dt;
      const lim = g.rx * 0.6;
      if (this.boss.x < g.cx - lim) { this.boss.x = g.cx - lim; this.boss.vx = Math.abs(this.boss.vx); }
      if (this.boss.x > g.cx + lim) { this.boss.x = g.cx + lim; this.boss.vx = -Math.abs(this.boss.vx); }
      this.boss.y = 88 + this.morph * 16;
    }

    for (let i = 0; i < MAX_B; i++) {
      if (!this.bAct[i]) continue;
      if (this.bKind[i] === 2) {
        const sl = (this.bSlot[i] + 1) & (TR - 1); this.bSlot[i] = sl;
        this.bxH[i * TR + sl] = this.bx[i]; this.byH[i * TR + sl] = this.by[i];
        const ti = this.bTgt[i];
        if (ti === 999 ? this.boss.active : ti >= 0 && this.oAct[ti] && this.oy[ti] >= 0) {
          const dx = (ti === 999 ? this.boss.x : this.ox[ti]) - this.bx[i];
          const dy = (ti === 999 ? this.boss.y : this.oy[ti]) - this.by[i];
          const speed = 360 / Math.max(1, Math.hypot(dx, dy)), turn = Math.min(1, dt * 8);
          this.bvx[i] += (dx * speed - this.bvx[i]) * turn;
          this.bvy[i] += (dy * speed - this.bvy[i]) * turn;
        } else this.bTgt[i] = -1;
      }
      this.bx[i] += this.bvx[i] * dt; this.by[i] += this.bvy[i] * dt;
      if (this.by[i] < (this.boss.active ? -30 : g.bellyY * LOCK_DEPTH - CHIP_H - 6) || this.by[i] > g.feathRy + 20 || Math.abs(this.bx[i] - g.cx) > g.feathRx + 30) { this.bAct[i] = 0; continue; }
      if (this.boss.active && Math.abs(this.bx[i] - this.boss.x) < 70 && Math.abs(this.by[i] - this.boss.y) < 32) {
        this.boss.hp -= this.bdmg[i];
        if (this.boss.hitCd <= 0) { this.boss.hitFlash = 0.04; this.boss.hitCd = 0.14; }
        this.spawnBurst(this.bx[i], this.by[i], 3, 4); this.sfx.play("hit");
        this.bAct[i] = 0;
        if (this.boss.hp <= 0) this.killBoss(); continue;
      }
      for (let j = 0; j < MAX_O; j++) {
        if (!this.oAct[j] || this.oy[j] < g.bellyY * LOCK_DEPTH) continue;
        if (Math.abs(this.bx[i] - this.ox[j]) > CHIP_W + 3 || Math.abs(this.by[i] - this.oy[j]) > CHIP_H + 5) continue;
        const piercing = this.bKind[i] === 1 || this.bKind[i] === 5;
        if (piercing && this.bTgt[i] === j) continue;
        this.damageObstacle(j, this.bdmg[i]);
        if (!piercing) { this.bAct[i] = 0; break; }
        this.bTgt[i] = j;
      }
    }
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) {
      if (this.oFlash[i] > 0) this.oFlash[i] = Math.max(0, this.oFlash[i] - dt);
      this.ox[i] += this.ovx[i] * dt; this.oy[i] += this.ovy[i] * dt;
      if (this.oy[i] > g.feathRy || Math.abs(this.ox[i] - g.cx) > g.feathRx) this.oAct[i] = 0;
    }
    this.stepParticlesAndDrops(dt, g, now, active[0]);
  }

  // Score reachable paths against the full time each chip crosses the wings.
  private steer(f: Fighter, g: CanopyGeom, center: number, radius: number, sway: number, dt: number, now: number): void {
    const speed = this.gear ? 174 : 72, target = this.gear ? this.pickTarget(center, f.y, 0) : -1;
    const aim = target === 999 ? this.boss.x : target >= 0 ? this.ox[target] : center + sway;
    const tx = Math.max(center - radius, Math.min(center + radius, aim));
    const ty = this.floorAt(g, f.x) - 76 - this.morph * 22 + (f.slot % 2) * 14 + Math.cos(now * 0.001) * 7;
    const vy = Math.max(-speed * 0.55, Math.min(speed * 0.55, (ty - f.y) * 3));
    const desired = Math.max(-speed, Math.min(speed, (tx - f.x) * 2));
    let best = Infinity, vx = 0;
    for (let lane = -3; lane <= 4; lane++) {
      const v = lane === 4 ? desired : lane * speed / 3;
      let cost = Math.abs(v - desired) + Math.abs(v - f.vx) * 0.32;
      const drift = Math.abs(f.x + v * (this.gear ? 0.18 : 0.5) - center) - radius;
      if (drift > 0) cost += drift * (this.gear ? 85 : 12);
      for (let i = 0; i < MAX_O; i++) {
        if (!this.oAct[i]) continue;
        const dy = f.y - this.oy[i], dx = f.x - this.ox[i];
        const fall = Math.max(12, this.ovy[i] - vy * 0.4);
        const start = Math.max(0, (dy - 39) / fall), end = Math.min(this.gear ? 0.95 : 2.1, (dy + 39) / fall);
        if (start > end) continue;
        const dv = v - this.ovx[i], time = dv ? Math.max(start, Math.min(end, -dx / dv)) : start;
        const gap = Math.abs(dx + dv * time);
        if (start < 0.3) {
          const overlap = Math.max(0, 54 - Math.abs(dx + dv * Math.min(0.3, end)));
          cost += this.gear ? overlap * 28 : overlap * overlap * 10;
        }
        if (gap < 58) cost += (58 - gap) * 26 / (0.4 + time);
        if (lane === 4 && !this.grazed[i] && Math.abs(dy) < 18 && Math.abs(dx) > 44 && Math.abs(dx) < 51) {
          this.grazed[i] = 1; this.grazeCount++; this.spawnBurst(f.x - Math.sign(dx) * 22, f.y, 2, 0);
        }
      }
      if (cost < best) { best = cost; vx = v; }
    }
    const blend = Math.min(1, dt * 8);
    f.vx += (vx - f.vx) * blend; f.vy += (vy - f.vy) * blend;
    const ratio = Math.max(1, Math.hypot(f.vx, f.vy) / speed);
    f.vx /= ratio; f.vy /= ratio;
  }

  private stepOrb(dt: number, now: number, gear: number): void {
    const ox = this.w * 0.5, oy = 74, lead = this.active[0];
    const tx = ox + Math.sin(now * 0.0024) * (9 + gear * 4), ty = oy + 6 + Math.cos(now * 0.0031) * 4;
    lead.x += (tx - lead.x) * Math.min(1, dt * 8); lead.y += (ty - lead.y) * Math.min(1, dt * 8);
    lead.bank = Math.sin(now * 0.0024 + 1.1) * 0.55;
    if ((lead.fireCd -= dt) <= 0 && (lead.energy > 0.3 || gear > 0)) {
      lead.fireCd = 0.64 - gear * 0.085; lead.muzzleT = 0.1;
      this.spawnBurst(lead.x, lead.y - 24, 2, gear >= 3 ? 0 : 4, 0.7);
    }
    for (let i = 0; i < MAX_P; i++) if (this.pAct[i]) {
      this.px[i] += this.pvx[i] * dt; this.py[i] += this.pvy[i] * dt;
      if ((this.pLife[i] -= dt) <= 0) this.pAct[i] = 0;
    }
  }

  private stepParticlesAndDrops(dt: number, g: CanopyGeom, now: number, lead?: Fighter): void {
    for (let i = 0; i < MAX_P; i++) if (this.pAct[i]) {
      if (this.pKind[i] === 0) { this.pvx[i] *= 0.94; this.pvy[i] *= 0.94; }
      this.px[i] += this.pvx[i] * dt; this.py[i] += this.pvy[i] * dt;
      if ((this.pLife[i] -= dt) <= 0) this.pAct[i] = 0;
    }
    for (let i = 0; i < MAX_D; i++) if (this.dAct[i]) {
      const k = this.dKind[i];
      if (k === 0) {
        this.dx[i] += (g.cx - this.dx[i]) * dt * 5.5; this.dy[i] += (16 - this.dy[i]) * dt * 5.5;
        if (this.dy[i] <= 24) { this.dAct[i] = 0; this.sfx.play("medal"); }
      } else {
        if (lead) { this.dx[i] += (lead.x - this.dx[i]) * dt * 3.4; this.dy[i] += (lead.y - this.dy[i]) * dt * 3.4; }
        else this.dy[i] += 60 * dt;
        if (lead && Math.hypot(lead.x - this.dx[i], lead.y - this.dy[i]) < 34) {
          const boost = Math.max(this.demoLeft, (lead.lastSeen + PULSE_MS - now) / 1000);
          const cIdx = k === 2 ? 3 : k === 3 ? 4 : 0;
          this.dAct[i] = 0; this.sfx.play("power"); this.shake = Math.max(this.shake, 2.5);
          this.spawnRing(lead.x, lead.y, cIdx, 36); this.spawnBurst(lead.x, lead.y, 14, cIdx, 1.3);
          if (k === 1) { lead.powerLv = Math.min(3, lead.powerLv + 1); this.onEvent("callout", "✦ WEAPON UPGRADE [P]!"); }
          else if (k === 2 && boost > 0) { lead.skillT = Math.max(lead.skillT, boost); this.onEvent("callout", "⚡ PLASMA OVERDRIVE ENGAGED!"); }
          else if (k === 3 && boost > 0) { lead.mcpT = Math.max(lead.mcpT, boost); this.onEvent("callout", "🛸 FUNNEL MATRIX ENGAGED!"); }
          else if (k === 4) { this.onEvent("callout", "💥 SUPERNOVA CORE READY [Alt+3]!"); }
        } else if (this.dy[i] > g.feathRy) this.dAct[i] = 0;
      }
    }
  }

  private fireWeapon(f: Fighter, weapon: string, gear: number, now: number): void {
    const target = this.pickTarget(f.x, f.y, 0);
    if (target < 0) { f.fireCd = 0.1; return; }
    f.muzzleT = 0.105;
    if (weapon === "laser") {
      f.laserX = target === 999 ? this.boss.x : this.ox[target];
      f.laserY = target === 999 ? this.boss.y : this.oy[target];
      if (target === 999) {
        this.boss.hp -= 20; this.boss.hitFlash = 0.05;
        if (this.boss.hp <= 0) this.killBoss();
      } else this.damageObstacle(target, 14);
    } else if (weapon === "vulcan") {
      for (let k = -1; k <= 1; k++) this.spawnBullet(f.x, f.y - 16, k * 74, -490, 10 + f.powerLv, 0, 1);
    } else if (weapon === "rail") {
      this.spawnBullet(f.x, f.y - 20, 0, -680, 18 + f.powerLv, 1, 5);
    } else {
      const wave = weapon === "wave";
      for (let side = -1; side <= 1; side += 2) {
        this.spawnBullet(f.x + side * 8, f.y - 14, wave ? side * 45 : 0, -460, 9 + f.powerLv, wave ? 3 : 4, wave ? 5 : 4);
      }
    }
    if (f.mcpT > 0) {
      for (let d = 0; d < 4; d++) {
        const ti = this.pickTarget(f.x, f.y, d);
        if (ti === 999) { this.boss.hp -= 6; if (this.boss.hp <= 0) this.killBoss(); }
        else if (ti >= 0) this.damageObstacle(ti, 4);
      }
    }
    this.sfx.play(weapon === "laser" ? "laser" : "shot");
    // Input can shorten the interval, never add a second salvo or bypass the cooldown.
    if (++f.seekToggle >= (f.missiles || weapon === "swarm" ? 2 : 3)) {
      const lock = this.pickTarget(f.x, f.y, 1);
      if (lock < 0) return;
      const side = (lock === 999 ? this.boss.x : this.ox[lock]) < f.x ? -1 : 1;
      f.seekToggle = 0; f.missiles = Math.max(0, f.missiles - 1);
      this.spawnBullet(f.x + side * 15, f.y, side * 210, -48, 12 + gear, 2, 4, lock);
      if (f.skillT > 0) this.spawnBullet(f.x, f.y - 18, Math.sin(now * 0.02) * 85, -500, 24, 5, 3);
    }
  }

  private pickTarget(x: number, y: number, seed: number): number {
    const aim = x + ((seed + 1) % 3 - 1) * 90;
    let best = -1, distance = Infinity;
    for (let i = 0; i < MAX_O; i++) {
      if (!this.oAct[i] || this.oy[i] < this.field.bellyY * LOCK_DEPTH || this.oy[i] > y - 12) continue;
      const d = (this.ox[i] - aim) ** 2 + (this.oy[i] - y) ** 2;
      if (d < distance) { distance = d; best = i; }
    }
    return best < 0 && this.boss.active ? 999 : best;
  }

  private damageObstacle(i: number, dmg: number): void {
    this.oHp[i] -= dmg; this.oFlash[i] = 0.065; this.spawnBurst(this.ox[i], this.oy[i], 1, 4, 0.9, true);
    if (this.oHp[i] <= 0) {
      const c = this.oKind[i] < 4 ? 2 : this.oKind[i] < 8 ? 4 : 3;
      this.oAct[i] = 0; this.sfx.play("boom"); this.shake = Math.max(this.shake, 1.3);
      this.spawnRing(this.ox[i], this.oy[i], c, 34); this.spawnBurst(this.ox[i], this.oy[i], 7, c, 1.05, true);
      if (Math.random() < 0.32) this.spawnDrop(this.ox[i], this.oy[i], Math.random() < 0.22 ? 1 : 0);
    }
  }

  private spawnBullet(x: number, y: number, vx: number, vy: number, dmg: number, kind: number, col: number, tgt = -1): void {
    for (let i = 0; i < MAX_B; i++) if (!this.bAct[i]) {
      this.bAct[i] = 1; this.bx[i] = x; this.by[i] = y; this.bvx[i] = vx; this.bvy[i] = vy;
      this.bdmg[i] = dmg; this.bKind[i] = kind; this.bCol[i] = col; this.bTgt[i] = tgt; this.bSlot[i] = 0;
      for (let s = 0; s < TR; s++) { this.bxH[i * TR + s] = x; this.byH[i * TR + s] = y; }
      return;
    }
  }

  private spawnObstacle(g: CanopyGeom, spd: number): void {
    for (let i = 0; i < MAX_O; i++) if (!this.oAct[i]) {
      const span = g.rx * 0.68;
      let x = 0;
      for (let attempt = 0; attempt < 5; attempt++) {
        x = g.cx + (Math.random() * 2 - 1) * span;
        let clear = true;
        for (let j = 0; j < MAX_O; j++) if (this.oAct[j] && this.oy[j] < 16 && Math.abs(x - this.ox[j]) < 55) clear = false;
        if (clear) break;
        if (attempt === 4) return;
      }
      this.oAct[i] = 1; this.ox[i] = x; this.oy[i] = -12;
      this.ovx[i] = (Math.random() - 0.5) * 20; this.ovy[i] = (40 + Math.random() * 12) * spd;
      this.oKind[i] = Math.floor(Math.random() * 12); this.oHp[i] = 16 + (this.oKind[i] >> 2) * 3;
      this.oFlash[i] = this.grazed[i] = 0; return;
    }
  }

  private spawnRing(x: number, y: number, col: number, targetR: number): void {
    for (let i = 0; i < MAX_P; i++) if (!this.pAct[i]) {
      this.pAct[i] = 1; this.pKind[i] = 1; this.px[i] = x; this.py[i] = y; this.pvx[i] = 0; this.pvy[i] = 0;
      this.pLife[i] = 0.28; this.pMax[i] = 0.28; this.pCol[i] = col % P_COLS.length; this.pSize[i] = targetR; return;
    }
  }

  private spawnBurst(x: number, y: number, n: number, col: number, scale = 1, withBits = false): void {
    for (let k = 0; k < n; k++) for (let i = 0; i < MAX_P; i++) if (!this.pAct[i]) {
      const a = Math.random() * Math.PI * 2, sp = (55 + Math.random() * 170) * scale, isBit = withBits && k % 3 === 0;
      const life = (isBit ? 0.36 : 0.24 + Math.random() * 0.24) * Math.min(1.3, scale);
      this.pAct[i] = 1; this.pKind[i] = isBit ? 2 : 0; this.px[i] = x; this.py[i] = y;
      this.pvx[i] = Math.cos(a) * sp * (isBit ? 0.55 : 1); this.pvy[i] = Math.sin(a) * sp * (isBit ? 0.55 : 1);
      this.pLife[i] = life; this.pMax[i] = life; this.pCol[i] = (col + (k % 2)) % P_COLS.length; this.pSize[i] = (2.4 + Math.random() * 2.6) * scale; break;
    }
  }

  private spawnDrop(x: number, y: number, kind: number): void {
    for (let i = 0; i < MAX_D; i++) if (!this.dAct[i]) { this.dAct[i] = 1; this.dx[i] = x; this.dy[i] = y; this.dKind[i] = kind; return; }
  }

  private renderOrb(now: number): void {
    const ctx = this.ctx, ox = this.w * 0.5, oy = 74, or = 54;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    // Soft borderless holographic radial field (melts smoothly into desktop!)
    const grad = ctx.createRadialGradient(ox, oy, 8, ox, oy, or + 10);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.16)");
    grad.addColorStop(0.68, "rgba(139, 92, 246, 0.22)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(ox, oy, or + 10, 0, 6.283); ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const spin = now * (0.002 + this.gear * 0.0024), ringCol = this.gear >= 3 ? "#FACC15" : "#38BDF8";
    ctx.strokeStyle = ringCol; ctx.lineWidth = 2.2;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(ox, oy, or - 2, spin + k * 2.094, spin + k * 2.094 + 1.15); ctx.stroke(); }
    ctx.strokeStyle = "rgba(240, 171, 252, 0.55)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ox, oy, or - 8, -spin * 1.5, -spin * 1.5 + 2.4); ctx.stroke();
    ctx.restore();

    const lead = this.active[0];
    if (lead) {
      if (lead.muzzleT > 0) drawBendingLaser(ctx, lead.x, lead.y - 24, ox + Math.sin(now * 0.008) * 14, oy - or + 8, now, this.gear >= 3 ? 1 : 0);
      drawVectorJet(ctx, lead.agent, lead.x, lead.y, 58, lead.bank, this.gear, now, lead.muzzleT);
    }
    for (let i = 0; i < MAX_P; i++) if (this.pAct[i]) {
      ctx.fillStyle = P_COLS[this.pCol[i]]; ctx.globalAlpha = Math.max(0, this.pLife[i] / this.pMax[i]);
      ctx.fillRect(this.px[i] - 1.5, this.py[i] - 1.5, 3, 3);
    }
    ctx.restore();
  }

  private render(now: number): void {
    if (this.viewMode === "orb") { this.renderOrb(now); return; }
    const ctx = this.ctx, g = this.geom();
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    if (this.shake > 0.15) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    // Optional soft atmospheric mist when user enables bg-blur (still zero border!)
    if (document.body.classList.contains("bg-blur")) {
      ctx.fillStyle = "rgba(8, 12, 26, 0.22)"; ctx.fillRect(0, 0, this.w, this.h);
    }

    ctx.fillStyle = "#bae6fd";
    for (let i = 0; i < MAX_S; i++) {
      ctx.globalAlpha = 0.12 + this.sz[i] * 0.12;
      ctx.fillRect(this.sx[i], this.sy[i], this.sz[i], this.sz[i] * (this.tps > 800 ? 2.6 : 1));
    }
    ctx.globalAlpha = 1;

    // Borderless Floating Holographic Cockpit Arc Gauges (fade in during Half-Screen Cockpit mode, zero outer border!)
    if (this.morph > 0.12) {
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = this.morph * 0.85;
      const segs = 10, litTps = Math.min(segs, Math.ceil((this.tps / 4200) * segs)), litSh = Math.min(segs, Math.ceil((Math.max(15, this.cacheRatio) / 100) * segs));
      for (let s = 0; s < segs; s++) {
        const uL = -0.68 + s * 0.042, uR = 0.68 - s * 0.042;
        const xL = g.cx + uL * g.rx, yL = this.floorAt(g, xL) - 22;
        const xR = g.cx + uR * g.rx, yR = this.floorAt(g, xR) - 22;
        ctx.fillStyle = s < litTps ? (s >= 7 ? "#FACC15" : "#E879F9") : "rgba(148,163,184,0.14)";
        ctx.fillRect(xL - 6, yL - 2, 11, 3.5);
        ctx.fillStyle = s < litSh ? "#38BDF8" : "rgba(148,163,184,0.14)";
        ctx.fillRect(xR - 5, yR - 2, 11, 3.5);
      }
      ctx.restore();
    }

    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) drawCyberObstacle(ctx, this.ox[i], this.oy[i], this.oKind[i], this.oFlash[i] > 0);
    if (this.gear && this.boss.active) drawCyberBoss(ctx, this.boss.x, this.boss.y, 136 + this.morph * 18, 48, this.boss.hp / this.boss.maxHp, this.boss.ghostHp / this.boss.maxHp, this.boss.hitFlash > 0, this.boss.warnT, g.cx - g.rx * 0.85, g.rx * 1.7, now);

    const active = this.active;
    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) drawSynergyArc(ctx, active[0].x, active[0].y, active[1].x, active[1].y, now);

    // 4K Vector Spacecraft + Wingtip Vortex Ribbons + Skill/Funnel Rigs
    const sz = 52 + Math.round(this.morph * 6);
    for (let fi = 0; fi < this.fighters.length; fi++) {
      const f = this.fighters[fi], meta = AGENTS[f.agent] || AGENTS.custom;
      // Wingtip luminous silk vortex contrails
      if (f.exitT <= 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
        const scale = sz / 44;
        ctx.strokeStyle = meta.accent + "50"; ctx.lineWidth = 1.4;
        for (let side = -1; side <= 1; side += 2) {
          const dx = side * meta.wingTip[0] * scale, dy = meta.wingTip[1] * scale + dx * f.bank * 0.2;
          ctx.beginPath(); ctx.moveTo(f.x + dx, f.y + dy);
          for (let h = 1; h < TR; h++) {
            const sl = (f.tHead - h + TR) & (TR - 1);
            ctx.lineTo(f.tx[sl] + dx, f.ty[sl] + dy + h * 2);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      if (meta.weapon === "laser" && f.muzzleT > 0 && !f.exitT) {
        drawBendingLaser(ctx, f.x, f.y - 20, f.laserX, f.laserY, now, 0);
      }
      if ((this.gear >= 3 || f.enterT > 0 || f.skillT > 0) && f.exitT <= 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        for (let gh = 1; gh <= 2; gh++) {
          const slot = (f.tHead - gh * 2 + TR) & (TR - 1);
          ctx.globalAlpha = 0.19 - gh * 0.065;
          drawVectorJet(ctx, f.agent, f.tx[slot], f.ty[slot] + gh * 4, sz * (1 - gh * 0.06), f.bank, this.gear, now, 0, true);
        }
        ctx.restore();
      }
      if (f.shield > 0.05 || f.skillT > 0 || f.mcpT > 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        if (f.shield > 0.05) { ctx.strokeStyle = `rgba(56,189,248,${0.24 + f.shield * 0.5})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(f.x, f.y, sz * 0.62, 0, 6.283); ctx.stroke(); }
        if (f.skillT > 0) {
          const ra = now * 0.0045, rr = sz * 0.8;
          ctx.strokeStyle = "rgba(232,121,249,0.85)"; ctx.lineWidth = 1.8;
          for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(f.x, f.y, rr, ra + q * 2.094, ra + q * 2.094 + 1.35); ctx.stroke(); }
          ctx.strokeStyle = "rgba(250,204,21,0.7)"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(f.x, f.y, rr * 1.18, -ra * 1.5, -ra * 1.5 + 4.2); ctx.stroke();
        }
        if (f.mcpT > 0) { // 4-Wing Funnel Laser Matrix!
          const ang = now * 0.0048;
          for (let d = 0; d < 4; d++) {
            const da = ang + d * 1.57, dx = f.x + Math.cos(da) * 46, dy = f.y + Math.sin(da) * 20 - 6;
            const ti = f.muzzleT > 0 ? this.pickTarget(f.x, f.y, d) : -1;
            const lx = ti === 999 ? this.boss.x : ti >= 0 ? this.ox[ti] : dx, ly = ti === 999 ? this.boss.y : ti >= 0 ? this.oy[ti] : dy - 90;
            if (ti >= 0) {
              ctx.strokeStyle = "rgba(34,211,238,0.42)"; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(lx, ly); ctx.stroke();
              ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(lx, ly); ctx.stroke();
            }
            ctx.save(); ctx.translate(dx, dy); ctx.rotate(Math.atan2(ly - dy, lx - dx) + 1.57);
            ctx.fillStyle = "#22D3EE"; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(8, 4); ctx.lineTo(0, 1.5); ctx.lineTo(-8, 4); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-1.5, -5, 3, 6); ctx.restore();
          }
        }
        ctx.restore();
      }
      if (this.manualPilot && active[0] === f) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = "rgba(56,189,248,0.75)"; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(f.x, f.y, sz * 0.84, 0, 6.283); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
      }
      drawVectorJet(ctx, f.agent, f.x, f.y, sz, f.bank, this.gear, now, f.muzzleT);
    }

    for (let i = 0; i < MAX_D; i++) if (this.dAct[i]) drawDrop(ctx, this.dx[i], this.dy[i], this.dKind[i], now);

    // Additive Pass: Tapered Itano-Circus Homing Comet Ribbons, Forward Plasma & Supernova Explosions
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
    for (let i = 0; i < MAX_B; i++) {
      if (!this.bAct[i]) continue;
      const x = this.bx[i], y = this.by[i], k = this.bKind[i], col = P_COLS[this.bCol[i]];
      if (k === 5) {
        ctx.strokeStyle = "#E879F9"; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(x, y, 10.5, 0, 6.283); ctx.stroke();
        ctx.strokeStyle = "#FEF08A"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 10.5, 0, 6.283); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(now * 0.016); ctx.strokeStyle = "#FFFFFF"; ctx.strokeRect(-5, -5, 10, 10); ctx.restore();
      } else if (k === 1) {
        ctx.fillStyle = "rgba(16,185,129,0.5)"; ctx.fillRect(x - 4.5, y - 16, 9, 34);
        ctx.fillStyle = "#6EE7B7"; ctx.fillRect(x - 2.2, y - 15, 4.4, 30); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(x - 1, y - 16, 2, 28);
      } else if (k === 3) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.bvy[i], this.bvx[i]) + 1.57);
        ctx.strokeStyle = "rgba(45,212,191,0.65)"; ctx.lineWidth = 6.5; ctx.beginPath(); ctx.arc(0, 6, 12.5, -2.35, -0.79); ctx.stroke();
        ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, 5.5, 12.5, -2.25, -0.89); ctx.stroke(); ctx.restore();
      } else if (k === 2) { // 8-Segment Tapered Fading Comet Ribbon Seeker!
        const tailIdx = i * TR + ((this.bSlot[i] + 1) & (TR - 1));
        const tx0 = this.bxH[tailIdx], ty0 = this.byH[tailIdx];
        const cg = ctx.createLinearGradient(x, y, tx0, ty0);
        cg.addColorStop(0, "#FFFFFF"); cg.addColorStop(0.28, col); cg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let h = 0; h < TR; h++) {
          const idx = i * TR + ((this.bSlot[i] - h + TR) & (TR - 1));
          ctx.lineTo(this.bxH[idx], this.byH[idx]);
        }
        ctx.strokeStyle = cg; ctx.lineWidth = 3.2; ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 4.2, 0, 6.283); ctx.fill();
        ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(x, y, 2, 0, 6.283); ctx.fill();
      } else {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.bvy[i], this.bvx[i]) + 1.57);
        ctx.fillStyle = k === 4 ? "rgba(139,92,246,0.62)" : "rgba(234,88,12,0.62)";
        ctx.beginPath(); ctx.ellipse(0, 1, 3.6, 8.8, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = col; ctx.fillRect(-1.6, -5.5, 3.2, 11); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-0.85, -6, 1.7, 8); ctx.restore();
      }
    }
    if (this.bombWave > 0) {
      const w = this.bombWave, pw = 34 * w * w + 3, maxR = g.rx * 1.15;
      ctx.fillStyle = `rgba(245,158,11,${w * 0.42})`; ctx.fillRect(this.bombX - pw, 0, pw * 2, g.feathRy); ctx.fillRect(0, this.bombY - pw * 0.75, this.w, pw * 1.5);
      ctx.fillStyle = `rgba(255,255,255,${w * 0.85})`; ctx.fillRect(this.bombX - pw * 0.28, 0, pw * 0.56, g.feathRy); ctx.fillRect(0, this.bombY - pw * 0.22, this.w, pw * 0.44);
      ctx.strokeStyle = `rgba(56,189,248,${w * 0.85})`; ctx.lineWidth = 4.5 * w; ctx.beginPath(); ctx.arc(this.bombX, this.bombY, (1 - w) * maxR, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = `rgba(232,121,249,${w * 0.85})`; ctx.lineWidth = 6 * w; ctx.beginPath(); ctx.arc(this.bombX, this.bombY, Math.max(2, (0.96 - w) * maxR * 0.86), 0, 6.283); ctx.stroke();
      ctx.strokeStyle = `rgba(253,224,71,${w * 0.95})`; ctx.lineWidth = 10 * w; ctx.beginPath(); ctx.arc(this.bombX, this.bombY, Math.max(2, (0.92 - w) * maxR * 0.68), 0, 6.283); ctx.stroke();
    }
    ctx.font = "bold 9px ui-monospace, monospace";
    for (let i = 0; i < MAX_P; i++) {
      if (!this.pAct[i]) continue;
      const u = Math.max(0, this.pLife[i] / this.pMax[i]), col = P_COLS[this.pCol[i]];
      ctx.globalAlpha = Math.min(1, u * 1.5);
      if (this.pKind[i] === 1) { ctx.strokeStyle = col; ctx.lineWidth = 3 * u + 0.6; ctx.beginPath(); ctx.arc(this.px[i], this.py[i], this.pSize[i] * (1 - u * 0.82), 0, 6.283); ctx.stroke(); }
      else if (this.pKind[i] === 2) { ctx.fillStyle = col; ctx.fillText(BIT_CHARS[i % 6], this.px[i], this.py[i]); }
      else {
        ctx.strokeStyle = col; ctx.lineWidth = this.pSize[i];
        ctx.beginPath(); ctx.moveTo(this.px[i] - this.pvx[i] * 0.042, this.py[i] - this.pvy[i] * 0.042); ctx.lineTo(this.px[i], this.py[i]); ctx.stroke();
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(this.px[i] - 1, this.py[i] - 1, 2, 2);
      }
    }
    if (this.flashA > 0) { ctx.globalAlpha = this.flashA; ctx.fillStyle = "#FEF08A"; ctx.fillRect(0, 0, this.w, this.h); }
    ctx.restore();
    ctx.restore();

    // Point 1: Borderless Elliptical Alpha Feather Mask (destination-in) — zero visible seam or edge on desktop!
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.translate(g.cx, 0);
    ctx.scale(g.feathRx, g.feathRy);
    const mask = ctx.createRadialGradient(0, 0, 0.54, 0, 0, 1.0);
    mask.addColorStop(0, "rgba(0,0,0,1)");
    mask.addColorStop(0.68, "rgba(0,0,0,0.92)");
    mask.addColorStop(0.86, "rgba(0,0,0,0.38)");
    mask.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = mask;
    ctx.fillRect(-3, -0.5, 6, 3);
    ctx.restore();
  }
}
