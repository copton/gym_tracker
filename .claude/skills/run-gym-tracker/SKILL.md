---
name: run-gym-tracker
description: Run, start, drive and screenshot the gym_tracker web app (Svelte PWA). Use when asked to run the app, try a UI change in a real browser, take a screenshot of the Program tree or a sheet, import a program file, or check that the program model / import format works end to end.
---

gym_tracker is a phone web app (Svelte 5 + Vite) that stores everything in the browser's IndexedDB. An agent drives it
with `.claude/skills/run-gym-tracker/driver.mjs`: a stdin REPL around headless Chrome (playwright-core) with
app-aware commands (`import`, `rows`, `tap Split A / Row`). Paths below are relative to the repo root.

Verified on macOS with Google Chrome installed and Node 26. Not tried on Linux.

## Setup

```bash
npm install          # includes playwright-core (no browser download; it drives the installed Chrome)
```

## Dev server

Reuse one that is already running; start one only if not:

```bash
curl -sf http://localhost:5173/ >/dev/null && echo up
```

If it is not up, start it in the background (Bash `run_in_background`), then poll:

```bash
npx vite --port 5174 --strictPort --bypass-lock
timeout 30 bash -c 'until curl -sf http://localhost:5174/ >/dev/null; do sleep 1; done'
```

Stop only a server you started: `lsof -ti:5174 -sTCP:LISTEN | xargs kill`.

## Run (agent path)

A fresh browser profile starts with an **empty program**, so import one first. `sample-program.json` (next to this
file) has "Row" and "Squat / quads" in two splits with two exercises each, and one per-split preference.

```bash
URL=http://localhost:5173/ OUT=/tmp/gym_tracker-shots node .claude/skills/run-gym-tracker/driver.mjs <<'EOF'
import .claude/skills/run-gym-tracker/sample-program.json
click text=Expand all
rows
tap Split A / Row
select .sheet .pref select >> nth=0 -> Bent over
ss slot-sheet
press Escape
tap Split B / Row / Cable
click button:has-text("Prefer in split B")
text
press Escape
rows
ss tree full
errors
quit
EOF
```

Each line is a command followed by one argument: the rest of the line, no quoting. Screenshots go to `$OUT`
(default `/tmp/gym_tracker-shots`); the driver prints each path. Exit code is 1 if the page logged errors.
`URL` defaults to `http://localhost:5173/`; `HEADED=1` shows the browser.

| command | what it does |
|---|---|
| `import <file>` | More → Import (accepts the confirm dialog), then back to the Program tab |
| `nav [#program\|#more]` | open the app or a tab |
| `rows` | print the Program tree: indentation = depth, `1b` position, `★` preferred exercise, `— sub line` |
| `tap <A / B / C>` | open the sheet of a tree row by label path, e.g. `Split B / Row / Cable` or `Unused / Calves` |
| `click <selector>` | Playwright selector: `text=Expand all`, `button:has-text("Rename")` |
| `fill <selector> -> <text>` | type into an input |
| `select <selector> -> <label>` | choose an option by its label |
| `press <key>` | e.g. `Escape` (closes the sheet) |
| `wait <selector>` | wait up to 5 s |
| `text [selector]` | print visible text, `\|`-separated; default: the open sheet, else the page |
| `ss <name> [full]` | screenshot; `full` stitches the whole page |
| `eval <js>` | evaluate in the page, print JSON |
| `errors` | console errors and exceptions so far |
| `quit` | close (also happens at end of input) |

To try your own data, `import` an exported file instead (e.g. `tmp/gym-program-*.json`, gitignored).

## Direct invocation (model and import format)

Most changes touch [src/lib/program.ts](src/lib/program.ts). Node runs the TypeScript directly; it only uses
`import type` from other files:

```bash
node -e "import('./src/lib/program.ts').then(P => { const d = P.programFromJson(require('fs').readFileSync('.claude/skills/run-gym-tracker/sample-program.json','utf8')); console.log(d.splits[1].supersets[0].slots) })"
```

## Test

```bash
npm run check && npm test && npm run build
```

Same as CI ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)).

## Gotchas

- **The program lives in the browser profile.** The driver's profile is fresh every run: empty program, nothing
  shared with your own browser. Always `import` first.
- **Changing the stored format bumps `DB_VERSION`** in `src/lib/db.ts`, which wipes the stored program on next load
  (there is no production data yet). Raising the file `VERSION` in `program.ts` means old exports no longer import:
  migrate them (`sample-program.json` too).
- **Tree rows are hard to target with CSS:** labels repeat ("Cable" in several slots, a slot in several splits), and
  `:has-text("Row")` also matches "upright rows". Use `tap` with a label path.
- **The sheet covers the tree.** `press Escape` (or `click text=Done`) before tapping the next row.
- **Full-page screenshots draw the fixed sheet mid-image.** Use plain `ss` while a sheet is open.
- **`text`/`click` on something absent waits 5 s and prints `ERROR: … Timeout`.** The run continues; a missing
  optional element (e.g. a second context line) is not a failure.
- **Confirm dialogs (import over a program, delete) are accepted automatically** and echoed as `(dialog accepted: …)`.

## Troubleshooting

- **`Error: Found another Vite dev process for this project at http://localhost:5173/`** (plugin `vite:command-lock`)
  when running `npm run dev`: a dev server for this repo is already running. Use it, or pass `--bypass-lock` with
  another port as above.
- **`Unexpected token "" while parsing css selector`**: an argument got split. Each command takes the rest of the
  line verbatim. Don't wrap it in quotes; `fill`/`select` separate selector and value with ` -> `.
