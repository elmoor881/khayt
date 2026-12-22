# KHAYT — Visual identity

## Brand idea
**KHAYT / خيط** connects the people, workshops and factories behind Egypt's garment industry. The identity combines a continuous thread, a needle and a structured industrial frame: craft made connected.

## Logo assets
- `frontend/public/brand/mark.svg` — primary dark app mark.
- `frontend/public/brand/mark-light.svg` — mark for light surfaces.
- `frontend/public/brand/logo.svg` — bilingual horizontal lockup for dark surfaces.

Use the SVG masters wherever possible. Keep clear space around the mark equal to at least one quarter of its width. Do not stretch, rotate, recolor individual parts, add effects, or place the dark mark on a low-contrast dark surface.

## Color palette
| Token | Hex | Role |
|---|---|---|
| Industrial Navy | `#0E2035` | Primary brand, headings, navigation |
| Deep Navy | `#1B3A5C` | Secondary depth and surfaces |
| Thread Teal | `#14A39D` | Primary action, links, active states |
| Deep Teal | `#0D7D78` | Hover and high-contrast teal |
| Stitch Gold | `#D99A45` | Small craft accent only |
| Mist | `#F2F5F8` | Main light canvas |
| White | `#FFFFFF` | Cards and reversed text |

Use navy for structure, teal for interaction, and gold sparingly. Do not use gold for body text or primary actions.

## Typography
- Arabic: IBM Plex Sans Arabic for interface text; Cairo may be used for expressive headings.
- Latin: system sans-serif / Arial fallback.
- Prefer 700–800 weights for headings and 400–500 for long-form content.
- Preserve RTL layout and use tabular numerals for financial and operational values.

## Voice and messaging
- Clear, practical, confident and respectful of skilled trades.
- Core tagline: **كل مهارة تجد فرصتها**.
- Describe KHAYT as a garment-industry marketplace connecting workers, workshops, factories and service providers.
- Avoid language that implies KHAYT takes a commission on wages or contracts.

## UI principles
1. Teal is reserved for meaningful actions and active states.
2. Navy anchors navigation and information hierarchy.
3. Use consistent 8px spacing increments and restrained radii.
4. Maintain visible keyboard focus, accessible contrast and touch targets.
5. Prefer functional clarity over decorative glass effects, especially on low-end mobile devices.

## Accessibility and implementation
The SVGs are vector assets and include no embedded raster data. When used as decorative marks, provide an accessible label on the containing link; when used as informative imagery, supply meaningful alternative text. Keep the existing font loading and design tokens in `frontend/src/app/globals.css` aligned with this guide.
