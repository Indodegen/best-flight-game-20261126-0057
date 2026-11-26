// Senja — Golden Hour Flight: Airbus A320, a make.fun program/v1 entry.
//
// The deliverable is static files under game/ (index.html + game.js,
// Three.js vendored as game/three.min.js): no build step, no network.
// This program hands it in: it mirrors game/ and screenshots/ into the
// output directory and writes dossier.json there with the vendored
// make.fun library. The grader reads /output; outside its container,
// MAKEFUN_OUTPUT_DIR stands in for it:
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// Where the entry lives, and where the hand-in goes.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const handIn = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Mirror one tree (game/ or screenshots/) into the hand-in directory.
function mirrorTree(name: string): void {
  const from = join(repoRoot, name);
  if (!existsSync(from)) return;
  cpSync(from, join(handIn, name), { recursive: true });
}

mkdirSync(handIn, { recursive: true });
mirrorTree('game');
mkdirSync(join(handIn, 'screenshots'), { recursive: true });
mirrorTree('screenshots');

// The scorer's own caps (reference/gate.json): only text_max_bytes
// shapes the dossier bytes. The rest refuse an entry the scorer would
// refuse — more than 4 screenshots or one over 256 KiB; more than 993
// files in game/ or 48 MiB of game files in all; a path under game/
// over 1000 bytes — so they are passed through unchanged.
writeFileSync(
  join(handIn, 'dossier.json'),
  buildDossier(handIn, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
