# storybook-addon-vrt

## 0.5.0

### Minor Changes

- The HTML report now takes its colours from the `@k8ordo/ui` design tokens instead of hand-copied values, so every screen of the report changes colour. Surfaces, text, borders, the selection and the changed, added, removed and passed statuses use the design system's semantic colours, and these parts now follow `prefers-contrast: more` with the design system's high-contrast values. The skipped and carried statuses and the search highlight keep their own colours. The layout does not change, the report still follows the OS light or dark setting, and the published package has no runtime dependency on `@k8ordo/ui`: the build embeds the tokens into the page.

- Require Vitest 5. The `vitest` peer range is now `^5.0.0` instead of `^4.0.0`, the major the package is developed and tested with. Upgrade Vitest before updating this package if your project is still on Vitest 4.

### Patch Changes

- Stories that pass on a retry no longer fail because of the capture hook. Vitest runs `afterEach` once per attempt, and the hook took the next attempt of the same story for a different story with the same screenshot key, so it failed that attempt with `[vrt] Screenshot key collision` and the story could never pass. The hook now tells a retry from a collision by the test id. It also judges a failure only by the attempt's own state: Vitest keeps the errors of earlier attempts on the result, which would have left a story that passed on a retry uncaptured.

- A run in which Vitest leaves stories out is now compared as a partial run. File paths, `-t` or `--shard` after `svrt run --` (or on a `VRT=1 vitest run` compared later) made Vitest run only some of the stories while svrt still recorded a full run, so every story left out came back as `removed`. The plugin's global teardown now checks which stories Vitest ran and marks the run `partial` in `run.json`, and compare carries the baselines of the stories left out instead of removing them. `VrtRunMode` and `report.json`'s `run.mode` gain the `partial` value, and `svrt compare --partial` records it.

- `svrt approve --prune` now refuses with exit code 2, and touches no file, unless the last run was a full run. After a partial or `--changed` run, the baselines without a capture mostly belong to stories the run left out, and pruning deleted them as if those stories were gone. `svrt approve` without `--prune` works as before.

- `svrt run` now refuses to pass Vitest's `--last-failed` and `--since-last-run` (also spelled `--lastFailed` and `--sinceLastRun`) through after `--`. Both run only some of the stories while svrt still records a full run, so every story left out came back as `removed`, and `svrt approve --prune` would have deleted its baseline. Neither can serve as an incremental mode either: a visual change does not fail the story's test, so the next run would not select a story whose change is still unapproved.

- Support Storybook 11. Its `@storybook/addon-vitest` turns Vitest's `api.allowWrite` off for the browser project, so the capture hook could no longer save screenshots through Vitest's built-in `writeFile` command and every captured story failed with "File writing is disabled". The plugin now registers its own commands that write only into the VRT output directories, so no `allowWrite` setting is needed. Storybook 10 keeps working.

## 0.4.2

### Patch Changes

- Stories that set `parameters.vrt.capture` to a selector now capture the matched element instead of failing. The capture hook read the element screenshot as `{ base64 }`, but Vitest returns the base64 string itself when a screenshot is not saved (`save: false`), so every such story failed in its `afterEach` hook with `TypeError: Cannot read properties of undefined (reading 'length')`. The hook now uses the returned string, which Vitest 4 and 5 both return.

## 0.4.1

### Patch Changes

- Capturing a story taller than the viewport no longer changes how later stories render generic font families. Chromium captured such a story with `captureBeyondViewport`, which reset the generic families Playwright configures (`monospace`, `serif`, `sans-serif`, `cursive`, `fantasy` and the default font) to Chromium's own defaults until the page closed. Vitest runs many story files on one page, so a story using those families rendered differently depending on which files happened to share its page. The capture hook now grows the Playwright page to fit the capture target before each screenshot, keeping its orientation, and restores it afterwards (Chromium only). While a screenshot is taken, `screen.width`/`screen.height` and `device-*` media queries report the grown page; the story's own viewport does not change. Screenshots keep their size and content unless a story responds to the screen size; tall stories, and stories that used to run after one on the same page, now render generic families like any other story, so their baselines may need one re-approval. Vitest's own failure screenshots (`browser.screenshotFailures`, on by default in headless runs and taken on every failed attempt, including retried ones) still capture tall stories beyond the viewport; set it to `false` as in the Setup example.

