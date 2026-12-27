# MediSync original brand exports

**Scope:** portfolio-grade educational healthcare workspace, synthetic demonstration only. No medical identity, verified practitioner status, genuine clinics, paid service or emergency dispatch claims.

## Logo and icon system
- Original rounded-square teal mark, white outline heart and mint pulse motif (the existing application identity).
- `wordmark-light.svg/png`, `wordmark-dark.svg/png`: horizontal wordmarks with high-contrast light and dark lockups.
- `mark-monochrome.svg/png`: monochrome fallback, clear at small size.
- `favicon.svg`, `favicon-32.png`, `favicon.ico`: compact browser-icon exports.
- Existing app assets in parent folder: `medisync-mark.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `medisync-social.png` (current OG and installable PWA assets). New alternatives do not change the service worker allowlist.

## Palette and typography
| Role | Value |
|---|---|
| Ink | #0F172A |
| Light background | #F8FAFC |
| Surface | #FFFFFF |
| Brand teal / accessible foreground | #0F766E |
| Decorative teal | #0D9488 |
| Mint | #CCFBF1 |
| Sky accent | #38BDF8 |
| Dark background | #020617 |
| Dark text | #F1F5F9 |
| Dark teal text | #5EEAD4 |

Application typography: Inter / Segoe UI / Arial body; Plus Jakarta Sans / Segoe UI / Arial headings, with local fallbacks. Export wordmark uses DejaVu Sans standard local typography; SVG source is editable and PNG is the exact local raster. Preserve 1/4 mark-width clear space; avoid implying clinical authority with medical certification symbols.

## Original illustration / background
- `hero-illustration.svg/png/webp` original abstract heart motif. Decorative only; not ECG data. The live landing has a separately interactive accessible pulse trace and static reduced-motion fallback.
- `background-grid.svg/png/webp` quiet teal line grid.
- `social-open-graph.svg/png/webp` 1200×630 brand/social alternative, explicitly educational.
- `landing-wireframe-desktop.svg/png`, `landing-wireframe-mobile.svg/png`: original 23-section structural guides, not rendered app screenshots.

## Actual rendered desktop/mobile and role mockups
The browser verification scenario captures the actual educational landing and synthetic patient/doctor/admin/appointment screens into **ci-previews/p12-brand-mockups/**; these PNGs are real browser captures, not invented interface images. They are generated during CI rather than bundled into app cache. No real patient data or credentials are used. See the exact CI artifact when available.

## Technical asset policy
Original local SVG and PNG assets plus optimized local WebP derivatives. No external image requests, copyrighted logos, brand impersonation, or fabricated claims. SVG source stays editable; no additional private route or data is cached.
