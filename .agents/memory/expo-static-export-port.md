---
name: Expo static export port
description: Port coordination needed when exporting the mobile artifact.
---

The static Expo export expects to start Metro on localhost:8081 and cannot answer an interactive port-conflict prompt in non-interactive mode.

**Why:** The mockup preview service also uses localhost:8081, which makes an otherwise healthy mobile export time out before bundling.

**How to apply:** Temporarily stop the mockup preview workflow before running the mobile export, then restart it after verification. Do not change application code for this conflict.