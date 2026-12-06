//! The `openboard` command: read and change OpenBoard work items from a shell or an agent.
//! The app ships it as a link to its own executable, which calls [`run`] when started under that
//! name; `src/bin/openboard.rs` is the same command for `cargo run` and tests.

use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde_json::Value;

use crate::ProjectStore;
use crate::agent::{self, Command};

/// Runs one command line (the arguments after the program name) and returns its exit status.
pub fn run(mut args: Vec<String>) -> i32 {
    let store_path = take_store_option(&mut args)
        .or_else(|| std::env::var("OPENBOARD_STORE").ok().filter(|path| !path.is_empty()))
        .unwrap_or_else(default_store);

    let command = match agent::parse_command(&args) {
        Ok(command) => command,
        Err(error) => return fail(&error.to_string()),
    };
    match command {
        Command::Help => {
            println!("{}", agent::guide());
            return 0;
        }
        Command::Refused(message) => return fail(&message),
        _ => {}
    }
    // The app creates the store; an agent pointed at a missing file is most likely a typo.
    if !std::path::Path::new(&store_path).exists() {
        let app = if cfg!(windows) { "OpenWindow" } else { "OpenBoard" };
        return fail(&format!("No {app} data at {store_path}. Open the app once, or pass --store <path>."));
    }
    let store = match ProjectStore::open(store_path) {
        Ok(store) => store,
        Err(error) => return fail(&error.to_string()),
    };
    match command {
        Command::Mcp => serve_mcp(&store),
        Command::Tool(tool, arguments) => match agent::call(&store, tool, &arguments) {
            Ok(value) => {
                println!("{}", serde_json::to_string_pretty(&value).unwrap_or_default());
                0
            }
            Err(error) => fail(&error.to_string()),
        },
        Command::Help | Command::Refused(_) => 0,
    }
}

/// MCP over stdio: one JSON-RPC message per line in, one per line out.
fn serve_mcp(store: &std::sync::Arc<ProjectStore>) -> i32 {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Value>(&line) {
            Ok(message) => agent::handle_mcp(store, &message),
            Err(error) => Some(serde_json::json!({
                "jsonrpc": "2.0", "id": null,
                "error": { "code": -32700, "message": format!("Parse error: {error}") }
            })),
        };
        if let Some(answer) = answer
            && writeln!(stdout, "{answer}").and_then(|_| stdout.flush()).is_err()
        {
            break;
        }
    }
    0
}

fn take_store_option(args: &mut Vec<String>) -> Option<String> {
    let index = args.iter().position(|arg| arg == "--store")?;
    args.remove(index);
    (index < args.len()).then(|| args.remove(index))
}

fn default_store() -> String {
    default_store_path()
}

/// The database the app and the `openboard` command share.
///
/// macOS keeps it in `~/Library/Application Support/OpenBoard/`. Windows keeps it in
/// `%APPDATA%\OpenWindow\`. A store left under an older folder name is copied across once.
pub fn default_store_path() -> String {
    let path = data_directory().join(database_file());
    if cfg!(windows) {
        let _ = crate::previous::adopt_named(&path, "OpenBoard");
    }
    let _ = crate::previous::adopt_data(&path);
    path.to_string_lossy().into_owned()
}

fn database_file() -> &'static str {
    if cfg!(windows) { "OpenWindow.sqlite" } else { "OpenBoard.sqlite" }
}

/// The folder that holds the database and backups.
///
/// On Windows that folder is `%APPDATA%\OpenWindow`. On macOS it is
/// `~/Library/Application Support/OpenBoard`.
pub fn data_directory() -> PathBuf {
    let root = if cfg!(windows) {
        std::env::var_os("APPDATA").filter(|value| !value.is_empty()).map(PathBuf::from)
    } else {
        std::env::var_os("HOME").filter(|value| !value.is_empty()).map(|home| {
            PathBuf::from(home).join("Library").join("Application Support")
        })
    };
    let name = if cfg!(windows) { "OpenWindow" } else { "OpenBoard" };
    root.unwrap_or_else(|| PathBuf::from(".")).join(name)
}

fn fail(message: &str) -> i32 {
    eprintln!("openboard: {message}");
    1
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_default_store_is_the_openboard_database() {
        let path = super::default_store_path().replace('\\', "/");
        let expected = if cfg!(windows) { "OpenWindow/OpenWindow.sqlite" } else { "OpenBoard/OpenBoard.sqlite" };
        assert!(path.ends_with(expected), "{path}");
    }
}
