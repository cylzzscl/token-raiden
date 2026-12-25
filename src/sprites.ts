export type AgentId = "claude" | "agy" | "codex" | "wb" | "gemini" | "cursor" | "cline" | "custom";

export interface AgentMeta {
  code: string; tag: string; name: string; color: string; hi: string; shade: string; dark: string;
  accent: string; core: string; thrusters: number[]; wingTip: [number, number];
  weapon: "vulcan" | "laser" | "rail" | "swarm" | "wave" | "pulse";
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  claude: { code: "CLAUDE", tag: "CC",   name: "Claude Code", color: "#E07A5F", hi: "#FED7AA", shade: "#9A3412", dark: "#1C0A05", accent: "#FDE68A", core: "#FBBF24", thrusters: [-5.2, 5.2], wingTip: [20, 6],  weapon: "vulcan" },
  agy:    { code: "NEON",   tag: "NEON", name: "Antigravity", color: "#8B5CF6", hi: "#E9D5FF", shade: "#4C1D95", dark: "#120726", accent: "#38BDF8", core: "#F0ABFC", thrusters: [-4.0, 4.0], wingTip: [21, -7], weapon: "laser" },
  codex:  { code: "CODEX",  tag: "CDX",  name: "Codex",       color: "#10B981", hi: "#A7F3D0", shade: "#065F46", dark: "#031C15", accent: "#6EE7B7", core: "#ECFDF5", thrusters: [-4.2, 4.2], wingTip: [19, 4],  weapon: "rail" },
  cursor: { code: "CURSOR", tag: "CSR",  name: "Cursor",      color: "#64748B", hi: "#FFFFFF", shade: "#1E293B", dark: "#020617", accent: "#38BDF8", core: "#E0F2FE", thrusters: [-4.6, 4.6], wingTip: [20, 8],  weapon: "swarm" },
  wb:     { code: "WB",     tag: "WB",   name: "WorkBuddy",   color: "#22C55E", hi: "#BBF7D0", shade: "#15803D", dark: "#041E0E", accent: "#2DD4BF", core: "#BEF264", thrusters: [-10.5, 10.5], wingTip: [21, 3], weapon: "wave" },
  gemini: { code: "GEMINI", tag: "GEM",  name: "Gemini CLI",  color: "#6366F1", hi: "#E0F2FE", shade: "#6D28D9", dark: "#0F172A", accent: "#38BDF8", core: "#F5D0FE", thrusters: [-3.8, 3.8], wingTip: [22, -1], weapon: "pulse" },
  cline:  { code: "CLINE",  tag: "CLN",  name: "Cline/Roo",   color: "#6366F1", hi: "#E0E7FF", shade: "#3730A3", dark: "#0F172A", accent: "#FB7185", core: "#FFE4E6", thrusters: [-4.2, 4.2], wingTip: [19, 5],  weapon: "pulse" },
  custom: { code: "CUSTOM", tag: "AI",   name: "Custom",      color: "#94A3B8", hi: "#F8FAFC", shade: "#334155", dark: "#0F172A", accent: "#C084FC", core: "#F8FAFC", thrusters: [-4.2, 4.2], wingTip: [19, 5],  weapon: "pulse" },
};

type Pt = [number, number];
// Wing half-polygons [x>=0, y] (mirrored with 3D roll foreshortening!)
const WINGS: Record<string, Pt[]> = {
  claude: [[3, -13], [9, -10], [7, -6], [20, 4], [20, 9], [12, 8], [8, 14], [3, 11]],
  agy:    [[3, -8], [10, -2], [21, -9], [22, -4], [14, 9], [8, 14], [3, 10]],
  codex:  [[3, -11], [13, -6], [19, 2], [18, 8], [11, 13], [4, 10]],
  cursor: [[0, -22], [20, 7], [18, 11], [10, 8], [5, 14], [0, 10]],
  wb:     [[3, -7], [9, -5], [9, -18], [13, -15], [13, -2], [21, 2], [19, 7], [13, 6], [13, 16], [9, 16], [9, 5], [3, 6]],
  gemini: [[2, -8], [9, -5], [22, -1], [9, 4], [13, 13], [5, 10], [2, 13]],
};

