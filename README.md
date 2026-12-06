<p align="center">
  <img src="site/shared/icons/columns-light.png" alt="" width="96" height="96">
</p>

<h1 align="center">OpenWindow</h1>

<p align="center"><b>Plan. Organize. Execute.</b><br>
A small, native project manager for one person, on your PC, with room for your AI agents.</p>

<p align="center">
  <a href="https://github.com/davidanukam/openwindow/releases/latest">Download for Windows</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="https://davidanukam.github.io/openwindow/">Website</a>
</p>

<p align="center"><img src="site/shared/shots/readme-board.webp" alt="OpenWindow: a project's board in Kanban, with its modules and labels in the sidebar." width="900"></p>

No accounts, no cloud, no seats. Your data stays in one file on your PC, and you can back it up as
JSON whenever you like.

OpenWindow is the Windows port of [OpenBoard](https://github.com/igorsyrbu/openboard). The Rust
core is the same program. The window is a Tauri app, because the SwiftUI interface only builds on
macOS. WebView2, which ships with Windows 11, draws the page.

| The window | The agent command | Accounts to make |
| --- | --- | --- |
| 12 MB | 2.4 MB | 0 |

Sizes are the release programs on 64-bit Windows: `openwindow.exe` and `openboard.exe`.

## Features

- **Kanban or List.** Backlog as the first column, your own lanes after it. Drag a card into a
  lane. Ctrl+Enter marks the open item done.
- **Work items** with ids like `WEB-12`, four types, five priorities, colored labels, due dates,
  modules, and notes.
- **Task panel** beside the board with Details and **History**: every change to a work item, one
  entry per change, what it was and what it became, with the time. Click outside the panel to
  close it.
- **Projects as workspaces.** The sidebar shows one project at a time: Overview, Board, Modules,
  Labels, and Archived, then pins. Swipe the sidebar (two fingers on a trackpad, or a horizontal
  drag) to the next workspace. The rest of the window stays put until the workspace changes.
  Ctrl+\ hides the sidebar.
- **A theme per workspace**: a color, a light or dark sidebar, intensity, and grain, with an icon
  for the workspace.
- **Overview** for the open workspace: how many items sit in each lane. Modules and Labels show
  how much is done.
- **Ctrl+K** searches every workspace (titles, ids, notes, labels, modules).
- **Window**: a Tauri window on WebView2. The sidebar resizes with the window and collapses to
  icons. The task panel slides in from the right.
- **Archive** work items: off the board and out of search, history kept, back in a click.
- **Your data**: one SQLite file, a daily JSON backup (14 kept), and a backup you can write from
  Settings.
- **Settings**: light, dark, or system; card density and what cards show; confirm before a delete.
- **Agents**: the `openboard` command and its MCP server let Claude, Codex, Cursor, or any agent
  list, add, edit, move, and archive work items. `openwindow mcp` is the same server. The app
  shows each change within a second. See [AGENTS.md](AGENTS.md).
- **Keyboard**: search, new work items, new workspaces, settings, the sidebar, and done.

Try it with test data from `samples/sample-data.json`. The core imports that file.

## Install

**Download** the [latest release](https://github.com/davidanukam/openwindow/releases/latest) and run
`OpenWindow.exe`. The first launch creates the database.

The build is not signed. The first time you open it, Windows SmartScreen may say it protected your
PC: choose **More info**, then **Run anyway**. You only do this once.

Until updates install themselves, download the new program from
[Releases](https://github.com/davidanukam/openwindow/releases) and replace the old one. Your data
stays where it is.

You can also build it and let `build.ps1` put OpenWindow on the Start menu.

## Build from source

Requirements: Windows 10 or later, [Rust](https://rustup.rs), and the Visual Studio Build Tools
(the MSVC compiler and the Windows SDK). WebView2 ships with Windows 11. SQLite is compiled into
the program, so the first release build takes a few minutes.

```powershell
git clone https://github.com/davidanukam/openwindow
cd openwindow
.\build.ps1
```

This runs the tests, builds `openwindow.exe` and `openboard.exe`, copies both to
`%USERPROFILE%\.cargo\bin` and `dist\`, and adds an OpenWindow shortcut to the Start menu.

## Agents

```powershell
openboard help                                  # the guide, for people and agents
openboard add WEB "Fix the footer links" --label Bug
claude mcp add openboard -- openboard mcp       # or any MCP client
openwindow mcp                                  # the same server, from the window program
```

Agents use the same names and rules as the app, and archive instead of delete. The full guide is
[AGENTS.md](AGENTS.md). Cursor's project config is [`.cursor/mcp.json`](.cursor/mcp.json).

## How it's built

```text
Tauri window (app/src-tauri)
   |  the page (app/ui): HTML, CSS, and JavaScript
Rust core (core/): models, rules, SQLite, export and import, the agent command
```

Data lives in `%APPDATA%\OpenWindow\OpenWindow.sqlite`. The website is in [site/](site/README.md).
The second half of [AGENTS.md](AGENTS.md) is the map of the code and its rules, for people and
agents changing it.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
