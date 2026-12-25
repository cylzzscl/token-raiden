import { AGENTS, AgentId, drawBendingLaser, drawCyberBoss, drawCyberObstacle, drawDrop, drawSynergyArc, drawVectorJet } from "./sprites";
import { SfxSynth } from "./sfx";

export type SpecialEvent = "skill" | "mcp" | "new_session";
export type ViewMode = "dome" | "cockpit" | "orb";
export interface TokenPulse {
  agent: AgentId; kind: "preheat" | "usage";
  input_delta: number; output_delta: number; cache_delta: number; byte_energy: number; today_total: number;
  event?: SpecialEvent;
}
interface Fighter {
  agent: AgentId; x: number; y: number; vx: number; vy: number; bank: number; energy: number;
  missiles: number; shield: number; fireCd: number; seekToggle: number; lastSeen: number; enterT: number; exitT: number;
  powerLv: number; skillT: number; mcpT: number; muzzleT: number;
  tx: Float32Array; ty: Float32Array; wxL: Float32Array; wyL: Float32Array; wxR: Float32Array; wyR: Float32Array;
  tHead: number; tCd: number;
}
interface CanopyGeom { cx: number; rx: number; feathRx: number; feathRy: number; bellyY: number; }

const MAX_B = 220, MAX_O = 64, MAX_P = 280, MAX_D = 40, MAX_S = 90, TR = 8;
const P_COLS = ["#FEF08A", "#FB923C", "#F43F5E", "#E879F9", "#38BDF8", "#2DD4BF", "#FFFFFF"];
const BIT_CHARS = ["0", "1", "✦", "1", "0", "◇"];

export class RaidenEngine {
  private canvas: HTMLCanvasElement; private ctx: CanvasRenderingContext2D; private sfx: SfxSynth;
  private onEvent: (ev: "boss_kill" | "charge_skill" | "callout", text?: string, slot?: number) => void;
  private w = 1280; private h = 600; private dpr = 1; private morph = 0;
  viewMode: ViewMode = "dome"; cockpitOpen = false; manualPilot: [number, number] | null = null;
  grazeCount = 0; cacheRatio = 0; activeAgentNames = "ZEN PATROL"; tps = 0;
  gear = 0; maxSkillT = 0; maxMcpT = 0;

  private fighters: Fighter[] = [];
  private boss = { active: false, x: 640, y: -40, vx: 68, hp: 0, ghostHp: 0, maxHp: 1100, hitFlash: 0, hitCd: 0, warnT: 0 };
  private demoLeft = 0; private hitStop = 0; private bombWave = 0; private bombX = 640; private bombY = 260;
  private shake = 0; private flashA = 0; private spawnCd = 0.8;
  private tpsWindow: Array<[number, number]> = [];
  private lastTick = 0; private lastRender = 0; private rafId = 0;

