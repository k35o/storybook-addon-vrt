---
'storybook-addon-vrt': patch
---

`svrt approve --prune` now refuses with exit code 2, and touches no file, unless the last run was a full run. After a partial or `--changed` run, the baselines without a capture mostly belong to stories the run left out, and pruning deleted them as if those stories were gone. `svrt approve` without `--prune` works as before.
