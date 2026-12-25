import { AGENTS, AgentId, drawBendingLaser, drawCyberBoss, drawCyberObstacle, drawDrop, drawFighterVfx, drawSynergyArc, drawThrusters, getJetSprite } from "./sprites";
import { SfxSynth } from "./sfx";

export type SpecialEvent = "skill" | "mcp" | "new_session";
export interface TokenPulse {
  agent: AgentId; kind: "preheat" | "usage";
  input_delta: number; output_delta: number; cache_delta: number; byte_energy: number; today_total: number;
  event?: SpecialEvent;
}
interface Fighter {
  agent: AgentId; x: number; y: number; vx: number; bank: number; energy: number;
  missiles: number; shield: number; fireCd: number; lastSeen: number; enterT: number; exitT: number;
  powerLv: number; skillT: number; mcpT: number; muzzleT: number;
  tx: Float32Array; ty: Float32Array; tHead: number; tCd: number;
}
interface Rect { x: number; y: number; w: number; h: number; }

const MAX_B = 144, MAX_O = 48, MAX_P = 220, MAX_D = 32, MAX_S = 54;
const P_COLS = ["#FEF08A", "#F97316", "#F43F5E", "#D946EF", "#38BDF8", "#2DD4BF", "#FFFFFF"];
const RAIN_CHARS = ["0", "1", "{", "}", "λ", ">"], BIT_CHARS = ["0", "1", "0", "1", "F", "A"];

export class RaidenEngine {
  private ctx: CanvasRenderingContext2D; private sfx: SfxSynth;
  private onEvent: (ev: "boss_kill" | "add_bomb" | "callout", text?: string) => void;
  dock = "cockpit"; theater = false; manualPilot: [number, number] | null = null;
  grazeCount = 0; cacheRatio = 0; activeAgentNames = "IDLE CRUISE"; tps = 0;
  gear = 0; maxSkillT = 0; maxMcpT = 0;

  private fighters: Fighter[] = [];
  private boss = { active: false, x: 210, y: -40, vx: 44, hp: 0, ghostHp: 0, maxHp: 420, hitFlash: 0, hitCd: 0, warnT: 0 };
  private demoLeft = 0; private hitStop = 0; private bombWave = 0; private bombX = 210; private bombY = 280;
  private shake = 0; private flashA = 0; private spawnCd = 0.5;
  private tpsWindow: Array<[number, number]> = [];
  private lastTick = 0; private lastRender = 0; private rafId = 0;

  private bAct = new Uint8Array(MAX_B); private bx = new Float32Array(MAX_B); private by = new Float32Array(MAX_B);
  private bvx = new Float32Array(MAX_B); private bvy = new Float32Array(MAX_B); private bdmg = new Float32Array(MAX_B);
  private bKind = new Uint8Array(MAX_B); private bCol = new Uint8Array(MAX_B);
  private bxH = new Float32Array(MAX_B * 4); private byH = new Float32Array(MAX_B * 4); private bSlot = new Uint8Array(MAX_B);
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

  constructor(canvas: HTMLCanvasElement, sfx: SfxSynth, onEvent: (ev: "boss_kill" | "add_bomb" | "callout", text?: string) => void) {
    this.ctx = canvas.getContext("2d")!; this.sfx = sfx; this.onEvent = onEvent;
    for (let i = 0; i < MAX_S; i++) { this.sx[i] = Math.random() * 420; this.sy[i] = Math.random() * 560; this.sz[i] = 0.6 + Math.random() * 1.5; }
    this.ensureFighter("agy", performance.now());
  }

