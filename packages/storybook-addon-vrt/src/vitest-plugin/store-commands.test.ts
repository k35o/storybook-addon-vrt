import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MARK_UNCAPTURED_COMMAND, SAVE_SCREENSHOT_COMMAND } from '../store';
import { createStoreCommands } from './store-commands';

const tmpDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tmpDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeStore() {
  const baseDir = await mkdtemp(path.join(tmpdir(), 'vrt-store-'));
  tmpDirs.push(baseDir);
  const actualDir = path.join(baseDir, 'actual');
  const uncapturedDir = path.join(baseDir, 'uncaptured');
  return {
    baseDir,
    actualDir,
    uncapturedDir,
    commands: createStoreCommands({ actualDir, uncapturedDir }),
  };
}

describe('store commands', () => {
  it('saves the decoded screenshot under the actual directory', async () => {
    const { actualDir, commands } = await makeStore();

    await commands[SAVE_SCREENSHOT_COMMAND](
      undefined,
      'src/button.stories.tsx/Primary.png',
      'aGVsbG8=',
    );

    await expect(
      readFile(path.join(actualDir, 'src/button.stories.tsx/Primary.png'), 'utf8'),
    ).resolves.toBe('hello');
  });

  it('records why a story was not captured under the uncaptured directory', async () => {
    const { uncapturedDir, commands } = await makeStore();

    await commands[MARK_UNCAPTURED_COMMAND](
      undefined,
      'src/button.stories.tsx/Primary.png',
      'vrt-skip',
    );

    await expect(
      readFile(path.join(uncapturedDir, 'src/button.stories.tsx/Primary.png.json'), 'utf8'),
    ).resolves.toBe('{"reason":"vrt-skip"}');
  });

  it('refuses a screenshot key that leaves the actual directory', async () => {
    const { baseDir, commands } = await makeStore();

    await expect(
      commands[SAVE_SCREENSHOT_COMMAND](undefined, '../escaped.png', 'aGVsbG8='),
    ).rejects.toThrow('[vrt] Refusing to write outside');
    await expect(readFile(path.join(baseDir, 'escaped.png'))).rejects.toThrow('ENOENT');
  });

  it('refuses a marker key that leaves the uncaptured directory', async () => {
    const { commands } = await makeStore();

    await expect(
      commands[MARK_UNCAPTURED_COMMAND](undefined, '../../escaped', 'vrt-skip'),
    ).rejects.toThrow('[vrt] Refusing to write outside');
  });
});
