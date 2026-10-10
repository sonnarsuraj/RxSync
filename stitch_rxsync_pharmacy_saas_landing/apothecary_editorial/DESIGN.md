---
name: Apothecary Editorial
colors:
  surface: '#fff9ee'
  surface-dim: '#dfd9cf'
  surface-bright: '#fff9ee'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f9f3e8'
  surface-container: '#f3ede2'
  surface-container-high: '#ede8dd'
  surface-container-highest: '#e8e2d7'
  on-surface: '#1d1c15'
  on-surface-variant: '#4c463e'
  inverse-surface: '#333029'
  inverse-on-surface: '#f6f0e5'
  outline: '#7e766d'
  outline-variant: '#cfc5bb'
  surface-tint: '#695c4d'
  primary: '#1d1509'
  on-primary: '#ffffff'
  primary-container: '#33291c'
  on-primary-container: '#9f8f7e'
  inverse-primary: '#d5c4b1'
  secondary: '#3f674a'
  on-secondary: '#ffffff'
  secondary-container: '#beebc6'
  on-secondary-container: '#446b4e'
  tertiary: '#231300'
  on-tertiary: '#ffffff'
  tertiary-container: '#3f2500'
  on-tertiary-container: '#bf873d'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#f2e0cc'
  primary-fixed-dim: '#d5c4b1'
  on-primary-fixed: '#231a0e'
  on-primary-fixed-variant: '#514536'
  secondary-fixed: '#c1edc8'
  secondary-fixed-dim: '#a5d1ad'
  on-secondary-fixed: '#00210d'
  on-secondary-fixed-variant: '#284f34'
  tertiary-fixed: '#ffddb7'
  tertiary-fixed-dim: '#fabb6b'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#fff9ee'
  on-background: '#1d1c15'
  surface-variant: '#e8e2d7'
typography:
  headline-xl:
    fontFamily: Newsreader
    fontSize: 56px
    fontWeight: '500'
    lineHeight: 64px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Newsreader
    fontSize: 36px
    fontWeight: '500'
    lineHeight: 44px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 40px
    fontWeight: '500'
    lineHeight: 48px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Newsreader
    fontSize: 28px
    fontWeight: '500'
    lineHeight: 36px
    letterSpacing: 0em
  headline-md:
    fontFamily: Newsreader
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Newsreader
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
    letterSpacing: 0em
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
    letterSpacing: -0.005em
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 18px
    letterSpacing: 0.03em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.06em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-sm: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system translates the timeless clinical gravitas of heritage apothecary practice into a refined, high-trust digital workspace for modern Indian retail pharmacies and chemists. It merges warm physical apothecary materiality—linen record books, amber tincture bottles, and pressed botanical paper—with the efficiency of contemporary SaaS architecture.

The aesthetic direction pairs editorial serif display typography with clean, humanist body text. Rather than adopting an austere medical blue or sterile tech-flat aesthetic, the interface relies on deep medicinal brown, warm ivory paper cards, and muted sage accents. The emotional tone conveys unwavering reliability, compliance precision, and traditional merchant warmth.

## Colors

The palette is rooted in medicinal heritage and botanical ledger tones:

- **Primary (`#33291C`)**: Deep medicinal tincture brown. Serves as the primary anchoring tone for high-emphasis headlines, active navigation states, key interface framing, and prominent action points.
- **Secondary (`#4B7355`)**: Botanical sage green. Used for operational affirmations, primary call-to-action fills, verification badges, and positive inventory metrics. Hover states transition to `#3A5A42`.
- **Tertiary (`#8A5A12`)**: Aged amber. Utilized for caution states, schedule drug alerts, critical audit highlights, and expiry notices.
- **Neutral Canvas (`#F7F1E6`)**: Warm pressed cream base canvas. Surfaces layer over this with Ivory (`#FFFDF7`) cards and structural borders tinted in `#E2D6BD`.
- **Text Hierarchies**: Body copy renders in `#5C4F3C` for readable, low-glare contrast, while secondary metadata uses `#7D7059`.

## Typography

The typographic hierarchy establishes clear editorial balance. **Newsreader** delivers literary authority and historic prestige to display elements, hero sections, and section introductions, invoking classic pharmaceutical compendiums and heritage labels. 

**Plus Jakarta Sans** balances this classic feel with clean, open letterforms that optimize legible display for dense pharmacological data, batch numbers, GST invoices, and drug scheduling tables. Numerals within analytical summaries and financial readouts inherit the tabular figures of Plus Jakarta Sans for vertical alignment.

