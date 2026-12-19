# PWA Icons Asset Specification (`public/icons/spec.md`)

## 1. Purpose & Scope
`public/icons/` stores the branded **ClearTerms** Progressive Web App icon suite referenced by `index.html` and the `vite-plugin-pwa` Web App Manifest (`Phase 0.5` & `Phase 6`).

## 2. Required Icon Files
Generated deterministically by `scripts/generate-samples-and-icons.ts`:
1. `icon-192.png` (`192×192` PNG, `purpose: "any"`) — Standard Android/Chrome home screen & app launcher icon.
2. `icon-512.png` (`512×512` PNG, `purpose: "any"`) — PWA splash screen & desktop install icon.
3. `icon-maskable-512.png` (`512×512` PNG, `purpose: "maskable"`) — Full-bleed `#1E3A5F` slate-indigo background keeping the ClearTerms emblem strictly inside the central **80% safe zone** (`10%` minimum padding on all edges).
4. `apple-touch-icon.png` (`180×180` opaque PNG, non-transparent background) — Linked via `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">` in `index.html` for iOS Safari *Add to Home Screen*.

## 3. Visual Alignment
- Palette matches *Calm Daylight Editorial Fintech*: `#1E3A5F` primary slate-indigo background, crisp `#FFFFFF` document/magnifying/rupee-check mark motif, high contrast at `48px` launcher sizes.
