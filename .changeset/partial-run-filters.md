---
'storybook-addon-vrt': patch
---

A run in which Vitest leaves stories out is now compared as a partial run. File paths, `-t` or `--shard` after `svrt run --` (or on a `VRT=1 vitest run` compared later) made Vitest run only some of the stories while svrt still recorded a full run, so every story left out came back as `removed`. The plugin's global teardown now checks which stories Vitest ran and marks the run `partial` in `run.json`, and compare carries the baselines of the stories left out instead of removing them. `VrtRunMode` and `report.json`'s `run.mode` gain the `partial` value, and `svrt compare --partial` records it.
