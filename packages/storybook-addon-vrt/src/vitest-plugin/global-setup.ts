import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { TestProject } from 'vitest/node';
import type { VrtRuntimeOptions } from '../types';
import { ranEveryStory } from './selection';

function writeRunManifest(baseDir: string, manifest: Record<string, unknown>): Promise<void> {
  return writeFile(path.join(baseDir, 'run.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function ranEveryStoryOf(project: TestProject): Promise<boolean> {
  const { testFiles } = await project.globTestFiles();
  const modules = project.vitest.state
    .getTestModules()
    .filter((module) => module.project === project)
    .map((module) => ({
      moduleId: module.moduleId,
      testModes: [...module.children.allTests()].map((test) => test.options.mode),
    }));
  return ranEveryStory({ testFiles, modules });
}

async function markRunPartial(baseDir: string): Promise<void> {
  const manifest = JSON.parse(await readFile(path.join(baseDir, 'run.json'), 'utf8')) as {
    mode?: string;
  };
  if (manifest.mode !== 'full') return;
  await writeRunManifest(baseDir, { ...manifest, mode: 'partial' });
}

/**
 * Runs once per VRT-enabled `vitest run`: starts from a clean actual/diff/
 * uncaptured slate so a partial run's `.vrt/actual` only ever holds this run's
 * captures. When `svrt run` drives the run it prepares this state itself
 * (before Vitest starts, so a zero-selection `--changed` run is still clean)
 * and sets `__VRT_SETUP_DONE__`, so this hook stands down to avoid a double
 * wipe and to preserve svrt's mode-aware run.json.
 *
 * Either way, the teardown marks a full run partial when Vitest left stories
 * out: only Vitest knows what its filters (file paths, `-t`, `--shard`) selected.
 */
export default async function globalSetup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const raw = project.config.env?.['__VRT_OPTIONS__'] ?? process.env['__VRT_OPTIONS__'];
  if (raw === undefined || raw === '') return undefined;
  const options = JSON.parse(raw) as VrtRuntimeOptions;
  if (!process.env['__VRT_SETUP_DONE__']) {
    await Promise.all([
      rm(options.actualDir, { recursive: true, force: true }),
      rm(options.diffDir, { recursive: true, force: true }),
      rm(options.uncapturedDir, { recursive: true, force: true }),
    ]);
    await mkdir(options.baseDir, { recursive: true });
    await writeRunManifest(options.baseDir, {
      version: 2,
      mode: 'full',
      createdAt: new Date().toISOString(),
    });
  }
  return async () => {
    // globalSetup gets the project that declares the browser instances, but
    // the tests run in one project per instance, which inherit its env.
    const projects = project.vitest.projects.filter(
      (candidate) => candidate.config.env?.['__VRT_OPTIONS__'] === raw,
    );
    const ran = await Promise.all(projects.map(ranEveryStoryOf));
    if (!ran.every(Boolean)) await markRunPartial(options.baseDir);
  };
}
