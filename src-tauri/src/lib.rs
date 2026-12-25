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
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent};

fn default_view_mode() -> String { "dome".into() }
fn default_idle_secs() -> u64 { 30 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    #[serde(default = "default_view_mode")]
    pub view_mode: String, // "dome" (default semi-arc + 30s auto cockpit) | "cockpit" (locked half-screen) | "orb" (draggable fighter orb)
    #[serde(default = "default_idle_secs")]
    pub cockpit_idle_secs: u64,
    pub orb_pos: Option<[i32; 2]>,
    pub target_tokens: u64,
    pub countdown_mode: bool,
    pub net_mode: bool,
    pub sfx_enabled: bool,
    pub daily_reset: bool,
    pub manual_pilot_toggle: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            view_mode: default_view_mode(), cockpit_idle_secs: default_idle_secs(), orb_pos: None,
            target_tokens: 0, countdown_mode: false, net_mode: false,
            sfx_enabled: false, daily_reset: true, manual_pilot_toggle: false,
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
    pub cockpit_open: bool,
    pub last_agent_activity: Option<Instant>,
    pub resizing_until: Instant,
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

pub fn apply_window_mode(win: &WebviewWindow, view_mode: &str, orb_pos: Option<[i32; 2]>) {
    let mon = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten());
    if let Some(m) = mon {
        let (wa, s) = (m.work_area(), m.scale_factor());
        if view_mode == "orb" {
            let (ww, wh) = ((152.0 * s).round() as i32, (168.0 * s).round() as i32);
            let _ = win.set_ignore_cursor_events(false);
            let _ = win.set_size(PhysicalSize::new(ww as u32, wh as u32));
            let def_x = wa.position.x + wa.size.width as i32 - ww - (42.0 * s).round() as i32;
            let def_y = wa.position.y + (84.0 * s).round() as i32;
            let (raw_x, raw_y) = orb_pos.map(|p| (p[0], p[1])).unwrap_or((def_x, def_y));
            let x = raw_x.clamp(wa.position.x, (wa.position.x + wa.size.width as i32 - ww).max(wa.position.x));
            let y = raw_y.clamp(wa.position.y, (wa.position.y + wa.size.height as i32 - wh).max(wa.position.y));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        } else {
            // Panoramic top-center canvas: holds both Semi-Arc Dome (~49%W x 33.6%H) and 30s Half-Screen Cockpit (~75%W x 55%H)
            let ww = ((wa.size.width as f64 * 0.76).round() as i32).max((780.0 * s).round() as i32).min(wa.size.width as i32);
            let wh = ((wa.size.height as f64 * 0.56).round() as i32).max((480.0 * s).round() as i32).min(wa.size.height as i32);
            let _ = win.set_size(PhysicalSize::new(ww as u32, wh as u32));
            let x = wa.position.x + (wa.size.width as i32 - ww) / 2;
            let y = wa.position.y;
            let _ = win.set_position(PhysicalPosition::new(x, y));
            let _ = win.set_ignore_cursor_events(true);
        }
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
fn drag_orb(win: WebviewWindow) {
    let _ = win.start_dragging();
}

#[tauri::command]
fn update_config(app: AppHandle, state: State<AppState>, patch: serde_json::Value) -> PersistedState {
    let mut mode_changed: Option<(String, Option<[i32; 2]>)> = None;
    let out = {
        let mut s = state.lock().unwrap();
        if let Some(v) = patch.get("local_date").and_then(|v| v.as_str()) { s.maybe_rollover(v); }
        if let Some(v) = patch.get("drawer_open").and_then(|v| v.as_bool()) { s.drawer_open = v; }
        if let Ok(mut cur) = serde_json::to_value(&s.persisted.config) {
            if let (Some(dst), Some(src)) = (cur.as_object_mut(), patch.as_object()) {
                for (k, v) in src { if dst.contains_key(k) { dst.insert(k.clone(), v.clone()); } }
            }
            if let Ok(cfg) = serde_json::from_value::<AppConfig>(cur) {
                if cfg.view_mode != s.persisted.config.view_mode {
                    s.resizing_until = Instant::now() + std::time::Duration::from_millis(450);
                    if cfg.view_mode == "orb" { s.drawer_open = false; }
                    mode_changed = Some((cfg.view_mode.clone(), cfg.orb_pos));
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
    if let Some((vm, orb_p)) = mode_changed {
        if let Some(win) = app.get_webview_window("main") { apply_window_mode(&win, &vm, orb_p); }
    }
    out
}

fn setup_tray(app: &AppHandle, shared: AppState) -> tauri::Result<()> {
    let m1 = MenuItem::with_id(app, "mode_dome", "形态：天顶半弧常驻 (30s进半屏舱)", true, None::<&str>)?;
    let m2 = MenuItem::with_id(app, "mode_cockpit", "形态：锁定半屏飞船驾驶舱", true, None::<&str>)?;
    let m3 = MenuItem::with_id(app, "mode_orb", "形态：小飞机悬浮球 (可随意拖动)", true, None::<&str>)?;
    let m4 = MenuItem::with_id(app, "toggle_vis", "显示 / 隐藏挂件", true, None::<&str>)?;
    let m5 = MenuItem::with_id(app, "quit", "退出 Token Raiden", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&m1, &m2, &m3, &sep1, &m4, &sep2, &m5])?;
    TrayIconBuilder::new().icon(make_tray_icon()).tooltip("Token Raiden · 算力雷电").menu(&menu)
        .on_menu_event(move |app, ev| match ev.id.as_ref() {
            "quit" => app.exit(0),
            "toggle_vis" => if let Some(w) = app.get_webview_window("main") {
                let mut s = shared.lock().unwrap(); s.visible = !s.visible;
                let _ = if s.visible { w.show() } else { w.hide() };
            },
            id if id.starts_with("mode_") => {
                let vm = match id { "mode_cockpit" => "cockpit", "mode_orb" => "orb", _ => "dome" };
                let orb_p = {
                    let mut s = shared.lock().unwrap();
                    s.resizing_until = Instant::now() + std::time::Duration::from_millis(450);
                    s.persisted.config.view_mode = vm.into();
                    if vm == "orb" { s.drawer_open = false; }
                    s.save();
                    s.persisted.config.orb_pos
                };
                if let Some(w) = app.get_webview_window("main") {
                    apply_window_mode(&w, vm, orb_p);
                    let _ = w.emit("sys_state", serde_json::json!({ "view_mode_sync": vm }));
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
            let (vm, orb_p) = (persisted.config.view_mode.clone(), persisted.config.orb_pos);
            let shared: AppState = Arc::new(Mutex::new(SharedState {
                persisted, state_path, drawer_open: false, cockpit_open: vm == "cockpit",
                last_agent_activity: None, resizing_until: Instant::now() + std::time::Duration::from_millis(450), visible: true,
            }));
            app.manage(shared.clone());
            if let Some(win) = app.get_webview_window("main") {
                configure_native_window(&win);
                apply_window_mode(&win, &vm, orb_p);
                let move_state = shared.clone();
                win.on_window_event(move |ev| {
                    if let WindowEvent::Moved(pos) = ev {
                        let mut s = move_state.lock().unwrap();
                        if s.persisted.config.view_mode == "orb" && Instant::now() > s.resizing_until {
                            s.persisted.config.orb_pos = Some([pos.x, pos.y]);
                            s.save();
                        }
                    }
                });
            }
            let _ = setup_tray(app.handle(), shared.clone());
            os_probe::start(app.handle().clone(), shared.clone());
            watchers::start(app.handle().clone(), shared.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_initial_state, update_config, drag_orb])
        .run(tauri::generate_context!())
        .expect("error running Token Raiden");
}
