import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { RaidenEngine, SpecialEvent, TokenPulse } from "./engine";
import { SfxSynth } from "./sfx";
import { AGENTS, AgentId } from "./sprites";

interface AppConfig {
  dock: string; window_scale: string; target_tokens: number; countdown_mode: boolean; net_mode: boolean;
  idle_threshold_secs: number; sfx_enabled: boolean; daily_reset: boolean;
  stealth_locked: boolean; force_theater: boolean; manual_pilot_toggle: boolean;
}
interface PersistedState {
  date: string; today_total: number; today_net: number; today_cache: number;
  bosses_killed: number; per_agent: Record<string, number>; config: AppConfig;
}
interface SysStateEvent {
  theater_open?: boolean; ghost_fade?: boolean; interactive?: boolean;
  manual_pilot?: [number, number] | null; dock_sync?: string; stealth_sync?: boolean;
}

const isTauri = "__TAURI_INTERNALS__" in window;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const DOCK_NAMES: Record<string, string> = { cockpit: "天顶正中", top_right: "右上角", bottom_right: "右下角" };
const state: PersistedState = {
  date: new Date().toLocaleDateString("sv-SE"), today_total: 0, today_net: 0, today_cache: 0, bosses_killed: 0, per_agent: {},
  config: { dock: "cockpit", window_scale: "quarter", target_tokens: 0, countdown_mode: false, net_mode: false, idle_threshold_secs: 25, sfx_enabled: false, daily_reset: true, stealth_locked: false, force_theater: true, manual_pilot_toggle: false },
};
const sfx = new SfxSynth();
let displayedNum = 0, bombs = 1, lastMilestone = 0, quotaCleared = false, calloutTimer = 0;

function showCallout(text: string): void {
  const el = $("callout"); el.textContent = text; el.classList.add("show");
  clearTimeout(calloutTimer); calloutTimer = window.setTimeout(() => el.classList.remove("show"), 1550);
}

const engine = new RaidenEngine($<HTMLCanvasElement>("game"), sfx, (ev, text) => {
  if (ev === "callout" && text) showCallout(text);
  if (ev === "add_bomb") { bombs = Math.min(3, bombs + 1); renderStatic(); }
  if (ev === "boss_kill") { state.bosses_killed++; bombs = Math.min(3, bombs + 1); void patchBackend({ inc_boss: true }); renderStatic(); }
});

async function patchBackend(patch: Record<string, unknown>): Promise<void> {
  if (!isTauri) return;
  try { Object.assign(state, await invoke<PersistedState>("update_config", { patch })); applyConfig(); } catch { /* preview */ }
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const activeCount = () => (state.config.net_mode ? state.today_net : state.today_total);

function receiptText(): string {
  const top = Object.entries(state.per_agent).sort((a, b) => b[1] - a[1])[0];
  const mvp = top ? `${AGENTS[top[0] as AgentId]?.name || top[0]} (${Math.round((top[1] / Math.max(1, state.today_total)) * 100)}%)` : "待命中";
  const shield = state.today_total > 0 ? Math.round((state.today_cache / state.today_total) * 100) : 0;
  return `🚀 Token Raiden 今日战报 (${state.date}) | 总算力 ${fmt(state.today_total)} TOK | MVP: ${mvp} | Cache 护盾 ${shield}% | Boss ×${state.bosses_killed}`;
}

function renderStatic(): void {
  const b = $("btn-bomb"); b.textContent = `B×${bombs}`; b.classList.toggle("empty", bombs <= 0);
  $("receipt").textContent = receiptText();
}

function applyConfig(): void {
  const c = state.config, sc = c.window_scale || "quarter", open = !c.stealth_locked;
  document.body.dataset.dock = c.dock;
  document.body.dataset.scale = sc;
  document.body.dataset.mode = open ? "theater" : "mini";
  document.body.classList.toggle("countdown", c.countdown_mode && c.target_tokens > 0);
  engine.dock = c.dock; engine.theater = open; sfx.enabled = c.sfx_enabled;
  window.setTimeout(() => engine.syncSize(false), 30);
  $<HTMLInputElement>("chk-sfx").checked = c.sfx_enabled;
  $<HTMLInputElement>("chk-stealth").checked = c.stealth_locked;
  $<HTMLInputElement>("chk-pilot").checked = c.manual_pilot_toggle;
  if ($("desk-hint")) $("desk-hint").textContent = `停靠：${DOCK_NAMES[c.dock] || c.dock}`;
  const mark = (id: string, v: string) => $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.v === v));
  mark("seg-dock", c.dock); mark("seg-scale", sc); mark("seg-target", String(c.countdown_mode ? c.target_tokens : 0));
  renderStatic();
}

