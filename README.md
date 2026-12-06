# OpenWindow

OpenBoard on Windows. Projects, a Kanban or list board, tasks, labels, modules, search, history, themes, and the same `openboard` command the Mac app uses. The data is one SQLite file. There is no account and no cloud.

The window is a Tauri app. The page is HTML and CSS, and the rules live in the Rust core, which is the OpenBoard core (MIT, Igor Syrbu). The original SwiftUI app stays in the OpenBoard repository and only builds on macOS. WebView2, which ships with Windows 11, draws the window.

## Run

After `build.ps1`, open **OpenWindow** from the Start menu, or run `openwindow` in a terminal. The first launch creates the database.

Data file:

`%APPDATA%\OpenWindow\OpenWindow.sqlite`

Daily JSON backups (14 kept) are in the `Backups` folder next to that file. `OPENBOARD_STORE` or `openwindow --store <path>` uses another file. The window and the `openboard` command share whichever file you point them at.

## Command line

`openboard` is a console program. `openwindow` with arguments runs the same commands:

```
openboard projects
openboard tasks WEB
openboard add WEB "Title"
openwindow mcp
openwindow --help
```

`openboard help` lists the rest. Agents should follow [AGENTS.md](AGENTS.md).

## Shortcuts

| Action | Keys |
| --- | --- |
| Search | Ctrl+K |
| New task | Ctrl+N |
| New project | Ctrl+Shift+N |
| Mark the open task done | Ctrl+Enter |
| Settings | Ctrl+, |
| Close search or the task panel | Esc |

Title, notes, and the due date save shortly after you stop typing. The due date field opens the Windows calendar.

## Build

You need Rust and the Visual Studio Build Tools (the MSVC compiler and the Windows SDK). SQLite is compiled into the program, so the first release build takes a few minutes.

```powershell
.\build.ps1
```

That runs the tests, builds `openwindow.exe` and `openboard.exe`, copies them to `%USERPROFILE%\.cargo\bin` and `dist\`, and adds an OpenWindow shortcut to the Start menu.
