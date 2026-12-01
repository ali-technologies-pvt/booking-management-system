# Seralia website

The public website, on its own address (website.quickslogix.com), apart from the portals
(booking.quickslogix.com). Plain HTML, CSS and one small script, no build step, so it loads fast
and search engines read it straight away.

- `site/` is served at `/site/`. `site/index.html` is the page; the gateway worker answers `/` on
  the website host with it. Log in and Start free link to the portals host.
- `root/` holds `robots.txt`, `sitemap.xml` and `llms.txt`, answered at the website's root.
  `__DOMAIN__` (website host), `__APP_DOMAIN__` (portals host) and `__DATE__` are filled in by
  `scripts/deploy-cloudflare.mjs --domain <portals host> --website <website host>`, which also
  swaps the two quickslogix.com addresses written in the page.
- `site/brand/` has the logo set: mark, wordmark, light and dark lockups, favicon and app icons.
- `site/shots/` are real screenshots of the portals with demo data (photos from Unsplash).

To preview locally, serve this folder so that `site/` is at `/site/`, for example:

```bash
cd apps/landing && npx serve -l 4321 .
```

then open http://localhost:4321/site/.