function poly(ctx: CanvasRenderingContext2D, pts: Pt[], sx = 1, syOff = 0, shiftX = 0): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0] * sx + shiftX, py = pts[i][1] + Math.abs(pts[i][0]) * syOff;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function drawVectorJet(
  ctx: CanvasRenderingContext2D, agent: AgentId, x: number, y: number, sz: number,
  bank: number, gear: number, energy: number, t: number, idx: number, muzzleT: number, ghost = false,
): void {
  const m = AGENTS[agent] || AGENTS.custom, sc = sz / 44;
  const sL = -(1 + bank * 0.16), sR = 1 - bank * 0.16; // 3D roll perspective foreshortening
  const tiltL = -bank * 0.11, tiltR = bank * 0.11, spX = bank * 2.1;
  const wPts = WINGS[agent] || WINGS.gemini;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bank * 0.16);
  ctx.scale(sc, sc);

  if (ghost) {
    ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
    poly(ctx, wPts, sL, tiltL, spX); ctx.fill();
    poly(ctx, wPts, sR, tiltR, spX); ctx.fill();
    ctx.restore();
    return;
  }

  // 1. Soft holographic ambient underglow (ensures vivid separation on any 4K wallpaper or IDE)
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const aura = ctx.createRadialGradient(0, 2, 2, 0, 2, 24);
  aura.addColorStop(0, m.color + "55"); aura.addColorStop(0.6, m.accent + "22"); aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 2, 24, 0, 6.283); ctx.fill();

  // 2. Twin supersonic shock-diamond ion thruster plumes
  const pLen = (11 + gear * 8 + Math.min(9, energy * 0.12)) * (0.88 + Math.sin(t * 0.05 + idx) * 0.16);
  const pCol = gear >= 3 ? "#F59E0B" : gear === 2 ? m.accent : m.color;
  for (const tx of m.thrusters) {
    const nx = tx * (1 - Math.abs(bank) * 0.14) + spX * 0.5, ny = 14;
    const pg = ctx.createLinearGradient(nx, ny, nx, ny + pLen);
    pg.addColorStop(0, "#FFFFFF"); pg.addColorStop(0.35, pCol); pg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.moveTo(nx - 3.6, ny); ctx.quadraticCurveTo(nx, ny + pLen * 1.15, nx, ny + pLen); ctx.quadraticCurveTo(nx, ny + pLen * 1.15, nx + 3.6, ny); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.moveTo(nx - 1.5, ny); ctx.lineTo(nx + 1.5, ny); ctx.lineTo(nx, ny + pLen * 0.62); ctx.closePath(); ctx.fill();
    if (gear >= 2) {
      ctx.fillStyle = "#FEF08A";
      ctx.beginPath(); ctx.ellipse(nx, ny + pLen * 0.34, 2.2, 1.1, 0, 0, 6.283); ctx.fill();
    }
  }
  ctx.restore();

  // 3. Port & Starboard 3D-shaded metallic wings
  for (const side of [-1, 1]) {
    const sx = side < 0 ? sL : sR, slp = side < 0 ? tiltL : tiltR;
    const wg = ctx.createLinearGradient(spX, -18, side * 22, 14);
    if (agent === "cursor") {
      wg.addColorStop(0, side < 0 ? "#FFFFFF" : "#475569");
      wg.addColorStop(0.55, side < 0 ? "#CBD5E1" : "#1E293B");
      wg.addColorStop(1, "#020617");
    } else if (agent === "gemini") {
      wg.addColorStop(0, "#38BDF8"); wg.addColorStop(0.5, "#818CF8"); wg.addColorStop(1, "#C084FC");
    } else {
      const lit = (side < 0 && bank > -0.1) || (side > 0 && bank < -0.15);
      wg.addColorStop(0, lit ? m.hi : m.color);
      wg.addColorStop(0.55, m.color);
      wg.addColorStop(1, m.shade);
    }
    poly(ctx, wPts, sx, slp, spX * 0.6);
    ctx.fillStyle = wg; ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = m.dark; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = m.accent; ctx.lineWidth = 0.95; ctx.stroke();
  }

  // 4. Sculpted supersonic central fuselage & brand weapon barrels
  const fg = ctx.createLinearGradient(-6 + spX, -22, 6 + spX, 16);
  fg.addColorStop(0, m.hi); fg.addColorStop(0.45, m.color); fg.addColorStop(1, m.dark);
  ctx.fillStyle = fg;
  ctx.beginPath();
  if (agent === "codex") { // Split railgun lance nose
    ctx.moveTo(spX - 3.6, -23); ctx.lineTo(spX - 1.5, -20); ctx.lineTo(spX - 1.5, -5);
    ctx.lineTo(spX + 1.5, -5); ctx.lineTo(spX + 1.5, -20); ctx.lineTo(spX + 3.6, -23);
    ctx.lineTo(spX + 5.5, 4); ctx.lineTo(spX + 3.8, 16); ctx.lineTo(spX - 3.8, 16); ctx.lineTo(spX - 5.5, 4);
  } else if (agent === "agy") { // Twin plasma prong nose
    ctx.moveTo(spX - 2.6, -23); ctx.lineTo(spX, -15); ctx.lineTo(spX + 2.6, -23);
    ctx.lineTo(spX + 5.2, -3); ctx.lineTo(spX + 4.2, 15); ctx.lineTo(spX - 4.2, 15); ctx.lineTo(spX - 5.2, -3);
  } else {
    ctx.moveTo(spX, -24); ctx.lineTo(spX + 4.8, -6); ctx.lineTo(spX + 5.4, 9);
    ctx.lineTo(spX + 3.5, 16); ctx.lineTo(spX - 3.5, 16); ctx.lineTo(spX - 5.4, 9); ctx.lineTo(spX - 4.8, -6);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = m.accent; ctx.lineWidth = 0.85; ctx.stroke();

  if (agent === "claude") { // Twin Vulcan rotary gun barrels
    ctx.fillStyle = "#FED7AA";
    ctx.fillRect(spX - 5.2, -21, 1.8, 8); ctx.fillRect(spX + 3.4, -21, 1.8, 8);
  }

  // 5. Teardrop obsidian-neon glass cockpit canopy + specular glint
  const cg = ctx.createLinearGradient(spX - 2, -13, spX + 2.5, 3);
  cg.addColorStop(0, "#FFFFFF"); cg.addColorStop(0.3, m.accent); cg.addColorStop(1, "#090D16");
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.ellipse(spX, -4.5, 2.5, 7.2, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath(); ctx.ellipse(spX - 0.7, -7, 0.85, 3.1, -0.12, 0, 6.283); ctx.fill();

  // 6. Additive energy reactor core, wingtip strobes & muzzle flare
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = m.core;
  ctx.beginPath(); ctx.arc(spX, 4.5, 2.2 + Math.sin(t * 0.02) * 0.5, 0, 6.283); ctx.fill();
  if (agent === "codex" || agent === "agy") {
    ctx.strokeStyle = m.core; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(spX, -22); ctx.lineTo(spX, -6); ctx.stroke();
  }
  const blink = Math.sin(t * 0.012 + idx * 1.7), [wtx, wty] = m.wingTip;
  if (blink > 0.2) { ctx.fillStyle = "#FB7185"; ctx.beginPath(); ctx.arc(wtx * sL, wty + wtx * tiltL, 2.3, 0, 6.283); ctx.fill(); }
  if (blink < -0.2) { ctx.fillStyle = "#38BDF8"; ctx.beginPath(); ctx.arc(wtx * sR, wty + wtx * tiltR, 2.3, 0, 6.283); ctx.fill(); }
  if (muzzleT > 0) {
    const mr = 5 + gear * 1.8;
    ctx.globalAlpha = Math.min(1, muzzleT * 18); ctx.fillStyle = m.accent;
    ctx.beginPath(); ctx.arc(spX, -23, mr, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(spX - mr * 1.5, -23.7, mr * 3, 1.4); ctx.fillRect(spX - 0.7, -23 - mr * 1.5, 1.4, mr * 3);
  }
  ctx.restore();
  ctx.restore();

  // Floating sleek holographic callsign micro-tag
  if (sz >= 34 && !ghost) {
    const by = y + sz * 0.54 + 6;
    ctx.save();
    ctx.font = "bold 8.5px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0,0,0,0.85)"; ctx.fillText(m.tag, x + 0.8, by + 0.8);
    ctx.fillStyle = m.accent; ctx.fillText(m.tag, x, by);
    ctx.restore();
  }
}

export function drawCyberObstacle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, kind: number, seed: number, flash: boolean, t: number): void {
  const k = kind % 3, rot = t * (0.0018 + (seed % 3) * 0.0008) * (seed % 2 === 0 ? 1 : -1);
  const col = flash ? "#FFFFFF" : k === 0 ? "#F43F5E" : k === 1 ? "#22D3EE" : "#C084FC";
  const coreCol = flash ? "#FFFFFF" : k === 0 ? "#FFE4E6" : k === 1 ? "#ECFEFF" : "#FAE8FF";
  const sides = k === 0 ? 4 : k === 1 ? 6 : 5;
  ctx.save();
  ctx.translate(x, y);
  // Additive outer plasma aura
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = col; ctx.globalAlpha = flash ? 0.65 : 0.22;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.35, 0, 6.283); ctx.fill();
  ctx.restore();

  // Rotating 3D-faceted holographic crystal / hex-drone hull
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i * 6.283) / sides, rad = k === 0 && i % 2 === 1 ? r * 0.72 : r;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fillStyle = flash ? "rgba(255,255,255,0.9)" : "rgba(12, 18, 36, 0.72)";
  ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();

  // Inner facet spokes & glowing energy core
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i * 6.283) / sides;
    ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.95; ctx.fillStyle = coreCol;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, 6.283); ctx.fill();
  ctx.restore();
}

