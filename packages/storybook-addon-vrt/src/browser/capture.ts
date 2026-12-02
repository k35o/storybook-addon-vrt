import { page, server } from 'vitest/browser';
import type { VrtRuntimeOptions, VrtStoryParameters, VrtUncapturedReason } from '../types';
import { FIT_VIEWPORT_COMMAND, RESTORE_VIEWPORT_COMMAND, type ViewportSize } from '../viewport';
import { deriveKey } from './key';
import { takeStableScreenshot } from './stable';
import { MARK_UNCAPTURED_COMMAND, SAVE_SCREENSHOT_COMMAND } from '../store';
import { clearGlobalStoryContext, getStoryContext } from './story-context';

// Registered by our plugin next to this setup file.
type VrtCommandsLike = {
  [FIT_VIEWPORT_COMMAND]: (selector: string) => Promise<ViewportSize | null>;
  [RESTORE_VIEWPORT_COMMAND]: (size: ViewportSize) => Promise<void>;
  [SAVE_SCREENSHOT_COMMAND]: (key: string, base64: string) => Promise<void>;
  [MARK_UNCAPTURED_COMMAND]: (key: string, reason: VrtUncapturedReason) => Promise<void>;
};

const commands = server.commands as unknown as VrtCommandsLike;

/**
 * Records that a story ran but produced no screenshot, so `svrt compare` can
 * tell an intentional skip / failed test apart from a genuinely deleted
 * baseline. Best-effort: a marker write must never fail the user's test.
 */
async function writeUncapturedMarker(key: string, reason: VrtUncapturedReason): Promise<void> {
  try {
    await commands[MARK_UNCAPTURED_COMMAND](key, reason);
  } catch (error) {
    console.warn(`[vrt] Could not write uncaptured marker for ${key}: ${String(error)}`);
  }
}

type TaskLike = {
  id: string;
  name: string;
  mode?: string;
  result?: { state?: string };
  file?: { filepath?: string };
  meta?: { storyId?: string };
};

type HookContextLike = {
  task: TaskLike;
};

const ANIMATION_STYLE_ID = '__vrt-disable-animations__';

function disableAnimations(): void {
  if (document.getElementById(ANIMATION_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = ANIMATION_STYLE_ID;
  style.textContent = `
*, *::before, *::after {
  animation-duration: 0s !important;
  animation-delay: 0s !important;
  transition-duration: 0s !important;
  transition-delay: 0s !important;
  caret-color: transparent !important;
  scroll-behavior: auto !important;
}`;
  document.head.append(style);
}

function toSelectorList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Covers matched elements with opaque overlays; returns the undo function. */
function applyMask(selectors: string[]): () => void {
  const overlays: HTMLElement[] = [];
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      const rect = element.getBoundingClientRect();
      const overlay = document.createElement('div');
      overlay.style.cssText = [
        'position: fixed',
        `top: ${rect.top}px`,
        `left: ${rect.left}px`,
        `width: ${rect.width}px`,
        `height: ${rect.height}px`,
        'background: #ff00ff',
        'z-index: 2147483647',
        'pointer-events: none',
      ].join('; ');
      document.body.append(overlay);
      overlays.push(overlay);
    }
  }
  return () => {
    for (const overlay of overlays) overlay.remove();
  };
}

/** Removes matched elements from layout; returns the undo function. */
function applyRemove(selectors: string[]): () => void {
  const restores: Array<() => void> = [];
  for (const selector of selectors) {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      const previous = element.style.display;
      element.style.display = 'none';
      restores.push(() => {
        element.style.display = previous;
      });
    }
  }
  return () => {
    for (const restore of restores) restore();
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveCaptureTarget(parameters: VrtStoryParameters): Element | undefined {
  const target = parameters.capture ?? 'viewport';
  if (target === 'viewport') return undefined;
  const element = document.querySelector(target);
  if (!element) {
    throw new Error(
      `[vrt] The capture selector "${target}" matched no element. ` +
        'Fix `parameters.vrt.capture` of the story.',
    );
  }
  return element;
}

async function takeBase64(element: Element | undefined): Promise<string> {
  // With `save: false`, Vitest returns the base64 string itself, even with
  // `base64: true` (which the Locator types claim yields `{ path, base64 }`).
  if (element) return page.elementLocator(element).screenshot({ save: false });
  return page.screenshot({ save: false });
}

export async function captureStory(
  ctx: unknown,
  options: VrtRuntimeOptions,
  testIdByKey: Map<string, string>,
): Promise<void> {
  const story = getStoryContext(ctx);
  try {
    if (!story.isStory) return;
    const task = (ctx as HookContextLike).task;

    const key = deriveKey({
      filePath: task.file?.filepath ?? '',
      testName: task.name,
      root: options.root,
      ...(options.browserNameSuffix ? { browserName: server.browser } : {}),
    });
    // Keyed by test id, not a plain set of keys: Vitest runs afterEach once
    // per retry attempt, and a retry of the same story is no collision.
    const owner = testIdByKey.get(key);
    if (owner !== undefined && owner !== task.id) {
      throw new Error(
        `[vrt] Screenshot key collision: two stories resolve to "${key}" ` +
          `(story id: ${story.storyId ?? 'unknown'}). Rename one of the stories.`,
      );
    }
    testIdByKey.set(key, task.id);

    // Stories that ran but are not captured get a marker with the reason, so
    // compare keeps their baseline (never "removed") instead of failing.
    if (task.mode !== undefined && task.mode !== 'run') {
      await writeUncapturedMarker(key, 'test-skipped');
      return;
    }
    // A failing story would otherwise pollute the actual screenshots and
    // show up as a bogus visual change. Only `state` tells: Vitest resets it
    // for each retry attempt but keeps the errors of earlier attempts.
    if (task.result?.state === 'fail') {
      await writeUncapturedMarker(key, 'test-failed');
      return;
    }
    const parameters = story.parameters;
    if (parameters.skip) {
      await writeUncapturedMarker(key, 'vrt-skip');
      return;
    }

    await document.fonts.ready;
    if (options.stability.disableAnimations) disableAnimations();

    const restoreRemove = applyRemove(toSelectorList(parameters.remove));
    const restoreMask = applyMask(toSelectorList(parameters.mask));
    let originalViewport: ViewportSize | null = null;
    try {
      if (parameters.delay !== undefined && parameters.delay > 0) {
        await sleep(parameters.delay);
      }
      const element = resolveCaptureTarget(parameters);
      // `page.screenshot()` captures the iframe's body.
      const selector = element ? page.elementLocator(element).selector : 'body';
      const base64 = await takeStableScreenshot(
        async () => {
          // Re-fit before every shot: the story may still be growing.
          const previous = await commands[FIT_VIEWPORT_COMMAND](selector);
          originalViewport ??= previous;
          return takeBase64(element);
        },
        options.stability,
        () => {
          console.warn(
            `[vrt] Screenshot did not stabilize after ${options.stability.retries} attempts: ${key}`,
          );
        },
      );
      await commands[SAVE_SCREENSHOT_COMMAND](key, base64);
    } finally {
      if (originalViewport) await commands[RESTORE_VIEWPORT_COMMAND](originalViewport);
      restoreMask();
      restoreRemove();
    }
  } finally {
    clearGlobalStoryContext();
  }
}
