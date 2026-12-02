import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { approve } from './approve';
import type { ResolvedVrtConfig, VrtRunMode } from './types';

const tmpDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tmpDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeFixture(files: {
  expected?: Record<string, string>;
  actual?: Record<string, string>;
  uncaptured?: Record<string, string>;
  runMode?: VrtRunMode;
}): Promise<ResolvedVrtConfig> {
  const root = await mkdtemp(path.join(tmpdir(), 'vrt-approve-'));
  tmpDirs.push(root);
  const baseDir = path.join(root, '.vrt');
  const config: ResolvedVrtConfig = {
    enabled: true,
    root,
    baseDir,
    expectedDir: path.join(baseDir, 'expected'),
    actualDir: path.join(baseDir, 'actual'),
    diffDir: path.join(baseDir, 'diff'),
    uncapturedDir: path.join(baseDir, 'uncaptured'),
    browserNameSuffix: false,
    stability: { retries: 5, interval: 100, disableAnimations: true },
    threshold: 0.1,
    allowedMismatchedPixels: undefined,
    allowedMismatchedPixelRatio: undefined,
    failOn: ['changed', 'added', 'removed'],
    fullRunTriggers: ['**/.storybook/**'],
    project: 'storybook',
  };
  for (const [dir, entries] of [
    [config.expectedDir, files.expected ?? {}],
    [config.actualDir, files.actual ?? {}],
  ] as const) {
    for (const [key, content] of Object.entries(entries)) {
      const filePath = path.join(dir, ...key.split('/'));
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, content);
    }
  }
  for (const [key, reason] of Object.entries(files.uncaptured ?? {})) {
    const filePath = path.join(config.uncapturedDir, ...`${key}.json`.split('/'));
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify({ reason }));
  }
  if (files.runMode !== undefined) {
    await mkdir(baseDir, { recursive: true });
    await writeFile(path.join(baseDir, 'run.json'), JSON.stringify({ mode: files.runMode }));
  }
  return config;
}

describe('approve', () => {
  it('copies every actual over expected and keeps orphaned baselines by default', async () => {
    const config = await makeFixture({
      expected: { 'a/changed.png': 'old', 'a/gone.png': 'orphan' },
      actual: { 'a/changed.png': 'new', 'b/added.png': 'fresh' },
    });

    const result = await approve(config);

    expect(result).toEqual({
      copied: ['a/changed.png', 'b/added.png'],
      deleted: [],
      orphans: ['a/gone.png'],
    });
    expect(await readFile(path.join(config.expectedDir, 'a/changed.png'), 'utf8')).toBe('new');
    expect(await readFile(path.join(config.expectedDir, 'b/added.png'), 'utf8')).toBe('fresh');
    expect(existsSync(path.join(config.expectedDir, 'a/gone.png'))).toBe(true);
  });

  it('deletes orphaned baselines with prune', async () => {
    const config = await makeFixture({
      expected: { 'a/changed.png': 'old', 'a/gone.png': 'orphan' },
      actual: { 'a/changed.png': 'new' },
    });

    const result = await approve(config, { prune: true });

    expect(result).toEqual({
      copied: ['a/changed.png'],
      deleted: ['a/gone.png'],
      orphans: [],
    });
    expect(existsSync(path.join(config.expectedDir, 'a/gone.png'))).toBe(false);
  });

  it.each(['partial', 'changed'] as const)(
    'refuses to prune after a %s run and leaves every file as it was',
    async (runMode) => {
      const config = await makeFixture({
        expected: { 'a/changed.png': 'old', 'a/gone.png': 'orphan' },
        actual: { 'a/changed.png': 'new' },
        runMode,
      });

      await expect(approve(config, { prune: true })).rejects.toThrow(
        `--prune needs a full run, but the last run was ${runMode}`,
      );
      expect(await readFile(path.join(config.expectedDir, 'a/changed.png'), 'utf8')).toBe('old');
      expect(existsSync(path.join(config.expectedDir, 'a/gone.png'))).toBe(true);
    },
  );

  it('prunes after a full run', async () => {
    const config = await makeFixture({
      expected: { 'a/gone.png': 'orphan' },
      runMode: 'full',
    });

    const result = await approve(config, { prune: true });

    expect(result).toEqual({ copied: [], deleted: ['a/gone.png'], orphans: [] });
  });

  it('restricts both copies and pruning to keys matching the filter', async () => {
    const config = await makeFixture({
      expected: { 'a/gone.png': 'orphan', 'b/gone.png': 'orphan' },
      actual: { 'a/new.png': 'fresh', 'b/new.png': 'fresh' },
    });

    const result = await approve(config, { filter: 'a/**', prune: true });

    expect(result).toEqual({ copied: ['a/new.png'], deleted: ['a/gone.png'], orphans: [] });
    expect(existsSync(path.join(config.expectedDir, 'b/new.png'))).toBe(false);
    expect(existsSync(path.join(config.expectedDir, 'b/gone.png'))).toBe(true);
  });

  it('never prunes a baseline whose story ran but was intentionally not captured', async () => {
    const config = await makeFixture({
      expected: { 'flaky.png': 'baseline' },
      uncaptured: { 'flaky.png': 'vrt-skip' },
    });

    const result = await approve(config, { prune: true });

    expect(result).toEqual({ copied: [], deleted: [], orphans: [] });
    expect(existsSync(path.join(config.expectedDir, 'flaky.png'))).toBe(true);
  });

  it('reports operations without touching files in dry-run mode', async () => {
    const config = await makeFixture({
      expected: { 'gone.png': 'orphan' },
      actual: { 'new.png': 'fresh' },
    });

    const result = await approve(config, { prune: true, dryRun: true });

    expect(result).toEqual({ copied: ['new.png'], deleted: ['gone.png'], orphans: [] });
    expect(existsSync(path.join(config.expectedDir, 'new.png'))).toBe(false);
    expect(existsSync(path.join(config.expectedDir, 'gone.png'))).toBe(true);
  });
});
