export type AgentId = "claude" | "agy" | "codex" | "wb" | "gemini" | "cursor" | "cline" | "custom";

export interface AgentMeta {
  code: string; tag: string; name: string; color: string; shade: string; dark: string;
  accent: string; core: string; thrusters: number[];
  weapon: "vulcan" | "laser" | "rail" | "swarm" | "wave" | "pulse";
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  claude: { code: "CLAUDE", tag: "CC",   name: "Claude Code", color: "#D97757", shade: "#9A3E25", dark: "#23100B", accent: "#FAF3E8", core: "#FBBF24", thrusters: [-3.5, 3.5], weapon: "vulcan" },
  agy:    { code: "NEON",   tag: "NEON", name: "Antigravity", color: "#8B5CF6", shade: "#5B21B6", dark: "#14092B", accent: "#38BDF8", core: "#F0ABFC", thrusters: [-2.5, 2.5], weapon: "laser" },
  codex:  { code: "CODEX",  tag: "CDX",  name: "Codex",       color: "#10A37F", shade: "#047857", dark: "#041E17", accent: "#6EE7B7", core: "#ECFDF5", thrusters: [-2, 2],     weapon: "rail" },
  cursor: { code: "CURSOR", tag: "CSR",  name: "Cursor",      color: "#475569", shade: "#1E293B", dark: "#020617", accent: "#38BDF8", core: "#E2E8F0", thrusters: [-3, 3],     weapon: "swarm" },
  wb:     { code: "WB",     tag: "WB",   name: "WorkBuddy",   color: "#22C55E", shade: "#15803D", dark: "#052010", accent: "#2DD4BF", core: "#BEF264", thrusters: [-7, 7],     weapon: "wave" },
  gemini: { code: "GEMINI", tag: "GEM",  name: "Gemini CLI",  color: "#4285F4", shade: "#7E22CE", dark: "#0F172A", accent: "#7DD3FC", core: "#F5D0FE", thrusters: [-2, 2],     weapon: "pulse" },
  cline:  { code: "CLINE",  tag: "CLN",  name: "Cline/Roo",   color: "#6366F1", shade: "#3730A3", dark: "#0F172A", accent: "#FB7185", core: "#E0E7FF", thrusters: [-2.5, 2.5], weapon: "pulse" },
  custom: { code: "CUSTOM", tag: "AI",   name: "Custom",      color: "#94A3B8", shade: "#475569", dark: "#0F172A", accent: "#C084FC", core: "#F8FAFC", thrusters: [-2.5, 2.5], weapon: "pulse" },
};