  private bAct = new Uint8Array(MAX_B); private bx = new Float32Array(MAX_B); private by = new Float32Array(MAX_B);
  private bvx = new Float32Array(MAX_B); private bvy = new Float32Array(MAX_B); private bdmg = new Float32Array(MAX_B);
  private bKind = new Uint8Array(MAX_B); private bCol = new Uint8Array(MAX_B); private bTgt = new Int16Array(MAX_B);
  private bxH = new Float32Array(MAX_B * TR); private byH = new Float32Array(MAX_B * TR); private bSlot = new Uint8Array(MAX_B);
  private oAct = new Uint8Array(MAX_O); private ox = new Float32Array(MAX_O); private oy = new Float32Array(MAX_O);
  private ovx = new Float32Array(MAX_O); private ovy = new Float32Array(MAX_O); private oRad = new Float32Array(MAX_O);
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
    this.ensureFighter("agy", performance.now());
  }

  syncSize(initStars = false): void {
    const cw = Math.max(140, this.canvas.clientWidth || window.innerWidth || 1280);
    const ch = Math.max(140, this.canvas.clientHeight || window.innerHeight || 600);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!initStars && cw === this.w && ch === this.h && dpr === this.dpr) return;
    this.w = cw; this.h = ch; this.dpr = dpr;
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
      const dt = Math.min(0.05, (now - this.lastTick) / 1000);
      if (now - this.lastRender < 15) return; // Smooth 60 FPS for silky patrol & comet trails
      this.lastTick = now; this.lastRender = now;
      this.syncSize(false); this.step(dt, now); this.render(now);
    };
    this.rafId = requestAnimationFrame(loop);
  }
  stop(): void { cancelAnimationFrame(this.rafId); }

  private geom(): CanopyGeom {
    const m = this.morph, cx = this.w * 0.5;
    const rx = this.w * (0.31 + 0.145 * m);
    const bellyY = this.h * (0.58 + 0.36 * m);
    return { cx, rx, feathRx: Math.min(this.w * 0.492, rx * 1.14), feathRy: Math.min(this.h * 0.985, bellyY * 1.12), bellyY };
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
    if (live.length === 1 && now - live[0].lastSeen > 15000 && live[0].agent !== agent) live[0].exitT = 0.65;
    if (live.length >= 4) live.sort((a, b) => a.lastSeen - b.lastSeen)[0].exitT = 0.55;
    const sx = g.cx, sy = g.bellyY - 40;
    const f: Fighter = {
      agent, x: sx, y: sy, vx: 0, vy: 0, bank: 0, energy: 0, missiles: 0, shield: 0, fireCd: 0, seekToggle: 0,
      lastSeen: now, enterT: 0.48, exitT: 0, powerLv: 1, skillT: 0, mcpT: 0, muzzleT: 0,
      tx: new Float32Array(TR).fill(sx), ty: new Float32Array(TR).fill(sy),
      wxL: new Float32Array(TR).fill(sx - 18), wyL: new Float32Array(TR).fill(sy),
      wxR: new Float32Array(TR).fill(sx + 18), wyR: new Float32Array(TR).fill(sy),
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
    for (let k = 0; k < 5; k++) this.spawnObstacle(g, 2.0);
    this.onEvent("charge_skill", undefined, ev === "skill" ? 1 : ev === "mcp" ? 2 : 3);
    this.onEvent("callout", ev === "skill" ? "⚡ SKILL +1 [Alt+1]" : ev === "mcp" ? "🛸 FUNNEL +1 [Alt+2]" : "💥 SUPERNOVA +1 [Alt+3]");
  }

  // Player-triggered active skills (1: Plasma Overclock Storm, 2: 4-Wing Funnel Laser Matrix, 3: Supernova Homing Purge)
  triggerPlayerSkill(slot: 1 | 2 | 3): boolean {
    const now = performance.now(), g = this.geom();
    const lead = this.fighters.filter((f) => f.exitT <= 0).sort((a, b) => b.energy - a.energy)[0] || this.ensureFighter("agy", now);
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
      return true;
    }
    if (slot === 2) {
      lead.mcpT = 11.0; this.shake = Math.max(this.shake, 4.0); this.sfx.play("power");
      this.spawnRing(lead.x, lead.y, 4, 62);
      for (let k = 0; k < 10; k++) {
        const s = k % 2 === 0 ? -1 : 1;
        this.spawnBullet(lead.x + s * 28, lead.y, s * (160 + k * 18), -120, 16, 2, 4, this.pickTarget(lead.x, lead.y, k));
      }
      this.onEvent("callout", "🛸 SKILL 2 · 4-WING FUNNEL LASER MATRIX!");
      return true;
    }
    return this.triggerBomb();
  }

  feedPulse(p: TokenPulse): void {
    const now = performance.now(), f = this.ensureFighter(p.agent, now);
    if (p.event) this.triggerSpecialEvent(p.event, p.agent);
    if (p.kind === "preheat") { f.energy = Math.min(30, f.energy + Math.max(6, p.byte_energy * 0.3)); return; }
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
      this.oAct[i] = 0; this.spawnRing(this.ox[i], this.oy[i], 0, this.oRad[i] * 2.4);
      this.spawnBurst(this.ox[i], this.oy[i], 9, 0); this.spawnDrop(this.ox[i], this.oy[i], 0);
    }
    if (this.boss.active) { this.boss.hp -= 380; this.boss.hitFlash = 0.18; if (this.boss.hp <= 0) this.killBoss(); }
    this.onEvent("callout", "💥 SKILL 3 · SUPERNOVA HOMING PURGE!");
    return true;
  }

  startDemo(): void {
    this.demoLeft = 5.8; this.spawnBoss("DEMO // DREADNOUGHT OVERLOAD", 1900);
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
    this.boss.active = false; this.hitStop = 0.14; this.shake = 12; this.flashA = 0.3; this.sfx.play("boom");
    this.spawnRing(this.boss.x, this.boss.y, 3, 110); this.spawnRing(this.boss.x, this.boss.y, 0, 74);
    this.spawnBurst(this.boss.x, this.boss.y, 44, 1, 1.9);
    for (let i = 0; i < 18; i++) this.spawnDrop(this.boss.x + (Math.random() - 0.5) * 120, this.boss.y + (Math.random() - 0.5) * 44, 0);
    this.onEvent("boss_kill");
  }

  private step(dt: number, now: number): void {
    this.shake = Math.max(0, this.shake - dt * 24); this.flashA = Math.max(0, this.flashA - dt * 1.7);
    const targetM = (this.viewMode === "cockpit" || this.cockpitOpen || this.manualPilot !== null || this.demoLeft > 0) ? 1 : 0;
    this.morph += (targetM - this.morph) * Math.min(1, dt * (targetM > this.morph ? 6.5 : 9.5));
    if (Math.abs(targetM - this.morph) < 0.002) this.morph = targetM;
    if (this.hitStop > 0) { this.hitStop -= dt; return; }

    if (this.demoLeft > 0) {
      this.demoLeft -= dt; this.tps = 5200;
      for (const f of this.fighters) { f.energy = Math.max(f.energy, 68); f.shield = 0.88; }
    } else {
      while (this.tpsWindow.length && now - this.tpsWindow[0][0] > 2500) this.tpsWindow.shift();
      this.tps = Math.round(this.tpsWindow.reduce((s, [, v]) => s + v, 0) / 2.5);
    }

    // Manual pilot grants live weapon power & engaging combat waves even when Agents are idle!
    if (this.manualPilot !== null) {
      const lead = this.fighters.find((f) => f.exitT <= 0);
      if (lead) lead.energy = Math.max(lead.energy, 42);
    }
    const combatActive = this.tps > 0 || this.manualPilot !== null || this.demoLeft > 0 || this.boss.active
      || this.fighters.some((f) => f.exitT <= 0 && (f.energy > 0.4 || f.skillT > 0 || f.mcpT > 0));
    const gear = this.tps > 4000 ? 3 : (this.tps > 800 || this.manualPilot !== null) ? 2 : combatActive ? 1 : 0;
    this.gear = gear;
    const spd = [0.85, 1.55, 2.5, 3.8][gear];
    if (this.bombWave > 0) this.bombWave = Math.max(0, this.bombWave - dt * 1.5);

    if (this.viewMode === "orb") { this.stepOrb(dt, now, gear, spd); return; }

    const g = this.geom();
    for (let i = 0; i < MAX_S; i++) {
      this.sy[i] += this.sz[i] * 30 * spd * dt;
      if (this.sy[i] > g.feathRy) { this.sy[i] = 0; this.sx[i] = g.cx + (Math.random() - 0.5) * g.feathRx * 2; }
    }
    // Point 3: Sparse calm obstacles when idle (~2.0s); dense multi-target waves when task/combat is active (~0.18-0.34s)!
    if ((this.spawnCd -= dt) <= 0) {
      if (combatActive) {
        this.spawnCd = Math.max(0.16, 0.42 - gear * 0.08);
        this.spawnObstacle(g, spd);
        if (gear >= 2 && Math.random() < 0.45) this.spawnObstacle(g, spd);
      } else {
        this.spawnCd = 1.85 + Math.random() * 0.65;
        this.spawnObstacle(g, 0.85);
      }
    }

    const active = this.fighters.filter((f) => f.exitT <= 0).sort((a, b) => b.energy - a.energy);
    this.activeAgentNames = combatActive ? `INTERCEPT · ${active.length} JET${active.length > 1 ? "S" : ""}` : "ZEN PATROL";
    const offX = [0, -108, 108, 0], offY = [0, 16, 16, 46];
    let skMax = 0, mcMax = 0;

    for (let idx = 0; idx < this.fighters.length; idx++) {
      const f = this.fighters[idx];
      if (f.exitT > 0) { f.exitT -= dt; f.x += (idx % 2 === 0 ? -1 : 1) * 260 * dt; f.y -= 80 * dt; f.bank = idx % 2 === 0 ? -1 : 1; continue; }
      f.energy = Math.max(0, f.energy - dt * (2.2 + f.energy * 0.2));
      f.shield = Math.max(0, f.shield - dt * 0.08);
      if (f.muzzleT > 0) f.muzzleT = Math.max(0, f.muzzleT - dt);
      if (f.skillT > 0) { f.skillT = Math.max(0, f.skillT - dt); if (f.skillT > skMax) skMax = f.skillT; }
      if (f.mcpT > 0) { f.mcpT = Math.max(0, f.mcpT - dt); if (f.mcpT > mcMax) mcMax = f.mcpT; }

      const rank = Math.min(3, Math.max(0, active.indexOf(f)));
      let tx = g.cx + offX[rank], ty = this.floorAt(g, tx) - (66 + this.morph * 22) + offY[rank];

      if (this.manualPilot && rank === 0) {
        // Wide half-screen maneuvering space for manual piloting!
        tx = g.cx + (this.manualPilot[0] - 0.5) * g.rx * 1.85;
        const cf = this.floorAt(g, tx);
        ty = Math.min(cf - 36, Math.max(58, this.manualPilot[1] * g.bellyY));
        const k = Math.min(1, dt * 15), nx = f.x + (tx - f.x) * k, ny = f.y + (ty - f.y) * k;
        f.vx = (nx - f.x) / Math.max(0.008, dt); f.vy = (ny - f.y) / Math.max(0.008, dt);
        f.x = nx; f.y = ny;
      } else if (!combatActive) {
        // Point 3A: Idle Mode — Silky Constant-Speed Patrol + Early Predictive Evasion!
        let desiredX = g.cx + Math.sin(now * 0.00072 + rank * 1.6) * g.rx * 0.48 + offX[rank] * 0.5;
        for (let i = 0; i < MAX_O; i++) {
          if (!this.oAct[i]) continue;
          const dy = f.y - this.oy[i]; if (dy < -24 || dy > 230) continue;
          const predX = this.ox[i] + this.ovx[i] * (Math.max(0, dy) / Math.max(30, this.ovy[i]));
          const dx = desiredX - predX, safe = this.oRad[i] + 54;
          if (Math.abs(dx) < safe) desiredX += (dx >= 0 ? 1 : -1) * (safe - Math.abs(dx)) * 1.15;
          const edge = Math.hypot(f.x - this.ox[i], dy) - (this.oRad[i] + 18);
          if (edge > 0 && edge < 10) { this.grazeCount++; this.spawnBurst((f.x + this.ox[i]) * 0.5, (f.y + this.oy[i]) * 0.5, 2, 0); }
        }
        desiredX = Math.max(g.cx - g.rx * 0.72, Math.min(g.cx + g.rx * 0.72, desiredX));
        const desiredY = this.floorAt(g, desiredX) - 68 + Math.cos(now * 0.0011) * 10;
        // Capped constant cruise velocity (zero jerky acceleration!)
        const dx = desiredX - f.x, dy = desiredY - f.y, dist = Math.hypot(dx, dy);
        const maxStep = 128 * dt;
        const stepR = dist > maxStep ? maxStep / dist : 1;
        const tvx = (dx * stepR) / Math.max(0.008, dt), tvy = (dy * stepR) / Math.max(0.008, dt);
        f.vx += (tvx - f.vx) * Math.min(1, dt * 6); f.vy += (tvy - f.vy) * Math.min(1, dt * 6);
        f.x += f.vx * dt; f.y += f.vy * dt;
      } else {
        // Point 3B: Active Combat — Hyper-Agile Ace Hunter AI (actively hunts targets across full width + weaves around threats!)
        const huntIdx = this.pickHuntTarget(f.x, f.y, rank, g);
        tx = huntIdx === 999 ? this.boss.x + offX[rank] * 0.85 : huntIdx >= 0 ? this.ox[huntIdx] + offX[rank] * 0.35 : g.cx + Math.sin(now * 0.0022 + rank) * g.rx * 0.55;
        let evadeX = 0;
        for (let i = 0; i < MAX_O; i++) {
          if (!this.oAct[i]) continue;
          const dy = f.y - this.oy[i]; if (dy < -20 || dy > 150) continue;
          const dx = f.x - this.ox[i], d2 = dx * dx + dy * dy;
          if (d2 < 4600) evadeX += (dx >= 0 ? 1 : -1) * (this.oRad[i] + 42) * 26 / Math.max(24, d2);
          const edge = Math.sqrt(d2) - (this.oRad[i] + 16);
          if (edge > 0 && edge < 9) { this.grazeCount++; this.spawnBurst((f.x + this.ox[i]) * 0.5, (f.y + this.oy[i]) * 0.5, 2, 0); }
        }
        tx = Math.max(g.cx - g.rx * 0.78, Math.min(g.cx + g.rx * 0.78, tx + evadeX * 20));
        ty = Math.min(this.floorAt(g, tx) - 46, Math.max(66, this.floorAt(g, tx) - (72 + this.morph * 26) + offY[rank] + Math.sin(now * 0.004 + idx) * 12));
        if (f.enterT > 0) f.enterT -= dt;
        const k = Math.min(1, dt * 10.5), nx = f.x + (tx - f.x) * k, ny = f.y + (ty - f.y) * k;
        f.vx = (nx - f.x) / Math.max(0.008, dt); f.vy = (ny - f.y) / Math.max(0.008, dt);
        f.x = nx; f.y = ny;
      }

      f.bank += (Math.max(-1, Math.min(1, f.vx / 175)) - f.bank) * Math.min(1, dt * 12);
      if ((f.tCd -= dt) <= 0) {
        f.tCd = 0.026; f.tHead = (f.tHead + 1) & (TR - 1);
        f.tx[f.tHead] = f.x; f.ty[f.tHead] = f.y;
        const meta = AGENTS[f.agent] || AGENTS.custom, [wtx, wty] = meta.wingTip, sc = (40 + this.morph * 6) / 44;
        const ca = Math.cos(f.bank * 0.16), sa = Math.sin(f.bank * 0.16);
        const lx = -wtx * (1 + f.bank * 0.16) * sc, ly = wty * sc, rx = wtx * (1 - f.bank * 0.16) * sc, ry = wty * sc;
        f.wxL[f.tHead] = f.x + lx * ca - ly * sa; f.wyL[f.tHead] = f.y + lx * sa + ly * ca;
        f.wxR[f.tHead] = f.x + rx * ca - ry * sa; f.wyR[f.tHead] = f.y + rx * sa + ry * ca;
      }

      // MCP 4-Wing Funnel Drones continuously slice nearby targets with instant prism laser beams!
      if (f.mcpT > 0) {
        for (let d = 0; d < 4; d++) {
          const ti = this.pickTarget(f.x, f.y, d);
          if (ti === 999) { this.boss.hp -= 18 * dt; if (this.boss.hp <= 0) this.killBoss(); }
          else if (ti >= 0) this.damageObstacle(ti, 34 * dt);
        }
      }

      if ((f.fireCd -= dt) <= 0 && combatActive) {
        f.fireCd = (gear >= 3 || f.skillT > 0) ? 0.078 : gear === 2 ? 0.105 : 0.15;
        f.muzzleT = 0.045; this.fireWeapon(f, (AGENTS[f.agent] || AGENTS.custom).weapon, gear, now);
      }
    }
    this.maxSkillT = skMax; this.maxMcpT = mcMax;
    this.fighters = this.fighters.filter((f) => f.exitT >= 0);

    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) {
      const a = active[0], b = active[1], minX = Math.min(a.x, b.x) - 14, maxX = Math.max(a.x, b.x) + 14, midY = (a.y + b.y) * 0.5;
      for (let i = 0; i < MAX_O; i++) if (this.oAct[i] && this.ox[i] >= minX && this.ox[i] <= maxX && Math.abs(this.oy[i] - midY) < 30) this.damageObstacle(i, 110 * dt);
    }
    if (this.boss.active) {
      this.boss.hitFlash = Math.max(0, this.boss.hitFlash - dt); this.boss.hitCd = Math.max(0, this.boss.hitCd - dt);
      this.boss.warnT = Math.max(0, this.boss.warnT - dt);
      this.boss.ghostHp += (Math.max(0, this.boss.hp) - this.boss.ghostHp) * Math.min(1, dt * 4.2);
      this.boss.x += this.boss.vx * dt;
      const lim = g.rx * 0.6;
      if (this.boss.x < g.cx - lim) { this.boss.x = g.cx - lim; this.boss.vx = Math.abs(this.boss.vx); }
      if (this.boss.x > g.cx + lim) { this.boss.x = g.cx + lim; this.boss.vx = -Math.abs(this.boss.vx); }
      this.boss.y = 88 + this.morph * 16;
    }

    // Step Projectiles (with high-agility spline homing on bKind === 2 AND gentle magnetic assist on forward bolts!)
    for (let i = 0; i < MAX_B; i++) {
      if (!this.bAct[i]) continue;
      const sl = (this.bSlot[i] + 1) & (TR - 1); this.bSlot[i] = sl;
      this.bxH[i * TR + sl] = this.bx[i]; this.byH[i * TR + sl] = this.by[i];
      if (this.bKind[i] === 2) {
        let ti = this.bTgt[i];
        if (ti === 999 && !this.boss.active) ti = -1;
        if (ti >= 0 && ti < MAX_O && !this.oAct[ti]) ti = -1;
        if (ti < 0) { ti = this.pickTarget(this.bx[i], this.by[i], i); this.bTgt[i] = ti; }
        if (ti >= 0) {
          const tx = ti === 999 ? this.boss.x : this.ox[ti], ty = ti === 999 ? this.boss.y : this.oy[ti];
          const ang = Math.atan2(ty - this.by[i], tx - this.bx[i]), sp = 470;
          const turn = Math.min(1, dt * 10.5);
          this.bvx[i] += (Math.cos(ang) * sp - this.bvx[i]) * turn;
          this.bvy[i] += (Math.sin(ang) * sp - this.bvy[i]) * turn;
        }
      } else {
        // Gentle magnetic aim-assist on forward shots so near-misses curve cleanly into targets!
        const ti = this.findNearest(this.bx[i], this.by[i]);
        if (ti >= 0 && ti !== 999 && this.oy[ti] < this.by[i] && Math.abs(this.ox[ti] - this.bx[i]) < 95) {
          this.bvx[i] += (this.ox[ti] - this.bx[i]) * dt * 14;
        }
      }
      this.bx[i] += this.bvx[i] * dt; this.by[i] += this.bvy[i] * dt;
      if (this.by[i] < -30 || this.by[i] > g.feathRy + 20 || Math.abs(this.bx[i] - g.cx) > g.feathRx + 30) { this.bAct[i] = 0; continue; }
      if (this.boss.active && Math.abs(this.bx[i] - this.boss.x) < 70 && Math.abs(this.by[i] - this.boss.y) < 32) {
        this.boss.hp -= this.bdmg[i];
        if (this.boss.hitCd <= 0) { this.boss.hitFlash = 0.04; this.boss.hitCd = 0.14; }
        this.spawnBurst(this.bx[i], this.by[i], 3, 4); this.sfx.play("hit");
        if (this.bKind[i] !== 1 && this.bKind[i] !== 5) this.bAct[i] = 0;
        if (this.boss.hp <= 0) this.killBoss(); continue;
      }
      for (let j = 0; j < MAX_O; j++) {
        if (!this.oAct[j]) continue;
        const dx = this.bx[i] - this.ox[j], dy = this.by[i] - this.oy[j], rr = this.oRad[j] + (this.bKind[i] >= 2 ? 11 : 8);
        if (dx * dx + dy * dy <= rr * rr) { this.damageObstacle(j, this.bdmg[i]); if (this.bKind[i] !== 1 && this.bKind[i] !== 5) { this.bAct[i] = 0; break; } }
      }
    }
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) {
      if (this.oFlash[i] > 0) this.oFlash[i] = Math.max(0, this.oFlash[i] - dt);
      this.ox[i] += this.ovx[i] * dt; this.oy[i] += this.ovy[i] * dt;
      if (this.oy[i] > g.feathRy || Math.abs(this.ox[i] - g.cx) > g.feathRx) this.oAct[i] = 0;
    }
    this.stepParticlesAndDrops(dt, g, active[0]);
  }

  private stepOrb(dt: number, now: number, gear: number, spd: number): void {
    const ox = this.w * 0.5, oy = 74;
    for (let i = 0; i < 28; i++) {
      this.sy[i] += this.sz[i] * 24 * spd * dt;
      if (this.sy[i] > oy + 52) { this.sy[i] = oy - 52; this.sx[i] = ox + (Math.random() - 0.5) * 96; }
    }
    const lead = this.fighters.filter((f) => f.exitT <= 0).sort((a, b) => b.lastSeen - a.lastSeen)[0] || this.ensureFighter("agy", now);
    lead.energy = Math.max(0, lead.energy - dt * (2.2 + lead.energy * 0.2));
    if (lead.muzzleT > 0) lead.muzzleT = Math.max(0, lead.muzzleT - dt);
    const tx = ox + Math.sin(now * 0.0024) * (9 + gear * 4), ty = oy + 6 + Math.cos(now * 0.0031) * 4;
    lead.x += (tx - lead.x) * Math.min(1, dt * 8); lead.y += (ty - lead.y) * Math.min(1, dt * 8);
    lead.bank = Math.sin(now * 0.0024 + 1.1) * 0.55;
    if ((lead.fireCd -= dt) <= 0 && (lead.energy > 0.3 || gear > 0)) {
      lead.fireCd = gear >= 3 ? 0.11 : 0.2; lead.muzzleT = 0.05;
      this.spawnBurst(lead.x, lead.y - 24, 2, gear >= 3 ? 0 : 4, 0.7);
    }
    for (let i = 0; i < MAX_P; i++) if (this.pAct[i]) {
      this.px[i] += this.pvx[i] * dt; this.py[i] += this.pvy[i] * dt;
      if ((this.pLife[i] -= dt) <= 0) this.pAct[i] = 0;
    }
  }

  private stepParticlesAndDrops(dt: number, g: CanopyGeom, lead?: Fighter): void {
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
          const cIdx = k === 2 ? 3 : k === 3 ? 4 : 0;
          this.dAct[i] = 0; this.sfx.play("power"); this.shake = Math.max(this.shake, 2.5);
          this.spawnRing(lead.x, lead.y, cIdx, 36); this.spawnBurst(lead.x, lead.y, 14, cIdx, 1.3);
          if (k === 1) { lead.powerLv = Math.min(3, lead.powerLv + 1); this.onEvent("callout", "✦ WEAPON UPGRADE [P]!"); }
          else if (k === 2) { lead.skillT = Math.max(lead.skillT, 6); this.onEvent("callout", "⚡ PLASMA OVERDRIVE ENGAGED!"); }
          else if (k === 3) { lead.mcpT = Math.max(lead.mcpT, 7); this.onEvent("callout", "🛸 FUNNEL MATRIX ENGAGED!"); }
          else if (k === 4) { this.onEvent("callout", "💥 SUPERNOVA CORE READY [Alt+3]!"); }
        } else if (this.dy[i] > g.feathRy) this.dAct[i] = 0;
      }
    }
  }

  // Point 2: Dual-Trajectory Weaponry — Every Fighter Fires Forward Main Salvo + Curved Itano-Circus Homing Wing Seekers!
  private fireWeapon(f: Fighter, weapon: string, gear: number, now: number): void {
    const spread = gear >= 2 ? f.powerLv + 1 : 1;
    // 1. Forward Signature Main Cannon
    if (weapon === "laser") {
      const ti = this.findNearest(f.x, f.y - 18);
      if (ti === 999) {
        this.boss.hp -= 5.0 + gear * 1.8;
        if (this.boss.hitCd <= 0) { this.boss.hitFlash = 0.038; this.boss.hitCd = 0.15; }
        this.spawnBurst(this.boss.x + (Math.random() - 0.5) * 26, this.boss.y + 10, 2, 3);
        if (this.boss.hp <= 0) this.killBoss();
      } else if (ti >= 0) this.damageObstacle(ti, 12 + gear * 5);
      this.sfx.play("laser");
    } else if (weapon === "vulcan") {
      const n = Math.min(5, 1 + spread * 2);
      for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (k - (n - 1) / 2) * 0.15; this.spawnBullet(f.x, f.y - 16, Math.cos(a) * 510, Math.sin(a) * 510, 9, 0, 1); }
      this.sfx.play("shot");
    } else if (weapon === "rail") {
      this.spawnBullet(f.x, f.y - 20, 0, -720, 22, 1, 5); this.sfx.play("shot");
    } else if (weapon === "wave") {
      this.spawnBullet(f.x - 8, f.y - 14, -60, -450, 13, 3, 5); this.spawnBullet(f.x + 8, f.y - 14, 60, -450, 13, 3, 5); this.sfx.play("shot");
    } else {
      this.spawnBullet(f.x - 7, f.y - 15, 0, -520, 11.5, 4, 4); this.spawnBullet(f.x + 7, f.y - 15, 0, -520, 11.5, 4, 4); this.sfx.play("shot");
    }

    // 2. Curved Arc-Homing Wing Seekers on EVERY fighter (fanning outward then curving across the entire dome!)
    f.seekToggle = (f.seekToggle + 1) % (gear >= 2 ? 2 : 3);
    if (f.seekToggle === 0 || weapon === "swarm" || f.missiles > 0) {
      if (f.missiles > 0) f.missiles--;
      const colIdx = weapon === "vulcan" ? 1 : weapon === "laser" ? 3 : weapon === "rail" || weapon === "wave" ? 5 : 4;
      const pairs = gear >= 3 ? 2 : 1;
      for (let p = 0; p < pairs; p++) {
        for (const s of [-1, 1]) {
          const tgt = this.pickTarget(f.x + s * 140, f.y - 80, p * 2 + (s > 0 ? 1 : 0));
          this.spawnBullet(f.x + s * 14, f.y + 2, s * (185 + p * 75), -55 + p * 45, 13.5, 2, colIdx, tgt);
        }
      }
    }
    // Active Skill 1 Overclock Chakrams + Spiraling Homing Orbs
    if (f.skillT > 0 && (((now * 0.016) | 0) & 1) === 0) {
      this.spawnBullet(f.x, f.y - 18, Math.sin(now * 0.02) * 85, -500, 24, 5, 3);
      for (const s of [-1, 1]) this.spawnBullet(f.x, f.y, s * 240, 40, 15, 2, 3, this.pickTarget(f.x, f.y, s > 0 ? 3 : 2));
    }
  }

  private findNearest(x: number, y: number): number {
    let best = this.boss.active ? 999 : -1, bestD = this.boss.active ? (this.boss.x - x) ** 2 + (this.boss.y - y) ** 2 : 1e9;
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) { const d = (this.ox[i] - x) ** 2 + (this.oy[i] - y) ** 2; if (d < bestD) { bestD = d; best = i; } }
    return best;
  }

  // Smart distributed target selector so homing seekers fan out across ALL enemies instead of overkill on 1!
  private pickTarget(x: number, y: number, seed: number): number {
    const cand: number[] = [];
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i] && this.oy[i] < y + 60) cand.push(i);
    if (cand.length > 0) {
      cand.sort((a, b) => ((this.ox[a] - x) ** 2 + (this.oy[a] - y) ** 2) - ((this.ox[b] - x) ** 2 + (this.oy[b] - y) ** 2));
      return cand[seed % Math.min(cand.length, 5)];
    }
    return this.boss.active ? 999 : -1;
  }

  private pickHuntTarget(x: number, y: number, rank: number, g: CanopyGeom): number {
    let best = -1, bestScore = -1e9;
    for (let i = 0; i < MAX_O; i++) {
      if (!this.oAct[i] || this.oy[i] > y - 10) continue;
      // Prioritize lower/closer threats across fighter's assigned wing sector
      const sectorBias = rank === 1 ? -g.rx * 0.48 : rank === 2 ? g.rx * 0.48 : 0;
      const score = this.oy[i] * 2.2 - Math.abs(this.ox[i] - (g.cx + sectorBias)) * 0.95 - Math.abs(this.ox[i] - x) * 0.25;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best >= 0) return best;
    return this.boss.active ? 999 : -1;
  }

  private damageObstacle(i: number, dmg: number): void {
    this.oHp[i] -= dmg; this.oFlash[i] = 0.065; this.spawnBurst(this.ox[i], this.oy[i], 2, 4, 0.9, true);
    if (this.oHp[i] <= 0) {
      const c = this.oKind[i] === 0 ? 2 : this.oKind[i] === 1 ? 4 : 3;
      this.oAct[i] = 0; this.sfx.play("boom"); this.shake = Math.max(this.shake, 1.3);
      this.spawnRing(this.ox[i], this.oy[i], c, this.oRad[i] * 2.3); this.spawnBurst(this.ox[i], this.oy[i], 12, c, 1.25, true);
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
      const span = g.rx * 0.78;
      this.oAct[i] = 1; this.ox[i] = g.cx + (Math.random() - 0.5) * span * 2; this.oy[i] = -12;
      this.ovx[i] = (Math.random() - 0.5) * 32; this.ovy[i] = (46 + Math.random() * 42) * spd * 0.68;
      this.oRad[i] = 11 + Math.random() * 5.5; this.oHp[i] = this.oRad[i] * 1.25;
      this.oKind[i] = Math.floor(Math.random() * 3); this.oFlash[i] = 0; return;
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

    const lead = this.fighters.filter((f) => f.exitT <= 0).sort((a, b) => b.lastSeen - a.lastSeen)[0] || this.fighters[0];
    if (lead) {
      if (this.tps > 0 || lead.energy > 0.5) drawBendingLaser(ctx, lead.x, lead.y - 24, ox + Math.sin(now * 0.008) * 14, oy - or + 8, now, this.gear >= 3 ? 1 : 0);
      drawVectorJet(ctx, lead.agent, lead.x, lead.y, 58, lead.bank, Math.max(1, this.gear), Math.max(22, lead.energy), now, 0, lead.muzzleT);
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

    // Floating holographic star-dust
    for (let i = 0; i < MAX_S; i++) {
      if (i % 2 === 0) {
        ctx.fillStyle = `rgba(186,230,253,${0.12 + this.sz[i] * 0.12})`;
        ctx.fillRect(this.sx[i], this.sy[i], this.sz[i], this.sz[i] * (this.tps > 800 ? 2.6 : 1));
      }
    }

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

    // Faceted Hologram Crystal Obstacles & Star-Dreadnought Boss
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) drawCyberObstacle(ctx, this.ox[i], this.oy[i], this.oRad[i], this.oKind[i], i, this.oFlash[i] > 0, now);
    if (this.boss.active) drawCyberBoss(ctx, this.boss.x, this.boss.y, 136 + this.morph * 18, 48, this.boss.hp / this.boss.maxHp, this.boss.ghostHp / this.boss.maxHp, this.boss.hitFlash > 0, this.boss.warnT, g.cx - g.rx * 0.85, g.rx * 1.7, now);

    const active = this.fighters.filter((f) => f.exitT <= 0);
    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) drawSynergyArc(ctx, active[0].x, active[0].y, active[1].x, active[1].y, now);

    // 4K Vector Spacecraft + Wingtip Vortex Ribbons + Skill/Funnel Rigs
    const sz = 44 + Math.round(this.morph * 6);
    for (let fi = 0; fi < this.fighters.length; fi++) {
      const f = this.fighters[fi], meta = AGENTS[f.agent] || AGENTS.custom;
      // Wingtip luminous silk vortex contrails
      if (f.exitT <= 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
        for (const [wx, wy] of [[f.wxL, f.wyL], [f.wxR, f.wyR]]) {
          ctx.beginPath();
          for (let h = 0; h < TR; h++) {
            const sl = (f.tHead - h + TR) & (TR - 1);
            if (h === 0) ctx.moveTo(wx[sl], wy[sl]); else ctx.lineTo(wx[sl], wy[sl]);
          }
          ctx.strokeStyle = meta.accent + "38"; ctx.lineWidth = 1.6; ctx.stroke();
        }
        ctx.restore();
      }
      if (meta.weapon === "laser" && (f.energy > 0.4 || f.skillT > 0 || this.manualPilot !== null) && f.exitT <= 0) {
        const ti = this.findNearest(f.x, f.y - 18);
        drawBendingLaser(ctx, f.x, f.y - 20, ti === 999 ? this.boss.x : ti >= 0 ? this.ox[ti] : f.x, ti === 999 ? this.boss.y : ti >= 0 ? this.oy[ti] : 22, now, this.gear >= 3 ? 1 : 0);
      }
      if ((this.gear >= 3 || f.enterT > 0 || f.skillT > 0) && f.exitT <= 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        for (let gh = 1; gh <= 3; gh++) {
          const slot = (f.tHead - gh * 2 + TR) & (TR - 1);
          ctx.globalAlpha = 0.36 - gh * 0.09;
          drawVectorJet(ctx, f.agent, f.tx[slot], f.ty[slot] + gh * 4, sz * (1 - gh * 0.06), f.bank, this.gear, f.energy, now, fi, 0, true);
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
            const ti = this.pickTarget(dx, dy, d);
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
      drawVectorJet(ctx, f.agent, f.x, f.y, sz, f.bank, this.gear, f.energy, now, fi, f.muzzleT);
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
