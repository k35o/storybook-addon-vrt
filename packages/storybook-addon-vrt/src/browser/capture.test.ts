import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VrtRuntimeOptions } from '../types';
import { MARK_UNCAPTURED_COMMAND, SAVE_SCREENSHOT_COMMAND } from '../store';
import { FIT_VIEWPORT_COMMAND, RESTORE_VIEWPORT_COMMAND } from '../viewport';

const browser = vi.hoisted(() => ({
  screenshot: vi.fn<(options: { save: boolean }) => Promise<string>>(),
  saveScreenshot: vi.fn<(key: string, base64: string) => Promise<void>>(),
  markUncaptured: vi.fn<(key: string, reason: string) => Promise<void>>(),
  fitViewport: vi.fn<(selector: string) => Promise<{ width: number; height: number } | null>>(),
  restoreViewport: vi.fn<(size: { width: number; height: number }) => Promise<void>>(),
}));

vi.mock('vitest/browser', () => ({
  page: { screenshot: browser.screenshot },
  server: {
    browser: 'chromium',
    commands: {
      [SAVE_SCREENSHOT_COMMAND]: browser.saveScreenshot,
      [MARK_UNCAPTURED_COMMAND]: browser.markUncaptured,
      [FIT_VIEWPORT_COMMAND]: browser.fitViewport,
      [RESTORE_VIEWPORT_COMMAND]: browser.restoreViewport,
    },
  },
}));

const options: VrtRuntimeOptions = {
  root: '/project',
  baseDir: '/project/.vrt',
  actualDir: '/project/.vrt/actual',
  diffDir: '/project/.vrt/diff',
  uncapturedDir: '/project/.vrt/uncaptured',
  browserNameSuffix: false,
  stability: { retries: 5, interval: 0, disableAnimations: false },
};

type TaskOverrides = {
  id?: string;
  result?: { state: string; errors?: unknown[] };
};

function storyContext({
  id = 'task-default',
  result = { state: 'pass' },
}: TaskOverrides = {}): unknown {
  return {
    story: { id: 'tall--default', parameters: {} },
    task: {
      id,
      name: 'Default',
      mode: 'run',
      result,
      file: { filepath: '/project/src/tall.stories.tsx' },
    },
  };
}

async function capture(
  overrides: TaskOverrides = {},
  testIdByKey: Map<string, string> = new Map(),
): Promise<void> {
  const { captureStory } = await import('./capture');
  await captureStory(storyContext(overrides), options, testIdByKey);
}

describe('captureStory', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } });
    browser.screenshot.mockResolvedValue('same-shot');
    browser.saveScreenshot.mockResolvedValue(undefined);
    browser.markUncaptured.mockResolvedValue(undefined);
    browser.restoreViewport.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('restores the viewport from before the first fit, once', async () => {
    browser.fitViewport
      .mockResolvedValueOnce({ width: 1200, height: 900 })
      .mockResolvedValue({ width: 1200, height: 1704 });

    await capture();

    expect(browser.fitViewport).toHaveBeenCalledTimes(2);
    expect(browser.restoreViewport).toHaveBeenCalledExactlyOnceWith({ width: 1200, height: 900 });
  });

  it('restores the viewport when a screenshot fails', async () => {
    browser.fitViewport.mockResolvedValue({ width: 1200, height: 900 });
    const error = new Error('screenshot failed');
    browser.screenshot.mockRejectedValue(error);

    await expect(capture()).rejects.toBe(error);

    expect(browser.restoreViewport).toHaveBeenCalledExactlyOnceWith({ width: 1200, height: 900 });
  });

  it('leaves the viewport alone when the target already fits', async () => {
    browser.fitViewport.mockResolvedValue(null);

    await capture();

    expect(browser.restoreViewport).not.toHaveBeenCalled();
    expect(browser.saveScreenshot).toHaveBeenCalledOnce();
  });

  it('captures the retry that passes after a failed attempt, which Vitest leaves in errors', async () => {
    browser.fitViewport.mockResolvedValue(null);
    const testIdByKey = new Map<string, string>();
    const errorOfFailedAttempt = new Error('play function failed');

    await capture({ result: { state: 'fail', errors: [errorOfFailedAttempt] } }, testIdByKey);
    await capture({ result: { state: 'pass', errors: [errorOfFailedAttempt] } }, testIdByKey);

    expect(browser.markUncaptured.mock.calls).toEqual([
      ['src/tall.stories.tsx/Default.png', 'test-failed'],
    ]);
    expect(browser.saveScreenshot.mock.calls).toEqual([
      ['src/tall.stories.tsx/Default.png', 'same-shot'],
    ]);
  });

  it('rejects two stories that resolve to the same screenshot key', async () => {
    browser.fitViewport.mockResolvedValue(null);
    const testIdByKey = new Map<string, string>();

    await capture({ id: 'task-a' }, testIdByKey);

    await expect(capture({ id: 'task-b' }, testIdByKey)).rejects.toThrow(
      '[vrt] Screenshot key collision: two stories resolve to "src/tall.stories.tsx/Default.png"',
    );
  });
});