export function drawCyberBoss(
  ctx: CanvasRenderingContext2D, x: number, y: number, bw: number, bh: number,
  hpRatio: number, ghostRatio: number, hit: boolean, warnT: number, rx: number, rw: number, t: number,
): void {
  ctx.save();
  if (warnT > 0) {
    const a = Math.min(1, warnT * 1.4) * (0.65 + Math.sin(t * 0.03) * 0.35), wy = y - bh * 0.5 - 24;
    ctx.font = "bold 10.5px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(0,0,0,${a * 0.75})`; ctx.fillText("⚠ WARNING // CONTEXT DREADNOUGHT ⚠", rx + rw * 0.5 + 1, wy + 1);
    ctx.fillStyle = `rgba(251,113,133,${a})`; ctx.fillText("⚠ WARNING // CONTEXT DREADNOUGHT ⚠", rx + rw * 0.5, wy);
  }
  // Swept Dreadnought Wing Blades
  ctx.save(); ctx.translate(x, y);
  for (const s of [-1, 1]) {
    const wg = ctx.createLinearGradient(0, -bh * 0.4, s * bw * 0.62, bh * 0.4);
    wg.addColorStop(0, hit ? "#E9D5FF" : "#4C1D95"); wg.addColorStop(1, "#090D16");
    ctx.beginPath();
    ctx.moveTo(0, -bh * 0.46); ctx.lineTo(s * bw * 0.62, -bh * 0.14); ctx.lineTo(s * bw * 0.5, bh * 0.42);
    ctx.lineTo(s * bw * 0.22, bh * 0.26); ctx.lineTo(0, bh * 0.52); ctx.closePath();
    ctx.fillStyle = wg; ctx.fill();
    ctx.strokeStyle = hit ? "#FFFFFF" : "#38BDF8"; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // Rotating Singularity Core & Twin Plasma Turrets
  ctx.globalCompositeOperation = "lighter";
  const ang = t * 0.004, cr = bh * 0.36;
  ctx.strokeStyle = "#C084FC"; ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(0, 0, cr, ang + k * 2.094, ang + k * 2.094 + 1.3); ctx.stroke(); }
  ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(0, 0, cr * 1.3, -ang * 1.4, -ang * 1.4 + 3.8); ctx.stroke();
  const pulse = cr * (0.52 + Math.sin(t * 0.016) * 0.16);
  ctx.fillStyle = "#F43F5E"; ctx.beginPath(); ctx.arc(0, 0, pulse * 1.5, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(0, 0, pulse * 0.68, 0, 6.283); ctx.fill();
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#22D3EE"; ctx.beginPath(); ctx.arc(s * bw * 0.42, 4, 4.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(s * bw * 0.42, 4, 2, 0, 6.283); ctx.fill();
  }
  ctx.restore();

  // Sleek Floating Segmented HP Bar
  const barW = bw * 1.15, bx = x - barW * 0.5, by = y - bh * 0.5 - 11;
  ctx.fillStyle = "rgba(9,13,26,0.78)"; ctx.fillRect(bx - 1, by - 1, barW + 2, 5.5);
  if (ghostRatio > hpRatio) { ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillRect(bx, by, barW * Math.min(1, ghostRatio), 3.5); }
  const segs = 20, sw = (barW - (segs - 1)) / segs, lit = Math.ceil(Math.max(0, hpRatio) * segs);
  const hpCol = hpRatio > 0.55 ? "#C084FC" : hpRatio > 0.28 ? "#F59E0B" : "#F43F5E";
  for (let i = 0; i < lit; i++) { ctx.fillStyle = i === lit - 1 ? "#FFFFFF" : hpCol; ctx.fillRect(bx + i * (sw + 1), by, sw, 3.5); }
  ctx.restore();
}