## Layout & Spacing

The layout is built upon an 8px base rhythm arranged in a responsive 12-column fixed-max-width grid (capped at 1280px on desktop) to preserve comfortable editorial reading widths.

- **Desktop (>= 1024px)**: 12 columns with 24px (`1.5rem`) gutters and minimum 32px (`2rem`) canvas side margins.
- **Tablet (768px - 1023px)**: 8 columns with 16px (`1rem`) gutters and 24px margins.
- **Mobile (< 768px)**: 4 columns with 16px gutters and 16px (`1rem`) margins.

Vertical stack rhythm relies on spacious card padding (`space-lg` to `space-xl`) paired with disciplined internal spacing (`space-sm` and `space-md`), creating breathing room reminiscent of spacious ledger pages.

## Elevation & Depth

Depth is modeled after physical stationery, card stock, and wooden apothecary counters using warm, multi-layered ambient shadows rather than cold grays:

- **Level 0 (Base Canvas)**: Flat `#F7F1E6` background, occasionally textured with a subtle 24px dot grid in `#E2D6BD` at 40% opacity.
- **Level 1 (Card & Containers)**: Ivory `#FFFDF7` surfaces bounded by a crisp 1px border of `#E2D6BD`, cast over `0 2px 8px -2px rgba(51, 41, 28, 0.05), 0 1px 3px 0 rgba(51, 41, 28, 0.03)`.
- **Level 2 (Dropdowns & Popovers)**: `#FFFDF7` containers framed with `#E2D6BD` borders, raised with `0 8px 24px -4px rgba(51, 41, 28, 0.08), 0 2px 6px -1px rgba(51, 41, 28, 0.04)`.
- **Level 3 (Tactile Pressables)**: Interactive primary controls use a 3D tactile elevation style—anchored with a solid 2px bottom offset shadow (`0 2px 0 0 #33291C` or `#2E4634` on green buttons) that shifts down by 1px on active interaction to mirror mechanical apothecary stamps.

## Shapes

The geometric system utilizes soft, tailored corners (`roundedness: 1`). Elements favor gentle curves that preserve structure without becoming overly rounded:

- Standard controls, text fields, and list entries use `0.25rem` (4px).
- Cards, modules, and content enclosures scale to `0.5rem` (8px).
- Feature showcases and focal banners use `0.75rem` (12px).
- Pill chips and status badges retain fully rounded capsules (`9999px`) to visually reference physical medicine tablets and botanical seal tags.

## Components

### Buttons
- **Primary Action**: Sage green (`#4B7355`) surface with white text, 1px top border highlight (`rgba(255, 255, 255, 0.2)`), and a solid 2px bottom shelf in `#2E4634`. On click/active, translates 1px downward with bottom shelf collapsing to 1px.
- **Secondary (Tincture Outline)**: Ivory `#FFFDF7` surface, 1px solid `#33291C` border, text in `#33291C`. Hover shifts to `#F2ECE0`.
- **Ghost/Tertiary**: Transparent background, `#5C4F3C` text, hovering to `#EFE7D8` with `0.25rem` radius.

### Cards & Modules
Built on `#FFFDF7` with a 1px solid border in `#E2D6BD`. Section headers within cards feature a 1px border-bottom divider in `#F0E7D5` with Newsreader titles and Plus Jakarta Sans uppercase tracking labels (`label-sm`).

### Input Fields & Controls
- **Inputs**: Warm cream interior (`#FAF6EE`), 1px solid `#D8CABA`, 4px corner radius. Focused state applies a 1.5px border in `#33291C` and a warm glow ring of `0 0 0 3px rgba(51, 41, 28, 0.08)`.
- **Checkboxes & Radios**: 1.5px border in `#7D7059` on `#FFFDF7`. Checked state fills with `#4B7355` containing a sharp ivory checkmark.

### Chips & Pill Badges
- **Status Pills**: Fully rounded capsular silhouettes with `0.25rem` vertical and `0.75rem` horizontal padding. 
  - Verified/In-Stock: `#EBF2EC` background, `#2D5236` text, `#CDE0D0` border.
  - Schedule H / Warning: `#FAF0E1` background, `#8A5A12` text, `#ECD7B7` border.
  - General Meta: `#EFE8DA` background, `#5C4F3C` text.

### Botanical Accent Dividers
Delicate fine-line dividers in `#E2D6BD` accented by centered ornamental geometric nodes or botanical line motifs to demarcate editorial sections.