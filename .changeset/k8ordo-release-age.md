---
'storybook-addon-vrt': none
---

Exempt `@k8ordo/*` from pnpm's `minimumReleaseAge`. The three-day wait guards against a compromised third-party release; the `@k8ordo` packages are the maintainer's own design system, which the HTML report now reads its colours from, so a new release should be installable right away. Dev tooling only.
