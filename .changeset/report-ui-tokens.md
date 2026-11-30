---
'storybook-addon-vrt': minor
---

The HTML report now takes its colours from the `@k8ordo/ui` design tokens instead of hand-copied values, so every screen of the report changes colour. Surfaces, text, borders, the selection and the changed, added, removed and passed statuses use the design system's semantic colours, and these parts now follow `prefers-contrast: more` with the design system's high-contrast values. The skipped and carried statuses and the search highlight keep their own colours. The layout does not change, the report still follows the OS light or dark setting, and the published package has no runtime dependency on `@k8ordo/ui`: the build embeds the tokens into the page.