// 24x24 6-tone mecha pixel matrices (D=dark rim, S=shaded armor, M=main hull, A=accent, C=core, W=specular white)
const MATS: Record<string, string[]> = {
  claude: [ // Anthropic terracotta starburst heavy twin-vulcan gunship
    ".........DD..DD.........", "........DAW..WAD........", "........DAMDDMAD........", ".......DDMMWWMMDD.......",
    "......DDMMCWCCMMDD......", "....DDAMMMCCCCMMMADD....", "...DAAMMMMWWWWMMMMAAD...", "..DAAAMMMMCWWCMMMMAAAD..",
    ".DAAAMMMMMCCCCMMMMMAAAD.", "DAAAAMMSMMMMMMMMSSMAAAAD", "DAA.DMMSMMMAAMMMSSMD.AAD", "DA..DMMSSMMMMMMSSMMD..AD",
    "D..DAMMSSMMCCMMSSMMAD..D", "...DAAMSSMMCCMMSSMAAD...", "..DAA.DSSMMMMMMSSD.AAD..", "..DA...DSSMMMMSSD...AD..",
    ".......DMMS..SMMD.......", "......DDMMS..SMMDD......", "......DACC....CCAD......", ".......DWW....WWD.......",
  ],
  agy: [ // Antigravity forward-swept scythe plasma starfighter
    "..........DDDD..........", ".........DAWWAD.........", "..DD....DDACCADD....DD..", ".DAAD...DAMWWMAD...DAAD.",
    ".DAAMD..DMMWWMMD..DMAAD.", "DAAAMMD.DMMCCMMD.DMMAAAD", "DAAAMMDDDMMCCMDDDMMAAAAD", "DA.AMMMMMMMWWMMMMMMMA.AD",
    "D..DAMMMMMMCCMMMMMMAD..D", "...DAAMMSSMCCMSSMMAAD...", "....DAMMSSMMMMSSMMAD....", ".....DMMSSMMMMSSMMD.....",
    "....DDMMS.MMMM.SMMDD....", "...DAAMS..MCCM..SMAAD...", "...DAA.D..MCCM..D.AAD...", "...DD....DACCAD....DD...",
    ".........DA..AD.........", ".........DW..WD.........",
  ],
  codex: [ // OpenAI split-lance railgun & hex-ring interceptor
    ".........DA..AD.........", ".........DW..WD.........", "........DAW..WAD........", "........DAM..MAD........",
    ".......DDAMCCMADD.......", ".....DDAAMMWWMMAADD.....", "....DAAMMMCWWCMMMAAD....", "...DAAMMSMMCCMMSMMAAD...",
    "..DAAMMSDDMCCMDDSMMAAD..", "..DAMMSDACWCCWCADSMMAD..", "..DAMMSDAMWWWWMADSMMAD..", "..DAAMMSDDMCCMDDSMMAAD..",
    "...DAAMMSMMMMMMSMMAAD...", "....DDAAMMMMMMMMAADD....", ".....DD.DMMSSMMD.DD.....", ".......DAMMSSMMAD.......",
    ".......DA.DCCD.AD.......", "..........DWWD..........",
  ],
  cursor: [ // Cursor isometric faceted carbon-cyan-white cube phantom
    "...........DD...........", "..........DWAD..........", ".........DWWSAD.........", "........DWWCSSAD........",
    ".......DWWCCSSSAD.......", "......DWWCCMASSSAD......", ".....DWWCCMMWASSSAD.....", "....DWWCCMMMAWSSSSAD....",
    "...DWWCCMMMMAAWSSSSAD...", "..DWWCCMMMMWAAASSSSSAD..", ".DWWCCMMMMWWAWASSSSSSAD.", "DWWCCMMMMWWAAAASSSSSSSAD",
    "DWCCMMMMWWAASAASSSSSSSAD", ".DDMMMMWWAADDSSAAASSSDD.", "...DDMWWAAD..DDAAASSSD..", ".....DWAAD....DAASSD....",
    "......DCWD....DWCD......", ".......DD......DD.......",
  ],
  wb: [ // WorkBuddy twin-boom catamaran emerald command cruiser
    "...DD..............DD...", "..DAWD............DWAD..", "..DAMMD...DDDD...DMMAD..", "..DAMMD..DAWWAD..DMMAD..",
    ".DDAMMD.DAMWWMAD.DMMADD.", ".DAMMMD.DMMCCMMD.DMMMAD.", "DAAMMMDDMMCWWCMMDDMMMAAD", "DAAMMMMMMMCWWCMMMMMMMAAD",
    "DAMMMMMMMMMCCMMMMMMMMMAD", "DAMMSSMMMMAAAAMMMMSSMMAD", "DAAMSSMMMAWWWWAMMMSSMAAD", ".DAMSSMMMMAAAAMMMMSSMAD.",
    ".DAMSSMMDMMCCMMDMMSSMAD.", ".DAMSSMD.DDDDDD.DMSSMAD.", "..DAMSMD........DMSMAD..", "..DACCAD........DACCAD..",
    "...DWWD..........DWWD...", "...DDDD..........DDDD...",
  ],
  gemini: [ // Google Gemini blue-to-violet gradient four-point star fighter
    "...........DD...........", "..........DWWD..........", "..........DAAD..........", ".........DAMMAD.........",
    ".........DMWWMD.........", "........DAMWWMAD........", "......DDAMMCCMMADD......", "...DDDAAMMCWWCMMAADDD...",
    "DDAAAMMMMMWWWWMMMMMAAADD", "DWWWWCCCCCCWWCCCCCCWWWWD", "DDAAAMMSSMWWWWMSSMMAAADD", "...DDDAAMSCWWCSMAADDD...",
    "......DDAMSCCSMADD......", ".......DAMSMMSMAD.......", "......DAAMSDDSMAAD......", ".....DAA.D.DD.D.AAD.....",
    ".....DD....DD....DD.....", "..........DWWD..........",
  ],
};

