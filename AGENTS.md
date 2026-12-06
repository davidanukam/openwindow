# Working with OpenWindow tasks

OpenWindow is a local project manager. You can read and change its work items with the `openwindow`
command, or with its MCP server (`openwindow mcp`). Both use the same rules as the app, every change
shows in the app within a second, and each edit is kept in the task's History.

## Names

- Projects have a key: `WEB`. Use it wherever a project is asked for (the name works too).
- Tasks have an id: `WEB-12` (project key, dash, number). Ids never change.
- Status is a lane. Use the lane name ("In Progress", "Review") or a status word:
  `backlog`, `todo`, `doing`, `done`. A project may have several lanes of one status.
- Labels and modules are named per project. Unknown names are refused with the list of real ones;
  run `openwindow projects` to see them. Agents can't create labels or modules.
- Priority: `none`, `low`, `medium`, `high`, `urgent`. Type: `task`, `bug`, `feature`, `improvement`.
- Due dates are `YYYY-MM-DD`.

## Command

Every command prints JSON. Errors go to stderr with exit code 1 and say what to fix.

```
openwindow projects                                  projects, keys, lanes, labels, modules
openwindow tasks WEB [--status doing] [--label Bug] [--module Launch] [--all] [--archived]
                                                    open work items in board order (--all adds done,
                                                    --archived lists the archived ones instead)
openwindow show WEB-12                               one item with notes and change history
openwindow search "header bug" [--limit 20]          search every project
openwindow add WEB "Title" [--notes …] [--status todo] [--priority high] [--type bug]
              [--due 2026-12-01] [--label Bug] [--label Design] [--module Launch] [--top]
openwindow edit WEB-12 [--title …] [--notes …] [--append-notes …] [--status doing]
              [--priority …] [--type …] [--due 2026-12-01 | --no-due]
              [--label …]… [--add-label …] [--remove-label …] [--module … | --no-module]
openwindow move WEB-12 "In Progress"                 same as edit --status
openwindow done WEB-12                               move to the Done lane
openwindow archive WEB-12                            hide it from the board; kept, with its history
openwindow restore WEB-12                            bring an archived item back to its lane
openwindow delete WEB-12 --yes                       delete for good (no undo); prefer archive
openwindow mcp                                       run as an MCP server on stdin and stdout
```

Notes are Markdown (headings, lists, `- [ ]` checklists, quotes, code, bold, italic, links); the app shows them formatted.

`--label` repeats; on `edit` it replaces all labels, while `--add-label` and `--remove-label`
change some. `--append-notes` adds a paragraph to the notes; prefer it to rewriting `--notes`.

## MCP

`openwindow mcp` serves the tools over stdin and stdout. On Windows, `openwindow mcp` is the same
server and the same store (`%APPDATA%\OpenWindow\OpenWindow.sqlite`). Release `openwindow.exe` is a
Windows GUI program, so when a terminal has not already handed it pipes it attaches that console's
input and output before it reads MCP messages. `openwindow.exe` is a console program; register that
one with an MCP client.

Add it to Claude Code with `claude mcp add openwindow -- openwindow mcp`. Cursor uses the same
command from `.cursor/mcp.json`. Tools: `list_projects`, `list_tasks`, `get_task`, `search_tasks`,
`create_task`, `update_task`, `archive_task`, `restore_task`. They take the same fields as the
command, in snake_case (`append_notes`, `add_labels`, `include_done`, `archived`). There is no
delete tool: archive instead, which the user can undo in the app.

## Good habits

- Read before you write: `show` the task, or `tasks` the lane, so you don't duplicate work.
- Keep titles short and put detail in notes. Add what you did with `append_notes`.
- Move a task to `doing` when you start it and to `done` when it's finished.
- The data is the user's own. To get rid of a duplicate or dropped item, archive it; delete only
  when the user asks.

## Where the data is

On Windows: `%APPDATA%\OpenWindow\OpenWindow.sqlite`.
Pass `--store <path>` or set `OPENBOARD_STORE` to use another file.

<!-- The app's built-in guide (`openwindow help`, the MCP server's instructions) ends above this line. -->

# Working on OpenWindow

This repository is the Windows port of OpenWindow. The Rust core is the same program: models, rules, SQLite, JSON import and export, search, and the agent command. The window is a Tauri app in `app/` because the SwiftUI interface only builds on macOS.

## Layout

- `core/` crate `openboard-core`. Logic and validation live here. `src/cli.rs` picks `%APPDATA%\OpenWindow\OpenWindow.sqlite` on Windows and the Application Support folder on macOS. `src/bin/openwindow.rs` is the console command.
- `core/src/agent.rs` is what agents call. The tools are `list_projects`, `list_tasks`, `get_task`, `search_tasks`, `create_task`, `update_task`, `archive_task`, and `restore_task` (names people see: `WEB-12`, lane names, label names). `delete_task` is the command only; agents archive. `handle_mcp` answers JSON-RPC (`initialize`, `tools/list`, `tools/call`, `ping`). The first part of this file, above the marker line, is `openwindow help` and the MCP `instructions`, so keep it in step with the tools. The server reports its name as `openwindow` because the command and the tools are the shared core.
- `app/src-tauri/` crate `openwindow`. It opens the store and exposes it to the window. With arguments (`openwindow projects`, `openwindow mcp`) it runs the same command line as `openwindow`, after attaching the console when stdin and stdout are not already pipes. The window polls `data_version` about once a second. `app/ui/` is the page: sidebar, Kanban and list, task panel, search, dialogs. A horizontal swipe changes workspace only when it starts on the left sidebar. A click outside the task panel closes it.
- `samples/sample-data.json` is an export. A core test imports it.
- `site/` is the website: one landing page, plain HTML, CSS, and JavaScript, with the words for Windows. `site/shared/facts.js` holds the numbers and links.

## Build and check

- From this folder: `cargo test --workspace`, then `cargo build --release -p openboard-core --bin openwindow` and `cargo build --release -p openwindow`.
- `build.ps1` does that, copies both programs into `%USERPROFILE%\.cargo\bin`, and adds a Start menu shortcut.
- Release `openwindow.exe` is a Windows GUI program. With arguments (`openwindow projects`, `openwindow mcp`) it runs the same command line as `openwindow`.
- Core rules get a test in `core/` first. New stored fields append a migration in `db.rs`. Bump the export `VERSION` in `transfer.rs` when the file shape changes, and keep importing older versions.
- Do not point tests at the real store in `%APPDATA%\OpenWindow`.

## Rules

- Agents archive instead of delete. The app does the same unless the user confirms a delete.
- The window polls the database about once a second, so a command-line edit shows up without a restart.
- Title and notes save shortly after typing. The core folds repeated edits of the same field into one history entry.
