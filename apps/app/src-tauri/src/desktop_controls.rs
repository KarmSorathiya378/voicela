use tauri::{Emitter, Manager};
#[tauri::command]
pub fn panel_window(app: tauri::AppHandle, action: String) -> Result<(), String> {
    let label = if action == "main" { "main" } else { "panel" };
    if let Some(w) = app.get_webview_window(label) {
        if label == "panel" && action != "hide" {
            // The shortcut must not take focus from the active text field.
            if let Some(monitor) = app
                .get_webview_window("main")
                .and_then(|main| main.current_monitor().ok().flatten())
                .or_else(|| w.primary_monitor().ok().flatten())
            {
                let area = monitor.work_area();
                let width = (420.0 * monitor.scale_factor()).round() as u32;
                let x = area.position.x + (area.size.width.saturating_sub(width) / 2) as i32;
                w.set_position(tauri::PhysicalPosition::new(x, area.position.y))
                    .map_err(|e| e.to_string())?;
            }
        }
        if action == "show" {
            let _ = app.emit_to("panel", "expand-panel", ());
        }
        if action == "hide" {
            w.hide()
        } else if action == "peek" {
            w.show()
        } else {
            w.show().and_then(|_| w.set_focus())
        }
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub fn startup_enabled() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use winreg::{RegKey, enums::*};
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
            .map_err(|e| e.to_string())?;
        Ok(key.get_value::<String, _>("Voicela").is_ok())
    }
    #[cfg(not(windows))]
    {
        Err("Startup requires Windows".into())
    }
}
#[tauri::command]
pub fn set_startup(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::{RegKey, enums::*};
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
            .create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
            .map_err(|e| e.to_string())?;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            key.set_value("Voicela", &format!("\"{}\"", exe.display()))
                .map_err(|e| e.to_string())?;
        } else if startup_enabled()? {
            key.delete_value("Voicela").map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Startup requires Windows".into())
    }
}
// WebView2's CSS backdrop filter only sees web content. Give the native
// backdrop the same flared shoulders and rounded bottom as the web panel.
#[cfg(windows)]
fn panel_backdrop(panel: &tauri::WebviewWindow) -> tauri::Result<()> {
    use std::sync::Mutex;
    use tauri::window::{Color, Effect, EffectsBuilder};
    use windows::Win32::{
        Foundation::{HWND, POINT},
        Graphics::Gdi::{CreatePolygonRgn, DeleteObject, SetWindowRgn, WINDING},
    };

    let handle = panel.hwnd()?.0 as usize;
    let last = Mutex::new(None);
    let clip = move |size: tauri::PhysicalSize<u32>| {
        if size.width == 0 || size.height == 0 {
            return;
        }
        // SetWindowRgn can itself send window-position notifications.
        if last.lock().unwrap().replace(size) == Some(size) {
            return;
        }
        let scale = f64::from(size.width) / 420.0;
        let height = f64::from(size.height) / scale - 2.0;
        let radius = 26.0_f64.min((height - 16.0).max(0.0));
        let mut points = Vec::with_capacity(52);
        let mut arc = |x: f64, y: f64, r: f64, start: f64, direction: f64| {
            for i in 0..=12 {
                let theta = (start + direction * f64::from(i) / 12.0) * std::f64::consts::FRAC_PI_2;
                points.push(POINT {
                    x: ((x + r * theta.cos()) * scale).round() as i32,
                    y: ((y + r * theta.sin()) * scale).round() as i32,
                });
            }
        };
        arc(420.0, 16.0, 16.0, -1.0, -1.0);
        arc(404.0 - radius, height - radius, radius, 0.0, 1.0);
        arc(16.0 + radius, height - radius, radius, 1.0, 1.0);
        arc(0.0, 16.0, 16.0, 0.0, -1.0);
        // SAFETY: the window owns this callback and the region after a successful
        // assignment. On failure we retain ownership and release the GDI object.
        unsafe {
            let region = CreatePolygonRgn(&points, WINDING);
            if !region.is_invalid() && SetWindowRgn(HWND(handle as _), Some(region), true) == 0 {
                let _ = DeleteObject(region.into());
            }
        }
    };
    clip(panel.inner_size()?);
    panel.on_window_event(move |event| {
        if let tauri::WindowEvent::Resized(size) = event {
            clip(*size);
        }
    });
    // The panel also has a high-contrast CSS fallback for reduced transparency.
    panel.set_effects(
        EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .color(Color(25, 28, 36, 155))
            .build(),
    )
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    use tauri::{
        menu::{Menu, MenuItem},
        tray::TrayIconBuilder,
    };
    let panel = tauri::WebviewWindowBuilder::new(
        app,
        "panel",
        tauri::WebviewUrl::App("index.html?panel".into()),
    )
    .title("Voicela voice panel")
    .inner_size(420., 180.)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .focused(false)
    .skip_taskbar(true)
    .resizable(false)
    .always_on_top(true)
    .visible(false)
    .build()?;
    #[cfg(windows)]
    if let Err(error) = panel_backdrop(&panel) {
        eprintln!("Panel backdrop unavailable: {error}");
    }
    let main = MenuItem::with_id(app, "workspace", "Open workspace", true, None::<&str>)?;
    let panel = MenuItem::with_id(app, "voice-panel", "Show voice panel", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause-voice", "Pause listening", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit-voicela", "Quit Voicela", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&main, &panel, &pause, &quit])?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("Voicela")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "workspace" => {
                let _ = panel_window(app.clone(), "main".into());
            }
            "voice-panel" => {
                let _ = panel_window(app.clone(), "show".into());
            }
            "pause-voice" => {
                let _ = app.emit("panel-action", "pause");
            }
            "quit-voicela" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
#[tauri::command]
pub fn set_panel_shortcut(app: tauri::AppHandle, value: String) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
    static CURRENT: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
    let parsed = value.parse::<Shortcut>().map_err(|e| e.to_string())?;
    let mut current = CURRENT.lock().map_err(|_| "Shortcut lock failed")?;
    if current.as_deref() == Some(&value) {
        return Ok(());
    }
    if app.global_shortcut().is_registered(parsed) {
        return Err("Shortcut is already assigned in Voicela".into());
    }
    app.global_shortcut()
        .on_shortcut(parsed, |app, _, event| {
            if event.state == ShortcutState::Pressed {
                let _ = panel_window(app.clone(), "show".into());
            }
        })
        .map_err(|e| format!("Shortcut unavailable or in use: {e}"))?;
    if let Some(old) = current.as_ref() {
        if let Err(error) = app.global_shortcut().unregister(old.as_str()) {
            let _ = app.global_shortcut().unregister(parsed);
            return Err(error.to_string());
        }
    }
    *current = Some(value.clone());
    std::fs::write(
        app.path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("panel-shortcut.txt"),
        value,
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn panel_voice(app: tauri::AppHandle, action: String) -> Result<(), String> {
    if !["toggle", "pause", "dictation", "edit", "assistant", "hold-start", "hold-stop"].contains(&action.as_str()) {
        return Err("Unsupported panel action".into());
    }
    app.emit_to("main", "panel-action", action)
        .map_err(|e| e.to_string())
}