const CODE_TAGS = [["{err}", "NaN", "PANIC", "500"], ["0xFA", "1011", "JSON", "SSE"], ["128K", "AST", "DIFF", "CTX"]];
const GEM_RAMP = ["#38BDF8", "#4285F4", "#6366F1", "#8B5CF6", "#A855F7", "#D946EF"];
const cache = new Map<string, HTMLCanvasElement>();

export function getJetSprite(agent: AgentId, goldGhost = false): HTMLCanvasElement {
  const key = (goldGhost ? "g_" : "j_") + agent, hit = cache.get(key);
  if (hit) return hit;
  const m = AGENTS[agent] || AGENTS.custom, rows = MATS[agent] || MATS.gemini;
  const c = document.createElement("canvas"); c.width = 24; c.height = 24;
  const g = c.getContext("2d")!, yOff = (24 - rows.length) >> 1;
  const pal: Record<string, string> = { D: m.dark, S: m.shade, M: m.color, A: m.accent, C: m.core, W: "#FFFFFF" };
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x]; if (ch === ".") continue;
    if (goldGhost) g.fillStyle = ch === "D" ? "rgba(245,158,11,0.25)" : ch === "W" || ch === "C" ? "#FEF08A" : "#F59E0B";
    else if (agent === "gemini" && (ch === "M" || ch === "S")) g.fillStyle = ch === "S" ? "#6D28D9" : GEM_RAMP[Math.min(5, Math.floor(((x + y * 1.1) / 36) * 6))];
    else g.fillStyle = pal[ch] || m.color;
    g.fillRect(x, y + yOff, 1, 1);
  }
  cache.set(key, c); return c;
}

export function drawFighterVfx(
  ctx: CanvasRenderingContext2D, agent: AgentId, x: number, y: number, sz: number,
  bank: number, gear: number, energy: number, t: number, idx: number, theater: boolean, muzzleT: number,
): void {
  const m = AGENTS[agent] || AGENTS.custom, sc = sz / 24;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const blink = Math.sin(t * 0.011 + idx * 1.9), wx = sz * 0.44 * (1 - Math.abs(bank) * 0.16), wy = y + sz * 0.04;
  if (blink > 0.25) { ctx.globalAlpha = 0.9; ctx.fillStyle = "#FB7185"; ctx.beginPath(); ctx.arc(x - wx, wy, 1.7 * sc, 0, 6.28); ctx.fill(); }
  if (blink < -0.25) { ctx.globalAlpha = 0.9; ctx.fillStyle = "#38BDF8"; ctx.beginPath(); ctx.arc(x + wx, wy, 1.7 * sc, 0, 6.28); ctx.fill(); }
  if (muzzleT > 0) {
    const my = y - sz * 0.46, mr = (3.0 + gear * 0.9) * sc;
    ctx.globalAlpha = Math.min(0.9, muzzleT * 16); ctx.fillStyle = m.accent; ctx.beginPath(); ctx.arc(x, my, mr, 0, 6.28); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(x - mr * 1.2, my - 0.6, mr * 2.4, 1.2); ctx.fillRect(x - 0.6, my - mr * 1.2, 1.2, mr * 2.4);
  }
  ctx.restore();
  if (theater) {
    const by = y + sz * 0.5 + 11, bw = 34;
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 24, 0.84)"; ctx.fillRect(x - bw * 0.5, by - 5.5, bw, 11);
    ctx.fillStyle = m.color; ctx.fillRect(x - bw * 0.5, by - 5.5, 2.5, 11);
    if (energy > 1) { ctx.fillStyle = m.accent; ctx.fillRect(x - bw * 0.5 + 2.5, by + 4, (bw - 2.5) * Math.min(1, energy / 85), 1.5); }
    ctx.fillStyle = "#F8FAFC"; ctx.font = "bold 8.5px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(m.tag, x + 1, by); ctx.restore();
  }
}

