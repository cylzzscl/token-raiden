use crate::AppState;
use serde::Serialize;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalSize};

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SysStateEvent {
    pub theater_open: bool,
    pub ghost_fade: bool,
    pub interactive: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manual_pilot: Option<[f32; 2]>,
}

struct ProbeSample { idle_secs: u64, cursor_phys: (f64, f64), alt_down: bool, fullscreen: bool }

#[cfg(windows)]
fn sample_os(own_hwnd: isize) -> ProbeSample {
    use windows_sys::Win32::Foundation::{POINT, RECT};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetLastInputInfo, LASTINPUTINFO, VK_MENU};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow, GetSystemMetrics, GetWindowLongW, GetWindowRect, GWL_STYLE, SM_CXSCREEN, SM_CYSCREEN, WS_CAPTION};
    #[link(name = "kernel32")]
    extern "system" { fn GetTickCount() -> u32; }
    unsafe {
        let mut lii = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        let idle_secs = if GetLastInputInfo(&mut lii) != 0 { GetTickCount().wrapping_sub(lii.dwTime) as u64 / 1000 } else { 0 };
        let mut pt = POINT { x: 0, y: 0 };
        let _ = GetCursorPos(&mut pt);
        let alt_down = (GetAsyncKeyState(VK_MENU as i32) as u16 & 0x8000) != 0;
        let fg = GetForegroundWindow();
        let mut fullscreen = false;
        if !fg.is_null() && (fg as isize) != own_hwnd {
            let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            if GetWindowRect(fg, &mut r) != 0 {
                let covers = (r.right - r.left) >= GetSystemMetrics(SM_CXSCREEN) && (r.bottom - r.top) >= GetSystemMetrics(SM_CYSCREEN);
                fullscreen = covers && ((GetWindowLongW(fg, GWL_STYLE) as u32) & WS_CAPTION) == 0;
            }
        }
        ProbeSample { idle_secs, cursor_phys: (pt.x as f64, pt.y as f64), alt_down, fullscreen }
    }
}

#[cfg(target_os = "macos")]
fn sample_os(_own: isize, last_pt: &mut (f64, f64), last_move: &mut std::time::Instant, scale: f64) -> ProbeSample {
    use core_graphics::event::CGEvent;
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" { fn AXIsProcessTrusted() -> bool; }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
        fn CGEventSourceFlagsState(state_id: i32) -> u64;
    }
    let (lx, ly) = CGEventSource::new(CGEventSourceStateID::HIDSystemState)
        .and_then(CGEvent::new)
        .map(|ev| { let p = ev.location(); (p.x, p.y) })
        .unwrap_or(*last_pt);
    if (lx - last_pt.0).hypot(ly - last_pt.1) > 2.0 { *last_pt = (lx, ly); *last_move = std::time::Instant::now(); }
    let (idle_secs, alt_down) = unsafe {
        let idle = if AXIsProcessTrusted() { CGEventSourceSecondsSinceLastEventType(1, u32::MAX).max(0.0) as u64 } else { last_move.elapsed().as_secs() };
        (idle, (CGEventSourceFlagsState(1) & 0x0008_0000) != 0)
    };
    ProbeSample { idle_secs, cursor_phys: (lx * scale, ly * scale), alt_down, fullscreen: false }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn sample_os(_own: isize) -> ProbeSample { ProbeSample { idle_secs: 0, cursor_phys: (-999.0, -999.0), alt_down: false, fullscreen: false } }

fn hit(x: f64, y: f64, r: (f64, f64, f64, f64)) -> bool { x >= r.0 && x <= r.2 && y >= r.1 && y <= r.3 }

