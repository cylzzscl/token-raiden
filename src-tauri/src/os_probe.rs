use crate::AppState;
use serde::Serialize;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalSize};

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SysStateEvent {
    pub cockpit_open: bool,
    pub ghost_fade: bool,
    pub interactive: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manual_pilot: Option<[f32; 2]>,
}

struct ProbeSample { idle_secs: u64, cursor_phys: (f64, f64), alt_down: bool, skill_mask: u8, fullscreen: bool }

#[cfg(windows)]
fn sample_os(own_hwnd: isize) -> ProbeSample {
    use windows_sys::Win32::Foundation::{POINT, RECT};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetLastInputInfo, LASTINPUTINFO, VK_MENU};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow, GetSystemMetrics, GetWindowLongW, GetWindowRect, GWL_STYLE, SM_CXSCREEN, SM_CYSCREEN, WS_CAPTION};
    #[link(name = "kernel32")]
    extern "system" { fn GetTickCount() -> u32; }
    unsafe {
        let down = |vk: i32| (GetAsyncKeyState(vk) as u16 & 0x8000) != 0;
        let mut lii = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        let idle_secs = if GetLastInputInfo(&mut lii) != 0 { GetTickCount().wrapping_sub(lii.dwTime) as u64 / 1000 } else { 0 };
        let mut pt = POINT { x: 0, y: 0 };
        let _ = GetCursorPos(&mut pt);
        let alt_down = down(VK_MENU as i32);
        let mut skill_mask = 0u8;
        if down(0x31) || down(0x61) || down(0x51) { skill_mask |= 1; } // 1 / Num1 / Q
        if down(0x32) || down(0x62) || down(0x57) { skill_mask |= 2; } // 2 / Num2 / W
        if down(0x33) || down(0x63) || down(0x45) || down(0x42) { skill_mask |= 4; } // 3 / Num3 / E / B
        let fg = GetForegroundWindow();
        let mut fullscreen = false;
        if !fg.is_null() && (fg as isize) != own_hwnd {
            let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            if GetWindowRect(fg, &mut r) != 0 {
                let covers = (r.right - r.left) >= GetSystemMetrics(SM_CXSCREEN) && (r.bottom - r.top) >= GetSystemMetrics(SM_CYSCREEN);
                fullscreen = covers && ((GetWindowLongW(fg, GWL_STYLE) as u32) & WS_CAPTION) == 0;
            }
        }
        ProbeSample { idle_secs, cursor_phys: (pt.x as f64, pt.y as f64), alt_down, skill_mask, fullscreen }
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
        fn CGEventSourceKeyState(state_id: i32, key: u16) -> bool;
    }
    let (lx, ly) = CGEventSource::new(CGEventSourceStateID::HIDSystemState)
        .and_then(CGEvent::new)
        .map(|ev| { let p = ev.location(); (p.x, p.y) })
        .unwrap_or(*last_pt);
    if (lx - last_pt.0).hypot(ly - last_pt.1) > 2.0 { *last_pt = (lx, ly); *last_move = std::time::Instant::now(); }
    let (idle_secs, alt_down, skill_mask) = unsafe {
        let idle = if AXIsProcessTrusted() { CGEventSourceSecondsSinceLastEventType(1, u32::MAX).max(0.0) as u64 } else { last_move.elapsed().as_secs() };
        let alt = (CGEventSourceFlagsState(1) & 0x0008_0000) != 0;
        let mut sm = 0u8;
        if CGEventSourceKeyState(1, 18) || CGEventSourceKeyState(1, 12) { sm |= 1; } // 1 / Q
        if CGEventSourceKeyState(1, 19) || CGEventSourceKeyState(1, 13) { sm |= 2; } // 2 / W
        if CGEventSourceKeyState(1, 20) || CGEventSourceKeyState(1, 14) || CGEventSourceKeyState(1, 11) { sm |= 4; } // 3 / E / B
        (idle, alt, sm)
    };
    ProbeSample { idle_secs, cursor_phys: (lx * scale, ly * scale), alt_down, skill_mask, fullscreen: false }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn sample_os(_own: isize) -> ProbeSample { ProbeSample { idle_secs: 0, cursor_phys: (-999.0, -999.0), alt_down: false, skill_mask: 0, fullscreen: false } }

fn hit(x: f64, y: f64, r: (f64, f64, f64, f64)) -> bool { x >= r.0 && x <= r.2 && y >= r.1 && y <= r.3 }