function onPulse(p: TokenPulse): void {
  engine.feedPulse(p);
  if (p.kind !== "usage") return;
  const d = p.input_delta + p.output_delta + p.cache_delta;
  state.today_total = p.today_total || (state.today_total + d);
  state.today_net += p.input_delta + p.output_delta; state.today_cache += p.cache_delta;
  state.per_agent[p.agent] = (state.per_agent[p.agent] || 0) + d;
  const cur = activeCount(), step = state.config.target_tokens > 0 ? Math.max(250_000, Math.floor(state.config.target_tokens / 4)) : 250_000;
  const ms = Math.floor(cur / step);
  if (ms > lastMilestone) { lastMilestone = ms; bombs = Math.min(3, bombs + 1); engine.spawnBoss(); }
  if (state.config.countdown_mode && state.config.target_tokens > 0 && cur >= state.config.target_tokens && !quotaCleared) {
    quotaCleared = true; engine.triggerCountdownClear();
  }
  renderStatic();
}

const toggleDrawer = (open: boolean) => { $("drawer").classList.toggle("hidden", !open); void patchBackend({ drawer_open: open }); };
const openTheater = () => { state.config.stealth_locked = false; applyConfig(); };

function runDemo(): void {
  toggleDrawer(false); openTheater(); engine.startDemo();
  const cast: AgentId[] = ["claude", "agy", "codex", "cursor"]; let t = 0;
  const iv = window.setInterval(() => {
    onPulse({ agent: cast[t % 4], kind: "usage", input_delta: 420, output_delta: 680, cache_delta: 1400, byte_energy: 40, today_total: state.today_total + 2500 });
    if (++t >= 16) window.clearInterval(iv);
  }, 300);
}

function wireUI(): void {
  $("btn-drawer").onclick = () => toggleDrawer($("drawer").classList.contains("hidden"));
  $("btn-close").onclick = () => toggleDrawer(false);
  $("btn-count").onclick = () => {
    state.config.net_mode = !state.config.net_mode;
    showCallout(state.config.net_mode ? "NET MODE (OUT+IN)" : "TOTAL MODE (ALL)");
    void patchBackend({ net_mode: state.config.net_mode });
  };
  $("btn-bomb").onclick = () => { if (bombs > 0 && engine.triggerBomb()) { bombs--; renderStatic(); } };
  $("seg-dock").onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) { state.config.dock = v; applyConfig(); void patchBackend({ dock: v }); } };
  $("seg-scale").onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) { state.config.window_scale = v; applyConfig(); void patchBackend({ window_scale: v }); } };
  const setTarget = (v: number) => {
    state.config.target_tokens = v; state.config.countdown_mode = v > 0; quotaCleared = activeCount() >= v && v > 0;
    applyConfig(); void patchBackend({ target_tokens: v, countdown_mode: v > 0 });
  };
  $("seg-target").onclick = (e) => { const v = Number((e.target as HTMLElement).dataset.v); if (!Number.isNaN(v)) setTarget(v); };
  $("btn-set-target").onclick = () => setTarget(Math.max(0, Math.floor(Number($<HTMLInputElement>("inp-target").value) || 0)));
  $<HTMLInputElement>("chk-blur").onchange = (e) => { document.body.classList.toggle("bg-blur", (e.target as HTMLInputElement).checked); };
  $<HTMLInputElement>("chk-sfx").onchange = (e) => { state.config.sfx_enabled = (e.target as HTMLInputElement).checked; sfx.enabled = state.config.sfx_enabled; void patchBackend({ sfx_enabled: state.config.sfx_enabled }); };
  $<HTMLInputElement>("chk-stealth").onchange = (e) => { state.config.stealth_locked = (e.target as HTMLInputElement).checked; applyConfig(); void patchBackend({ stealth_locked: state.config.stealth_locked }); };
  $<HTMLInputElement>("chk-pilot").onchange = (e) => { state.config.manual_pilot_toggle = (e.target as HTMLInputElement).checked; void patchBackend({ manual_pilot_toggle: state.config.manual_pilot_toggle }); };
  $("btn-demo").onclick = runDemo;
  $("btn-copy").onclick = () => { void navigator.clipboard?.writeText(receiptText()); showCallout("SORTIE RECEIPT COPIED!"); };
  $("btn-reset").onclick = () => {
    state.today_total = state.today_net = state.today_cache = state.bosses_killed = lastMilestone = 0;
    state.per_agent = {}; quotaCleared = false; void patchBackend({ reset_today: true }); renderStatic();
  };
  window.addEventListener("keydown", (e) => { if (e.key === "b" || e.key === "B") $("btn-bomb").click(); });
  if (!isTauri) {
    document.body.classList.add("preview");
    $("sim-bar").onclick = (e) => {
      const act = (e.target as HTMLElement).dataset.sim;
      if (!act) return;
      if (act === "demo") runDemo();
      else if (act === "toggle_blur") { const on = document.body.classList.toggle("bg-blur"); $<HTMLInputElement>("chk-blur").checked = on; }
      else if (act === "toggle_mode") { state.config.stealth_locked = !state.config.stealth_locked; applyConfig(); }
      else if (act === "toggle_light") { document.body.classList.toggle("light-desk"); }
      else { openTheater(); engine.triggerSpecialEvent(act as SpecialEvent, act === "mcp" ? "wb" : act === "skill" ? "agy" : "gemini"); }
    };
    window.addEventListener("mousemove", (e) => {
      const rect = $("stage").getBoundingClientRect();
      engine.manualPilot = (e.altKey || state.config.manual_pilot_toggle)
        ? [Math.min(0.96, Math.max(0.04, (e.clientX - rect.left) / Math.max(1, rect.width))), Math.min(0.94, Math.max(0.08, (e.clientY - rect.top) / Math.max(1, rect.height)))] : null;
    });
    window.addEventListener("keyup", (e) => { if (e.key === "Alt" && !state.config.manual_pilot_toggle) engine.manualPilot = null; });
  }
}

