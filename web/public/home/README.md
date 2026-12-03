# Dokkani homepage — handover

Static, self-contained. No build step, no dependencies, no CDN. Drop the folder into the repo and serve it.

## Files

```
index.html          the homepage (all markup, RTL, Arabic)
styles.css          all styling, including both breakpoints
assets/             11 product photos (jpg, 900x900)
fonts/Cairo.ttf     Cairo variable font (weights 200-1000), self-hosted
logo/               brand mark and lockups, SVG + PNG
```

## How to run it

Open `index.html` directly in a browser, or serve the folder:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000/`. Everything is relative-path, so it also works from a subdirectory.

## Page structure

One seller's storefront, top to bottom:

1. Announcement bar
2. Header: logo lockup, search, account / cart
3. Category strip (8 tiles)
4. Hero banner
5. Today's deals (4 cards, discount tabs)
6. Limited drops (5 cards, gradient borders)
7. Popular now (8 cards)
8. Promo band
9. Coupons
10. Reassurance row (shipping, returns, payment, support)
11. Testimonials
12. Footer: nav lockup, four link columns, socials, copyright

## Breakpoints

Mobile-first. Two breakpoints, both `max-width`:

| Range | Layout |
| --- | --- |
| up to 699px | single column, 2-up product grids, horizontally scrolling category strip, compact header, footer columns stacked |
| 700px - 1023px | 3-up deals, 2-up popular, banners side by side, category strip wraps |
| 1024px and up | 1440-wide container, 8 category columns, 4-up deals, 5-up drops, 4-up popular in two rows, footer links in one row |

Change the two numbers in `styles.css` (`@media (max-width:699px)` and `@media (max-width:1023px)`) if the app's own grid differs.

## Colours

Set once at the top of `styles.css` as custom properties:

| Token | Value | Use |
| --- | --- | --- |
| `--pur` | `#7C1FF0` | primary purple |
| `--pur-d` | `#3D0596` | deep purple, bands and gradients |
| `--ink` | `#1B1730` | text |
| `--lime` | `#BEF64B` | accent, chips, stock counts, buttons |
| `--paper` | `#F2F1F5` | page background |

Gradients are purple to violet on the deals and promo bands; card backgrounds are tinted per category, and shadows are coloured rather than grey. Body copy always sits on a flat fill, never on a gradient.

## Fonts

`fonts/Cairo.ttf` is loaded with `@font-face` in `styles.css` and applied to `html`. Arabic shaping and the Latin line both come from this one file, so nothing depends on Google Fonts being reachable. Keep `font-display: swap`.

The page assumes `dir="rtl"` on `<html>`. Latin numerals and the `-27%` discount tab use `direction: ltr` locally so they don't reverse.

## Logo

`logo/` holds every variant. All SVGs are outlines, so they render without the font installed.

| File | Use |
| --- | --- |
| `nav-lockup.svg` | header and footer, light background (mark + Arabic wordmark) |
| `nav-lockup-light.svg` | header and footer, dark background |
| `mark.svg` | glossy mark, hero and social |
| `mark-flat.svg` | two-colour mark, small or single-colour print |
| `mark-mono.svg` | one colour, uses `currentColor` so it inherits text colour |
| `wordmark.svg` / `wordmark-light.svg` | Arabic دكاني alone |
| `lockup.svg` / `lockup-light.svg` | stacked: mark, دكاني, DOKKANY, tagline with rocket. Hero, social, footer |
| `lockup-horizontal.svg` / `lockup-horizontal-light.svg` | wide spaces, email signatures |
| `app-icon.svg` | app icon and PWA, purple gradient tile |
| `app-icon-1024.png` | 1024x1024 PNG for the manifest and store listings |
| `mark-256.png`, `lockup-light.png`, `nav-lockup-light.png` | raster fallbacks |

The header and footer use `nav-lockup-light.svg` inline (it is pasted into `index.html` as an SVG so it can inherit the page's colour), so swapping the logo means editing that inline block, not just the file.

## Before this goes live

- **Prices and the discount percentages are placeholders.** Replace them with real data from the products table.
- **The shop «دار نور» and its products are a demo.** The photos are stand-ins from Wikimedia Commons and are not licensed for commercial use. Swap in real seller photos before launch.
- **Testimonials are written examples**, not real customer quotes.
- The plan card mentions 150 ج.م / month and a 14-day trial. Confirm the real pricing before publishing.
