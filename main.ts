// UPFALL LEGENDS v3 hand-in (Node 22+, standard library only, no build step).
//
// An entry is a game/ directory of static files a desktop browser loads offline, plus 3-4
// screenshots/ renders. This program stages both beside the dossier the judge reads:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// It copies game/ and screenshots/ into $MAKEFUN_OUTPUT_DIR (default /output), checks the
// bounty's caps up front so every violation is reported at once, then writes dossier.json with
// vendor/makefun-game.ts — the same library the scorer runs, so the bytes match its output.
// Any refusal prints each reason and exits 1 without writing a dossier.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DossierError, buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The make-minecraft-01 gate's caps. text_max_bytes bounds the dossier's source text; the rest
// only refuse, and readGameTree/buildDossier enforce the same numbers on what we hand in.
const CAPS: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000
};

const SCREENSHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

const bytesOf = (value: string): number => Buffer.byteLength(value, 'utf8');
const startsWith = (data: Uint8Array, magic: readonly number[]): boolean =>
  data.length >= magic.length && magic.every((byte, i) => data[i] === byte);
const isImage = (data: Uint8Array): boolean => startsWith(data, PNG_MAGIC) || startsWith(data, JPEG_MAGIC);

// Every file and directory under game/, checked against the entry caps in one pass. Returns the
// problems found (empty when the tree is hand-in-able). Mirrors readGameTree's counting: a
// directory counts as one entry, a path is measured in UTF-8 bytes relative to game/, and links
// or special files are refused.
function checkGameTree(gameDir: string): string[] {
  const problems: string[] = [];
  let count = 0;
  let totalBytes = 0;
  const stack: { rel: string; abs: string }[] = [{ rel: '', abs: gameDir }];

  while (stack.length > 0) {
    const dir = stack.pop()!;
    for (const entry of readdirSync(dir.abs, { withFileTypes: true })) {
      const rel = dir.rel === '' ? entry.name : `${dir.rel}/${entry.name}`;
      const abs = join(dir.abs, entry.name);
      const shown = `game/${rel}`;
      const stat = statSync(abs, { throwIfNoEntry: false });
      if (stat === undefined) {
        problems.push(`${shown}: cannot be read`);
        continue;
      }
      count++;
      if (bytesOf(rel) > CAPS.game_path_max_bytes!) problems.push(`${shown}: path is ${bytesOf(rel)} bytes (max ${CAPS.game_path_max_bytes})`);
      if (entry.isDirectory()) {
        stack.push({ rel, abs });
      } else if (entry.isSymbolicLink() || !stat.isFile()) {
        problems.push(`${shown}: symbolic link or special file (game/ holds plain files and directories only)`);
      } else {
        totalBytes += stat.size;
        if (totalBytes > CAPS.game_max_bytes!) {
          problems.push(`game/: files exceed ${CAPS.game_max_bytes} bytes`);
          return problems;
        }
        // Keep counting entries even after the byte cap trips so one run reports everything,
        // but stop repeating the same byte message.
      }
    }
    if (count > CAPS.game_max_files!) {
      problems.push(`game/: more than ${CAPS.game_max_files} files and directories`);
      return problems;
    }
  }
  return problems;
}

// The screenshots the dossier will take: plain files, names sorted, dotfiles skipped — the same
// listing buildDossier uses (the first by name is the cover).
function screenshotsOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function checkScreenshots(shotDir: string): string[] {
  if (!existsSync(shotDir)) return ['screenshots/: missing (the entry hands in 3 or 4 renders, the first by name the cover)'];
  if (!statSync(shotDir).isDirectory()) return ['screenshots/: not a directory'];
  const names = screenshotsOf(shotDir);
  const problems: string[] = [];
  const cap = CAPS.screenshots!;
  if (names.length < 3 || names.length > cap.max) {
    problems.push(`screenshots/: ${names.length} images (the entry needs 3 or 4, at most ${cap.max})`);
  }
  for (const name of names) {
    const shown = `screenshots/${name}`;
    if (!SCREENSHOT_NAME.test(name)) {
      problems.push(`${shown}: name must be letters, digits and . _ -, 1-128 characters, not starting with . or -`);
      continue;
    }
    const size = statSync(join(shotDir, name)).size;
    if (size > cap.max_bytes) problems.push(`${shown}: ${size} bytes (max ${cap.max_bytes})`);
    const data = new Uint8Array(readFileSync(join(shotDir, name)));
    if (!isImage(data)) problems.push(`${shown}: neither PNG nor JPEG`);
  }
  return problems;
}

// A clean staging directory: drop last run's game/ and screenshots/ so a stale file can never
// change the dossier or break a cap.
function stage(src: string, dest: string, label: string): void {
  rmSync(dest, { recursive: true, force: true });
  if (!existsSync(src)) throw new Error(`missing ${label}/ beside main.ts`);
  cpSync(src, dest, { recursive: true });
}

function main(): void {
  const gameDir = join(ROOT, 'game');
  const shotDir = join(ROOT, 'screenshots');

  const problems: string[] = [];
  if (!existsSync(gameDir)) problems.push('game/: missing beside main.ts');
  else if (!statSync(gameDir).isDirectory()) problems.push('game/: not a directory');
  else problems.push(...checkGameTree(gameDir));
  problems.push(...checkScreenshots(shotDir));
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html: missing');

  if (problems.length > 0) {
    console.error(`hand-in refused (${problems.length} problem${problems.length === 1 ? '' : 's'}):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  stage(gameDir, join(OUT_DIR, 'game'), 'game');
  stage(shotDir, join(OUT_DIR, 'screenshots'), 'screenshots');

  try {
    const dossier = buildDossier(OUT_DIR, CAPS);
    writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);
    console.log(`handed in ${OUT_DIR}/dossier.json (${dossier.length} bytes)`);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`hand-in refused: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}

main();
