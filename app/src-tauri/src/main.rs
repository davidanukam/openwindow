//! OpenWindow's window. The page lives in `app/ui`. This process opens the same
//! SQLite file as the `openboard` command and answers the page's calls.

#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

use std::sync::Arc;

use openboard_core::{
    CoreError, Module, Pin, PinKind, Priority, Project, ProjectStore, TaskItem, TaskKind, TaskLabel, TaskStatus,
};
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};

struct AppState {
    store: Arc<ProjectStore>,
    path: String,
}

#[derive(Serialize)]
struct Snapshot {
    version: i64,
    projects: Vec<Project>,
    board: Option<Board>,
}

#[derive(Serialize)]
struct Board {
    lanes: Vec<openboard_core::Lane>,
    tasks: Vec<TaskItem>,
    labels: Vec<TaskLabel>,
    modules: Vec<Module>,
    archived: Vec<TaskItem>,
    pins: Vec<Pin>,
    history: Vec<openboard_core::TaskChange>,
}

#[derive(Serialize)]
struct SearchHit {
    projects: Vec<Project>,
    tasks: Vec<TaskItem>,
    modules: Vec<Module>,
}

#[derive(Deserialize)]
struct TaskDraft {
    id: String,
    title: String,
    notes: String,
    priority: Priority,
    kind: TaskKind,
    #[serde(default)]
    due_date: Option<String>,
    #[serde(default)]
    module_id: Option<String>,
    #[serde(default)]
    label_ids: Vec<String>,
}

fn fail(error: CoreError) -> String {
    error.to_string()
}

#[tauri::command]
fn snapshot(state: State<AppState>, project_id: Option<String>, task_id: Option<String>) -> Result<Snapshot, String> {
    let store = &state.store;
    let projects = store.projects(false).map_err(fail)?;
    let chosen = project_id.filter(|id| projects.iter().any(|project| &project.id == id));
    let board = if let Some(id) = chosen {
        Some(Board {
            lanes: store.lanes(id.clone()).map_err(fail)?,
            tasks: store.tasks(id.clone()).map_err(fail)?,
            labels: store.labels(id.clone()).map_err(fail)?,
            modules: store.modules(id.clone()).map_err(fail)?,
            archived: store.archived_tasks(id.clone()).map_err(fail)?,
            pins: store.pins(id).map_err(fail)?,
            history: match task_id {
                Some(task) => store.task_history(task).map_err(fail)?,
                None => Vec::new(),
            },
        })
    } else {
        None
    };
    Ok(Snapshot { version: store.data_version().map_err(fail)?, projects, board })
}

#[tauri::command]
fn data_version(state: State<AppState>) -> Result<i64, String> {
    state.store.data_version().map_err(fail)
}

#[tauri::command]
fn create_project(state: State<AppState>, name: String) -> Result<Project, String> {
    state.store.create_project(name).map_err(fail)
}

#[tauri::command]
fn update_project(state: State<AppState>, project: Project) -> Result<Project, String> {
    state.store.update_project(project).map_err(fail)
}

#[tauri::command]
fn pin_item(state: State<AppState>, kind: String, item_id: String) -> Result<Pin, String> {
    state.store.pin_item(pin_kind(&kind)?, item_id).map_err(fail)
}

#[tauri::command]
fn unpin_item(state: State<AppState>, kind: String, item_id: String) -> Result<(), String> {
    state.store.unpin_item(pin_kind(&kind)?, item_id).map_err(fail)
}

fn pin_kind(kind: &str) -> Result<PinKind, String> {
    match kind {
        "task" => Ok(PinKind::Task),
        "module" => Ok(PinKind::Module),
        "cycle" => Ok(PinKind::Cycle),
        _ => Err("That pin is not a task or a module.".into()),
    }
}

#[tauri::command]
fn create_task(state: State<AppState>, lane_id: String, title: String, at_top: Option<bool>) -> Result<TaskItem, String> {
    state.store.create_task(lane_id, title, at_top.unwrap_or(false)).map_err(fail)
}

#[tauri::command]
fn store_path(state: State<AppState>) -> String {
    state.path.clone()
}

