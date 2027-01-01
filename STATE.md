# Free Calorie Counter: STATE

Free, private calorie and weight tracker. Static installable web app (`docs/`,
GitHub Pages), vanilla JS bundled by esbuild, all data in localStorage and
IndexedDB on the user's device. No account, server, ads or analytics.

## Done (fix round 1, 2026-10-20, after Excellence grade 69)
- Daily calorie goal: Settings box (500–10,000, empty clears), Today "of N goal · X left/over",
  History and Compare show it, saved in backup `settings.dailyGoal`, old backups still import.
  Code: `docs/core/goal.js`, `docs/ui/goal.js`.
- Status page `#/admin` (`docs/ui/screen-admin.js`), `/admin/` redirects to it; real on-device checks,
  Important/Key/Basic, JSON shown in page. `/admin/status.json` documented as an exception (REFERENCE.md).
- Settings "Latest Update" card (`docs/ui/latest-update.js`); unit test fails if older than newest docs/ commit.
  Update it every round.
- Removed the hidden legacy-app migration and legacy backup id; README server.js paragraph removed.
- Tour renamed "Quick tour"; weight box says "Pounds only" (kg not supported; stated in the UI).

## Fix round 2 (2026-10-21, after grade 80)
- Status JSON uses lowercase tier/status/overall; overall = worst of Important rows only.
- Backup export check builds a test file from real days and reads it back (Down if not); Latest update folded into Build and version row.
- Storage rows renamed in plain words; dates shown as "Oct 21, 2026"; Settings has its own App status card.

## Fix round 3 (2026-10-21, after grade 85)
- Pages deploy gated on tests: `deploy` job in `.github/workflows/test.yml` needs `test` and `webkit`, push to main only;
  deploys once Settings → Pages → Source is GitHub Actions, until then logs a notice and the branch deploy continues.
- Latest Update now replaces each round (summary and list for the latest round only, 6 items at most, unit test enforces).
- Status page times show the device time zone ("Oct 21, 2026, 7:15 AM CDT"); a check that throws says
  "This check couldn’t run on this device. The browser said: …" instead of the error's type name.
- `docs/404.html` has favicon and apple-touch-icon links, resolved from the site base at any depth.

