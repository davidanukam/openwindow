# Working with OpenBoard tasks

OpenBoard is a local project manager. You can read and change its work items with the `openboard`
command, or with its MCP server (`openboard mcp`). Both use the same rules as the app, every change
shows in the app within a second, and each edit is kept in the task's History.

## Names

- Projects have a key: `WEB`. Use it wherever a project is asked for (the name works too).
- Tasks have an id: `WEB-12` (project key, dash, number). Ids never change.
- Status is a lane. Use the lane name ("In Progress", "Review") or a status word:
  `backlog`, `todo`, `doing`, `done`. A project may have several lanes of one status.
- Labels and modules are named per project. Unknown names are refused with the list of real ones;
  run `openboard projects` to see them. Agents can't create labels or modules.
- Priority: `none`, `low`, `medium`, `high`, `urgent`. Type: `task`, `bug`, `feature`, `improvement`.
- Due dates are `YYYY-MM-DD`.

## Command

Every command prints JSON. Errors go to stderr with exit code 1 and say what to fix.

```
openboard projects                                  projects, keys, lanes, labels, modules
openboard tasks WEB [--status doing] [--label Bug] [--module Launch] [--all] [--archived]
                                                    open work items in board order (--all adds done,
                                                    --archived lists the archived ones instead)
openboard show WEB-12                               one item with notes and change history
openboard search "header bug" [--limit 20]          search every project
openboard add WEB "Title" [--notes …] [--status todo] [--priority high] [--type bug]
              [--due 2026-12-01] [--label Bug] [--label Design] [--module Launch] [--top]
openboard edit WEB-12 [--title …] [--notes …] [--append-notes …] [--status doing]
              [--priority …] [--type …] [--due 2026-12-01 | --no-due]
              [--label …]… [--add-label …] [--remove-label …] [--module … | --no-module]
openboard move WEB-12 "In Progress"                 same as edit --status
openboard done WEB-12                               move to the Done lane
openboard archive WEB-12                            hide it from the board; kept, with its history
openboard restore WEB-12                            bring an archived item back to its lane
openboard delete WEB-12 --yes                       delete for good (no undo); prefer archive
openboard mcp                                       run as an MCP server on stdin and stdout
```

Notes are Markdown (headings, lists, `- [ ]` checklists, quotes, code, bold, italic, links); the app shows them formatted.

`--label` repeats; on `edit` it replaces all labels, while `--add-label` and `--remove-label`
change some. `--append-notes` adds a paragraph to the notes; prefer it to rewriting `--notes`.

## MCP

Add it to Claude Code with `claude mcp add openboard -- openboard mcp`. Tools: `list_projects`,
`list_tasks`, `get_task`, `search_tasks`, `create_task`, `update_task`, `archive_task`,
`restore_task`. They take the same fields as the command, in snake_case (`append_notes`,
`add_labels`, `include_done`, `archived`). There is no delete tool: archive instead, which the user
can undo in the app.

## Good habits

- Read before you write: `show` the task, or `tasks` the lane, so you don't duplicate work.
- Keep titles short and put detail in notes. Add what you did with `append_notes`.
- Move a task to `doing` when you start it and to `done` when it's finished.
- The data is the user's own. To get rid of a duplicate or dropped item, archive it; delete only
  when the user asks.

## Where the data is

On macOS: `~/Library/Application Support/OpenBoard/OpenBoard.sqlite`.
On Windows: `%APPDATA%\OpenWindow\OpenWindow.sqlite`.
Pass `--store <path>` or set `OPENBOARD_STORE` to use another file.

<!-- The app's built-in guide (`openboard help`, the MCP server's instructions) ends above this line. -->

# Working on OpenWindow

This repository is the Windows port of OpenBoard. The Rust core is the same program: models, rules, SQLite, JSON import and export, search, and the agent command. The window is a Tauri app in `app/` because the SwiftUI interface only builds on macOS.

## Layout

- `core/` crate `openboard-core`. Logic and validation live here. `src/cli.rs` picks `%APPDATA%\OpenWindow\OpenWindow.sqlite` on Windows and the Application Support folder on macOS. `src/bin/openboard.rs` is the console command.
- `app/src-tauri/` crate `openwindow`. It opens the store and exposes it to the window. The window polls `data_version` about once a second. `app/ui/` is the page: sidebar, Kanban and list, task panel, search, dialogs.
- `samples/sample-data.json` is an export. A core test imports it. The app can import it from File.

## Build and check

- From this folder: `cargo test --workspace`, then `cargo build --release -p openboard-core --bin openboard` and `cargo build --release -p openwindow`.
- `build.ps1` does that, copies both programs into `%USERPROFILE%\.cargo\bin`, and adds a Start menu shortcut.
- Release `openwindow.exe` is a Windows GUI program. With arguments (`openwindow projects`, `openwindow mcp`) it runs the same command line as `openboard`.
- Core rules get a test in `core/` first. New stored fields append a migration in `db.rs`. Bump the export `VERSION` in `transfer.rs` when the file shape changes, and keep importing older versions.
- Do not point tests at the real store in `%APPDATA%\OpenWindow`.

## Rules

- Agents archive instead of delete. The app does the same unless the user confirms a delete.
- The window polls the database about once a second, so a command-line edit shows up without a restart.
- Title and notes save shortly after typing. The core folds repeated edits of the same field into one history entry.