#[tauri::command]
fn backup_now(state: State<AppState>) -> Result<String, String> {
    let json = state.store.export_json().map_err(fail)?;
    let folder = std::path::Path::new(&state.path).parent().unwrap_or(std::path::Path::new(".")).join("Backups");
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let file = folder.join(format!("OpenWindow {}.json", local_stamp()));
    std::fs::write(&file, json).map_err(|error| error.to_string())?;
    let mut backups: Vec<_> = std::fs::read_dir(&folder)
        .map_err(|error| error.to_string())?
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().extension().and_then(|ext| ext.to_str()) == Some("json"))
        .collect();
    backups.sort_by_key(|entry| std::cmp::Reverse(entry.file_name()));
    for old in backups.into_iter().skip(14) {
        let _ = std::fs::remove_file(old.path());
    }
    Ok(file.display().to_string())
}

#[tauri::command]
fn reveal_data(state: State<AppState>) -> Result<(), String> {
    let folder = std::path::Path::new(&state.path).parent().unwrap_or(std::path::Path::new("."));
    std::process::Command::new("explorer").arg(folder).spawn().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn save_task(state: State<AppState>, draft: TaskDraft) -> Result<TaskItem, String> {
    let store = &state.store;
    let Some(mut task) = find_task(store, &draft.id)? else {
        return Err("That task is no longer on the board.".into());
    };
    let title = draft.title.trim();
    if title.is_empty() {
        return Err("Task title cannot be empty.".into());
    }
    task.title = title.to_string();
    task.notes = draft.notes;
    task.priority = draft.priority;
    task.kind = draft.kind;
    task.module_id = draft.module_id.filter(|id| !id.is_empty());
    let due = draft.due_date.unwrap_or_default();
    let due = due.trim();
    task.due_date = if due.is_empty() { None } else { Some(due.to_string()) };
    let saved = store.update_task(task).map_err(fail)?;
    store.set_task_labels(saved.id.clone(), draft.label_ids).map_err(fail)
}

#[tauri::command]
fn move_task(state: State<AppState>, id: String, lane_id: String, index: u32) -> Result<TaskItem, String> {
    state.store.move_task(id, lane_id, index).map_err(fail)
}

#[tauri::command]
fn archive_task(state: State<AppState>, id: String) -> Result<TaskItem, String> {
    state.store.archive_task(id).map_err(fail)
}

#[tauri::command]
fn restore_task(state: State<AppState>, id: String) -> Result<TaskItem, String> {
    state.store.restore_task(id).map_err(fail)
}

#[tauri::command]
fn delete_task(state: State<AppState>, id: String) -> Result<(), String> {
    state.store.delete_task(id).map_err(fail)
}

#[tauri::command]
fn mark_done(state: State<AppState>, id: String) -> Result<TaskItem, String> {
    state.store.set_task_status(id, TaskStatus::Done).map_err(fail)
}

#[tauri::command]
fn create_label(state: State<AppState>, project_id: String, name: String, color: String) -> Result<TaskLabel, String> {
    state.store.create_label(project_id, name, color).map_err(fail)
}

#[tauri::command]
fn update_label(state: State<AppState>, label: TaskLabel) -> Result<TaskLabel, String> {
    state.store.update_label(label).map_err(fail)
}

#[tauri::command]
fn delete_label(state: State<AppState>, id: String) -> Result<(), String> {
    state.store.delete_label(id).map_err(fail)
}

#[tauri::command]
fn create_module(state: State<AppState>, project_id: String, name: String) -> Result<Module, String> {
    state.store.create_module(project_id, name, String::new()).map_err(fail)
}

#[tauri::command]
fn delete_module(state: State<AppState>, id: String) -> Result<(), String> {
    state.store.delete_module(id).map_err(fail)
}

#[tauri::command]
fn search(state: State<AppState>, query: String) -> Result<SearchHit, String> {
    let found = state.store.search(query, 20).map_err(fail)?;
    Ok(SearchHit { projects: found.projects, tasks: found.tasks, modules: found.modules })
}

fn window_icon() -> Option<tauri::image::Image<'static>> {
    let bytes = include_bytes!("../../ui/logo.png");
    let decoder = png::Decoder::new(std::io::Cursor::new(bytes.as_slice()));
    let mut reader = decoder.read_info().ok()?;
    let mut buffer = vec![0; reader.output_buffer_size()];
    let frame = reader.next_frame(&mut buffer).ok()?;
    let pixels = &buffer[..frame.buffer_size()];
    let rgba = match reader.info().color_type {
        png::ColorType::Rgba => pixels.to_vec(),
        png::ColorType::Rgb => {
            let mut out = Vec::with_capacity(pixels.len() / 3 * 4);
            for chunk in pixels.chunks_exact(3) {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        _ => return None,
    };
    Some(tauri::image::Image::new_owned(rgba, frame.width, frame.height))
}

/// Turns off the browser's saved-text suggestions and its right-click menu.
fn quiet_browser(window: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4;
        use windows_core::Interface;
        let _ = window.with_webview(|webview| unsafe {
            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let Ok(settings) = core.Settings() else {
                return;
            };
            let _ = settings.SetAreDefaultContextMenusEnabled(false);
            if let Ok(autofill) = settings.cast::<ICoreWebView2Settings4>() {
                let _ = autofill.SetIsGeneralAutofillEnabled(false);
            }
        });
    }
    #[cfg(not(windows))]
    {
        let _ = window;
    }
}

fn main() {
    let (store_arg, mut rest) = split_args();
    if !rest.is_empty() {
        attach_console();
        if rest == ["--help"] || rest == ["-h"] {
            rest = vec!["help".into()];
        }
        if rest == ["--version"] {
            println!("OpenWindow 0.1.0");
            exit_with(0);
        }
        let mut args = Vec::new();
        if let Some(path) = &store_arg {
            args.push("--store".into());
            args.push(path.clone());
        }
        args.extend(rest);
        exit_with(openboard_core::cli::run(args));
    }

    let path = store_arg.unwrap_or_else(default_store_path);
    let store = match ProjectStore::open(path.clone()) {
        Ok(store) => store,
        Err(error) => {
            message_box(&format!("Could not open the project data.\n\n{error}"));
            std::process::exit(1);
        }
    };

    tauri::Builder::default()
        .manage(AppState { store, path })
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Some(icon) = window_icon() {
                    let _ = window.set_icon(icon);
                }
                quiet_browser(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            data_version,
            create_project,
            update_project,
            pin_item,
            unpin_item,
            create_task,
            store_path,
            backup_now,
            reveal_data,
            save_task,
            move_task,
            archive_task,
            restore_task,
            delete_task,
            mark_done,
            create_label,
            update_label,
            delete_label,
            create_module,
            delete_module,
            search
        ])
        .run(tauri::generate_context!())
        .expect("OpenWindow failed to start");
}

