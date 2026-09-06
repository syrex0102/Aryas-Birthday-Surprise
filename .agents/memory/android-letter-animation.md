---
name: Android letter animation
description: Cross-platform constraints for the romantic letter-opening animation.
---

Use opacity, translate, scale, and simple border shapes for the letter-opening sequence. Avoid relying on rotateX perspective pivots or web-only clipping styles because Expo Android can render those inconsistently; the browser preview may also fall back to JS animation when the native animated module is unavailable.

**Why:** The first envelope implementation could fail visually on Android even though it bundled, and the browser preview reported that native-driver animations were falling back to JavaScript.

**How to apply:** Keep the envelope animation to native-driver-compatible properties, keep the rising paper outside clipped containers, and verify both TypeScript and an Android export bundle after changes.