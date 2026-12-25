import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { RaidenEngine, SpecialEvent, TokenPulse, ViewMode } from "./engine";
import { SfxSynth } from "./sfx";
import { AGENTS, AgentId } from "./sprites";

interface AppConfig {
  view_mode: ViewMode; cockpit_idle_secs: number; orb_pos?: [number, number] | null;
  target_tokens: number; countdown_mode: boolean; net_mode: boolean;
  sfx_enabled: boolean; daily_reset: boolean; manual_pilot_toggle: boolean;
}
interface PersistedState {
  date: string; today_total: number; today_net: number; today_cache: number;
  bosses_killed: number; per_agent: Record<string, number>; config: AppConfig;
}
interface SysStateEvent {
  cockpit_open?: boolean; ghost_fade?: boolean; interactive?: boolean;
  manual_pilot?: [number, number] | null; view_mode_sync?: ViewMode;
}

const isTauri = "__TAURI_INTERNALS__" in window;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const VIEW_NAMES: Record<string, string> = { dome: "天顶半弧常驻", cockpit: "半屏飞船驾驶舱", orb: "战机悬浮球 (可拖动)" };
const state: PersistedState = {
  date: new Date().toLocaleDateString("sv-SE"), today_total: 0, today_net: 0, today_cache: 0, bosses_killed: 0, per_agent: {},
  config: { view_mode: "dome", cockpit_idle_secs: 30, orb_pos: null, target_tokens: 0, countdown_mode: false, net_mode: false, sfx_enabled: false, daily_reset: true, manual_pilot_toggle: false },
};
const sfx = new SfxSynth();
let displayedNum = 0, bombs = 1, lastMilestone = 0, quotaCleared = false, calloutTimer = 0;
let previewLastTask = 0, previewLastInput = performance.now();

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
const fmtShort = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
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

function setViewMode(vm: ViewMode): void {
  state.config.view_mode = vm;
  if (vm === "orb") $("drawer").classList.add("hidden");
  if (!isTauri && vm !== "orb") { $("stage").style.left = ""; $("stage").style.top = ""; }
  applyConfig();
  void patchBackend({ view_mode: vm, ...(vm === "orb" ? { drawer_open: false } : {}) });
}

function applyConfig(): void {
  const c = state.config, vm: ViewMode = c.view_mode || "dome";
  document.body.dataset.view = vm;
  document.body.classList.toggle("countdown", c.countdown_mode && c.target_tokens > 0);
  $("orb-ui").classList.toggle("hidden", vm !== "orb");
  engine.viewMode = vm;
  if (vm === "cockpit") engine.cockpitOpen = true;
  else if (vm === "dome" && !isTauri) engine.cockpitOpen = false;
  sfx.enabled = c.sfx_enabled;
  window.setTimeout(() => engine.syncSize(false), 30);
  $<HTMLInputElement>("chk-sfx").checked = c.sfx_enabled;
  $<HTMLInputElement>("chk-pilot").checked = c.manual_pilot_toggle;
  if ($("desk-hint")) $("desk-hint").textContent = `形态：${VIEW_NAMES[vm] || vm}`;
  const mark = (id: string, v: string) => $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.v === v));
  mark("seg-view", vm); mark("seg-idle", String(c.cockpit_idle_secs || 30)); mark("seg-target", String(c.countdown_mode ? c.target_tokens : 0));
  renderStatic();
}

