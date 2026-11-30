import { describe, expect, it } from 'vitest';
import { ranEveryStory } from './selection';

const BUTTON = '/project/src/button.stories.tsx';
const CARD = '/project/src/card.stories.tsx';

describe('ranEveryStory', () => {
  it('is true when every stories file ran and every story was collected to run', () => {
    expect(
      ranEveryStory({
        testFiles: [BUTTON, CARD],
        modules: [
          { moduleId: BUTTON, testModes: ['run', 'run'] },
          { moduleId: CARD, testModes: ['run'] },
        ],
      }),
    ).toBe(true);
  });

  it('is false when a file filter left a stories file out', () => {
    expect(
      ranEveryStory({
        testFiles: [BUTTON, CARD],
        modules: [{ moduleId: BUTTON, testModes: ['run', 'run'] }],
      }),
    ).toBe(false);
  });

  it('is false when a name filter collected a story as skipped', () => {
    expect(
      ranEveryStory({
        testFiles: [BUTTON],
        modules: [{ moduleId: BUTTON, testModes: ['run', 'skip'] }],
      }),
    ).toBe(false);
  });

  it('is false when a story was collected as todo', () => {
    expect(
      ranEveryStory({
        testFiles: [BUTTON],
        modules: [{ moduleId: BUTTON, testModes: ['todo'] }],
      }),
    ).toBe(false);
  });
});
