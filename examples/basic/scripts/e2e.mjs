#!/usr/bin/env node
// Hermetic end-to-end check of capture → compare → approve. It commits no
// pixel baselines: the baseline is created from the run itself, so the test
// is independent of the OS/font rendering it runs on.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vrtDir = path.join(root, '.vrt');
const actualDir = path.join(vrtDir, 'actual');
const expectedDir = path.join(vrtDir, 'expected');

// Resolve the CLI through the package exports instead of the `svrt` bin:
// pnpm only links workspace bins whose target exists at install time, and
// in CI the install happens before the build.
const require = createRequire(import.meta.url);
const cliPath = path.join(
  path.dirname(require.resolve('storybook-addon-vrt/package.json')),
  'dist',
  'cli.mjs',
);

function run(command, args, env = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  return result.status ?? 1;
}

function svrt(...args) {
  return run('node', [cliPath, ...args]);
}

function fail(message) {
  console.error(`e2e: FAILED — ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

// Storybook derives story names from export names ("MaskedTimestamp" →
// "Masked Timestamp"), and the capture hook replaces spaces with hyphens.
const KEYS = {
  primary: 'src/button.stories.tsx/Primary.png',
  clicked: 'src/button.stories.tsx/Clicked.png',
  skipped: 'src/button.stories.tsx/Skipped-In-Vrt.png',
  cardDefault: 'src/card.stories.tsx/Default.png',
  cardMasked: 'src/card.stories.tsx/Masked-Timestamp.png',
  cardOnly: 'src/card.stories.tsx/Card-Only.png',
  install: 'src/code-block.stories.tsx/Install.png',
  longListing: 'src/code-block.stories.tsx/Long-Listing.png',
  installAfterLongListing: 'src/code-block.stories.tsx/Install-After-Long-Listing.png',
};

function readActual(key) {
  return readFileSync(path.join(actualDir, key));
}

function pngWidth(png) {
  return png.readUInt32BE(16); // IHDR width
}

function pngHeight(png) {
  return png.readUInt32BE(20); // IHDR height
}

// 1. Capture every story.
rmSync(vrtDir, { recursive: true, force: true });
assert(
  run('pnpm', ['exec', 'vitest', 'run', '--project=storybook'], { VRT: '1' }) === 0,
  'vitest capture run must succeed',
);
for (const key of [
  KEYS.primary,
  KEYS.clicked,
  KEYS.cardDefault,
  KEYS.cardMasked,
  KEYS.cardOnly,
  KEYS.install,
  KEYS.longListing,
  KEYS.installAfterLongListing,
]) {
  assert(existsSync(path.join(actualDir, key)), `missing actual screenshot: ${key}`);
}
assert(
  !existsSync(path.join(actualDir, KEYS.skipped)),
  'story with parameters.vrt.skip must not be captured',
);

// `parameters.vrt.capture` narrows the screenshot to the matched element.
assert(
  pngWidth(readActual(KEYS.cardOnly)) < pngWidth(readActual(KEYS.cardDefault)),
  `${KEYS.cardOnly} must capture the card alone, not the whole page`,
);

// Capturing a story taller than the viewport must not change how the next
// story on the same page renders a generic font family (`monospace`).
assert(
  pngHeight(readActual(KEYS.longListing)) > pngHeight(readActual(KEYS.install)),
  `${KEYS.longListing} must be captured beyond the viewport`,
);
assert(
  readActual(KEYS.installAfterLongListing).equals(readActual(KEYS.install)),
  `${KEYS.installAfterLongListing} must render exactly like ${KEYS.install}`,
);

// 2. Promote everything to baseline → compare must pass.
cpSync(actualDir, expectedDir, { recursive: true });
assert(svrt('compare') === 0, 'compare against identical baseline must pass');

// 3. Simulate a change, a new story and a removed story.
copyFileSync(path.join(expectedDir, KEYS.cardDefault), path.join(expectedDir, KEYS.primary)); // baseline now differs from actual → changed
rmSync(path.join(expectedDir, KEYS.clicked)); // actual without baseline → added
copyFileSync(
  path.join(expectedDir, KEYS.cardDefault),
  path.join(expectedDir, 'src/card.stories.tsx/Ghost.png'),
); // baseline without actual → removed (full run)

const exitCode = svrt('compare');
assert(exitCode === 1, `compare with differences must exit 1 (got ${exitCode})`);

const report = JSON.parse(readFileSync(path.join(vrtDir, 'report.json'), 'utf8'));
assert(report.summary.changed === 1, `expected 1 changed, got ${report.summary.changed}`);
assert(report.summary.added === 1, `expected 1 added, got ${report.summary.added}`);
assert(report.summary.removed === 1, `expected 1 removed, got ${report.summary.removed}`);
assert(existsSync(path.join(vrtDir, 'report.html')), 'report.html must be written');

const changed = report.items.find((item) => item.status === 'changed');
assert(changed?.key === KEYS.primary, `changed item must be ${KEYS.primary}`);
assert(
  existsSync(path.join(vrtDir, changed.paths.diff)),
  'diff image must be written for the changed item',
);

// 4. Approve without --prune keeps the orphaned baseline (safety default).
assert(svrt('approve') === 0, 'approve must succeed');
assert(
  existsSync(path.join(expectedDir, 'src/card.stories.tsx/Ghost.png')),
  'approve without --prune must keep orphaned baselines',
);
assert(svrt('compare') === 1, 'compare must still fail while the orphan remains');

// 5. Approve with --prune removes it → compare passes again.
assert(svrt('approve', '--prune') === 0, 'approve --prune must succeed');
assert(
  !existsSync(path.join(expectedDir, 'src/card.stories.tsx/Ghost.png')),
  'approve --prune must delete orphaned baselines',
);
assert(svrt('compare') === 0, 'compare after approve --prune must pass');

function readReport() {
  return JSON.parse(readFileSync(path.join(vrtDir, 'report.json'), 'utf8'));
}

function assertPartial(label, carried) {
  const { run: runInfo, summary } = readReport();
  assert(runInfo.mode === 'partial', `${label}: expected a partial run, got ${runInfo.mode}`);
  assert(summary.removed === 0, `${label}: expected 0 removed, got ${summary.removed}`);
  assert(
    summary.carried === carried,
    `${label}: expected ${carried} carried, got ${summary.carried}`,
  );
}

assert(svrt('run', '--', 'src/button.stories.tsx') === 0, 'a run of one file must pass');
assertPartial('file filter', 6);
assert(svrt('run', '--', '-t', 'Primary') === 0, 'a run of one story must pass');
assertPartial('-t', 7);
assert(svrt('approve', '--prune') === 2, 'approve --prune after a partial run must refuse');
assert(
  existsSync(path.join(expectedDir, KEYS.cardDefault)),
  'a refused prune must keep the baselines of the stories the run left out',
);

assert(
  run('pnpm', ['exec', 'vitest', 'run', '--project=storybook', 'src/card.stories.tsx'], {
    VRT: '1',
  }) === 0,
  'a filtered vitest capture must succeed',
);
assert(svrt('compare') === 0, 'compare after a filtered capture must pass');
assertPartial('filtered vitest run', 5);

assert(svrt('run') === 0, 'a full svrt run must pass');
assert(readReport().run.mode === 'full', 'a run of every story must be compared as full');

console.info('e2e: all assertions passed');
