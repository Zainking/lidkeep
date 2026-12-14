#!/usr/bin/env node
// Builds the landing page into site/dist.
//
// The point: everything factual on the page is read out of the repo, so the
// site cannot drift from the docs. Change the version in bin/lidkeep or the
// install command in README.md and the next deploy picks it up.

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');

const read = (p) => readFileSync(join(root, p), 'utf8');

// ── 1. Version, straight from the script itself ────────────────────────────
const script = read('bin/lidkeep');
const versionMatch = script.match(/^VERSION="([^"]+)"/m);
if (!versionMatch) {
  throw new Error('bin/lidkeep has no VERSION="..." line — cannot build');
}
const version = versionMatch[1];

// ── 2. Install commands, straight from the README ──────────────────────────
const readme = read('README.md');
const cloneLine = readme.match(/git clone (\S+)/);
// The README may carry the .git suffix already; normalise so the template can
// append it unconditionally without producing ...lidkeep.git.git
const repoUrl = (cloneLine ? cloneLine[1] : 'https://github.com/Zainking/lidkeep')
  .replace(/\.git$/, '');

// ── 3. Battery floor and interval, so the copy matches the code ────────────
const floor = (script.match(/^BATT_FLOOR=(\d+)/m) || [, '20'])[1];
const interval = (script.match(/^INTERVAL=(\d+)/m) || [, '20'])[1];

// ── 4. Render ──────────────────────────────────────────────────────────────
let html = read('site/template.html');

const vars = {
  '{{VERSION}}': version,
  '{{REPO_URL}}': repoUrl,
  '{{BATT_FLOOR}}': floor,
  '{{INTERVAL}}': interval,
  '{{BUILD_DATE}}': new Date().toISOString().slice(0, 10),
};

for (const [k, v] of Object.entries(vars)) {
  html = html.split(k).join(v);
}

// Fail loudly if a placeholder survived — silent drift is the thing this
// whole build step exists to prevent.
const leftover = html.match(/\{\{[A-Z_]+\}\}/g);
if (leftover) {
  throw new Error(`Unreplaced placeholders: ${[...new Set(leftover)].join(', ')}`);
}

mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), html);

// ── 5. Static assets ───────────────────────────────────────────────────────
for (const f of ['social-preview.png']) {
  const src = join(root, 'assets', f);
  if (existsSync(src)) copyFileSync(src, join(dist, f));
}

// ── 6. Pages Functions ─────────────────────────────────────────────────────
// Cloudflare Pages picks up a `functions/` directory sitting next to the
// assets root, so it has to be copied into dist as well.
const fnSrc = join(here, 'functions');
if (existsSync(fnSrc)) {
  cpSync(fnSrc, join(dist, 'functions'), { recursive: true });
}

console.log(`built site/dist — v${version}, floor ${floor}%, interval ${interval}s`);
