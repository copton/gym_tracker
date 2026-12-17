#!/usr/bin/env node
// REPL driver for gym_tracker: headless Chrome via playwright-core, one command per stdin line.
// Usage: node .claude/skills/run-gym-tracker/driver.mjs <<'EOF' ... EOF   (see SKILL.md for the commands)
// Env: URL (default http://localhost:5173/), OUT (screenshot dir, default /tmp/gym_tracker-shots), HEADED=1.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright-core';

const BASE = process.env.URL ?? 'http://localhost:5173/';
const OUT = resolve(process.env.OUT ?? '/tmp/gym_tracker-shots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED });
// Phone-sized, like the real use. A fresh context: empty IndexedDB, so import a program first.
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', (d) => {
  console.log(`  (dialog accepted: ${d.message()})`);
  d.accept();
});
page.setDefaultTimeout(5000);

const norm = (s) => s.replace(/[★⋯]/g, '').replace(/\s+/g, ' ').trim();

/** Tree rows in DOM order: depth, tag (e.g. 1a), label (without ★), sub line, starred. */
const treeRows = () =>
  page.$$eval('.tree-row', (rows) =>
    rows.map((r, i) => ({
      i,
      depth: Number(r.style.getPropertyValue('--depth')),
      tag: r.querySelector('.t')?.textContent ?? '',
      label: (r.querySelector('.v')?.textContent ?? '').replace('★', '').trim(),
      sub: r.querySelector('.sub')?.textContent ?? '',
      star: !!r.querySelector('.star'),
    })),
  );

/** Resolve "Split C / Row / cable": each segment is searched among the descendants of the previous one. */
async function findRow(path) {
  const rows = await treeRows();
  let lo = 0, hi = rows.length, hit = null;
  for (const seg of path.split('/').map((s) => s.trim())) {
    const within = rows.slice(lo, hi).filter((r) => !hit || r.depth > hit.depth);
    hit = within.find((r) => r.label === seg);
    if (!hit) throw new Error(`no tree row "${seg}" (path "${path}")`);
    lo = hit.i + 1;
    const end = rows.slice(lo).find((r) => r.depth <= hit.depth);
    hi = end ? end.i : rows.length;
  }
  return hit;
}

const commands = {
  /** nav [#hash]: open the app (or a tab: #workout, #program, #more). */
  nav: async (hash = '') => {
    await page.goto(new URL(hash, BASE).href);
    await page.waitForSelector('nav, main, .card');
  },
  /** import <file.json>: More → Program data → Import, replacing the program. */
  import: async (file) => importFile(0, file, '#program'),
  /** import-workouts <file.json>: More → Workouts → Import, replacing all workouts. */
  'import-workouts': async (file) => importFile(1, file, '#workout'),
  /** rows: print the Program tree (expand first to see everything). */
  rows: async () => {
    for (const r of await treeRows()) {
      console.log(`${'  '.repeat(r.depth)}${r.tag ? r.tag + ' ' : ''}${r.star ? '★ ' : ''}${r.label}${r.sub ? `  — ${r.sub}` : ''}`);
    }
  },
  /** tap <path>: open the sheet of a tree row, e.g. "Split C / Row / cable". */
  tap: async (path) => {
    const r = await findRow(path);
    await page.locator('.tree-row .node').nth(r.i).click();
    await page.waitForSelector('.sheet');
  },
  /** click <selector>: Playwright selector, e.g. text=Expand all, button:has-text("Prefer"). */
  click: async (sel) => page.locator(sel).first().click(),
  /** fill <selector> -> <text> */
  fill: async (arg) => {
    const [sel, text] = pair(arg);
    await page.locator(sel).first().fill(text);
  },
  /** select <selector> -> <option label>, e.g. select .sheet .pref select >> nth=1 -> Bent over */
  select: async (arg) => {
    const [sel, label] = pair(arg);
    await page.locator(sel).first().selectOption({ label });
  },
  press: async (key) => page.keyboard.press(key),
  /** wait <selector> */
  wait: async (sel) => page.waitForSelector(sel),
  /** text [selector]: print visible text (default: the open sheet, else the page). */
  text: async (sel) => {
    const s = sel ?? ((await page.locator('.sheet').count()) ? '.sheet' : 'body');
    console.log((await page.locator(s).first().innerText()).replace(/\n+/g, ' | '));
  },
  /**
   * ss <name> [full]: screenshot to $OUT/<name>.png. Viewport only by default: with "full" the page is stitched
   * and the fixed-position sheet lands mid-image, so use full only for the tree with no sheet open.
   */
  ss: async (arg = 'shot') => {
    const [name, full] = arg.split(/\s+/);
    const path = `${OUT}/${name}.png`;
    await page.screenshot({ path, fullPage: full === 'full' });
    console.log(path);
  },
  /** eval <js>: evaluate in the page, print the result as JSON. */
  eval: async (js) => console.log(JSON.stringify(await page.evaluate(js))),
  /** errors: console errors and uncaught exceptions so far. */
  errors: async () => console.log(errors.length ? errors.join('\n') : 'no errors'),
  quit: async () => {
    await browser.close();
    process.exit(errors.length ? 1 : 0);
  },
};

/** Import through the nth file input on the More tab (0: program, 1: workouts), then open `then`. */
async function importFile(nth, file, then) {
  await page.goto(new URL('#more', BASE).href);
  await page.locator('input[type=file]').nth(nth).setInputFiles(resolve(file));
  await page.waitForSelector('text=/Imported|Import failed|Import refused/');
  console.log(norm(await page.locator('text=/Imported|Import failed|Import refused/').first().innerText()));
  await page.goto(new URL(then, BASE).href);
}

/** "selector -> value" */
function pair(arg = '') {
  const at = arg.lastIndexOf(' -> ');
  if (at < 0) throw new Error('expected "<selector> -> <value>"');
  return [arg.slice(0, at).trim(), arg.slice(at + 4).trim()];
}

// Each line: a command, then the rest of the line as its one argument (no quoting needed).
for await (const raw of createInterface({ input: process.stdin })) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [, cmd, rest] = line.match(/^(\S+)\s*(.*)$/);
  const argv = rest ? [rest] : [];
  console.log(`> ${line}`);
  if (!commands[cmd]) {
    console.log(`  unknown command; one of: ${Object.keys(commands).join(', ')}`);
    continue;
  }
  try {
    await commands[cmd](...argv);
  } catch (e) {
    console.log(`  ERROR: ${e.message.split('\n')[0]}`);
  }
}
await commands.quit();
