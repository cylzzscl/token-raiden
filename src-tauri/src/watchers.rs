use crate::{utc_day_key, AppState};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, VecDeque};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
pub struct TokenPulseEvent {
    pub agent: String,
    pub kind: String,
    pub input_delta: u64,
    pub output_delta: u64,
    pub cache_delta: u64,
    pub byte_energy: u32,
    pub today_total: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event: Option<String>,
}

struct Tracker {
    offsets: HashMap<PathBuf, u64>,
    steps: HashMap<String, (u64, u64, u64)>,
    order: VecDeque<String>,
    highs: HashMap<PathBuf, (u64, u64, u64)>,
    last_save: Instant,
}

impl Tracker {
    fn new() -> Self {
        Self { offsets: HashMap::new(), steps: HashMap::new(), order: VecDeque::with_capacity(260), highs: HashMap::new(), last_save: Instant::now() }
    }
    fn diff_step(&mut self, key: String, cur: (u64, u64, u64)) -> (u64, u64, u64) {
        let p = self.steps.get(&key).copied().unwrap_or((0, 0, 0));
        let d = (cur.0.saturating_sub(p.0), cur.1.saturating_sub(p.1), cur.2.saturating_sub(p.2));
        if !self.steps.contains_key(&key) {
            self.order.push_back(key.clone());
            if self.order.len() > 256 { if let Some(old) = self.order.pop_front() { self.steps.remove(&old); } }
        }
        self.steps.insert(key, (p.0.max(cur.0), p.1.max(cur.1), p.2.max(cur.2)));
        d
    }
    fn diff_high(&mut self, path: &Path, cur: (u64, u64, u64)) -> (u64, u64, u64) {
        let p = self.highs.get(path).copied().unwrap_or((0, 0, 0));
        self.highs.insert(path.to_path_buf(), (p.0.max(cur.0), p.1.max(cur.1), p.2.max(cur.2)));
        (cur.0.saturating_sub(p.0), cur.1.saturating_sub(p.1), cur.2.saturating_sub(p.2))
    }
}

fn agent_roots() -> Vec<(&'static str, PathBuf)> {
    let mut out = Vec::new();
    if let Some(h) = dirs::home_dir() {
        out.extend([
            ("claude", h.join(".claude/projects")), ("agy", h.join(".gemini/antigravity/brain")),
            ("codex", h.join(".codex/sessions")), ("wb", h.join(".workbuddy/projects")),
            ("gemini", h.join(".gemini/tmp")), ("cursor", h.join(".cursor/projects")),
        ]);
    }
    if let Some(c) = dirs::config_dir() {
        out.push(("cursor", c.join("Cursor/User/globalStorage")));
        out.push(("cline", c.join("Code/User/globalStorage/saoudrizwan.claude-dev/tasks")));
    }
    out.into_iter().filter(|(_, p)| p.exists()).collect()
}

fn anchor_recent(dir: &Path, offsets: &mut HashMap<PathBuf, u64>, cutoff: SystemTime, depth: u8) {
    if depth == 0 { return; }
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let Ok(m) = e.metadata() else { continue };
        if m.is_dir() { anchor_recent(&e.path(), offsets, cutoff, depth - 1); }
        else if m.modified().map(|t| t >= cutoff).unwrap_or(false) { offsets.insert(e.path(), m.len()); }
    }
}

fn u64_at(v: &Value, keys: &[&str]) -> u64 {
    keys.iter().find_map(|k| v.get(*k).and_then(|x| x.as_u64())).unwrap_or(0)
}

fn walk_json_tokens(v: &Value, t: &mut (u64, u64, u64)) {
    match v {
        Value::Object(m) => {
            if let Some(tok) = m.get("tokens") {
                t.0 += u64_at(tok, &["input"]); t.1 += u64_at(tok, &["output"]) + u64_at(tok, &["thoughts"]); t.2 += u64_at(tok, &["cached"]);
            }
            t.0 += u64_at(v, &["tokensIn"]); t.1 += u64_at(v, &["tokensOut"]); t.2 += u64_at(v, &["cacheReads"]);
            for child in m.values() { walk_json_tokens(child, t); }
        }
        Value::Array(a) => for child in a { walk_json_tokens(child, t); },
        _ => {}
    }
}