fn find_task(store: &ProjectStore, id: &str) -> Result<Option<TaskItem>, String> {
    for project in store.projects(true).map_err(fail)? {
        if let Some(task) = store.tasks(project.id.clone()).map_err(fail)?.into_iter().find(|task| task.id == id) {
            return Ok(Some(task));
        }
        if let Some(task) = store.archived_tasks(project.id).map_err(fail)?.into_iter().find(|task| task.id == id) {
            return Ok(Some(task));
        }
    }
    Ok(None)
}

fn local_stamp() -> String {
    #[repr(C)]
    struct SystemTime {
        year: u16,
        month: u16,
        day_of_week: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        milliseconds: u16,
    }
    unsafe extern "system" {
        fn GetLocalTime(time: *mut SystemTime);
    }
    let mut time = SystemTime { year: 0, month: 0, day_of_week: 0, day: 0, hour: 0, minute: 0, second: 0, milliseconds: 0 };
    unsafe { GetLocalTime(&mut time) };
    format!("{:04}-{:02}-{:02}T{:02}-{:02}-{:02}", time.year, time.month, time.day, time.hour, time.minute, time.second)
}

fn default_store_path() -> String {
    std::env::var("OPENBOARD_STORE").ok().filter(|path| !path.is_empty()).unwrap_or_else(openboard_core::cli::default_store_path)
}