pub fn start(app: AppHandle, state: AppState) {
    thread::spawn(move || {
        let (mut hover_ms, mut last_int, mut last_emit) = (0u32, false, None::<SysStateEvent>);
        #[cfg(target_os = "macos")]
        let (mut last_pt, mut last_move) = ((0.0, 0.0), std::time::Instant::now());
        loop {
            thread::sleep(Duration::from_millis(100));
            let Some(win) = app.get_webview_window("main") else { continue };
            let (scale, pos) = (win.scale_factor().unwrap_or(1.0), win.outer_position().unwrap_or_default());
            let isz = win.inner_size().unwrap_or(PhysicalSize::new(960, 600));
            let (win_w, win_h) = ((isz.width as f64 / scale).max(320.0), (isz.height as f64 / scale).max(240.0));
            #[cfg(windows)] let own = win.hwnd().map(|h| h.0 as isize).unwrap_or(0);
            #[cfg(not(windows))] let own = 0isize;
            #[cfg(target_os = "macos")] let sp = sample_os(own, &mut last_pt, &mut last_move, scale);
            #[cfg(not(target_os = "macos"))] let sp = sample_os(own);
            let (lx, ly) = ((sp.cursor_phys.0 - pos.x as f64) / scale, (sp.cursor_phys.1 - pos.y as f64) / scale);

            let (dock, thr, locked, drawer, pilot_t) = {
                let s = state.lock().unwrap();
                let c = &s.persisted.config;
                (c.dock.clone(), c.idle_threshold_secs, c.stealth_locked, s.drawer_open, c.manual_pilot_toggle)
            };
            // Full 1/4+ screen battle arena stays open by default unless user explicitly locks stealth bar or runs a fullscreen exclusive app
            let theater_open = !locked && !sp.fullscreen;
            let cx = win_w * 0.5;
            let (cap_r, vis_r, drw_r) = match dock.as_str() {
                "top_right" => (
                    (win_w - 350.0, 0.0, win_w, 44.0),
                    if theater_open { (12.0, 0.0, win_w, win_h - 12.0) } else { (win_w - 250.0, 0.0, win_w, 132.0) },
                    (win_w - 365.0, 0.0, win_w, 440.0),
                ),
                "bottom_right" => {
                    let cy = if theater_open { 0.0 } else { win_h - 130.0 };
                    let dy0 = if theater_open { 0.0 } else { (win_h - 450.0).max(0.0) };
                    (
                        (win_w - 350.0, cy, win_w, cy + 44.0),
                        if theater_open { (12.0, 0.0, win_w, win_h) } else { (win_w - 250.0, win_h - 132.0, win_w, win_h) },
                        (win_w - 365.0, dy0, win_w, win_h),
                    )
                }
                _ => (
                    (cx - 175.0, 0.0, cx + 175.0, 44.0),
                    if theater_open { (12.0, 0.0, win_w - 12.0, win_h - 12.0) } else { (cx - 190.0, 0.0, cx + 190.0, 66.0) },
                    (cx - 185.0, 0.0, cx + 185.0, 440.0),
                ),
            };
            let in_cap = hit(lx, ly, cap_r);
            hover_ms = if in_cap { hover_ms.saturating_add(100) } else { 0 };
            let interactive = (drawer && hit(lx, ly, drw_r)) || (in_cap && (hover_ms >= 300 || last_int));
            if interactive != last_int { let _ = win.set_ignore_cursor_events(!interactive); last_int = interactive; }
            let idle_full = thr > 0 && sp.idle_secs >= thr;
            let ghost_fade = !idle_full && !interactive && !drawer && hit(lx, ly, vis_r);

            let manual_pilot = if sp.alt_down || pilot_t {
                let mon = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten());
                if let Some(m) = mon {
                    let wa = m.work_area();
                    let nx = ((sp.cursor_phys.0 - wa.position.x as f64) / wa.size.width.max(1) as f64).clamp(0.04, 0.96);
                    let ny = ((sp.cursor_phys.1 - wa.position.y as f64) / wa.size.height.max(1) as f64).clamp(0.08, 0.94);
                    Some([(nx * 100.0).round() as f32 / 100.0, (ny * 100.0).round() as f32 / 100.0])
                } else { Some([(lx / win_w).clamp(0.04, 0.96) as f32, (ly / win_h).clamp(0.08, 0.94) as f32]) }
            } else { None };

            state.lock().unwrap().theater_open = theater_open;
            let ev = SysStateEvent { theater_open, ghost_fade, interactive, manual_pilot };
            if last_emit.as_ref() != Some(&ev) { let _ = win.emit("sys_state", &ev); last_emit = Some(ev); }
        }
    });
}