fn extract_usage(agent: &str, v: &Value, path: &Path, tr: &mut Tracker) -> (u64, u64, u64) {
    match agent {
        "claude" | "wb" => {
            let msg = v.get("message").unwrap_or(v);
            if let Some(u) = msg.get("usage").or_else(|| v.get("usage")) {
                let id = msg.get("id").or_else(|| v.get("uuid")).and_then(|x| x.as_str()).unwrap_or("anon");
                return tr.diff_step(format!("{agent}:{id}"), (u64_at(u, &["input_tokens", "input"]), u64_at(u, &["output_tokens", "output"]), u64_at(u, &["cache_read_input_tokens", "cache_read_tokens", "cached"])));
            }
            if let Some(ct) = v.get("contextTokens").and_then(|x| x.as_u64()) { return tr.diff_high(path, (ct, 0, 0)); }
            (0, 0, 0)
        }
        "agy" => {
            let u = v.get("usage").or_else(|| v.pointer("/planner_response/usage")).unwrap_or(v);
            let cur = (u64_at(u, &["input_tokens"]), u64_at(u, &["output_tokens"]), u64_at(u, &["cache_read_tokens", "cache_read_input_tokens"]));
            if cur.0 + cur.1 + cur.2 == 0 { return (0, 0, 0); }
            let step = v.get("step_index").and_then(|x| x.as_u64()).unwrap_or(0);
            tr.diff_step(format!("agy:{}:{step}", path.to_string_lossy()), cur)
        }
        "codex" => {
            let Some(u) = v.pointer("/payload/info/total_token_usage").or_else(|| v.get("total_token_usage")) else { return (0, 0, 0) };
            tr.diff_high(path, (u64_at(u, &["input_tokens"]), u64_at(u, &["output_tokens"]), u64_at(u, &["cached_input_tokens", "cache_read_input_tokens"])))
        }
        "gemini" | "cline" => {
            let mut t = (0, 0, 0);
            walk_json_tokens(v, &mut t);
            if t.0 + t.1 + t.2 > 0 { tr.diff_high(path, t) } else { (0, 0, 0) }
        }
        _ => (0, 0, 0),
    }
}

fn detect_special_event(buf: &str, is_new_file: bool) -> Option<String> {
    if is_new_file { return Some("new_session".into()); }
    if buf.contains("mcp__") || buf.contains("use_mcp_tool") || buf.contains("\"server_name\"") { return Some("mcp".into()); }
    if buf.contains("SKILL.md") || buf.contains("invoke_subagent") || buf.contains("\"Skill\"") { return Some("skill".into()); }
    None
}

fn emit_pulse(app: &AppHandle, state: &AppState, tr: Option<&mut Tracker>, agent: &str, d: (u64, u64, u64), byte_energy: u32, event: Option<String>) {
    let is_usage = d.0 + d.1 + d.2 > 0;
    let total = {
        let mut s = state.lock().unwrap();
        s.maybe_rollover(&utc_day_key());
        s.last_agent_activity = Some(Instant::now());
        if is_usage {
            let sum = d.0 + d.1 + d.2;
            s.persisted.today_total += sum; s.persisted.today_net += d.0 + d.1; s.persisted.today_cache += d.2;
            *s.persisted.per_agent.entry(agent.into()).or_insert(0) += sum;
            let save_now = match tr { Some(t) if t.last_save.elapsed() >= Duration::from_secs(3) => { t.last_save = Instant::now(); true } Some(_) => false, None => true };
            if save_now { s.save(); }
        }
        s.persisted.today_total
    };
    let _ = app.emit("token_pulse", &TokenPulseEvent {
        agent: agent.into(), kind: if is_usage { "usage".into() } else { "preheat".into() },
        input_delta: d.0, output_delta: d.1, cache_delta: d.2,
        byte_energy: if is_usage { 0 } else { byte_energy }, today_total: total, event,
    });
}

fn matches_file(agent: &str, path: &Path) -> bool {
    let n = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
    match agent {
        "claude" | "wb" => n.ends_with(".jsonl"),
        "agy" => n == "transcript.jsonl",
        "codex" => n.starts_with("rollout-") && n.ends_with(".jsonl"),
        "gemini" => n.starts_with("session-") && n.ends_with(".json"),
        "cline" => n == "ui_messages.json",
        "cursor" => n == "state.vscdb-wal" || n.ends_with(".jsonl") || n.ends_with(".txt"),
        _ => true,
    }
}

