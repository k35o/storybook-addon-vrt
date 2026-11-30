---
'storybook-addon-vrt': patch
---

Stories that pass on a retry no longer fail because of the capture hook. Vitest runs `afterEach` once per attempt, and the hook took the next attempt of the same story for a different story with the same screenshot key, so it failed that attempt with `[vrt] Screenshot key collision` and the story could never pass. The hook now tells a retry from a collision by the test id. It also judges a failure only by the attempt's own state: Vitest keeps the errors of earlier attempts on the result, which would have left a story that passed on a retry uncaptured.
