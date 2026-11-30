# Seralia website

The public website shown at `/` on the live domain. Plain HTML, CSS and one small script, no build
step, so it loads fast and search engines read it straight away.

- `site/` is served at `/site/`. `site/index.html` is the page; the gateway worker answers `/`
  with it for visitors and with the Business Portal for a business that is signed in on that
  browser (the portal sets the `seralia_portal` flag cookie).
- `root/` holds `robots.txt`, `sitemap.xml` and `llms.txt`, copied to the domain root.
  `__DOMAIN__` and `__DATE__` are filled in by `scripts/deploy-cloudflare.mjs`.
- `site/brand/` has the logo set: mark, wordmark, light and dark lockups, favicon and app icons.
- `site/shots/` are real screenshots of the portals with demo data (photos from Unsplash).

To preview locally, serve this folder so that `site/` is at `/site/`, for example:

```bash
cd apps/landing && npx serve -l 4321 .
```

then open http://localhost:4321/site/.