export function drawDrop(ctx: CanvasRenderingContext2D, x: number, y: number, kind: number, t: number): void {
  ctx.save();
  if (kind === 0) { // Luminous 4-point star medal
    const s = 4.5 + Math.sin(t * 0.02) * 1.2;
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(250,204,21,0.4)"; ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#FEF08A";
    ctx.beginPath(); ctx.moveTo(x, y - s * 1.4); ctx.lineTo(x + s * 0.45, y - s * 0.45); ctx.lineTo(x + s * 1.4, y);
    ctx.lineTo(x + s * 0.45, y + s * 0.45); ctx.lineTo(x, y + s * 1.4); ctx.lineTo(x - s * 0.45, y + s * 0.45);
    ctx.lineTo(x - s * 1.4, y); ctx.lineTo(x - s * 0.45, y - s * 0.45); ctx.closePath(); ctx.fill();
    ctx.restore(); return;
  }
  const cfg = kind === 2 ? ["#D946EF", "#FDF4FF", "1⚡"] : kind === 3 ? ["#06B6D4", "#ECFEFF", "2🛸"] : kind === 4 ? ["#F59E0B", "#FEF9C3", "3💥"] : ["#F43F5E", "#FFE4E6", "P"];
  const r = 10.5 + Math.sin(t * 0.014) * 1.2;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = cfg[0]; ctx.globalAlpha = 0.32; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 6.283); ctx.fill();
  ctx.globalAlpha = 0.85; ctx.strokeStyle = cfg[0]; ctx.lineWidth = 1.4;
  ctx.translate(x, y); ctx.rotate(t * 0.005); ctx.strokeRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64);
  ctx.restore();

  ctx.fillStyle = "rgba(10,15,30,0.86)"; ctx.strokeStyle = cfg[0]; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.fillStyle = cfg[1]; ctx.font = "bold 8.5px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(cfg[2], x, y + 0.5);
  ctx.restore();
}