export function drawThrusters(ctx: CanvasRenderingContext2D, agent: AgentId, x: number, y: number, sz: number, bank: number, gear: number, energy: number, t: number, idx: number): void {
  const m = AGENTS[agent] || AGENTS.custom, sc = sz / 24;
  const pLen = (5 + gear * 5.2 + Math.min(6, energy * 0.08)) * sc * (0.85 + Math.sin(t * 0.045 + idx) * 0.2);
  const pCol = gear >= 3 ? "#F59E0B" : gear === 2 ? m.accent : gear === 1 ? m.color : "#38BDF8";
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const tx of m.thrusters) {
    const nx = x + tx * sc * (1 - Math.abs(bank) * 0.16), ny = y + sz * 0.34;
    ctx.fillStyle = pCol; ctx.globalAlpha = 0.62;
    ctx.beginPath(); ctx.moveTo(nx - 2.3 * sc, ny); ctx.lineTo(nx + 2.3 * sc, ny); ctx.lineTo(nx, ny + pLen); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.moveTo(nx - 1.0 * sc, ny); ctx.lineTo(nx + 1.0 * sc, ny); ctx.lineTo(nx, ny + pLen * 0.56); ctx.closePath(); ctx.fill();
    if (gear >= 2) { ctx.fillStyle = "#FEF08A"; ctx.fillRect(nx - 1.2 * sc, ny + pLen * 0.3, 2.4 * sc, 1.3 * sc); }
  }
  ctx.restore();
}

function chamferPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number): void {
  const l = x - w * 0.5, r = x + w * 0.5, t = y - h * 0.5, b = y + h * 0.5;
  ctx.beginPath(); ctx.moveTo(l + c, t); ctx.lineTo(r - c, t); ctx.lineTo(r, t + c); ctx.lineTo(r, b - c);
  ctx.lineTo(r - c, b); ctx.lineTo(l + c, b); ctx.lineTo(l, b - c); ctx.lineTo(l, t + c); ctx.closePath();
}