- Save the exact screenshot whose stability was verified. The capture hook used to confirm that two consecutive screenshots hash identically and then take one more screenshot to write to disk — that extra, unverified frame could land mid-animation and produce a flaky capture. The verified bytes are now written directly (via Vitest's fs command, falling back to a fresh screenshot when unavailable). Also documents that JS-driven animations (Framer Motion etc.) are not stopped by the injected CSS and should be disabled via `contextOptions: { reducedMotion: 'reduce' }`.

## 0.4.0

### Minor Changes

- Add `svrt comment --id <name>` (Action input `comment-id`): namespaces the sticky comment's marker and heading so multiple VRT projects — e.g. several Storybooks in a monorepo — can each keep their own comment on the same pull request without overwriting each other.

## 0.3.0

### Minor Changes

- Add `svrt comment`: post the VRT result as a GitHub pull request comment — one marker-tagged comment per PR, updated in place. With `--report-url` it embeds expected/actual/diff images and links the hosted `report.html`; without it it degrades to a text summary pointing at the CI artifact. Ships with a composite GitHub Action (`k35o/storybook-addon-vrt@v0`) wrapping `svrt run`, the comment, and the report artifact upload.

## 0.2.1

### Patch Changes

- Switch release automation from changesets/action to pnpm-release-action (pnpm built-in release management). No runtime changes.

## 0.2.0

### Minor Changes

- [#8](https://github.com/k35o/storybook-addon-vrt/pull/8) [`5a0c2aa`](https://github.com/k35o/storybook-addon-vrt/commit/5a0c2aa2e022cc203a1ee90cbf133bac1564b093) Thanks [@k35o](https://github.com/k35o)! - Add a search box to the HTML report sidebar that filters the file-grouped screenshot list by file path and story name. Whitespace-separated terms match as a conjunction against the combined `file/story` path, matches are highlighted, and the field is keyboard accessible (`/` to focus, `Esc` to clear, arrow keys to navigate).

- [#28](https://github.com/k35o/storybook-addon-vrt/pull/28) [`09a8c39`](https://github.com/k35o/storybook-addon-vrt/commit/09a8c39a651c837b4f9a82fee7904bc5e8ffa3e0) Thanks [@k35o](https://github.com/k35o)! - Redesign the CLI around a single `svrt run` command and add incremental (changed-only) runs. **Breaking** — see below.

  - **`svrt run`** captures with Vitest and compares in one step: it spawns Vitest itself (setting the capture env var for you), prepares a clean slate before Vitest starts, then compares. The two-step `VRT=1 vitest run` + `svrt compare` flow is no longer needed (though `VRT=1 vitest run` still works as an escape hatch).
  - **`svrt run --changed [ref]`** captures only the stories a change affects, delegating selection to `vitest --changed`. A git preflight guards Vitest's silent-green failure on shallow clones: it falls back to a full run (loud) on any git error, or exits 3 with `--strict`. `fullRunTriggers` (default `['**/.storybook/**']`) forces a full run for changes the module graph can't see (Storybook config, global CSS, lockfiles).
  - **`svrt plan`** previews the run decision (full vs incremental, resolved base, changed files, matched triggers) without launching a browser; `--json` for scripts.
  - **New status vocabulary**: `deleted` → `removed`, plus `skipped` (a story that ran but wasn't captured — `vrt.skip`, a skipped/failed test) and `carried` (not selected by `--changed`). `skipped`/`carried` never fail a run and carry a machine-readable `reason`. Fixes a bug where a `vrt.skip` story with an existing baseline failed a full run as `deleted`.
  - **`svrt compare --partial`** classifies unexecuted baselines as `carried` instead of `removed`.
  - **GitHub Actions output**: under `GITHUB_ACTIONS`, `run`/`compare` write a job-summary table and `::error` annotations for failing stories.
  - **report.json is now `version: 2`** with a `run` block (`mode`/`ref`/`escalation`), per-item `reason`, and `summary.removed`/`skipped`/`carried`.
  - **New config keys** `fullRunTriggers` and `project`; `failOn` now takes `removed` instead of `deleted`.
  - **Exit codes**: `run` adds `3` (a `--strict` guard refusal or a non-zero Vitest exit).

## 0.1.0

### Minor Changes

- [`4616cd3`](https://github.com/k35o/storybook-addon-vrt/commit/4616cd3d86848e22845f821825da5b209f6def20) Thanks [@k35o](https://github.com/k35o)! - Initial release: self-contained visual regression testing for Storybook stories running on Vitest browser mode.

  - `vrt()` Vitest plugin that captures a screenshot of every story after render and play function (env-gated via `VRT=1`, zero overhead when disabled)
  - Anti-flake capture pipeline: font readiness, animation disabling, stability retakes, and per-story `parameters.vrt` overrides (`skip` / `delay` / `mask` / `remove` / `capture`)
  - `svrt compare`: classifies screenshots as passed / changed / added / deleted with pixelmatch, writes diff images, `report.json` and a self-contained `report.html`
  - `svrt approve`: promotes actual screenshots to baselines; `--prune` removes orphaned baselines, `--filter` and `--dry-run` scope the operation
  - `svrt report`: opens the HTML report
