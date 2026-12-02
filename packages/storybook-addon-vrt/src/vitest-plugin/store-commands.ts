import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MARK_UNCAPTURED_COMMAND, SAVE_SCREENSHOT_COMMAND } from '../store';
import type { VrtUncapturedReason } from '../types';

type StoreDirs = {
  actualDir: string;
  uncapturedDir: string;
};

async function writeInside(dir: string, relative: string, content: string | Buffer): Promise<void> {
  const target = path.resolve(dir, relative);
  if (!target.startsWith(path.resolve(dir) + path.sep)) {
    throw new Error(`[vrt] Refusing to write outside ${dir}: ${relative}`);
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

/**
 * The capture hook's only way to the disk. Vitest's built-in `writeFile`
 * command is not an option: `@storybook/addon-vitest` turns `api.allowWrite`
 * off for its browser project from Storybook 11 on. These commands write
 * nothing but VRT output, so they need no such permission from the user.
 */
export function createStoreCommands({ actualDir, uncapturedDir }: StoreDirs) {
  return {
    [SAVE_SCREENSHOT_COMMAND]: (_context: unknown, key: string, base64: string): Promise<void> =>
      writeInside(actualDir, key, Buffer.from(base64, 'base64')),
    [MARK_UNCAPTURED_COMMAND]: (
      _context: unknown,
      key: string,
      reason: VrtUncapturedReason,
    ): Promise<void> => writeInside(uncapturedDir, `${key}.json`, JSON.stringify({ reason })),
  };
}