## Owner items (the "Needs you" list): status on main
- Operator and contact: DONE. Wright AI Solutions, thomas@wrightaisolutions.com, Arizona law, on
  `docs/privacy.html` and `docs/terms.html` (PR #2, merged 2026-10-21).
- Real-iPhone release checklist: DONE. Row dated 2026-10-21 in the RELEASE-CHECKLIST.md Record table
  (iPhone 14, iOS 18.7.2, commit 44f4ed8, all passed), added in cadcd00, after 3597dcf.
- `/admin/status.json` exception: APPROVED by the owner 2026-10-21 (REFERENCE.md, Status page section).
- Branch protection on `main` and Pages source "GitHub Actions": repository settings only the owner can change.

## Own address (2026-10-22, owner chose calories.wright-ai-solutions.com)
- Old-address copy shows a "moving" backup card on Today (`docs/ui/new-address.js`, `backup-reminder.js`); owner steps in REFERENCE.md *Moving to the new address*.
- Red main fixed: modulepreload for build/app.js (the CSP meta stopped Chromium preloading it, +2 s on slow 3G); erase-all, problem-log (CSP blocks inline test script) and Latest Update e2e tests updated.

## Per-food meal logging (2026-10-22)
- Each meal: "Type the total" or "Food by food" on Log Meal (`docs/ui/log-boxes.js`, `docs/ui/log-foods.js`). Last choice remembered per device (`fcc:mealMode`) for meals not logged yet.
- Data: entry gains optional `foods: { meal: [{ name, calories }] }`; `meals[key]` is always their sum (core/entries.js). Typing a total drops that meal's foods. Old days and backups have no `foods` and read unchanged; backup version stays 2.
- Tests: test/unit/foods.test.js, test/e2e/foods.spec.js.

## Security fix round 2 (2026-10-22, after grade 85)
- Framing blocked: early script in docs/index.html stops loading when framed and shows a link; CSP hash updated; test/e2e/framing.spec.js.
- Rest is Thomas-only: Enforce HTTPS in Pages, admin bypass of branch protection.

## Visual redesign (2026-10-23)
- New look across the app: "midnight orchard" dark (bg #070a12, lime + violet light) and "morning orchard" light (bg #f6f4ee). All colours are tokens at the top of `docs/style.css` (a unit test enforces it); the body backgrounds are mirrored in theme.js, the manifest, 404.html, legal.css and the theme-color metas.
- Display face Bricolage Grotesque, self-hosted at `docs/fonts/` (OFL, licence beside it), pre-cached by the service worker; body text stays in the system font.
- Header logo and tab icons (`docs/index.html`), glass cards over a fixed drifting background (`.ambient`), the goal ring round Today's total (`today-meals.js` goalRing; `.goal-meter` is now the ring's arc), per-meal gradient icons (CSS masks keyed on `data-meal`), area glow under chart lines (`chart-draw.js`).
- Motion: never-ending loops are named `ambient-*` (background) or `walk-*` (walkthrough); motion.spec.js ignores `ambient-*` when waiting for a screen to settle.

## Photo estimates (2027-01-01)
- Hidden, off by default: the Settings button (or the Settings title) tapped 7 times shows a card for an Anthropic API key; with a key saved, Log Meal has "Estimate from a photo". Details in REFERENCE.md *Photo estimates*, risks in SECURITY.md.
- `docs/privacy.html` and `docs/terms.html` changed for it (effective 1 January 2027); the changed wording has not been through the lawyer.
- Tests: test/unit/estimate.test.js, test/e2e/estimate.spec.js (Anthropic is mocked; no real call has been made from the app).

## Decisions
- Goal is a per-device pref (`fcc:dailyGoal`), not part of the entries blob.
- Units stay US-only (lbs); kg support not built.

## Checks
`npm run lint`, `typecheck`, `test:unit`, `npx playwright test --project=phone-app` all pass (Chromium).
WebKit job runs in CI only. Rebuild with `npm run build` after editing `docs/` (commits include `docs/build`).

## Open / next
- Real-iPhone run of RELEASE-CHECKLIST.md: done 2026-10-21 on iPhone 14, iOS 18.7.2, all passed (row in the Record table).
- Lawyer review: done and approved per the owner (2026-10-20); the owner says reviewer name and date are not needed (2026-10-21), so don't ask again. Contact email set; operator set to Wright AI Solutions (confirmed by the owner, 2026-10-21).
- `/admin/status.json` exception: approved by Thomas 2026-10-21 (REFERENCE.md).
- Optional: kg setting.
- Excellence fix round 1 (2026-10-22): status-page Warning wording, empty Today total shows 0, "Set a daily goal" link on Today. Still owner-only: Pages source → GitHub Actions; branch protection for admins.
- Excellence fix round 2 (2026-10-22): goal link 44px tap area, goal focus via flag in ui/goal.js (no timer), Latest Update rewritten, its unit test compares commit order. All 164 e2e + 88 unit pass in Chromium.
- Security fix round 1 (2026-10-22, grade 82): meta CSP on all 4 pages (unit test checks inline-script hashes, test/unit/security.test.js); Actions pinned to SHAs; SECURITY.md + .github/dependabot.yml; backup photo types allow-listed (no SVG); Settings "Delete all my data…" (store.eraseAll, test/e2e/erase-all.spec.js). Still owner-only: Pages source, admin bypass.
- Security fix round 2 (2026-10-22, grade 81): backup import sniffs photo bytes (core/backup-format.js) and stores the sniffed type; Latest Update mentions SHA pinning/Dependabot/SECURITY.md; shared-origin risk documented in SECURITY.md + REFERENCE.md. Unit fixtures use real image headers. Local env lacks eslint/playwright/fake-indexeddb deps, so only unit tests ran (all pass except store-local-photos, missing fake-indexeddb). Still owner-only: own origin (docs/CNAME), admin bypass on branch protection.
- Dependency updates (2026-10-23): the 10 separate Dependabot PRs were folded into one PR (Actions on Node 24: checkout v7, setup-node v7, upload-artifact v7, upload-pages-artifact v5, deploy-pages v5; globals, fake-indexeddb). `.github/dependabot.yml` now sends one grouped PR a month per ecosystem and skips npm major versions (TypeScript 7 and ESLint 10 were closed, not adopted). @playwright/test stays at 1.56.1: 1.64.1 made several WebKit tests time out at 30 s (backup share sheet, accessibility of dialogs), so it needs its own look.
- Required Home Screen step (2026-10-22, owner asked): a new user (nothing logged, no photos) on iPhone/iPad or Android in a browser tab gets only an animated walkthrough (`docs/ui/install-gate.js`: welcome, Our mission with the one-minute mission video (`docs/video/`: mp4, captions, posters; owner asked 2026-10-24: it opens full screen by itself from the "Show me how" tap and plays with sound, the step's Next waits until it ends, `fcc:missionVideoWatched` remembers it was watched, a video that can't load unlocks Next; iPhone gets no playsinline so it plays in iPhone's own full-screen player, elsewhere the layer requests element full screen; reduced motion waits for the play button; `sw.js` leaves `video/` to the browser so range requests work and no partial copy is cached), then 3 steps), no way past; its motion is in style.css's motion section. Skipped when installed, on computers, at the old address, for `#/admin`, and for people who already logged days (they keep Today's "back up first" note). E2E: `test/e2e/install-gate.spec.js`; contexts a test makes itself call `openFromHomeScreen` from fixtures.

## Security fix round 1 (2026-10-22, after grade 74)
- Added CSP + `referrer: no-referrer` meta to `docs/admin/index.html` (script hash), referrer meta on all pages; unit test covers admin page.
- Backup import refuses files over 200 MB (`MAX_BACKUP_BYTES`, backup-file.js).
- Still owner-only: Pages source → GitHub Actions (live site stale), custom domain DNS (calories.wright-ai-solutions.com), admin bypass on branch protection. Unit/e2e not fully run here (dev deps missing in the sandbox; the store-local-photos test needs fake-indexeddb).

## Security fix round 2 (2026-10-22, after grade 85)
- index.html inline script redirects http: to https: (CSP hash updated); Latest Update refreshed; CI checkout fetch-depth 0.
- Still owner-only: tick Enforce HTTPS in Pages, admin-bypass in branch protection.

## Security fix round 1 (2026-10-22, after grade 79)
- Red CI fixed: Latest Update freshness test (test/unit/goal.test.js) now ignores docs/sw.js (build-stamped) as well as docs/build, so rebuild-only commits no longer fail it. All unit tests pass except store-local-photos locally (fake-indexeddb not installed in this sandbox; CI uses npm ci).
- Live site: https://calories.wright-ai-solutions.com/ (old github.io address redirects there).
- Still owner-only: tick Enforce HTTPS, set Pages source to GitHub Actions, branch protection "no bypass". Then confirm Tests are green and the live index.html matches HEAD.