  start(): void {
    this.lastTick = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      if (document.hidden) return;
      const busy = this.theater || this.demoLeft > 0 || this.boss.active || this.bombWave > 0 || this.shake > 0.15
        || this.fighters.some((f) => f.energy > 0.15 || f.skillT > 0 || f.mcpT > 0) || this.manualPilot !== null;
      if (now - this.lastRender < (busy ? 15 : 66)) return;
      const dt = Math.min(0.05, (now - this.lastTick) / 1000);
      this.lastTick = now; this.lastRender = now;
      this.step(dt, now); this.render(now);
    };
    this.rafId = requestAnimationFrame(loop);
  }
  stop(): void { cancelAnimationFrame(this.rafId); }

  private playRect(): Rect {
    if (this.dock === "top_right") return this.theater ? { x: 60, y: 28, w: 356, h: 446 } : { x: 226, y: 28, w: 190, h: 82 };
    if (this.dock === "bottom_right") return this.theater ? { x: 60, y: 112, w: 356, h: 442 } : { x: 226, y: 476, w: 190, h: 80 };
    return this.theater ? { x: 8, y: 28, w: 404, h: 522 } : { x: 66, y: 26, w: 288, h: 28 };
  }

  private ensureFighter(agent: AgentId, now: number): Fighter {
    const ex = this.fighters.find((f) => f.agent === agent && f.exitT <= 0);
    if (ex) { ex.lastSeen = now; return ex; }
    const r = this.playRect(), live = this.fighters.filter((f) => f.exitT <= 0);
    if (live.length === 1 && now - live[0].lastSeen > 15000 && live[0].agent !== agent) live[0].exitT = 0.65;
    if (live.length >= 4) live.sort((a, b) => a.lastSeen - b.lastSeen)[0].exitT = 0.55;
    const sx = r.x + r.w * 0.5, sy = r.y + r.h + 24;
    const f: Fighter = {
      agent, x: sx, y: sy, vx: 0, bank: 0, energy: 0, missiles: 0, shield: 0, fireCd: 0,
      lastSeen: now, enterT: 0.48, exitT: 0, powerLv: 1, skillT: 0, mcpT: 0, muzzleT: 0,
      tx: new Float32Array(4).fill(sx), ty: new Float32Array(4).fill(sy), tHead: 0, tCd: 0,
    };
    this.fighters.push(f);
    this.onEvent("callout", `SORTIE ▸ ${AGENTS[agent]?.code || "AGENT"}`);
    return f;
  }

  triggerSpecialEvent(ev: SpecialEvent, agent: AgentId = "agy"): void {
    const r = this.playRect(), f = this.ensureFighter(agent, performance.now());
    f.energy = Math.max(f.energy, 38);
    const kind = ev === "skill" ? 2 : ev === "mcp" ? 3 : 4;
    const dx = r.x + r.w * (0.28 + Math.random() * 0.44), dy = r.y + Math.min(90, r.h * 0.25);
    this.spawnDrop(dx, dy, kind); this.spawnRing(dx, dy, kind === 2 ? 3 : kind === 3 ? 4 : 0, 18);
    for (let k = 0; k < 3; k++) this.spawnObstacle(r, 1.8);
    this.onEvent("callout", ev === "skill" ? "⚡ SKILL CALL · PRISM [S]!" : ev === "mcp" ? "🔌 MCP LINK · CAPSULE [M]!" : "🆕 NEW SESSION · SUPPLY [B+]!");
  }

  feedPulse(p: TokenPulse): void {
    const now = performance.now(), f = this.ensureFighter(p.agent, now);
    if (p.event) this.triggerSpecialEvent(p.event, p.agent);
    if (p.kind === "preheat") { f.energy = Math.min(24, f.energy + Math.max(4, p.byte_energy * 0.25)); return; }
    const tot = p.input_delta + p.output_delta + p.cache_delta;
    if (tot > 0) this.tpsWindow.push([now, tot]);
    f.energy = Math.min(100, f.energy + Math.min(45, p.output_delta * 0.045 + p.input_delta * 0.012 + 8));
    if (p.input_delta > 80) f.missiles = Math.min(18, f.missiles + Math.ceil(p.input_delta / 450));
    if (p.cache_delta > 0) f.shield = Math.min(1, f.shield + Math.min(0.6, p.cache_delta / 8000));
    if (tot > 0) this.cacheRatio = Math.round(this.cacheRatio * 0.6 + (p.cache_delta / tot) * 40);
  }

  spawnBoss(label = "WARNING // CONTEXT_CORE", hp = 980): void {
    if (this.boss.active) return;
    const r = this.playRect();
    this.boss = { active: true, x: r.x + r.w * 0.5, y: r.y + 82, vx: 46, hp, ghostHp: hp, maxHp: hp, hitFlash: 0, hitCd: 0, warnT: 2.6 };
    this.shake = Math.max(this.shake, 3.2); this.sfx.play("boss"); this.onEvent("callout", label);
  }

  triggerBomb(): boolean {
    if (this.bombWave > 0.1) return false;
    const r = this.playRect(), lead = this.fighters.find((f) => f.exitT <= 0);
    this.bombX = lead ? lead.x : r.x + r.w * 0.5;
    this.bombY = lead ? Math.max(r.y + r.h * 0.42, lead.y - 70) : r.y + r.h * 0.5;
    this.bombWave = 1.0; this.shake = 8.5; this.flashA = 0.26; this.hitStop = 0.045;
    this.sfx.play("bomb"); this.spawnBurst(this.bombX, this.bombY, 22, 0, 1.5);
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) {
      this.oAct[i] = 0; this.spawnRing(this.ox[i], this.oy[i], 0, this.oRad[i] * 2.2);
      this.spawnBurst(this.ox[i], this.oy[i], 8, 0); this.spawnDrop(this.ox[i], this.oy[i], 0);
    }
    if (this.boss.active) { this.boss.hp -= 340; this.boss.hitFlash = 0.18; if (this.boss.hp <= 0) this.killBoss(); }
    this.onEvent("callout", "✦ MEGA BOMB · CROSS PLASMA PURGE!");
    return true;
  }

  startDemo(): void {
    this.demoLeft = 5.4; this.spawnBoss("DEMO // CONTEXT_CORE OVERLOAD", 1650);
    const now = performance.now();
    (["claude", "agy", "codex", "cursor"] as AgentId[]).forEach((a) => {
      const f = this.ensureFighter(a, now); f.energy = 72; f.missiles = 8; f.shield = 0.88;
    });
    const r = this.playRect();
    this.spawnDrop(r.x + r.w * 0.3, r.y + 84, 2); this.spawnDrop(r.x + r.w * 0.7, r.y + 96, 3);
  }

  triggerCountdownClear(): void {
    this.spawnBoss("FINAL FIREWALL · QUOTA 0!", 90); this.triggerBomb(); this.onEvent("callout", "MISSION COMPLETE · OVERBURN!");
  }

  private killBoss(): void {
    this.boss.active = false; this.hitStop = 0.14; this.shake = 10; this.flashA = 0.32; this.sfx.play("boom");
    this.spawnRing(this.boss.x, this.boss.y, 3, 72); this.spawnRing(this.boss.x, this.boss.y, 0, 48);
    this.spawnBurst(this.boss.x, this.boss.y, 34, 1, 1.6);
    for (let i = 0; i < 14; i++) this.spawnDrop(this.boss.x + (Math.random() - 0.5) * 68, this.boss.y + (Math.random() - 0.5) * 32, 0);
    this.onEvent("boss_kill");
  }

  private step(dt: number, now: number): void {
    this.shake = Math.max(0, this.shake - dt * 24); this.flashA = Math.max(0, this.flashA - dt * 1.6);
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    const r = this.playRect();
    if (this.demoLeft > 0) {
      this.demoLeft -= dt; this.tps = 4800;
      for (const f of this.fighters) { f.energy = Math.max(f.energy, 58); f.shield = 0.85; }
    } else {
      while (this.tpsWindow.length && now - this.tpsWindow[0][0] > 2500) this.tpsWindow.shift();
      this.tps = Math.round(this.tpsWindow.reduce((s, [, v]) => s + v, 0) / 2.5);
    }
    const gear = this.tps > 4000 ? 3 : this.tps > 800 ? 2 : this.tps > 0 ? 1 : 0;
    this.gear = gear;
    const spd = [1.0, 1.5, 2.6, 4.0][gear];
    if (this.bombWave > 0) this.bombWave = Math.max(0, this.bombWave - dt * 1.55);
    for (let i = 0; i < MAX_S; i++) { this.sy[i] += this.sz[i] * 28 * spd * dt; if (this.sy[i] > 560) { this.sy[i] = 0; this.sx[i] = Math.random() * 420; } }
    if ((this.spawnCd -= dt * (0.72 + spd * 0.56)) <= 0) { this.spawnCd = this.theater ? 0.5 : 0.95; this.spawnObstacle(r, spd); }

    const active = this.fighters.filter((f) => f.exitT <= 0).sort((a, b) => b.energy - a.energy);
    this.activeAgentNames = active.some((f) => f.energy > 1) ? `SORTIE: ${active.length} AGENT${active.length > 1 ? "S" : ""}` : "IDLE CRUISE";
    const baseY = r.y + Math.max(12, r.h - (this.theater ? 78 : 13)), off = [[0, 0], [-58, 20], [58, 20], [0, 44]];
    let skMax = 0, mcMax = 0;

    for (let idx = 0; idx < this.fighters.length; idx++) {
      const f = this.fighters[idx];
      if (f.exitT > 0) { f.exitT -= dt; f.x += (idx % 2 === 0 ? -1 : 1) * 190 * dt; f.y -= 60 * dt; f.bank = idx % 2 === 0 ? -1 : 1; continue; }
      f.energy = Math.max(0, f.energy - dt * (2.4 + f.energy * 0.22));
      f.shield = Math.max(0, f.shield - dt * 0.08);
      if (f.muzzleT > 0) f.muzzleT = Math.max(0, f.muzzleT - dt);
      if (f.skillT > 0) { f.skillT = Math.max(0, f.skillT - dt); if (f.skillT > skMax) skMax = f.skillT; }
      if (f.mcpT > 0) { f.mcpT = Math.max(0, f.mcpT - dt); if (f.mcpT > mcMax) mcMax = f.mcpT; }

      const rank = active.indexOf(f), [ox, oy] = off[Math.min(rank, 3)];
      let tx = r.x + r.w * 0.5 + ox, ty = Math.min(r.y + r.h - 11, baseY + oy);
      if (this.manualPilot && rank === 0) { tx = r.x + this.manualPilot[0] * r.w; ty = r.y + Math.max(0.24, this.manualPilot[1]) * r.h; }
      else if (f.energy < 0.2 || rank === 0) {
        let fx = (tx - f.x) * 0.05;
        for (let i = 0; i < MAX_O; i++) {
          if (!this.oAct[i]) continue;
          const dy = f.y - this.oy[i]; if (dy < -16 || dy > 180) continue;
          const dx = f.x - this.ox[i], d2 = dx * dx + dy * dy;
          if (d2 < 3600) fx += (dx >= 0 ? 1 : -1) * (this.oRad[i] + 28) * 14 / Math.max(20, d2);
          const edge = Math.sqrt(d2) - (this.oRad[i] + 10);
          if (edge > 0 && edge < 7) { this.grazeCount++; this.spawnBurst((f.x + this.ox[i]) * 0.5, (f.y + this.oy[i]) * 0.5, 2, 0); }
        }
        tx = Math.max(r.x + 14, Math.min(r.x + r.w - 14, f.x + fx * 18));
      }
      if (f.enterT > 0) f.enterT -= dt;
      const k = Math.min(1, dt * (f.enterT > 0 ? 10 : 7)), nx = f.x + (tx - f.x) * k;
      f.vx = (nx - f.x) / Math.max(0.008, dt); f.x = Math.max(r.x + 12, Math.min(r.x + r.w - 12, nx));
      f.y += (ty - f.y) * k; f.bank = Math.max(-1, Math.min(1, f.vx / 130));
      if ((f.tCd -= dt) <= 0) { f.tCd = 0.032; f.tHead = (f.tHead + 1) & 3; f.tx[f.tHead] = f.x; f.ty[f.tHead] = f.y; }
      if ((f.fireCd -= dt) <= 0 && (f.energy > 0.3 || f.skillT > 0 || f.mcpT > 0)) {
        f.fireCd = (gear >= 3 || f.skillT > 0) ? 0.075 : gear === 2 ? 0.11 : 0.17;
        f.muzzleT = 0.045; this.fireWeapon(f, (AGENTS[f.agent] || AGENTS.custom).weapon, gear, now);
      }
    }
    this.maxSkillT = skMax; this.maxMcpT = mcMax;
    this.fighters = this.fighters.filter((f) => f.exitT >= 0);

    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) {
      const a = active[0], b = active[1], minX = Math.min(a.x, b.x) - 10, maxX = Math.max(a.x, b.x) + 10, midY = (a.y + b.y) * 0.5;
      for (let i = 0; i < MAX_O; i++) if (this.oAct[i] && this.ox[i] >= minX && this.ox[i] <= maxX && Math.abs(this.oy[i] - midY) < 22) this.damageObstacle(i, 95 * dt);
    }
    if (this.boss.active) {
      this.boss.hitFlash = Math.max(0, this.boss.hitFlash - dt); this.boss.hitCd = Math.max(0, this.boss.hitCd - dt);
      this.boss.warnT = Math.max(0, this.boss.warnT - dt);
      this.boss.ghostHp += (Math.max(0, this.boss.hp) - this.boss.ghostHp) * Math.min(1, dt * 4.2);
      this.boss.x += this.boss.vx * dt;
      if (this.boss.x < r.x + 56 || this.boss.x > r.x + r.w - 56) this.boss.vx *= -1;
      this.boss.y = r.y + (this.theater ? 82 : 17);
    }
    for (let i = 0; i < MAX_B; i++) {
      if (!this.bAct[i]) continue;
      const sl = (this.bSlot[i] + 1) & 3; this.bSlot[i] = sl; this.bxH[i * 4 + sl] = this.bx[i]; this.byH[i * 4 + sl] = this.by[i];
      if (this.bKind[i] === 2) {
        const ti = this.findNearest(this.bx[i], this.by[i]);
        if (ti >= 0) {
          const ang = Math.atan2((ti === 999 ? this.boss.y : this.oy[ti]) - this.by[i], (ti === 999 ? this.boss.x : this.ox[ti]) - this.bx[i]);
          this.bvx[i] = this.bvx[i] * 0.92 + Math.cos(ang) * 340 * 0.16; this.bvy[i] = this.bvy[i] * 0.92 + Math.sin(ang) * 340 * 0.16;
        }
      }
      this.bx[i] += this.bvx[i] * dt; this.by[i] += this.bvy[i] * dt;
      if (this.by[i] < r.y - 24 || this.bx[i] < r.x - 24 || this.bx[i] > r.x + r.w + 24) { this.bAct[i] = 0; continue; }
      if (this.boss.active && Math.abs(this.bx[i] - this.boss.x) < 44 && Math.abs(this.by[i] - this.boss.y) < 24) {
        this.boss.hp -= this.bdmg[i];
        if (this.boss.hitCd <= 0) { this.boss.hitFlash = 0.04; this.boss.hitCd = 0.14; }
        this.spawnBurst(this.bx[i], this.by[i], 3, 4); this.sfx.play("hit");
        if (this.bKind[i] !== 1 && this.bKind[i] !== 5) this.bAct[i] = 0;
        if (this.boss.hp <= 0) this.killBoss(); continue;
      }
      for (let j = 0; j < MAX_O; j++) {
        if (!this.oAct[j]) continue;
        const dx = this.bx[i] - this.ox[j], dy = this.by[i] - this.oy[j], rr = this.oRad[j] + (this.bKind[i] >= 3 ? 9 : 6);
        if (dx * dx + dy * dy <= rr * rr) { this.damageObstacle(j, this.bdmg[i]); if (this.bKind[i] !== 1 && this.bKind[i] !== 5) { this.bAct[i] = 0; break; } }
      }
    }
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) {
      if (this.oFlash[i] > 0) this.oFlash[i] = Math.max(0, this.oFlash[i] - dt);
      this.ox[i] += this.ovx[i] * dt; this.oy[i] += this.ovy[i] * dt;
      if (this.oy[i] > r.y + r.h + 24 || this.ox[i] < r.x - 30 || this.ox[i] > r.x + r.w + 30) this.oAct[i] = 0;
    }
    for (let i = 0; i < MAX_P; i++) if (this.pAct[i]) {
      if (this.pKind[i] === 0) { this.pvx[i] *= 0.94; this.pvy[i] *= 0.94; }
      this.px[i] += this.pvx[i] * dt; this.py[i] += this.pvy[i] * dt;
      if ((this.pLife[i] -= dt) <= 0) this.pAct[i] = 0;
    }
    const lead = active[0];
    for (let i = 0; i < MAX_D; i++) if (this.dAct[i]) {
      const k = this.dKind[i];
      if (k === 0) {
        this.dx[i] += (r.x + r.w * 0.5 - this.dx[i]) * dt * 5.2; this.dy[i] += (r.y - this.dy[i]) * dt * 5.2;
        if (this.dy[i] <= r.y + 8) { this.dAct[i] = 0; this.sfx.play("medal"); }
      } else {
        if (lead && k >= 2) { this.dx[i] += (lead.x - this.dx[i]) * dt * 2.5; this.dy[i] += (lead.y - this.dy[i]) * dt * 2.5; }
        else this.dy[i] += 54 * dt;
        if (lead && Math.hypot(lead.x - this.dx[i], lead.y - this.dy[i]) < 25) {
          const cIdx = k === 2 ? 3 : k === 3 ? 4 : 0;
          this.dAct[i] = 0; this.sfx.play("power"); this.shake = Math.max(this.shake, 2.4);
          this.spawnRing(lead.x, lead.y, cIdx, 28); this.spawnBurst(lead.x, lead.y, 14, cIdx, 1.2);
          if (k === 1) { lead.powerLv = Math.min(3, lead.powerLv + 1); this.onEvent("callout", "✦ POWER UP [P]!"); }
          else if (k === 2) { lead.skillT = 8.5; this.onEvent("callout", "⚡ SKILL OVERCLOCK · PLASMA CHAKRAM!"); }
          else if (k === 3) { lead.mcpT = 10.5; this.onEvent("callout", "🔌 MCP LINK · FUNNEL DRONES DEPLOYED!"); }
          else if (k === 4) { this.onEvent("add_bomb"); this.onEvent("callout", "🆕 NEW SESSION · +1 MEGA BOMB!"); }
        } else if (this.dy[i] > r.y + r.h + 14) this.dAct[i] = 0;
      }
    }
  }

  private fireWeapon(f: Fighter, weapon: string, gear: number, now: number): void {
    const spread = gear >= 2 ? f.powerLv + 1 : 1;
    if (weapon === "laser" && (gear >= 1 || f.skillT > 0)) {
      const ti = this.findNearest(f.x, f.y - 12);
      if (ti === 999) {
        this.boss.hp -= 4.0 + gear * 1.5;
        if (this.boss.hitCd <= 0) { this.boss.hitFlash = 0.038; this.boss.hitCd = 0.15; }
        this.spawnBurst(this.boss.x + (Math.random() - 0.5) * 18, this.boss.y + 8, 2, 3);
        if (this.boss.hp <= 0) this.killBoss();
      } else if (ti >= 0) this.damageObstacle(ti, 8.5 + gear * 4);
      this.sfx.play("laser");
    } else if (weapon === "vulcan") {
      const n = Math.min(5, 1 + spread * 2);
      for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (k - (n - 1) / 2) * 0.145; this.spawnBullet(f.x, f.y - 11, Math.cos(a) * 410, Math.sin(a) * 410, 7.5, 0, 1); }
      this.sfx.play("shot");
    } else if (weapon === "rail") { this.spawnBullet(f.x, f.y - 15, 0, -600, 17, 1, 5); this.sfx.play("shot"); }
    else if (weapon === "wave") { this.spawnBullet(f.x - 6, f.y - 10, -48, -370, 10.5, 3, 5); this.spawnBullet(f.x + 6, f.y - 10, 48, -370, 10.5, 3, 5); this.sfx.play("shot"); }
    else { this.spawnBullet(f.x - 5, f.y - 11, 0, -440, 9.5, 4, 4); this.spawnBullet(f.x + 5, f.y - 11, 0, -440, 9.5, 4, 4); this.sfx.play("shot"); }
    if (f.skillT > 0 && (((now * 0.014) | 0) & 1) === 0) this.spawnBullet(f.x, f.y - 13, Math.sin(now * 0.018) * 65, -430, 22, 5, 3);
    if (f.mcpT > 0) {
      const ang = now * 0.0055;
      for (const s of [-1, 1]) this.spawnBullet(f.x + Math.cos(ang) * 26 * s, f.y + Math.sin(ang) * 12 * s, s * 75, -260, 10.5, 2, 4);
    }
    if (f.missiles > 0 || weapon === "swarm") {
      if (f.missiles > 0) f.missiles--;
      this.spawnBullet(f.x - 11, f.y, -110, -150, 11.5, 2, 0); this.spawnBullet(f.x + 11, f.y, 110, -150, 11.5, 2, 0);
    }
  }

  private findNearest(x: number, y: number): number {
    if (this.boss.active) return 999;
    let best = -1, bestD = 1e9;
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) { const d = (this.ox[i] - x) ** 2 + (this.oy[i] - y) ** 2; if (d < bestD) { bestD = d; best = i; } }
    return best;
  }

  private damageObstacle(i: number, dmg: number): void {
    this.oHp[i] -= dmg; this.oFlash[i] = 0.065; this.spawnBurst(this.ox[i], this.oy[i], 2, 4, 0.8, true);
    if (this.oHp[i] <= 0) {
      const c = this.oKind[i] === 0 ? 2 : this.oKind[i] === 1 ? 4 : 3;
      this.oAct[i] = 0; this.sfx.play("boom"); this.shake = Math.max(this.shake, 1.3);
      this.spawnRing(this.ox[i], this.oy[i], c, this.oRad[i] * 2.1); this.spawnBurst(this.ox[i], this.oy[i], 10, c, 1.15, true);
      if (Math.random() < 0.3) this.spawnDrop(this.ox[i], this.oy[i], Math.random() < 0.25 ? 1 : 0);
    }
  }

  private spawnBullet(x: number, y: number, vx: number, vy: number, dmg: number, kind: number, col: number): void {
    for (let i = 0; i < MAX_B; i++) if (!this.bAct[i]) {
      this.bAct[i] = 1; this.bx[i] = x; this.by[i] = y; this.bvx[i] = vx; this.bvy[i] = vy;
      this.bdmg[i] = dmg; this.bKind[i] = kind; this.bCol[i] = col; this.bSlot[i] = 0;
      for (let s = 0; s < 4; s++) { this.bxH[i * 4 + s] = x; this.byH[i * 4 + s] = y; }
      return;
    }
  }

  private spawnObstacle(r: Rect, spd: number): void {
    for (let i = 0; i < MAX_O; i++) if (!this.oAct[i]) {
      const mini = !this.theater && this.dock === "cockpit";
      this.oAct[i] = 1; this.ox[i] = r.x + 18 + Math.random() * (r.w - 36); this.oy[i] = r.y - 6;
      this.ovx[i] = (Math.random() - 0.5) * 26; this.ovy[i] = (mini ? 30 : 50 + Math.random() * 44) * spd * 0.7;
      this.oRad[i] = mini ? 7 : 10 + Math.random() * 5; this.oHp[i] = this.oRad[i] * 1.55;
      this.oKind[i] = Math.floor(Math.random() * 3); this.oFlash[i] = 0; return;
    }
  }

  private spawnRing(x: number, y: number, col: number, targetR: number): void {
    for (let i = 0; i < MAX_P; i++) if (!this.pAct[i]) {
      this.pAct[i] = 1; this.pKind[i] = 1; this.px[i] = x; this.py[i] = y; this.pvx[i] = 0; this.pvy[i] = 0;
      this.pLife[i] = 0.26; this.pMax[i] = 0.26; this.pCol[i] = col % P_COLS.length; this.pSize[i] = targetR; return;
    }
  }

  private spawnBurst(x: number, y: number, n: number, col: number, scale = 1, withBits = false): void {
    for (let k = 0; k < n; k++) for (let i = 0; i < MAX_P; i++) if (!this.pAct[i]) {
      const a = Math.random() * Math.PI * 2, sp = (45 + Math.random() * 145) * scale, isBit = withBits && k % 3 === 0;
      const life = (isBit ? 0.34 : 0.22 + Math.random() * 0.24) * Math.min(1.3, scale);
      this.pAct[i] = 1; this.pKind[i] = isBit ? 2 : 0; this.px[i] = x; this.py[i] = y;
      this.pvx[i] = Math.cos(a) * sp * (isBit ? 0.55 : 1); this.pvy[i] = Math.sin(a) * sp * (isBit ? 0.55 : 1);
      this.pLife[i] = life; this.pMax[i] = life; this.pCol[i] = (col + (k % 2)) % P_COLS.length; this.pSize[i] = (2.2 + Math.random() * 2.4) * scale; break;
    }
  }

  private spawnDrop(x: number, y: number, kind: number): void {
    for (let i = 0; i < MAX_D; i++) if (!this.dAct[i]) { this.dAct[i] = 1; this.dx[i] = x; this.dy[i] = y; this.dKind[i] = kind; return; }
  }

  private render(now: number): void {
    const ctx = this.ctx, r = this.playRect();
    ctx.clearRect(0, 0, 420, 560); ctx.save();
    if (this.shake > 0.15) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    if (this.theater) {
      ctx.strokeStyle = this.gear >= 3 ? "rgba(250, 204, 21, 0.36)" : "rgba(139, 92, 246, 0.28)"; ctx.lineWidth = 1.2;
      const b = 13; ctx.beginPath();
      ctx.moveTo(r.x, r.y + b); ctx.lineTo(r.x, r.y); ctx.lineTo(r.x + b, r.y);
      ctx.moveTo(r.x + r.w - b, r.y); ctx.lineTo(r.x + r.w, r.y); ctx.lineTo(r.x + r.w, r.y + b);
      ctx.moveTo(r.x, r.y + r.h - b); ctx.lineTo(r.x, r.y + r.h); ctx.lineTo(r.x + b, r.y + r.h);
      ctx.moveTo(r.x + r.w - b, r.y + r.h); ctx.lineTo(r.x + r.w, r.y + r.h); ctx.lineTo(r.x + r.w, r.y + r.h - b);
      for (let ty = r.y + 80; ty < r.y + r.h - 60; ty += 56) { ctx.moveTo(r.x, ty); ctx.lineTo(r.x + 4, ty); ctx.moveTo(r.x + r.w, ty); ctx.lineTo(r.x + r.w - 4, ty); }
      ctx.stroke();
    } else if (this.dock === "cockpit") {
      ctx.strokeStyle = "rgba(167, 139, 250, 0.26)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(82, 53.5); ctx.lineTo(338, 53.5); ctx.stroke();
    }

    ctx.font = "9px ui-monospace, monospace";
    for (let i = 0; i < MAX_S; i++) {
      if (i % 6 === 0 && this.theater) { ctx.fillStyle = "rgba(56,189,248,0.12)"; ctx.fillText(RAIN_CHARS[i % 6], this.sx[i], this.sy[i]); }
      else if (i % 2 === 0) { ctx.fillStyle = `rgba(226,232,240,${0.11 + this.sz[i] * 0.13})`; ctx.fillRect(this.sx[i], this.sy[i], this.sz[i], this.sz[i] * (this.tps > 800 ? 2.4 : 1)); }
    }
    for (let i = 0; i < MAX_O; i++) if (this.oAct[i]) drawCyberObstacle(ctx, this.ox[i], this.oy[i], this.oRad[i], this.oKind[i], i, this.oFlash[i] > 0, now);
    if (this.boss.active) drawCyberBoss(ctx, this.boss.x, this.boss.y, this.theater ? 88 : 48, this.theater ? 34 : 20, this.boss.hp / this.boss.maxHp, this.boss.ghostHp / this.boss.maxHp, this.boss.hitFlash > 0, this.boss.warnT, r.x, r.w, now);

    const active = this.fighters.filter((f) => f.exitT <= 0);
    if (active.length >= 2 && active[0].energy > 14 && active[1].energy > 14) drawSynergyArc(ctx, active[0].x, active[0].y, active[1].x, active[1].y, now);

    ctx.imageSmoothingEnabled = false;
    const sz = this.theater ? 30 : 20;
    for (let fi = 0; fi < this.fighters.length; fi++) {
      const f = this.fighters[fi], meta = AGENTS[f.agent] || AGENTS.custom;
      if (meta.weapon === "laser" && (f.energy > 1.2 || f.skillT > 0) && f.exitT <= 0) {
        const ti = this.findNearest(f.x, f.y - 12);
        drawBendingLaser(ctx, f.x, f.y - 12, ti === 999 ? this.boss.x : ti >= 0 ? this.ox[ti] : f.x, ti === 999 ? this.boss.y : ti >= 0 ? this.oy[ti] : r.y + 4, now, this.gear >= 3 ? 1 : 0);
      }
      if ((this.gear >= 3 || f.enterT > 0 || f.skillT > 0) && f.exitT <= 0) {
        const ghost = getJetSprite(f.agent, true);
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        for (let g = 1; g <= 3; g++) {
          const slot = (f.tHead - g + 4) & 3, gs = sz * (1 - g * 0.06);
          ctx.globalAlpha = 0.24 - g * 0.06;
          ctx.drawImage(ghost, f.tx[slot] - gs * 0.5, f.ty[slot] - gs * 0.5 + g * 4, gs, gs);
        }
        ctx.restore();
      }
      if (f.exitT <= 0) drawThrusters(ctx, f.agent, f.x, f.y, sz, f.bank, this.gear, f.energy, now, fi);
      if (f.shield > 0.05 || f.skillT > 0 || f.mcpT > 0) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        if (f.shield > 0.05) { ctx.strokeStyle = `rgba(56,189,248,${0.25 + f.shield * 0.55})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(f.x, f.y, sz * 0.62, 0, 6.28); ctx.stroke(); }
        if (f.skillT > 0) {
          const ra = now * 0.004, rr = sz * 0.78; ctx.strokeStyle = "rgba(232,121,249,0.78)"; ctx.lineWidth = 1.4;
          for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(f.x, f.y, rr, ra + q * 2.09, ra + q * 2.09 + 1.35); ctx.stroke(); }
          ctx.fillStyle = "#FBBF24"; for (let q = 0; q < 4; q++) { const qa = -ra * 1.4 + q * 1.57; ctx.fillRect(f.x + Math.cos(qa) * rr - 1.5, f.y + Math.sin(qa) * rr - 1.5, 3, 3); }
        }
        if (f.mcpT > 0) {
          const ang = now * 0.0055, ti = this.findNearest(f.x, f.y);
          const lx = ti === 999 ? this.boss.x : ti >= 0 ? this.ox[ti] : f.x, ly = ti === 999 ? this.boss.y : ti >= 0 ? this.oy[ti] : f.y - 80;
          for (const s of [-1, 1]) {
            const dx = f.x + Math.cos(ang) * 26 * s, dy = f.y + Math.sin(ang) * 12 * s - 2;
            if (ti >= 0) { ctx.strokeStyle = "rgba(34,211,238,0.38)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(lx, ly); ctx.stroke(); }
            ctx.save(); ctx.translate(dx, dy); ctx.rotate(Math.atan2(ly - dy, lx - dx) + Math.PI * 0.5);
            ctx.fillStyle = "#06B6D4"; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(6, 3); ctx.lineTo(0, 1); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-1.2, -3.5, 2.4, 4.5); ctx.restore();
          }
        }
        ctx.restore();
      }
      if (this.manualPilot && active[0] === f) { ctx.strokeStyle = "#38BDF8"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(f.x, f.y, sz * 0.82, 0, 6.28); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.bank * 0.11); ctx.scale(1 - Math.abs(f.bank) * 0.15, 1);
      ctx.drawImage(getJetSprite(f.agent), -sz * 0.5, -sz * 0.5, sz, sz); ctx.restore();
      if (f.exitT <= 0) drawFighterVfx(ctx, f.agent, f.x, f.y, sz, f.bank, this.gear, f.energy, now, fi, this.theater, f.muzzleT);
    }
    for (let i = 0; i < MAX_D; i++) if (this.dAct[i]) drawDrop(ctx, this.dx[i], this.dy[i], this.dKind[i], now);

    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < MAX_B; i++) {
      if (!this.bAct[i]) continue;
      const x = this.bx[i], y = this.by[i], k = this.bKind[i], col = P_COLS[this.bCol[i]];
      if (k === 5) {
        ctx.strokeStyle = "#D946EF"; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.28); ctx.stroke();
        ctx.strokeStyle = "#FEF08A"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.28); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(now * 0.015); ctx.strokeStyle = "#FFFFFF"; ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
      } else if (k === 1) {
        ctx.fillStyle = "rgba(16,185,129,0.52)"; ctx.fillRect(x - 3.5, y - 13, 7, 28);
        ctx.fillStyle = "#6EE7B7"; ctx.fillRect(x - 1.8, y - 12, 3.6, 24); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(x - 0.9, y - 13, 1.8, 22);
      } else if (k === 3) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.bvy[i], this.bvx[i]) + Math.PI * 0.5);
        ctx.strokeStyle = "rgba(45,212,191,0.62)"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 5, 9.5, -2.35, -0.79); ctx.stroke();
        ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(0, 4.5, 9.5, -2.25, -0.89); ctx.stroke(); ctx.restore();
      } else if (k === 2) {
        ctx.strokeStyle = this.bCol[i] === 4 ? "rgba(34,211,238,0.48)" : "rgba(226,232,240,0.42)"; ctx.lineWidth = 2.1;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let h = 0; h < 4; h++) { const idx = i * 4 + ((this.bSlot[i] - h + 4) & 3); ctx.lineTo(this.bxH[idx], this.byH[idx]); }
        ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.bvy[i], this.bvx[i]) + Math.PI * 0.5);
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(2.6, 3.5); ctx.lineTo(-2.6, 3.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-0.9, -4, 1.8, 5); ctx.restore();
      } else {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.bvy[i], this.bvx[i]) + Math.PI * 0.5);
        ctx.fillStyle = k === 4 ? "rgba(139,92,246,0.6)" : "rgba(234,88,12,0.6)"; ctx.beginPath(); ctx.ellipse(0, 1, 2.8, 6.8, 0, 0, 6.28); ctx.fill();
        ctx.fillStyle = col; ctx.fillRect(-1.3, -4.5, 2.6, 9); ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-0.7, -5, 1.4, 6); ctx.restore();
      }
    }
    if (this.bombWave > 0) {
      const w = this.bombWave, pw = 24 * w * w + 2;
      ctx.fillStyle = `rgba(245,158,11,${w * 0.44})`; ctx.fillRect(this.bombX - pw, r.y, pw * 2, r.h); ctx.fillRect(r.x, this.bombY - pw * 0.75, r.w, pw * 1.5);
      ctx.fillStyle = `rgba(255,255,255,${w * 0.86})`; ctx.fillRect(this.bombX - pw * 0.28, r.y, pw * 0.56, r.h); ctx.fillRect(r.x, this.bombY - pw * 0.22, r.w, pw * 0.44);
      ctx.strokeStyle = `rgba(56,189,248,${w * 0.82})`; ctx.lineWidth = 3.5 * w; ctx.beginPath(); ctx.arc(this.bombX, this.bombY, (1 - w) * 340, 0, 6.28); ctx.stroke();
      ctx.strokeStyle = `rgba(253,224,71,${w * 0.95})`; ctx.lineWidth = 8.5 * w; ctx.beginPath(); ctx.arc(this.bombX, this.bombY, Math.max(2, (0.94 - w) * 260), 0, 6.28); ctx.stroke();
    }
    ctx.font = "bold 7.5px ui-monospace, monospace";
    for (let i = 0; i < MAX_P; i++) {
      if (!this.pAct[i]) continue;
      const u = Math.max(0, this.pLife[i] / this.pMax[i]), col = P_COLS[this.pCol[i]];
      ctx.globalAlpha = Math.min(1, u * 1.5);
      if (this.pKind[i] === 1) { ctx.strokeStyle = col; ctx.lineWidth = 2.6 * u + 0.5; ctx.beginPath(); ctx.arc(this.px[i], this.py[i], this.pSize[i] * (1 - u * 0.82), 0, 6.28); ctx.stroke(); }
      else if (this.pKind[i] === 2) { ctx.fillStyle = col; ctx.fillText(BIT_CHARS[i % 6], this.px[i], this.py[i]); }
      else {
        ctx.strokeStyle = col; ctx.lineWidth = this.pSize[i];
        ctx.beginPath(); ctx.moveTo(this.px[i] - this.pvx[i] * 0.038, this.py[i] - this.pvy[i] * 0.038); ctx.lineTo(this.px[i], this.py[i]); ctx.stroke();
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(this.px[i] - 0.8, this.py[i] - 0.8, 1.6, 1.6);
      }
    }
    if (this.flashA > 0) { ctx.globalAlpha = this.flashA; ctx.fillStyle = "#FEF08A"; ctx.fillRect(r.x, r.y, r.w, r.h); }
    ctx.restore(); ctx.restore();
  }
}
