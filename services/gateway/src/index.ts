/**
 * The front door. Two addresses point at this one worker:
 *
 *   website host (e.g. website.quickslogix.com)  -> the Seralia marketing website only.
 *                                                   Any app address there (/login, /b/...)
 *                                                   is sent on to the app host.
 *   app host (e.g. booking.quickslogix.com)      -> the portals, never the website:
 *     /               -> Business Portal (its own sign-in screen when signed out)
 *     /api/...        -> the API worker (the /api prefix is removed)
 *     /admin/...      -> Super Admin Portal
 *     /b/<business>/  -> that business's Client Portal (booking page)
 *     everything else -> Business Portal
 *
 * Files that exist (scripts, styles, icons) are served by Cloudflare before this code runs.
 * This only answers the API and the page addresses each single-page app handles itself.
 */
interface Env {
  ASSETS: Fetcher;
  API: Fetcher;
  /** Host of the marketing website, e.g. website.quickslogix.com. Empty: no website. */
  WEBSITE_HOST?: string;
  /** Host of the portals, e.g. booking.quickslogix.com. */
  APP_HOST?: string;
}

/** Files the website keeps at its root, stored under /site/root/ in the bundle. */
const WEBSITE_ROOT_FILES = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);

/** The app host is not for search engines, except each business's own booking page. */
const APP_ROBOTS = `User-agent: *
Allow: /b/
Disallow: /
`;

const appFor = (pathname: string): string => {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return '/admin/';
  if (pathname === '/b' || pathname.startsWith('/b/')) return '/b/';
  return '/';
};

/** Serve a stored file as a fresh page: a new release shows up straight away. */
const servePage = async (env: Env, request: Request, path: string): Promise<Response> => {
  const page = await env.ASSETS.fetch(new Request(new URL(path, request.url), request));
  const headers = new Headers(page.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(page.body, { status: page.ok ? 200 : page.status, headers });
};

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const website = env.WEBSITE_HOST && url.hostname === env.WEBSITE_HOST;

    if (website) {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return servePage(env, request, '/site/');
      }
      if (WEBSITE_ROOT_FILES.has(url.pathname)) {
        return servePage(env, request, `/site/root${url.pathname}`);
      }
      // The website's own files are served before this runs; anything else belongs to the app.
      if (env.APP_HOST && !url.pathname.startsWith('/site/')) {
        const target = new URL(request.url);
        target.hostname = env.APP_HOST;
        return Response.redirect(target.toString(), 301);
      }
      return notFound();
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const target = new URL(request.url);
      target.pathname = url.pathname.slice('/api'.length) || '/';
      return env.API.fetch(new Request(target, request));
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }

    if (url.pathname === '/robots.txt') {
      return new Response(APP_ROBOTS, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'max-age=3600' },
      });
    }

    // A file that is not there (e.g. a script from an earlier release) is a real 404. Answering
    // it with a page would hand the browser HTML where it expects a script.
    if (/\.[a-z0-9]{1,8}$/i.test(url.pathname)) return notFound();

    return servePage(env, request, appFor(url.pathname));
  },
} satisfies ExportedHandler<Env>;
