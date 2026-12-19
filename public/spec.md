# Public Static Assets Specification (`public/spec.md`)

## 1. Purpose & Scope
`public/` holds static files served directly at the web root (`/`) by Vite in development and copied verbatim into `dist/` for production serving on Cloud Run and precaching via `vite-plugin-pwa` (Workbox).

## 2. Subdirectories
- `public/icons/` — Installable PWA & iOS/Android home-screen icon assets (see `public/icons/spec.md`).
- `public/samples/` — 4 synthetic loan offer visuals and optional pre-generated Demo Mode `24kHz` WAV narrations (see `public/samples/spec.md`).

## 3. Privacy & Content Rules
- **Synthetic Assets Only:** Never place real borrower loan agreements, real bank SMS screenshots, or personal identifiers in `public/`.
- **Offline Precaching:** Assets in `public/icons/` and `public/samples/` must stay compact (`<= 1.5 MB` combined) so Workbox precaches the entire offline Demo experience rapidly on 4G connections.
