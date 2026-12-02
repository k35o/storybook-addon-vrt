---
'storybook-addon-vrt': patch
---

Support Storybook 11. Its `@storybook/addon-vitest` turns Vitest's `api.allowWrite` off for the browser project, so the capture hook could no longer save screenshots through Vitest's built-in `writeFile` command and every captured story failed with "File writing is disabled". The plugin now registers its own commands that write only into the VRT output directories, so no `allowWrite` setting is needed. Storybook 10 keeps working.