fn process_file(app: &AppHandle, state: &AppState, tr: &mut Tracker, agent: &str, path: &Path) {
    if !matches_file(agent, path) { return; }
    let Ok(meta) = fs::metadata(path) else { return };
    if !meta.is_file() { return; }
    let len = meta.len();
    let is_new_file = !tr.offsets.contains_key(path) && len < 65_536;
    let prev = tr.offsets.get(path).copied().unwrap_or(0);
    if agent == "gemini" || agent == "cline" {
        if len == prev || len > 4 * 1024 * 1024 { return; }
        tr.offsets.insert(path.to_path_buf(), len);
        if let Some(txt) = fs::read_to_string(path).ok() {
            let ev = detect_special_event(&txt, is_new_file);
            if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                let d = extract_usage(agent, &v, path, tr);
                if d.0 + d.1 + d.2 > 0 { emit_pulse(app, state, Some(tr), agent, d, 0, ev); return; }
            }
            emit_pulse(app, state, Some(tr), agent, (0, 0, 0), ((len.abs_diff(prev) / 120) as u32).clamp(8, 60), ev);
        }
        return;
    }
    let start = if len < prev { 0 } else { prev };
    if len == start { return; }
    let delta = len - start;
    let Ok(mut f) = File::open(path) else { return };
    if f.seek(SeekFrom::Start(if delta > 512 * 1024 { len - 512 * 1024 } else { start })).is_err() { return; }
    let mut buf = String::new();
    let _ = f.read_to_string(&mut buf);
    tr.offsets.insert(path.to_path_buf(), len);

    let ev = detect_special_event(&buf, is_new_file);
    let mut acc = (0u64, 0u64, 0u64);
    for line in buf.lines().map(str::trim).filter(|s| s.starts_with('{')) {
        if let Ok(v) = serde_json::from_str::<Value>(line) {
            let d = extract_usage(agent, &v, path, tr);
            acc.0 += d.0; acc.1 += d.1; acc.2 += d.2;
        }
    }
    if acc.0 + acc.1 + acc.2 > 0 { emit_pulse(app, state, Some(tr), agent, acc, 0, ev); }
    else if delta > 0 { emit_pulse(app, state, Some(tr), agent, (0, 0, 0), ((delta / 120) as u32).clamp(8, 60), ev); }
}

fn start_http_pulse(app: AppHandle, state: AppState) {
    thread::spawn(move || {
        let Ok(listener) = TcpListener::bind("127.0.0.1:19420") else { return };
        for mut stream in listener.incoming().flatten() {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
            let mut buf = [0u8; 8192];
            if let Ok(n) = stream.read(&mut buf) {
                let req = String::from_utf8_lossy(&buf[..n]);
                if let Some(body) = req.split("\r\n\r\n").nth(1) {
                    if let Ok(v) = serde_json::from_str::<Value>(body.trim_matches('\0').trim()) {
                        let agent = v.get("agent").and_then(|x| x.as_str()).unwrap_or("custom");
                        let ev = v.get("event").and_then(|x| x.as_str()).map(|s| s.to_string());
                        let d = (u64_at(&v, &["input", "input_tokens", "input_delta"]), u64_at(&v, &["output", "output_tokens", "output_delta"]), u64_at(&v, &["cache", "cache_read_tokens", "cache_read_input_tokens", "cache_delta"]));
                        emit_pulse(&app, &state, None, agent, d, u64_at(&v, &["byte_energy"]).clamp(8, 60) as u32, ev);
                    }
                }
            }
            let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
        }
    });
}

pub fn start(app: AppHandle, state: AppState) {
    start_http_pulse(app.clone(), state.clone());
    thread::spawn(move || {
        let roots = agent_roots();
        let mut tr = Tracker::new();
        let cutoff = SystemTime::now().checked_sub(Duration::from_secs(86_400)).unwrap_or(SystemTime::UNIX_EPOCH);
        for (_, r) in &roots { anchor_recent(r, &mut tr.offsets, cutoff, 5); }
        let (tx, rx) = mpsc::channel();
        let Ok(mut w) = RecommendedWatcher::new(tx, notify::Config::default()) else { return };
        for (_, r) in &roots { let _ = w.watch(r, RecursiveMode::Recursive); }
        while let Ok(Ok(ev)) = rx.recv() {
            if !matches!(ev.kind, EventKind::Modify(_) | EventKind::Create(_)) { continue; }
            for p in ev.paths {
                if let Some((a, _)) = roots.iter().find(|(_, r)| p.starts_with(r)) { process_file(&app, &state, &mut tr, a, &p); }
            }
        }
    });
}