fn split_args() -> (Option<String>, Vec<String>) {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut store = None;
    let mut index = 0;
    while index < args.len() {
        if args[index] == "--store" {
            args.remove(index);
            if index < args.len() {
                store = Some(args.remove(index));
            }
            continue;
        }
        index += 1;
    }
    (store, args)
}

fn exit_with(code: i32) -> ! {
    use std::io::Write;
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().flush();
    std::process::exit(code);
}

fn message_box(text: &str) {
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        unsafe extern "system" {
            fn MessageBoxW(hwnd: *mut core::ffi::c_void, text: *const u16, caption: *const u16, flags: u32) -> i32;
        }
        let wide = |value: &str| OsStr::new(value).encode_wide().chain(std::iter::once(0)).collect::<Vec<_>>();
        unsafe {
            MessageBoxW(core::ptr::null_mut(), wide(text).as_ptr(), wide("OpenWindow").as_ptr(), 0x10);
        }
    }
    #[cfg(not(windows))]
    {
        eprintln!("{text}");
    }
}

#[cfg(windows)]
fn attach_console() {
    unsafe extern "system" {
        fn AttachConsole(process_id: u32) -> i32;
        fn GetFileType(handle: *mut core::ffi::c_void) -> u32;
        fn GetStdHandle(handle: u32) -> *mut core::ffi::c_void;
        fn SetStdHandle(handle: u32, value: *mut core::ffi::c_void) -> i32;
        fn CreateFileW(
            name: *const u16,
            access: u32,
            share: u32,
            security: *mut core::ffi::c_void,
            disposition: u32,
            flags: u32,
            template: *mut core::ffi::c_void,
        ) -> *mut core::ffi::c_void;
    }
    const STD_INPUT_HANDLE: u32 = 0xFFFFFFF6;
    const STD_OUTPUT_HANDLE: u32 = 0xFFFFFFF5;
    const STD_ERROR_HANDLE: u32 = 0xFFFFFFF4;
    const GENERIC_READ: u32 = 0x8000_0000;
    const GENERIC_WRITE: u32 = 0x4000_0000;
    const FILE_SHARE_READ: u32 = 1;
    const FILE_SHARE_WRITE: u32 = 2;
    const OPEN_EXISTING: u32 = 3;
    const FILE_TYPE_DISK: u32 = 1;
    const FILE_TYPE_PIPE: u32 = 3;

    unsafe fn redirected(handle_id: u32) -> bool {
        unsafe {
            let invalid = -1isize as *mut core::ffi::c_void;
            let current = GetStdHandle(handle_id);
            if current.is_null() || current == invalid {
                return false;
            }
            let kind = GetFileType(current) & 0xFFFF;
            kind == FILE_TYPE_DISK || kind == FILE_TYPE_PIPE
        }
    }

    unsafe fn bind(handle_id: u32, device: &str, access: u32) {
        unsafe {
            let invalid = -1isize as *mut core::ffi::c_void;
            let name: Vec<u16> = device.encode_utf16().chain(std::iter::once(0)).collect();
            let file = CreateFileW(
                name.as_ptr(),
                access,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                core::ptr::null_mut(),
                OPEN_EXISTING,
                0,
                core::ptr::null_mut(),
            );
            if file != invalid {
                let _ = SetStdHandle(handle_id, file);
            }
        }
    }

    unsafe {
        let input_ready = redirected(STD_INPUT_HANDLE);
        let output_ready = redirected(STD_OUTPUT_HANDLE);
        // MCP clients pass pipes. A console launch of the GUI program does not, so attach both
        // directions or `openwindow mcp` exits before it can read a message.
        if input_ready && output_ready {
            return;
        }
        let _ = AttachConsole(u32::MAX);
        if !input_ready {
            bind(STD_INPUT_HANDLE, "CONIN$", GENERIC_READ);
        }
        if !output_ready {
            bind(STD_OUTPUT_HANDLE, "CONOUT$", GENERIC_WRITE);
            bind(STD_ERROR_HANDLE, "CONOUT$", GENERIC_WRITE);
        }
    }
}

#[cfg(not(windows))]
fn attach_console() {}
