#![cfg_attr(target_os = "macos", allow(unexpected_cfgs))]

mod os_probe;
mod watchers;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow};

fn default_scale() -> String { "quarter".into() }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub dock: String,
    #[serde(default = "default_scale")]
    pub window_scale: String,
    pub target_tokens: u64,
    pub countdown_mode: bool,
    pub net_mode: bool,
    pub idle_threshold_secs: u64,
    pub sfx_enabled: bool,
    pub daily_reset: bool,
    pub stealth_locked: bool,
    pub force_theater: bool,
    pub manual_pilot_toggle: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            dock: "cockpit".into(), window_scale: default_scale(), target_tokens: 0, countdown_mode: false, net_mode: false,
            idle_threshold_secs: 25, sfx_enabled: false, daily_reset: true,
            stealth_locked: false, force_theater: true, manual_pilot_toggle: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PersistedState {
    pub date: String,
    pub today_total: u64,
    pub today_net: u64,
    pub today_cache: u64,
    pub bosses_killed: u32,
    pub per_agent: HashMap<String, u64>,
    pub config: AppConfig,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            date: utc_day_key(), today_total: 0, today_net: 0, today_cache: 0,
            bosses_killed: 0, per_agent: HashMap::new(), config: AppConfig::default(),
        }
    }
}

pub struct SharedState {
    pub persisted: PersistedState,
    pub state_path: PathBuf,
    pub drawer_open: bool,
    pub theater_open: bool,
    pub last_agent_activity: Instant,
    pub visible: bool,
}
pub type AppState = Arc<Mutex<SharedState>>;

pub fn utc_day_key() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let z = (secs / 86_400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:04}-{:02}-{:02}", yoe as i64 + era * 400 + i64::from(m <= 2), m, d)
}

impl SharedState {
    pub fn save(&self) {
        if let Some(p) = self.state_path.parent() { let _ = fs::create_dir_all(p); }
        if let Ok(j) = serde_json::to_string_pretty(&self.persisted) { let _ = fs::write(&self.state_path, j); }
    }
    pub fn maybe_rollover(&mut self, day: &str) {
        if self.persisted.config.daily_reset && self.persisted.date != day {
            self.persisted.date = day.into();
            self.persisted.today_total = 0; self.persisted.today_net = 0; self.persisted.today_cache = 0;
            self.persisted.bosses_killed = 0; self.persisted.per_agent.clear();
            self.save();
        }
    }
}

pub fn apply_dock_position(win: &WebviewWindow, dock: &str, scale_mode: &str) {
    let mon = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten());
    if let Some(m) = mon {
        let (wa, s) = (m.work_area(), m.scale_factor());
        let (rw, rh) = match scale_mode {
            "large" => (0.68, 0.68),
            "compact" => (0.36, 0.44),
            _ => (0.54, 0.56), // ~30.2% of monitor work area (> 1/4 screen by default)
        };
        let ww = ((wa.size.width as f64 * rw).round() as i32).max((680.0 * s).round() as i32).min(wa.size.width as i32);
        let wh = ((wa.size.height as f64 * rh).round() as i32).max((480.0 * s).round() as i32).min(wa.size.height as i32);
        let pad = (12.0 * s).round() as i32;
        let _ = win.set_size(PhysicalSize::new(ww as u32, wh as u32));
        let (x, y) = match dock {
            "top_right" => (wa.position.x + wa.size.width as i32 - ww - pad, wa.position.y + pad),
            "bottom_right" => (wa.position.x + wa.size.width as i32 - ww - pad, wa.position.y + wa.size.height as i32 - wh - pad),
            _ => (wa.position.x + (wa.size.width as i32 - ww) / 2, wa.position.y),
        };
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn configure_native_window(win: &WebviewWindow) {
    let _ = win.set_ignore_cursor_events(true);
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowLongW, SetWindowLongW, GWL_EXSTYLE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW};
        unsafe {
            let h = hwnd.0 as windows_sys::Win32::Foundation::HWND;
            SetWindowLongW(h, GWL_EXSTYLE, GetWindowLongW(h, GWL_EXSTYLE) | (WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW) as i32);
        }
    }
    #[cfg(target_os = "macos")]
    if let Ok(ns_win) = win.ns_window() {
        use objc::{msg_send, sel, sel_impl};
        unsafe {
            let w = ns_win as *mut objc::runtime::Object;
            let _: () = msg_send![w, setLevel: 25isize];
            let _: () = msg_send![w, setCollectionBehavior: (1usize << 0) | (1 << 4) | (1 << 6) | (1 << 8)];
        }
    }
}

fn make_tray_icon() -> Image<'static> {
    let mut rgba = vec![0u8; 16 * 16 * 4];
    let rows = [
        ".......CC.......", ".......CC.......", "......CCCC......", "......CWWC......",
        ".....CCWWCC.....", "....CCCWWCCC....", "...CCCWWWWCCC...", "..CCCCRRRRCCCC..",
        ".CCCCCRRRRCCCCC.", "CC..CCRRRRCC..CC", "C...CC....CC...C", "....CC....CC....",
        "...CC..OO..CC...", "...C...OO...C...", ".......YY.......", "................",
    ];
    for (y, row) in rows.iter().enumerate() {
        for (x, ch) in row.bytes().enumerate() {
            let c = match ch { b'C' => [155, 107, 255, 255], b'W' => [240, 248, 255, 255], b'R' => [224, 90, 71, 255], b'O' => [245, 158, 11, 255], b'Y' => [254, 240, 138, 255], _ => [0, 0, 0, 0] };
            rgba[(y * 16 + x) * 4..(y * 16 + x) * 4 + 4].copy_from_slice(&c);
        }
    }
    Image::new_owned(rgba, 16, 16)
}

