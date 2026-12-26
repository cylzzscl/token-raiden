export type AgentId = "claude" | "agy" | "codex" | "wb" | "gemini" | "cursor" | "cline" | "custom";

export interface AgentMeta {
  code: string; name: string; color: string; hi: string; shade: string; dark: string;
  accent: string; core: string; wingTip: [number, number];
  weapon: "vulcan" | "laser" | "rail" | "swarm" | "wave" | "pulse";
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  claude: { code: "CLAUDE", name: "Claude Code", color: "#E07A5F", hi: "#FED7AA", shade: "#9A3412", dark: "#1C0A05", accent: "#FDE68A", core: "#FBBF24", wingTip: [21, 7],  weapon: "vulcan" },
  agy:    { code: "AGY",    name: "Antigravity", color: "#8B5CF6", hi: "#E9D5FF", shade: "#4C1D95", dark: "#120726", accent: "#38BDF8", core: "#F0ABFC", wingTip: [21, -9], weapon: "laser" },
  codex:  { code: "CODEX",  name: "Codex",       color: "#10B981", hi: "#A7F3D0", shade: "#065F46", dark: "#031C15", accent: "#6EE7B7", core: "#ECFDF5", wingTip: [20, 5],  weapon: "rail" },
  cursor: { code: "CURSOR", name: "Cursor",      color: "#64748B", hi: "#FFFFFF", shade: "#1E293B", dark: "#020617", accent: "#38BDF8", core: "#E0F2FE", wingTip: [20, 8],  weapon: "swarm" },
  wb:     { code: "WB",     name: "WorkBuddy",   color: "#22C55E", hi: "#BBF7D0", shade: "#15803D", dark: "#041E0E", accent: "#2DD4BF", core: "#BEF264", wingTip: [21, 3], weapon: "wave" },
  gemini: { code: "GEMINI", name: "Gemini CLI",  color: "#6366F1", hi: "#E0F2FE", shade: "#6D28D9", dark: "#0F172A", accent: "#38BDF8", core: "#F5D0FE", wingTip: [22, -1], weapon: "pulse" },
  cline:  { code: "CLINE",  name: "Cline/Roo",   color: "#6366F1", hi: "#E0E7FF", shade: "#3730A3", dark: "#0F172A", accent: "#FB7185", core: "#FFE4E6", wingTip: [19, 5],  weapon: "pulse" },
  custom: { code: "CUSTOM", name: "Custom",      color: "#94A3B8", hi: "#F8FAFC", shade: "#334155", dark: "#0F172A", accent: "#C084FC", core: "#F8FAFC", wingTip: [19, 5],  weapon: "pulse" },
};

// One mirrored half-wing and one cockpit insignia per airframe, rasterized once at 3×.
const wings: Record<AgentId, string> = {
  claude: "M4 -14L10 -9 9 -5 21 4 21 10 14 9 9 15 4 10Z",
  agy: "M4 -12L10 -2 21 -10 20 -2 12 12 5 15Z",
  codex: "M4 -17L9 -9 10 -4 20 3 20 8 13 6 11 15 5 11Z",
  cursor: "M3 -18L20 7 19 12 10 7 6 14 3 10Z",
  wb: "M4 -8L9 -4 11 -16 14 -12 14 -2 21 3 20 7 14 6 12 15 5 10Z",
  gemini: "M3 -14Q8 -3 22 -1Q12 2 12 13L4 9Z",
  cline: "M4 -10L12 -8 12 -2 19 2 19 9 12 9 9 14 4 10Z",
  custom: "M4 -12L19 5 16 10 10 6 7 13 4 10Z",
};
const insignia: Record<AgentId, string> = {
  claude: "M0 -6V6M-6 0H6M-3 -5L3 5M-5 -3L5 3M-5 3L5 -3M-3 5L3 -5",
  agy: "M-5 4Q-3 4 -1 -4Q0 -7 1 -4Q3 4 5 4",
  codex: "M-4 -3L-1 0 -4 3M1 3H5",
  cursor: "M0 -5L5 -2V3L0 6 -5 3V-2ZM-5 -2L0 1 5 -2M0 1V6M0 1L-3 -3",
  wb: "M-5 -3L-3 4 0 -1 3 4 5 -3",
  gemini: "M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5Z",
  cline: "M-5 3V-1Q-5 -4 -2 -4H2Q5 -4 5 -1V3M-2 -1V1M2 -1V1",
  custom: "M-2 -3L-5 0 -2 3M2 -3L5 0 2 3",
};
const hulls = new Map<AgentMeta, HTMLCanvasElement>();
function makeHull(agent: AgentId, m: AgentMeta) {
  const image = document.createElement("canvas");
  image.width = image.height = 156;
  const c = image.getContext("2d")!;
  c.scale(3, 3); c.translate(26, 26); c.lineJoin = c.lineCap = "round";
  const paint = (path: string, fill: string | CanvasGradient, edge = fill, weight = 0.6) => {
    const p = new Path2D(path);
    c.fillStyle = fill; c.fill(p); c.strokeStyle = edge; c.lineWidth = weight; c.stroke(p);
  };
  const enamel = c.createLinearGradient(0, -10, 0, 12);
  enamel.addColorStop(0, m.hi); enamel.addColorStop(0.42, m.color); enamel.addColorStop(1, m.dark);
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    paint(wings[agent], m.shade, m.dark, 2.5);
    paint(wings[agent], enamel, m.hi, 0.9);
    const [x, y] = m.wingTip;
    paint(`M6 -3L${x} ${y} 10 6 6 11Z`, m.color);
    paint(`M8 2L${x} ${y} 11 4Z`, m.hi);
    c.fillStyle = "white"; c.fillRect(x - 1.7, y - 1, 1.6, 2);
    paint("M4 4L9 1 10 14 5 17Z", m.dark, m.accent);
    paint("M6 6L9 3 8 12 6 13Z", m.color);
    c.fillStyle = m.core; c.fillRect(4, 15, 4, 2);
    c.restore();
  }
  paint("M0 -24L5 -10 8 1 4 13 0 17 -4 13 -8 1 -5 -10Z", m.hi, m.dark, 1.6);
  paint("M0 -23L5 -9 7 1 0 16Z", enamel);
  paint("M0 -19L3 -9 0 -6 -3 -9Z", m.dark, "#fff");
  paint("M0 -16L1 -10 -1 -9Z", m.accent);
  c.translate(0, 2); c.beginPath(); c.arc(0, 0, 8, 0, Math.PI * 2);
  c.fillStyle = m.dark; c.fill(); c.strokeStyle = m.accent; c.lineWidth = 1; c.stroke();
  c.strokeStyle = agent === "claude" ? "#ff956c" : m.hi;
  c.lineWidth = agent === "cursor" ? 1.25 : 1.9;
  const mark = new Path2D(insignia[agent]);
  if (agent === "gemini") { c.fillStyle = m.hi; c.fill(mark); }
  c.stroke(mark);
  hulls.set(m, image);
  return image;
}

