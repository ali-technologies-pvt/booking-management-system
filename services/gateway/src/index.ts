/**
 * The front door when everything lives on one domain (e.g. booking.quickslogix.com):
 *
 *   /api/...        -> the API worker (the /api prefix is removed)
 *   /admin/...      -> Super Admin Portal
 *   /b/<business>/  -> that business's Client Portal (booking page)
 *   everything else -> Business Portal
 *
 * Files that exist (scripts, styles, icons) are served by Cloudflare before this code runs.
 * This only answers the API and the page addresses each single-page app handles itself.
 */
interface Env {
  ASSETS: Fetcher;
  API: Fetcher;
}

const appFor = (pathname: string): string => {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return '/admin/';
  if (pathname === '/b' || pathname.startsWith('/b/')) return '/b/';
  return '/';
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const target = new URL(request.url);
      target.pathname = url.pathname.slice('/api'.length) || '/';
      return env.API.fetch(new Request(target, request));
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }

    // A file that is not there (e.g. a script from an earlier release) is a real 404. Answering
    // it with a page would hand the browser HTML where it expects a script.
    if (/\.[a-z0-9]{1,8}$/i.test(url.pathname)) {
      return new Response('Not found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const app = appFor(url.pathname);
    const page = await env.ASSETS.fetch(new Request(new URL(app, url), request));
    const headers = new Headers(page.headers);
    // Pages always come fresh, so a new release shows up straight away.
    headers.set('Cache-Control', 'no-cache');
    return new Response(page.body, { status: page.ok ? 200 : page.status, headers });
  },
} satisfies ExportedHandler<Env>;
