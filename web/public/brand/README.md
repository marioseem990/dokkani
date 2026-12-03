# Dokkani logo — working set

Built from the supplied `dokkany-source-original.svg` (kept in this folder for reference).

The artwork is unchanged: same paths, same gradients, same proportions, same positions. The only edit is that the three text elements are now outlines, so the file no longer depends on Cairo or Montserrat being installed. Every SVG here is paths and gradients only — no `<text>`, no font references.

## Which file to use

| File | Use |
| --- | --- |
| `svg/dokkany-lockup.svg` | Full stacked lockup, as supplied. Light wordmark, so it goes on dark surfaces: hero, social cards, footer. |
| `svg/dokkany-lockup-on-light.svg` | Same lockup with dark ink, for white and light-grey pages. |
| `svg/dokkany-lockup-horizontal.svg` | Wide spaces: mark right, دكاني and DOKKANY to its left, flush right. Dark surfaces. |
| `svg/dokkany-lockup-horizontal-on-light.svg` | Same, for light surfaces. |
| `svg/dokkany-mark.svg` | The mark alone, with the glow. Hero, social, anywhere with room. |
| `svg/dokkany-mark-solid.svg` | The mark alone with the glow removed. Crisper below about 64px — use this one for the 32px header mark. |
| `svg/dokkany-mark-mono.svg` | One colour. Everything is `currentColor`, so it takes the text colour of wherever it sits. For single-colour print, watermarks, favicons. |
| `svg/dokkany-app-icon.svg` | 1024 square, mark on the purple gradient tile. |

The two `-on-light` files exist because the supplied wordmark is a white-to-lavender gradient: on a white page it disappears. They are the same artwork with the text set in the brand's own dark purple (`#17052E`) and DOKKANY in the brand purple gradient. Nothing else changes.

## PNGs

All transparent except the app icon. Sizes are in the filename.

| File | Pixels |
| --- | --- |
| `png/dokkany-lockup-on-dark-1024.png` | 1024 x 768 |
| `png/dokkany-lockup-on-dark-512.png` | 512 x 384 |
| `png/dokkany-lockup-on-dark-256.png` | 256 x 192 |
| `png/dokkany-lockup-on-light-1024.png` | 1024 x 768 |
| `png/dokkany-lockup-on-light-512.png` | 512 x 384 |
| `png/dokkany-lockup-on-light-256.png` | 256 x 192 |
| `png/dokkany-lockup-horizontal-on-dark-1024.png` | 1024 x 452 |
| `png/dokkany-lockup-horizontal-on-light-1024.png` | 1024 x 452 |
| `png/dokkany-mark-1024.png` | 1024 x 1024, square, centred |
| `png/dokkany-mark-512.png` | 512 x 512, square, centred |
| `png/dokkany-mark-256.png` | 256 x 256, square, centred |
| `png/dokkany-mark-solid-256.png` | 256 x 256, no glow |
| `png/dokkany-mark-mono-256.png` | 256 x 256, one colour |
| `png/dokkany-app-icon-1024.png` | 1024 x 1024, purple gradient tile |

Transparent PNGs of the light lockup need a dark background behind them, or the wordmark vanishes.

## Small sizes

The mark holds at 32px. Use `dokkany-mark-solid.svg` there: at that size the glow in `dokkany-mark.svg` softens the bag outline, while the solid version stays crisp. If a header needs a single asset, `dokkany-mark-solid.svg` is the safer default.

## Colours

| Name | Value |
| --- | --- |
| Bag gradient | `#D946FF` → `#8B20F5` → `#4B0DBB` |
| Lime gradient | `#D7FF45` → `#8DFF00` |
| Wordmark gradient | `#FFFFFF` → `#DCCBFF` |
| Wordmark outline | `#6E22C7` |
| Bag fill | `#17052E` |
| Rule | `#7E24D8` |
| Tagline | `#F5EEFF` |

## Type

Outlines are Cairo ExtraBold (800) for both Arabic lines and Montserrat ExtraBold (800) for DOKKANY, at the sizes the original file declares: 126, 38 and 34 units, DOKKANY with 13 units of letter spacing.

If the supplied file was previewed on a machine without Cairo or Montserrat installed, the browser substituted other fonts. That is why the Arabic here may sit slightly narrower than that preview: this is the real Cairo the file asks for, not a substitute.
