# Visual Identity & Styles Specification (`src/client/styles/spec.md`)

## 1. Purpose & Scope
`src/client/styles/index.css` defines the **Calm Daylight Editorial Fintech** design system (`requirements.md` §4, `architecture.md` §8), engineered for high-contrast legibility under harsh shop-counter sunlight and clean rendering of English, Hindi, and Marathi scripts.

## 2. Color Palette & 60–30–10 Token System
- **60% Neutral Daylight Canvas:**
  - `--bg-canvas: #F7F8FA` (crisp cool off-white)
  - `--text-primary: #0F172A` (high-contrast slate ink)
  - `--text-secondary: #475569` (muted editorial slate)
- **30% Structural Surfaces:**
  - `--bg-surface: #FFFFFF` (flat single-elevation cards; no nested cards-in-cards)
  - `--border-subtle: #E2E8F0` (`1px` hairline structural dividers)
- **10% Primary Action & Traffic-Light Semantic Pairs** *(always paired with explicit icon + text label, never color alone)*:
  - `--accent-primary: #1E3A5F` (trustworthy deep slate-indigo for primary CTAs and active tab indicators)
  - **Clear / Green:** `--risk-green-fg: #0F766E` on `--risk-green-bg: #F0FDFA` (`#99F6E4` subtle border)
  - **Caution / Yellow:** `--risk-yellow-fg: #B45309` on `--risk-yellow-bg: #FFFBEB` (`#FDE68A` subtle border)
  - **Warning Signs / Red:** `--risk-red-fg: #B91C1C` on `--risk-red-bg: #FEF2F2` (`#FECACA` subtle border)

## 3. Typography & Numeric Alignment Rules
- **Display & Section Headings:** `'Plus Jakarta Sans', sans-serif` (`600–700` weight, `text-wrap: balance`, tight tracking `-0.015em`).
- **Body & Multilingual Indic Copy:** `'DM Sans', 'Noto Sans Devanagari', sans-serif` with generous `line-height: 1.6` so Hindi and Marathi *matras* (vowel marks above/below the *shirorekha*) never clip.
- **Financial Figures, APRs & Formula Trails:** `'IBM Plex Mono', monospace` with `.tabular-nums` (`font-variant-numeric: tabular-nums`) mandatory on all ₹ amounts, percentages, and comparison columns.

## 4. Layout & Anti-Slop Discipline
- **No Dark Cyberpunk / Neon Gradients:** Strictly daylight editorial surfaces.
- **Zero-Pill Metadata:** Dates, languages, lender category, and tenure render as clean unboxed text separated by `·` (avoiding badge clutter or thick `border-l-4` accent stripes).
- **Motion:** Compositor-only (`transform`, `opacity`) transitions (`150–220ms ease-out`), honoring `@media (prefers-reduced-motion: reduce)`.
- **Touch Targets & Safe Area:** Utility classes enforce `min-h-[44px] min-w-[44px]` on interactive buttons/rows and `env(safe-area-inset-bottom)` padding on mobile `BottomNav`.