pub fn start(app: AppHandle, state: AppState) {
    thread::spawn(move || {
        let (mut hover_ms, mut last_int, mut prev_skills, mut last_emit) = (0u32, false, 0u8, None::<SysStateEvent>);
        #[cfg(target_os = "macos")]
        let (mut last_pt, mut last_move) = ((0.0, 0.0), std::time::Instant::now());
        loop {
            thread::sleep(Duration::from_millis(45));
            let Some(win) = app.get_webview_window("main") else { continue };
            let (scale, pos) = (win.scale_factor().unwrap_or(1.0), win.outer_position().unwrap_or_default());
            let isz = win.inner_size().unwrap_or(PhysicalSize::new(1280, 600));
            let (win_w, win_h) = ((isz.width as f64 / scale).max(140.0), (isz.height as f64 / scale).max(140.0));
            #[cfg(windows)] let own = win.hwnd().map(|h| h.0 as isize).unwrap_or(0);
            #[cfg(not(windows))] let own = 0isize;
            #[cfg(target_os = "macos")] let sp = sample_os(own, &mut last_pt, &mut last_move, scale);
            #[cfg(not(target_os = "macos"))] let sp = sample_os(own);
            let (lx, ly) = ((sp.cursor_phys.0 - pos.x as f64) / scale, (sp.cursor_phys.1 - pos.y as f64) / scale);

            let (view_mode, thr, drawer, pilot_t, task_running) = {
                let s = state.lock().unwrap();
                let c = &s.persisted.config;
                let active = s.last_agent_activity.map(|t| t.elapsed() <= Duration::from_secs(75)).unwrap_or(false);
                (c.view_mode.clone(), c.cockpit_idle_secs, s.drawer_open, c.manual_pilot_toggle, active)
            };

            let piloting = sp.alt_down || pilot_t;
            // Global no-focus skill hotkeys: Alt + 1/2/3 (or Alt + Q/W/E/B), or 1/2/3 when pilot toggle is active
            if piloting {
                let rising = sp.skill_mask & !prev_skills;
                if (rising & 1) != 0 { let _ = win.emit("skill_hotkey", 1u8); }
                if (rising & 2) != 0 { let _ = win.emit("skill_hotkey", 2u8); }
                if (rising & 4) != 0 { let _ = win.emit("skill_hotkey", 3u8); }
            }
            prev_skills = if piloting { sp.skill_mask } else { 0 };

            if view_mode == "orb" {
                if !last_int { let _ = win.set_ignore_cursor_events(false); last_int = true; }
                let ev = SysStateEvent { cockpit_open: false, ghost_fade: false, interactive: true, manual_pilot: None };
                if last_emit.as_ref() != Some(&ev) { let _ = win.emit("sys_state", &ev); last_emit = Some(ev); }
                continue;
            }

            // Expand to Half-Screen Airspace when: manually locked, OR actively piloting (ample maneuver room!), OR (task_running + idle >= 30s)
            let cockpit_open = !sp.fullscreen && (view_mode == "cockpit" || piloting || (task_running && thr > 0 && sp.idle_secs >= thr));
            let cx = win_w * 0.5;
            let cap_r = (cx - 245.0, 0.0, cx + 245.0, 48.0);
            let drw_r = (cx - 205.0, 0.0, cx + 205.0, 460.0);
            let in_cap = hit(lx, ly, cap_r);
            hover_ms = if in_cap { hover_ms.saturating_add(45) } else { 0 };
            let interactive = (drawer && hit(lx, ly, drw_r)) || (in_cap && (hover_ms >= 300 || last_int));
            if interactive != last_int { let _ = win.set_ignore_cursor_events(!interactive); last_int = interactive; }

            let in_dome = if cockpit_open {
                hit(lx, ly, (12.0, 0.0, win_w - 12.0, win_h * 0.96))
            } else {
                let nx = (lx - cx) / (win_w * 0.34).max(1.0);
                let ny = ly / (win_h * 0.62).max(1.0);
                ly >= 0.0 && (nx * nx + ny * ny) <= 1.0
            };
            let ghost_fade = !cockpit_open && !piloting && !interactive && !drawer && in_dome;

            let manual_pilot = if piloting {
                let mon = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten());
                if let Some(m) = mon {
                    let wa = m.work_area();
                    let nx = ((sp.cursor_phys.0 - wa.position.x as f64) / wa.size.width.max(1) as f64).clamp(0.06, 0.94);
                    let ny = ((sp.cursor_phys.1 - wa.position.y as f64) / wa.size.height.max(1) as f64).clamp(0.08, 0.92);
                    Some([(nx * 100.0).round() as f32 / 100.0, (ny * 100.0).round() as f32 / 100.0])
                } else { Some([(lx / win_w).clamp(0.06, 0.94) as f32, (ly / win_h).clamp(0.08, 0.92) as f32]) }
            } else { None };

            state.lock().unwrap().cockpit_open = cockpit_open;
            let ev = SysStateEvent { cockpit_open, ghost_fade, interactive, manual_pilot };
            if last_emit.as_ref() != Some(&ev) { let _ = win.emit("sys_state", &ev); last_emit = Some(ev); }
        }
    });
}
