---
'storybook-addon-vrt': patch
---

`svrt run` now refuses to pass Vitest's `--last-failed` and `--since-last-run` (also spelled `--lastFailed` and `--sinceLastRun`) through after `--`. Both run only some of the stories while svrt still records a full run, so every story left out came back as `removed`, and `svrt approve --prune` would have deleted its baseline. Neither can serve as an incremental mode either: a visual change does not fail the story's test, so the next run would not select a story whose change is still unapproved.
