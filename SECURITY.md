# Security

Free Calorie Counter keeps all data on the user's own device and has no server or accounts.
To report a vulnerability, email thomas@wrightaisolutions.com with the details. Please don't open a public issue for it.

## Photo estimates

The optional photo estimates (REFERENCE.md, *Photo estimates*) call `https://api.anthropic.com` straight from the browser with an API key the person pastes in. No key is ever in this repository or the published files. The key sits in `localStorage` (`fcc:estimateKey`) unencrypted, so anyone with the unlocked device can use or read it: give it its own key with a low spending limit, and delete that key in the Anthropic Console if the device is lost. The tap that reveals the setting hides it; it is not a security control. The CSP's `connect-src` in `docs/index.html` allows only the app itself and that one host.

## Own web origin

Since 2026-10-22 the app is served from `https://calories.wright-ai-solutions.com/`, an origin of its own, so no other site can read its `localStorage` or IndexedDB. The old address, `thomaswright03.github.io/Free-Calorie-Counter/`, redirects there. Data saved at the old address stays with it, so the copy there asked people to save a backup to import at the new one (`docs/ui/new-address.js`).

GitHub Pages cannot send `frame-ancestors`, `X-Frame-Options` or `X-Content-Type-Options`; the CSP is set by `<meta>`. Against clickjacking, an early inline script in `docs/index.html` stops loading and shows only a link to open the app in its own tab when the page is framed (`window.top !== window.self`; test `test/e2e/framing.spec.js`). A header-capable host would still be the stronger fix.