window.setInterval(() => {
  const cur = activeCount(), c = state.config;
  let target = cur;
  if (c.countdown_mode && c.target_tokens > 0) {
    const rem = c.target_tokens - cur;
    $("tok-icon").textContent = rem >= 0 ? "🎯" : "🔥"; $("tok-unit").textContent = rem >= 0 ? "LEFT" : "OVER";
    target = Math.abs(rem); $("progress-fill").style.width = `${Math.min(100, (cur / c.target_tokens) * 100).toFixed(1)}%`;
  } else { $("tok-icon").textContent = c.net_mode ? "🔥" : "⚡"; $("tok-unit").textContent = c.net_mode ? "NET" : "TOK"; }
  displayedNum += (target - displayedNum) * 0.34;
  if (Math.abs(target - displayedNum) < 2) displayedNum = target;
  $("tok-num").textContent = fmt(displayedNum);
  $("tps-pill").textContent = engine.tps >= 1000 ? `${(engine.tps / 1000).toFixed(1)}k/s` : `${engine.tps}/s`;
  document.body.dataset.gear = String(engine.gear);
  const sk = $("tag-skill"), mc = $("tag-mcp"), od = $("tag-od");
  sk.classList.toggle("hidden", engine.maxSkillT <= 0.05);
  if (engine.maxSkillT > 0.05) sk.textContent = `⚡ SKILL ${engine.maxSkillT.toFixed(1)}s`;
  mc.classList.toggle("hidden", engine.maxMcpT <= 0.05);
  if (engine.maxMcpT > 0.05) mc.textContent = `🔌 MCP ${engine.maxMcpT.toFixed(1)}s`;
  od.classList.toggle("hidden", engine.gear < 3);
  $("stat-agents").textContent = engine.activeAgentNames;
  $("stat-shield").textContent = `SHIELD ${engine.cacheRatio}%`;
  $("stat-graze").textContent = `GRAZE ×${engine.grazeCount}`;
}, 100);

async function boot(): Promise<void> {
  wireUI(); engine.start();
  if (!isTauri) {
    applyConfig();
    fetch("http://127.0.0.1:19421/state").then((r) => r.json()).then((d: Partial<PersistedState>) => {
      Object.assign(state, d); if (!state.config.window_scale) state.config.window_scale = "quarter";
      lastMilestone = Math.floor(activeCount() / 250_000); applyConfig();
      const b = $("live-badge"); if (b) { b.textContent = "🟢 本机真实 Token 实时连接中"; b.classList.add("ok"); }
    }).catch(() => {});
    const es = new EventSource("http://127.0.0.1:19421/events");
    es.onmessage = (e) => { try { onPulse(JSON.parse(e.data) as TokenPulse); } catch { /* ignore */ } };
    return;
  }
  try {
    Object.assign(state, await invoke<PersistedState>("get_initial_state"));
    if (!state.config.window_scale) state.config.window_scale = "quarter";
    lastMilestone = Math.floor(activeCount() / 250_000); applyConfig();
    await patchBackend({ local_date: new Date().toLocaleDateString("sv-SE") });
  } catch { /* ignore */ }
  await listen<TokenPulse>("token_pulse", (e) => onPulse(e.payload));
  await listen<SysStateEvent>("sys_state", (e) => {
    const s = e.payload;
    if (s.dock_sync) { state.config.dock = s.dock_sync; applyConfig(); return; }
    if (typeof s.stealth_sync === "boolean") { state.config.stealth_locked = s.stealth_sync; applyConfig(); }
    if (typeof s.theater_open === "boolean") { document.body.dataset.mode = s.theater_open ? "theater" : "mini"; engine.theater = s.theater_open; }
    if (typeof s.ghost_fade === "boolean") document.body.classList.toggle("ghost", s.ghost_fade);
    if (typeof s.interactive === "boolean") document.body.classList.toggle("interactive", s.interactive);
    engine.manualPilot = s.manual_pilot ?? null;
  });
}

void boot();