export function drawVectorJet(ctx: CanvasRenderingContext2D, agent: AgentId, x: number, y: number,
  sz: number, bank: number, gear: number, t: number, muzzleT: number, ghost = false): void {
  if (!Object.hasOwn(AGENTS, agent)) agent = "custom";
  const m = AGENTS[agent], scale = sz / 44;
  ctx.save(); ctx.translate(x, y); ctx.rotate(bank * 0.2); ctx.scale(scale * (1 - Math.abs(bank) * 0.15), scale);
  if (!ghost) {
    const len = (8 + gear * 2.2) * (1 + Math.sin(t * 0.035) * 0.14);
    for (let i = -6; i <= 6; i += 12) {
      ctx.fillStyle = m.accent;
      ctx.beginPath(); ctx.moveTo(i - 2.5, 16); ctx.lineTo(i, 16 + len); ctx.lineTo(i + 2.5, 16); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(i - 1, 16, 2, len * 0.48);
    }
    if (muzzleT > 0) { ctx.fillStyle = m.core; ctx.fillRect(-4, -24, 8, 1.5); ctx.fillRect(-1, -28, 2, 8); }
  }
  ctx.drawImage(hulls.get(m) ?? makeHull(agent, m), -26, -26, 52, 52);
  ctx.restore();
  if (ghost) return;
  ctx.save(); ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "center";
  const by = y + sz * 0.8;
  ctx.strokeStyle = "#080f20"; ctx.lineWidth = 3; ctx.strokeText(m.code, x, by);
  ctx.fillStyle = m.hi; ctx.fillText(m.code, x, by); ctx.restore();
}

const labels = ["{err}", "NaN", "404", "panic!", "fn()", "x=>x", "if(x)", "</>", "128tok", "+64t", "8K ctx", "1K tok"];
const chips: HTMLCanvasElement[] = [];
export const CHIP_W = 24, CHIP_H = 10;
function makeChip(id: number) {
  const image = document.createElement("canvas"), ink = ["#ff8397", "#5ee9ff", "#c7a1ff"][id >> 2];
  image.width = 100; image.height = 44;
  const c = image.getContext("2d")!;
  c.scale(2, 2); c.translate(25, 11);
  const plate = new Path2D("M-20 -10H24V6L20 10H-24V-6Z");
  c.fillStyle = "#091226ed"; c.fill(plate); c.strokeStyle = ink; c.stroke(plate);
  c.fillStyle = ink; c.fillRect(-24, -5, 2, 10); c.fillRect(12, 9, 7, 1.5);
  c.font = "bold 12px Consolas, monospace"; c.textAlign = "center";
  c.fillText(labels[id], 1, 4, 40);
  chips[id] = image;
  return image;
}
export function drawCyberObstacle(ctx: CanvasRenderingContext2D, x: number, y: number, id: number, flash: boolean): void {
  ctx.drawImage(chips[id] ?? makeChip(id), Math.round(x) - 25, Math.round(y) - 11, 50, 22);
  if (flash) { ctx.fillStyle = "#ffffff66"; ctx.fillRect(x - CHIP_W, y - CHIP_H, 48, 20); }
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
