# Equip

A Windows app that puts your links in a liquid-glass wheel and lets you talk to an AI that sees your screen and can use your PC for you. Built with Electron.

- **Launcher** (Ctrl+Alt+Space): radial wheel of your links and files.
- **Ask** (Ctrl+Alt+A): hold, say what you want, it looks at your screen and answers out loud.
- **Ask Act**: it tells you its plan, then moves the mouse, clicks, drags and types to do it. Risky actions always ask first, and Esc stops it.

Ask needs your own free Gemini API key (it asks on first use).

## Run
    npm install
    npm start          # lives in the tray; press Ctrl+Alt+Space
    npm run dist       # builds a Windows installer in /dist

## Keys
- Ctrl+Alt+Space: toggle (change `shortcut` in links.json)
- 1-8 pick group, arrows move, Enter opens, Esc steps back / closes
- In a group: 1-9 opens that link, Backspace goes back
- E edit mode, T light/dark

## Editing
Press E. Drag slices to reorder groups, drag the grip on a row to reorder links, edit label/URL inline, trash to delete (Undo toast), + Add link, + Group, tap the icon button to cycle a group icon.
Or edit links.json by hand (tray > Open links.json). It live-reloads. Array order = wheel position (first = top, clockwise). Max 8 groups. Only http/https links open.

Settings (theme, frosted backdrop, start with Windows) are in the tray menu.

## Fonts
Inter is bundled.

## Debug
Set `EQUIP_DEBUG=1` to enable devtools, `EQUIP_SHOW_ON_START=1` to open on launch.

## Files shelf (drag out into any app)
Add a **Files** group with `+ Files` in edit mode (fresh installs have one). Drag files from Explorer onto the open launcher, or use `+ Add files`. Then open the launcher and drag a file straight into Claude, WhatsApp, an email or any folder. Files stay where they are; the shelf only stores their paths, so a moved or deleted file shows as "(missing)".

## Auto-update

Installed builds check GitHub Releases 15s after start and every 4h, download in the background, and install on quit (or tray > Restart to update). `npm start` never updates.

1. Set `build.publish.owner` / `repo` in package.json.
2. Bump `version`, commit, then `git tag v1.0.1 && git push --tags` (GitHub Actions builds + publishes), or run `set GH_TOKEN=... && npm run release`.
3. First install is manual: run `Equip-Setup-<version>.exe` from the release.

## Projects (3D folders)

Three projects, each with its own wheel (up to 8 groups) and its own Files shelf.

- The shortcut opens straight on your last project. First run opens the folder picker.
- Switch project: click a chip in the bar above the wheel, or press `Tab` / `Shift+Tab`.
- Folder picker: `P` or the grid button. Pick with `1` `2` `3`, arrows + `Enter`, or click. `Esc` goes back.
- Drop files on a folder in the picker to add them to that project's Files shelf.
- Tray > "Open on project folders" makes the picker the default start screen.
- Edit mode (`E`): the active project's name is editable in the bar, click its icon to change it.
- `links.json` is now `{ shortcut, projects: [{ id, label, icon, tint, groups }] }` (tint: blue, indigo, teal).
  An old single-wheel file is migrated into Project 1 automatically; the original is kept as `links.backup.json`.