#[tauri::command]
fn get_initial_state(state: State<AppState>) -> PersistedState {
    let mut s = state.lock().unwrap();
    let day = utc_day_key();
    s.maybe_rollover(&day);
    s.persisted.clone()
}

#[tauri::command]
fn update_config(app: AppHandle, state: State<AppState>, patch: serde_json::Value) -> PersistedState {
    let mut layout_changed: Option<(String, String)> = None;
    let out = {
        let mut s = state.lock().unwrap();
        if let Some(v) = patch.get("local_date").and_then(|v| v.as_str()) { s.maybe_rollover(v); }
        if let Some(v) = patch.get("drawer_open").and_then(|v| v.as_bool()) { s.drawer_open = v; }
        if let Ok(mut cur) = serde_json::to_value(&s.persisted.config) {
            if let (Some(dst), Some(src)) = (cur.as_object_mut(), patch.as_object()) {
                for (k, v) in src { if dst.contains_key(k) { dst.insert(k.clone(), v.clone()); } }
            }
            if let Ok(cfg) = serde_json::from_value::<AppConfig>(cur) {
                if cfg.dock != s.persisted.config.dock || cfg.window_scale != s.persisted.config.window_scale {
                    layout_changed = Some((cfg.dock.clone(), cfg.window_scale.clone()));
                }
                s.persisted.config = cfg;
            }
        }
        if patch.get("inc_boss").and_then(|v| v.as_bool()).unwrap_or(false) { s.persisted.bosses_killed += 1; }
        if patch.get("reset_today").and_then(|v| v.as_bool()).unwrap_or(false) {
            s.persisted.today_total = 0; s.persisted.today_net = 0; s.persisted.today_cache = 0;
            s.persisted.bosses_killed = 0; s.persisted.per_agent.clear();
        }
        s.save();
        s.persisted.clone()
    };
    if let Some((dock, sc)) = layout_changed {
        if let Some(win) = app.get_webview_window("main") { apply_dock_position(&win, &dock, &sc); }
    }
    out
}

fn setup_tray(app: &AppHandle, shared: AppState) -> tauri::Result<()> {
    let m1 = MenuItem::with_id(app, "stealth", "切换完整战区 / 极简窄条", true, None::<&str>)?;
    let m2 = MenuItem::with_id(app, "dock_cockpit", "停靠：天顶正中战区", true, None::<&str>)?;
    let m3 = MenuItem::with_id(app, "dock_tr", "停靠：右上角 1/4 战区", true, None::<&str>)?;
    let m4 = MenuItem::with_id(app, "dock_br", "停靠：右下角 1/4 战区", true, None::<&str>)?;
    let m5 = MenuItem::with_id(app, "toggle_vis", "显示 / 隐藏挂件", true, None::<&str>)?;
    let m6 = MenuItem::with_id(app, "quit", "退出 Token Raiden", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&m1, &sep1, &m2, &m3, &m4, &sep2, &m5, &m6])?;
    TrayIconBuilder::new().icon(make_tray_icon()).tooltip("Token Raiden · 算力雷电").menu(&menu)
        .on_menu_event(move |app, ev| match ev.id.as_ref() {
            "quit" => app.exit(0),
            "toggle_vis" => if let Some(w) = app.get_webview_window("main") {
                let mut s = shared.lock().unwrap(); s.visible = !s.visible;
                let _ = if s.visible { w.show() } else { w.hide() };
            },
            "stealth" => {
                let sl = { let mut s = shared.lock().unwrap(); s.persisted.config.stealth_locked = !s.persisted.config.stealth_locked; s.save(); s.persisted.config.stealth_locked };
                if let Some(w) = app.get_webview_window("main") { let _ = w.emit("sys_state", serde_json::json!({ "stealth_sync": sl })); }
            }
            id if id.starts_with("dock_") => {
                let dock = match id { "dock_tr" => "top_right", "dock_br" => "bottom_right", _ => "cockpit" };
                let sc = { let mut s = shared.lock().unwrap(); s.persisted.config.dock = dock.into(); s.save(); s.persisted.config.window_scale.clone() };
                if let Some(w) = app.get_webview_window("main") {
                    apply_dock_position(&w, dock, &sc);
                    let _ = w.emit("sys_state", serde_json::json!({ "dock_sync": dock }));
                }
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let state_path = app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from(".")).join("state.json");
            let persisted: PersistedState = fs::read_to_string(&state_path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            let (dock, sc) = (persisted.config.dock.clone(), persisted.config.window_scale.clone());
            let shared: AppState = Arc::new(Mutex::new(SharedState {
                persisted, state_path, drawer_open: false, theater_open: true, last_agent_activity: Instant::now(), visible: true,
            }));
            app.manage(shared.clone());
            if let Some(win) = app.get_webview_window("main") { configure_native_window(&win); apply_dock_position(&win, &dock, &sc); }
            let _ = setup_tray(app.handle(), shared.clone());
            os_probe::start(app.handle().clone(), shared.clone());
            watchers::start(app.handle().clone(), shared.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_initial_state, update_config])
        .run(tauri::generate_context!())
        .expect("error running Token Raiden");
}
