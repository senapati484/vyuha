# Vyuha (व्यूह) — Design System & Anti-Slop Contract

> **Aesthetic:** *Chaturanga Grandmaster Instrument* — the calm, tactile precision of a tournament scoresheet paired with warm manuscript paper (light) or matte anodized slate (dark). Quiet surface, unmistakable chess board hero, zero SaaS noise.

---

## 1. Color Budget (80 / 15 / 5)

| Role | Light | Dark | Rule |
| --- | --- | --- | --- |
| **Canvas (80%)** | `#e8e4da` (warm paper) | `#090d14` (matte obsidian) | Flat solid surface. No decorative radial blobs or neon haze. |
| **Panel (15%)** | `#ffffff` | `#101724` | Crisp `1px` hairline border (`--border-hairline`). |
| **Subtle** | `#f1eee7` | `#161f30` | Active rows, inputs, recessed wells — never nest >2 layers deep. |
| **Elevated** | `#ffffff` | `#1c273c` | Popovers, active segmented thumb, floating tooltips. |
| **Accent — Jade (5%)** | `#0d7a5f` | `#10b981` | **Strictly reserved** for the single primary CTA per view, active nav rail state, keyboard `:focus-visible`, and selected board square. |

Semantic status colors (emerald/amber/rose/sky) belong **only** to move quality badges, win/loss results, and clock urgency — never decorative borders or glowing buttons.

---

## 2. Typography

- **Display / UI:** `Bricolage Grotesque` (`--font-sans`) — tight tracking (`-0.02em`) on titles; calm `13px–14px` body.
- **Data / Moves / Clocks / Ratings:** `JetBrains Mono` (`--font-mono`) with `tabular-nums` **always**.
- **Brand Mark Only:** `Yatra One` (`--font-mark`) — reserved exclusively for the `व्यूह` wordmark.

Minimum label size: `10px` (prefer `11px+` for primary metadata). Never use ALL-CAPS tracked labels with colored pills everywhere.

---

## 3. Elevation & Shadows

- **Zero colored glow shadows.** Never use `shadow-emerald-*`, `rgba(16, 185, 129, ...)` drop shadows, or neon halos on buttons/cards.
- Use **neutral elevation only**:
  - Subtle hairline border (`border border-[var(--border-hairline)]`)
  - Neutral contact shadow (`shadow-[0_1px_2px_rgba(0,0,0,0.08)]` or modal `shadow-[0_28px_70px_-20px_rgba(0,0,0,0.68)]`)
- Tactile press via `.btn-tactile` (clean scale/transform settle, zero mushy blur).

---

## 4. Layout & Anti-Slop Rules

### Do
- Keep the **chessboard as the single unambiguous hero** on the Play screen.
- Treat the right-hand panel (`Moves / Why? / Review`) as a **printed tournament scorebook ledger** — crisp `1px` dividers, generous breathing room, `tabular-nums` move pairs, minimal pill soup.
- Reuse CSS custom properties (`--surface-*`, `--border-hairline`, `--accent-jade`) across every component.
- Preserve safe-area insets, `100dvh`-safe modals, and WCAG `2px` jade `:focus-visible` outlines.

### Do Not (Banned Tropes)
- No ambient radial-gradient blobs behind the board or cards.
- No gradient text headings or glassmorphic rainbow borders.
- No cards-inside-cards-inside-cards (flatten to hairline rules and whitespace).
- No redundant border + heavy shadow + background tint stacked on a single container.
- No invented ad-hoc hex colors where a semantic token exists.
- No un-deduplicated React keys or unverified responsive overflow.

---

## 5. Verification Finish Gate

Before shipping any UI change:
1. `node ~/.gemini/config/skills/impeccable/scripts/detect.mjs web/src/components` — zero new slop flags.
2. `cd web && npx tsc --noEmit && npm run lint && npm run build` — `0` errors, `0` warnings.
3. Verify both **Light** and **Dark** themes at desktop and mobile widths (`<= 768px`).
