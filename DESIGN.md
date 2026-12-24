# Quillwork editorial workspace

Adapted from the supplied Stitch export (19 desktop/mobile screens, December 2026).
The mockups define layout, components and visual language, not new product capabilities.

| Token | Value |
| --- | --- |
| Paper | #F8F7F3 |
| Ink | #242822 |
| Olive primary | #52664B |
| Terracotta accent | #8D4D33 (contrast-safe) |
| Rule | #DCD9D0 |
| Raised paper | #FFFFFF |
| Quiet surface | #F3F1EB |

Crimson Pro for editorial headings, Lato for controls and prose, Spline Sans Mono for timestamps/counts. Locally hosted Latin WOFF2 subsets with their upstream OFL licenses; system fallback for other scripts. GitHub Pages and the frontend Docker build have separate static roots, so only their actually used fonts are copied into each. Crimson Pro shares one identical font file across its three weights in each root. Light is default; the existing explicit dark/system preference remains available.

## Screen mapping
- Public landing and privacy entry: GitHub Pages `docs/`, with illustrative product copy and actual synthetic application screenshots.
- Sign-in: `/signin` (real LinkedIn and Google OAuth, not mock email/password).
- Onboarding: `/welcome`, four actual setup steps; no fake state picker or skipped required setup.
- Posts: `/`, review queue, approved and history; quick idea intake above active queues.
- Review editor: `/#post-ID`, same existing API actions and publishing confirmations. Compact queue approval shows full draft text and requires confirmation. Live desktop preview; mobile preview toggle and fixed action bar. Never show preview reactions as real actions.
- Published/uncertain: history/details, X adaptation and manual copy/share; uncertain delivery must be verified before another attempt.
- Ideas: `/ideas`, actual FIFO queue and Gemini idea generation, without invented inbox states.
- Calendar: `/calendar`, original week and five-week planner, bulk actions, drag where supported, and schedule dialog.
- Settings: `/settings`, seven actual anchors and account controls. No invented integrations, billing or role hierarchy.
- Legal: `/privacy`, `/terms`, real policy text.
- Mobile counterparts use native responsive layout rather than separate mock routes.

## Verification
Build and lint using the locked package manager. For the optional browser smoke, start a compiled preview on loopback (`pnpm preview --host 127.0.0.1 --port 43992`), provide an installed Playwright module (`PLAYWRIGHT_MODULE` absolute module path if not installed here), then run `node scripts/stitch-smoke.cjs` from frontend. Chrome must be installed. Test snapshots go to a temporary directory unless SCREENSHOT_DIR is supplied. All API responses are synthetic and external requests are blocked. This checks UI behavior, not real OAuth, real Gemini, LinkedIn delivery, database or container security.