export function drawBendingLaser(ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, t: number, od: number): void {
  const dy = sy - ty, sway = Math.sin(t * 0.032) * (12 + od * 6);
  const c1x = sx + sway, c1y = sy - dy * 0.45, c2x = tx - sway * 0.45, c2y = ty + dy * 0.25;
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.lineWidth = 14 + od * 6; ctx.strokeStyle = "rgba(124, 58, 237, 0.42)"; ctx.stroke();
  ctx.lineWidth = 6.5 + od * 2.8 + Math.sin(t * 0.06) * 1.1; ctx.strokeStyle = "rgba(217, 70, 239, 0.82)"; ctx.stroke();
  ctx.lineWidth = 2.6 + od * 0.8; ctx.strokeStyle = "#FFFFFF"; ctx.stroke();
  for (let b = -1; b <= 1; b += 2) {
    ctx.beginPath(); ctx.moveTo(sx, sy);
    for (let i = 1; i < 7; i++) {
      const u = i / 7, v = 1 - u;
      const bx = v * v * v * sx + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * tx;
      const by = v * v * v * sy + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * ty;
      ctx.lineTo(bx + Math.sin(t * 0.085 + i * 2.7 + b) * (5 + od * 3) * b, by);
    }
    ctx.lineTo(tx, ty); ctx.lineWidth = 1.2; ctx.strokeStyle = b < 0 ? "rgba(56,189,248,0.88)" : "rgba(240,171,252,0.92)"; ctx.stroke();
  }
  ctx.fillStyle = "rgba(192,132,252,0.7)"; ctx.beginPath(); ctx.arc(tx, ty, 7 + od * 3, 0, 6.283); ctx.fill();
  ctx.save(); ctx.translate(tx, ty); ctx.rotate(t * 0.015);
  const sr = 10 + od * 4 + Math.sin(t * 0.08) * 2;
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-sr, -1.2, sr * 2, 2.4); ctx.fillRect(-1.2, -sr, 2.4, sr * 2);
  ctx.restore(); ctx.restore();
}

export function drawSynergyArc(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, t: number): void {
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath(); ctx.moveTo(x1, y1);
    for (let i = 1; i < 7; i++) { const u = i / 7; ctx.lineTo(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u + Math.sin(t * 0.09 + i * 2.4 + pass * 2.1) * (7 - pass * 2)); }
    ctx.lineTo(x2, y2); ctx.lineWidth = pass === 0 ? 5.5 : 1.6; ctx.strokeStyle = pass === 0 ? "rgba(56,189,248,0.5)" : "#FFFFFF"; ctx.stroke();
  }
  ctx.restore();
}