function onPulse(p: TokenPulse): void {
  previewLastTask = performance.now();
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

function runDemo(): void {
  toggleDrawer(false);
  if (state.config.view_mode === "orb") setViewMode("dome");
  engine.startDemo();
  const cast: AgentId[] = ["claude", "agy", "codex", "cursor"]; let t = 0;
  const iv = window.setInterval(() => {
    onPulse({ agent: cast[t % 4], kind: "usage", input_delta: 420, output_delta: 680, cache_delta: 1400, byte_energy: 40, today_total: state.today_total + 2500 });
    if (++t >= 16) window.clearInterval(iv);
  }, 300);
}

function wireUI(): void {
  $("btn-drawer").onclick = () => toggleDrawer($("drawer").classList.contains("hidden"));
  $("btn-close").onclick = () => toggleDrawer(false);
  $("btn-to-orb").onclick = () => setViewMode("orb");
  $("btn-orb-expand").onmousedown = (e) => e.stopPropagation();
  $("btn-orb-expand").onclick = () => setViewMode("dome");
  $("btn-orb-bomb").onmousedown = (e) => e.stopPropagation();
  $("btn-orb-bomb").onclick = () => $("btn-bomb").click();
  $("orb-hit").ondblclick = () => setViewMode("dome");
  $("orb-hit").onmousedown = (e) => {
    if (e.button !== 0) return;
    if (isTauri) { void invoke("drag_orb"); return; }
    // Browser preview drag fallback
    const st = $("stage"), r = st.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = (ev: MouseEvent) => { st.style.left = `${ev.clientX - ox}px`; st.style.top = `${ev.clientY - oy}px`; };
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  };

  $("btn-count").onclick = () => {
    state.config.net_mode = !state.config.net_mode;
    showCallout(state.config.net_mode ? "NET MODE (OUT+IN)" : "TOTAL MODE (ALL)");
    void patchBackend({ net_mode: state.config.net_mode });
  };
  $("btn-bomb").onclick = () => { if (bombs > 0 && engine.triggerBomb()) { bombs--; renderStatic(); } };
  $("seg-view").onclick = (e) => { const v = (e.target as HTMLElement).dataset.v as ViewMode | undefined; if (v) setViewMode(v); };
  $("seg-idle").onclick = (e) => {
    const v = Number((e.target as HTMLElement).dataset.v);
    if (!Number.isNaN(v) && v > 0) { state.config.cockpit_idle_secs = v; applyConfig(); void patchBackend({ cockpit_idle_secs: v }); }
  };
  const setTarget = (v: number) => {
    state.config.target_tokens = v; state.config.countdown_mode = v > 0; quotaCleared = activeCount() >= v && v > 0;
    applyConfig(); void patchBackend({ target_tokens: v, countdown_mode: v > 0 });
  };
  $("seg-target").onclick = (e) => { const v = Number((e.target as HTMLElement).dataset.v); if (!Number.isNaN(v)) setTarget(v); };
  $("btn-set-target").onclick = () => setTarget(Math.max(0, Math.floor(Number($<HTMLInputElement>("inp-target").value) || 0)));
  $<HTMLInputElement>("chk-blur").onchange = (e) => { document.body.classList.toggle("bg-blur", (e.target as HTMLInputElement).checked); };
  $<HTMLInputElement>("chk-sfx").onchange = (e) => { state.config.sfx_enabled = (e.target as HTMLInputElement).checked; sfx.enabled = state.config.sfx_enabled; void patchBackend({ sfx_enabled: state.config.sfx_enabled }); };
  $<HTMLInputElement>("chk-pilot").onchange = (e) => { state.config.manual_pilot_toggle = (e.target as HTMLInputElement).checked; void patchBackend({ manual_pilot_toggle: state.config.manual_pilot_toggle }); };
  $("btn-demo").onclick = runDemo;
  $("btn-copy").onclick = () => { void navigator.clipboard?.writeText(receiptText()); showCallout("SORTIE RECEIPT COPIED!"); };
  $("btn-reset").onclick = () => {
    state.today_total = state.today_net = state.today_cache = state.bosses_killed = lastMilestone = 0;
    state.per_agent = {}; quotaCleared = false; void patchBackend({ reset_today: true }); renderStatic();
  };
  window.addEventListener("keydown", (e) => { previewLastInput = performance.now(); if (e.key === "b" || e.key === "B") $("btn-bomb").click(); });
  if (!isTauri) {
    document.body.classList.add("preview");
    $("sim-bar").onclick = (e) => {
      const act = (e.target as HTMLElement).dataset.sim;
      if (!act) return;
      if (act === "demo") runDemo();
      else if (act === "mode_dome") setViewMode("dome");
      else if (act === "mode_cockpit") setViewMode("cockpit");
      else if (act === "mode_orb") setViewMode("orb");
      else if (act === "toggle_light") document.body.classList.toggle("light-desk");
      else { if (state.config.view_mode === "orb") setViewMode("dome"); engine.triggerSpecialEvent(act as SpecialEvent, act === "mcp" ? "wb" : act === "skill" ? "agy" : "gemini"); }
    };
    window.addEventListener("mousemove", (e) => {
      previewLastInput = performance.now();
      const rect = $("stage").getBoundingClientRect();
      engine.manualPilot = (e.altKey || state.config.manual_pilot_toggle)
        ? [Math.min(0.94, Math.max(0.06, (e.clientX - rect.left) / Math.max(1, rect.width))), Math.min(0.92, Math.max(0.08, (e.clientY - rect.top) / Math.max(1, rect.height)))] : null;
    });
    window.addEventListener("keyup", (e) => { if (e.key === "Alt" && !state.config.manual_pilot_toggle) engine.manualPilot = null; });
  }
}

window.setInterval(() => {
  const cur = activeCount(), c = state.config;
  if (!isTauri && c.view_mode === "dome") {
    const now = performance.now();
    engine.cockpitOpen = (now - previewLastTask < 75_000) && (now - previewLastInput >= (c.cockpit_idle_secs || 30) * 1000);
  }
  let target = cur;
  if (c.countdown_mode && c.target_tokens > 0) {
    const rem = c.target_tokens - cur;
    $("tok-icon").textContent = rem >= 0 ? "🎯" : "🔥"; $("tok-unit").textContent = rem >= 0 ? "LEFT" : "OVER";
    target = Math.abs(rem); $("progress-fill").style.width = `${Math.min(100, (cur / c.target_tokens) * 100).toFixed(1)}%`;
  } else { $("tok-icon").textContent = c.net_mode ? "🔥" : "⚡"; $("tok-unit").textContent = c.net_mode ? "NET" : "TOK"; }
  displayedNum += (target - displayedNum) * 0.34;
  if (Math.abs(target - displayedNum) < 2) displayedNum = target;
  $("tok-num").textContent = fmt(displayedNum);
  const tpsStr = engine.tps >= 1000 ? `${(engine.tps / 1000).toFixed(1)}k/s` : `${engine.tps}/s`;
  $("tps-pill").textContent = tpsStr;
  $("orb-tok").textContent = `⚡ ${fmtShort(displayedNum)}`;
  $("orb-tps").textContent = tpsStr;
  document.body.dataset.gear = String(engine.gear);
  const sk = $("tag-skill"), mc = $("tag-mcp"), od = $("tag-od");
  sk.classList.toggle("hidden", engine.maxSkillT <= 0.05);
  if (engine.maxSkillT > 0.05) sk.textContent = `⚡ SKILL ${engine.maxSkillT.toFixed(1)}s`;
  mc.classList.toggle("hidden", engine.maxMcpT <= 0.05);
  if (engine.maxMcpT > 0.05) mc.textContent = `🔌 MCP ${engine.maxMcpT.toFixed(1)}s`;
  od.classList.toggle("hidden", engine.gear < 3);
}, 100);

async function boot(): Promise<void> {
  wireUI(); engine.start();
  if (!isTauri) {
    applyConfig();
    fetch("http://127.0.0.1:19421/state").then((r) => r.json()).then((d: Partial<PersistedState>) => {
      Object.assign(state, d); if (!state.config.view_mode) state.config.view_mode = "dome";
      if (!state.config.cockpit_idle_secs) state.config.cockpit_idle_secs = 30;
      lastMilestone = Math.floor(activeCount() / 250_000); applyConfig();
      const b = $("live-badge"); if (b) { b.textContent = "🟢 本机真实 Token 实时连接中"; b.classList.add("ok"); }
    }).catch(() => {});
    const es = new EventSource("http://127.0.0.1:19421/events");
    es.onmessage = (e) => { try { onPulse(JSON.parse(e.data) as TokenPulse); } catch { /* ignore */ } };
    return;
  }
  try {
    Object.assign(state, await invoke<PersistedState>("get_initial_state"));
    if (!state.config.view_mode) state.config.view_mode = "dome";
    if (!state.config.cockpit_idle_secs) state.config.cockpit_idle_secs = 30;
    lastMilestone = Math.floor(activeCount() / 250_000); applyConfig();
    await patchBackend({ local_date: new Date().toLocaleDateString("sv-SE") });
  } catch { /* ignore */ }
  await listen<TokenPulse>("token_pulse", (e) => onPulse(e.payload));
  await listen<SysStateEvent>("sys_state", (e) => {
    const s = e.payload;
    if (s.view_mode_sync) { state.config.view_mode = s.view_mode_sync; applyConfig(); return; }
    if (typeof s.cockpit_open === "boolean") engine.cockpitOpen = s.cockpit_open;
    if (typeof s.ghost_fade === "boolean") document.body.classList.toggle("ghost", s.ghost_fade);
    if (typeof s.interactive === "boolean") document.body.classList.toggle("interactive", s.interactive);
    engine.manualPilot = s.manual_pilot ?? null;
  });
}

void boot();
