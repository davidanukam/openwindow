# Contributing

Thanks for helping. OpenWindow is kept small on purpose: one person's projects, on their Windows
PC, with no accounts or servers. Changes that keep it lean are the easiest to take.

The Rust core is the OpenBoard core. OpenBoard is the macOS app; this repository is the Windows
port. Both are MIT licensed.

## Before you start

- **Bugs:** open an issue with what you did, what you expected, and what happened. A screenshot
  helps for anything you see.
- **Features:** open an issue first, so we can agree it fits before you write it.
- **Small fixes** (typos, wording, a broken link) can go straight to a pull request.

## Making a change

1. Build it: `.\build.ps1` (see [Build from source](README.md#build-from-source)).
2. Rules and data changes go in the Rust core (`core/`), each with a test: `cargo test -p openboard-core`.
3. A new stored field needs a migration appended to `MIGRATIONS` in `core/src/db.rs`, so existing
   data keeps loading.
4. The window is `app/`: the Tauri shell in `app/src-tauri/` and the page in `app/ui/`.

The second half of `AGENTS.md` (Working on OpenWindow) is the map of the code and its rules;
it's written for AI agents, and it's just as useful for people.

Tests use their own store. They never touch your real data in `%APPDATA%\OpenWindow`.

## Pull requests

- One change per pull request, with a sentence on why.
- `cargo test --workspace` passes and `.\build.ps1` builds without warnings.
- The release notes are written from pull request titles, so make yours read well as a line in a
  changelog: "Add due-date reminders", not "fix stuff".

By contributing you agree that your work is released under the [MIT license](LICENSE).
