# MediSync design system

Primary teal #0D9488 (decorative), #0F766E main CTA on white (5.47:1 contrast); secondary #0284C7, accent #38BDF8, mint #CCFBF1, background #F8FAFC, surface #FFFFFF, dark #020617, ink #0F172A, muted #475569, error #DC2626, warning #F59E0B. White on primary decorative teal fails normal text contrast, so use deep teal and dark ink on mint/amber; validate full UI before claim. Fonts Plus Jakarta Sans/Sora (headings), Inter (body) with system fallbacks, tabular numerals. 8pt spacing, 44px hit targets, 20px panel radii; visible keyboard focus; opaque clinical/financial panels; reduced-motion. Glass accents only in public hero UI. Original icon: connected heart/pulse on teal rounded square, sky accent dot. No fabricated patient testimonials or activity counts.

Canva was attempted; generation unavailable due exhausted free AI quota, not purchased. Local vector assets and design system are the approved specification fallback. Compose a landing, mobile/desktop patient/doctor/admin dashboard, and appointment flow board in Canva when credits available. Mark mockup/sample data as such.

## P25 visual redesign (candidate)

The original prompt's premium teal/mint/sky healthcare aesthetic is retained but the previous hero icon composition is replaced with original generated transparent sea-glass heart artwork (decorative, not diagnostic). Responsive compressed WebP variants at 640 and 1000 pixels are served locally. The layered ambient medical ground, animated ECG path, floating opaque-readable status cards and hero entry preserve reduced-motion behavior. Updated header, palette surfaces, buttons, card borders, role bento grid, forms and sign-in page use the same visual system; actual workflow data and authorization are not replaced. No new external images, provider likenesses, or fabricated metrics. Existing 23 sections and ten authenticated workflows are retained. The new image is a rendered illustration, not a 3D mesh or clinical representation; the existing interactive medical illustration remains a separate feature.

A public-landing browser regression assertion checks that the original image decodes successfully, ECG renders, and all 23 sections and actions remain. Local build passes. The local Chromium executable wrapper lacks its actual browser binary; full screenshot, responsive/a11y and Lighthouse verification must run via the existing isolated GitHub CI before promotion.

## P26 responsive workspace navigation (candidate)
The existing ten role-specific dashboard navigation lists now provide a four-link mobile bottom bar derived exclusively from each authenticated role's authorized routes, with safe-area spacing and active route indicators. Desktop sidebar collapse/expand preserves accessible labels and semantic links instead of leaving inaccessible icon-only navigation. Added actual ten-role browser coverage for authorized shortcuts and patient navigation, plus desktop collapse behavior. Local TypeScript and lint passed; full GitHub verification remains required.

## Canva-ready design brief

Create 1920x1080 board plus 390x844 mobile views: MediSync heart/pulse logo and wordmark, teal/mint/sky token swatches, font specimen and component spacing. Hero headline "Your Health. Connected. Simplified." with real search, appointment button, vector pulse graph and linked calendar/shield/document icons. Dashboard 240px sidebar and responsive bento; mobile bottom navigation; clear empty states; appointment steps (provider/time/reason/review), no fake health or revenue stats. Use original SVG for logo and product illustration, create 192/512 PWA icons and 1200x630 Open Graph image as applicable. Export only optimized original assets, no protected or stock licensed images. Keep contrast and reduced-motion controls. Canva AI quota was exhausted during attempted generation, so no paid assets or public Canva link were created; local originals serve as fallback.

## Brand asset reference

**Scope:** portfolio-grade educational healthcare workspace, synthetic demonstration only. No medical identity, verified practitioner status, genuine clinics, paid service or emergency dispatch claims.

### Logo and icon system
- Original rounded-square teal mark, white outline heart and mint pulse motif (the existing application identity).
- `wordmark-light.svg/png`, `wordmark-dark.svg/png`: horizontal wordmarks with high-contrast light and dark lockups.
- `mark-monochrome.svg/png`: monochrome fallback, clear at small size.
- `favicon.svg`, `favicon-32.png`, `favicon.ico`: compact browser-icon exports.
- Existing app assets in `rebuild/frontend/public/assets/`: `medisync-mark.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `medisync-social.png` (current OG and installable PWA assets). New alternatives do not change the service worker allowlist.

### Palette and typography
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

### Original illustration / background
- `hero-illustration.svg/png/webp` original abstract heart motif. Decorative only; not ECG data. The live landing has a separately interactive accessible pulse trace and static reduced-motion fallback.
- `background-grid.svg/png/webp` quiet teal line grid.
- `social-open-graph.svg/png/webp` 1200×630 brand/social alternative, explicitly educational.
- `landing-wireframe-desktop.svg/png`, `landing-wireframe-mobile.svg/png`: original 23-section structural guides, not rendered app screenshots.

### Actual rendered desktop/mobile and role screenshots
The browser verification scenario captures the actual educational landing and synthetic patient/doctor/admin/appointment screens into **ci-previews/p12-brand-mockups/**; these PNGs are real browser captures, not invented interface images. They are generated during CI rather than bundled into app cache. No real patient data or credentials are used. See the exact CI artifact when available.

### Technical asset policy
Original local SVG and PNG assets plus optimized local WebP derivatives. No external image requests, copyrighted logos, brand impersonation, or fabricated claims. SVG source stays editable; no additional private route or data is cached.
