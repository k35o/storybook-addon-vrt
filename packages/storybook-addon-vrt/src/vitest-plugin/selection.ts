export type RunSelection = {
  testFiles: readonly string[];
  modules: ReadonlyArray<{ moduleId: string; testModes: readonly string[] }>;
};

export function ranEveryStory({ testFiles, modules }: RunSelection): boolean {
  const ran = new Set(modules.map((module) => module.moduleId));
  return (
    testFiles.every((file) => ran.has(file)) &&
    // The collected mode, not the result: a skip tag of @storybook/addon-vitest
    // skips a story at runtime on every run, and counting it as left out would
    // make every run partial.
    modules.every((module) => module.testModes.every((mode) => mode === 'run' || mode === 'only'))
  );
}