export function drawCyberObstacle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, kind: number, seed: number, flash: boolean, t: number): void {
  const k = kind % 3, w = r * 2.25, h = r * 1.5, c = Math.min(5, r * 0.38);
  const stroke = flash ? "#FFFFFF" : k === 0 ? "#F43F5E" : k === 1 ? "#22D3EE" : "#C084FC";
  const fill = flash ? "rgba(255,255,255,0.88)" : k === 0 ? "rgba(56,10,28,0.74)" : k === 1 ? "rgba(8,38,56,0.74)" : "rgba(42,12,74,0.76)";
  ctx.save();
  if (k === 1) {
    for (let s = 1; s <= 3; s++) { ctx.fillStyle = `rgba(34,211,238,${0.35 - s * 0.09})`; ctx.fillRect(x - 2.5 + ((seed + s) % 2) * 3, y - h * 0.5 - s * 5.5, 2.2, 3.5); }
  } else if (k === 0 && !flash && (((t * 0.014 + seed * 5) | 0) % 11 === 0)) {
    ctx.strokeStyle = "rgba(34,211,238,0.78)"; ctx.lineWidth = 1; chamferPath(ctx, x - 2.2, y, w, h, c); ctx.stroke();
    ctx.strokeStyle = "rgba(244,63,94,0.78)"; chamferPath(ctx, x + 2.2, y + 0.8, w, h, c); ctx.stroke();
  }
  chamferPath(ctx, x, y, w, h, c); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1.25; ctx.stroke();
  ctx.fillStyle = stroke; ctx.fillRect(x - w * 0.5 + c, y - h * 0.5, 4, 1.8); ctx.fillRect(x + w * 0.5 - c - 4, y + h * 0.5 - 1.8, 4, 1.8);
  if (r >= 8.5 && !flash) {
    ctx.fillStyle = k === 0 ? "#FECDD3" : k === 1 ? "#CFFAFE" : "#F3E8FF";
    ctx.font = `bold ${r > 12 ? 9.5 : 7.5}px ui-monospace, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(CODE_TAGS[k][(seed + ((t * 0.002) | 0)) % 4], x, y + 0.5);
  }
  ctx.restore();
}

export function drawCyberBoss(
  ctx: CanvasRenderingContext2D, x: number, y: number, bw: number, bh: number,
  hpRatio: number, ghostRatio: number, hit: boolean, warnT: number, rx: number, rw: number, t: number,
): void {
  ctx.save();
  if (warnT > 0) {
    const a = Math.min(1, warnT * 1.4) * (0.65 + Math.sin(t * 0.03) * 0.35), wy = y - bh * 0.5 - 24;
    const ww = Math.min(340, rw - 44);
    ctx.fillStyle = `rgba(88,12,36,${a * 0.45})`; ctx.fillRect(rx + (rw - ww) * 0.5, wy - 8, ww, 16);
    ctx.strokeStyle = `rgba(244,63,94,${a * 0.85})`; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(rx + (rw - ww) * 0.5, wy - 8); ctx.lineTo(rx + (rw + ww) * 0.5, wy - 8);
    ctx.moveTo(rx + (rw - ww) * 0.5, wy + 8); ctx.lineTo(rx + (rw + ww) * 0.5, wy + 8); ctx.stroke();
    ctx.fillStyle = `rgba(254,226,226,${a})`; ctx.font = "bold 10px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("⚠ WARNING // CONTEXT OVERFLOW ⚠", rx + rw * 0.5, wy + 0.5);
  }
  chamferPath(ctx, x, y + 2, bw * 1.14, bh * 0.72, 6);
  ctx.fillStyle = hit ? "rgba(56,189,248,0.42)" : "rgba(15,23,42,0.88)"; ctx.strokeStyle = hit ? "#FFFFFF" : "#38BDF8"; ctx.lineWidth = 1.3; ctx.fill(); ctx.stroke();
  chamferPath(ctx, x, y, bw * 0.82, bh, 7);
  ctx.fillStyle = hit ? "rgba(139,92,246,0.52)" : "rgba(19,14,42,0.92)"; ctx.strokeStyle = hit ? "#FFFFFF" : "#C084FC"; ctx.lineWidth = 1.7; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(192,132,252,0.35)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - bw * 0.26, y - bh * 0.45); ctx.lineTo(x - bw * 0.16, y + bh * 0.45); ctx.moveTo(x + bw * 0.26, y - bh * 0.45); ctx.lineTo(x + bw * 0.16, y + bh * 0.45); ctx.stroke();

  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const ang = t * 0.004, cr = Math.min(bh * 0.34, 15), pulse = cr * (0.55 + Math.sin(t * 0.015) * 0.16);
  ctx.strokeStyle = "#38BDF8"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, cr, ang, ang + 2.1); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, cr, ang + 3.14, ang + 5.24); ctx.stroke();
  ctx.fillStyle = "#F43F5E"; ctx.beginPath(); ctx.arc(x, y, pulse * 1.45, 0, 6.28); ctx.fill();
  ctx.fillStyle = "#FFF1F2"; ctx.beginPath(); ctx.arc(x, y, pulse * 0.65, 0, 6.28); ctx.fill();
  for (const s of [-1, 1]) {
    const tx = x + s * bw * 0.45, tp = 2.4 + Math.sin(t * 0.018 + s) * 0.9;
    ctx.fillStyle = "#22D3EE"; ctx.beginPath(); ctx.arc(tx, y + 2, tp * 1.6, 0, 6.28); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(tx, y + 2, tp * 0.7, 0, 6.28); ctx.fill();
  }
  ctx.restore();

  const barW = bw * 1.18 + 16, bx = x - barW * 0.5, by = y - bh * 0.5 - 10;
  ctx.fillStyle = "rgba(9,13,26,0.88)"; ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
  ctx.strokeStyle = "rgba(192,132,252,0.55)"; ctx.lineWidth = 1; ctx.strokeRect(bx - 1, by - 1, barW + 2, 6);
  if (ghostRatio > hpRatio) { ctx.fillStyle = "rgba(255,255,255,0.78)"; ctx.fillRect(bx, by, barW * Math.min(1, ghostRatio), 4); }
  const segs = 18, sw = (barW - (segs - 1)) / segs, lit = Math.ceil(Math.max(0, hpRatio) * segs);
  const hpCol = hpRatio > 0.55 ? "#A855F7" : hpRatio > 0.28 ? "#F59E0B" : "#F43F5E";
  for (let i = 0; i < lit; i++) { ctx.fillStyle = i === lit - 1 ? "#FFFFFF" : hpCol; ctx.fillRect(bx + i * (sw + 1), by, sw, 4); }
  if (bw > 60) {
    ctx.fillStyle = "#E2E8F0"; ctx.font = "bold 8.5px ui-monospace, monospace"; ctx.textAlign = "center";
    ctx.fillText(`CONTEXT_CORE · ${Math.max(0, Math.ceil(hpRatio * 100))}%`, x, y + bh * 0.5 + 11);
  }
  ctx.restore();
}

export function drawDrop(ctx: CanvasRenderingContext2D, x: number, y: number, kind: number, t: number): void {
  ctx.save();
  if (kind === 0) {
    const w = Math.max(1.8, Math.abs(Math.cos(t * 0.01)) * 4.5);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(250,204,21,0.45)"; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.28); ctx.fill();
    ctx.fillStyle = "#FACC15"; ctx.fillRect(x - w, y - 4, w * 2, 8);
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(x - w * 0.4, y - 2.2, w * 0.8, 4.4);
    ctx.restore(); return;
  }
  const cfg = kind === 2 ? ["#D946EF", "#FDF4FF", "S"] : kind === 3 ? ["#06B6D4", "#ECFEFF", "M"] : kind === 4 ? ["#F59E0B", "#FEF9C3", "B+"] : ["#F43F5E", "#FFE4E6", "P"];
  const r = 9 + Math.sin(t * 0.014) * 1.2;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  if (kind === 4) {
    const grad = ctx.createLinearGradient(x, y, x, y - 34);
    grad.addColorStop(0, "rgba(245,158,11,0.68)"); grad.addColorStop(1, "rgba(245,158,11,0)");
    ctx.fillStyle = grad; ctx.fillRect(x - 5, y - 34, 10, 34);
  }
  ctx.fillStyle = cfg[0]; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(x, y, r + 4.5, 0, 6.28); ctx.fill();
  if (kind === 2) {
    ctx.globalAlpha = 0.85; ctx.strokeStyle = "#F0ABFC"; ctx.lineWidth = 1.3;
    ctx.translate(x, y); ctx.rotate(t * 0.006); ctx.strokeRect(-r * 0.88, -r * 0.88, r * 1.76, r * 1.76);
  }
  ctx.restore();
  ctx.fillStyle = "rgba(10,15,30,0.9)"; ctx.strokeStyle = cfg[0]; ctx.lineWidth = 1.7;
  if (kind === 3) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 - Math.PI / 6; i === 0 ? ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (kind === 4) { chamferPath(ctx, x, y, r * 1.85, r * 1.55, 3.5); ctx.fill(); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = cfg[1]; ctx.font = "bold 8.5px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(cfg[2], x, y + 0.5); ctx.restore();
}

export function drawBendingLaser(ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, t: number, od: number): void {
  const dy = sy - ty, sway = Math.sin(t * 0.032) * (9 + od * 5);
  const c1x = sx + sway, c1y = sy - dy * 0.45, c2x = tx - sway * 0.45, c2y = ty + dy * 0.25;
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.lineWidth = 13 + od * 6; ctx.strokeStyle = "rgba(124, 58, 237, 0.44)"; ctx.stroke();
  ctx.lineWidth = 6.2 + od * 2.8 + Math.sin(t * 0.06) * 1.1; ctx.strokeStyle = "rgba(217, 70, 239, 0.82)"; ctx.stroke();
  ctx.lineWidth = 2.6 + od * 0.8; ctx.strokeStyle = "#FFFFFF"; ctx.stroke();
  for (let b = -1; b <= 1; b += 2) {
    ctx.beginPath(); ctx.moveTo(sx, sy);
    for (let i = 1; i < 7; i++) {
      const u = i / 7, v = 1 - u;
      const bx = v * v * v * sx + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * tx;
      const by = v * v * v * sy + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * ty;
      ctx.lineTo(bx + Math.sin(t * 0.085 + i * 2.7 + b) * (4.5 + od * 3) * b, by);
    }
    ctx.lineTo(tx, ty); ctx.lineWidth = 1.15; ctx.strokeStyle = b < 0 ? "rgba(56,189,248,0.88)" : "rgba(240,171,252,0.92)"; ctx.stroke();
  }
  ctx.fillStyle = "rgba(192,132,252,0.7)"; ctx.beginPath(); ctx.arc(sx, sy, 4 + od * 2, 0, 6.28); ctx.fill();
  ctx.beginPath(); ctx.arc(tx, ty, 6.5 + od * 3, 0, 6.28); ctx.fill();
  ctx.save(); ctx.translate(tx, ty); ctx.rotate(t * 0.014);
  const sr = 8.5 + od * 4 + Math.sin(t * 0.08) * 2;
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-sr, -1.1, sr * 2, 2.2); ctx.fillRect(-1.1, -sr, 2.2, sr * 2);
  ctx.beginPath(); ctx.arc(0, 0, 2.8 + od, 0, 6.28); ctx.fill();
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
