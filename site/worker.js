// lidkeep site — Worker for the stats API, with static assets served by the
// assets binding.
//
// Why not Pages: `wrangler pages deploy` uploads static assets only and
// silently ignores a functions/ folder, so /api/stats fell through to the HTML
// and the counter stayed hidden. A Worker with an assets binding routes both
// from one deploy, with no build-order games.

const CACHE_TTL = 300;
const HOST = 'lidkeep.wangziyi.site';

const QUERY = `
query Stats($account: String!, $from30: Time!, $from7: Time!, $to: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      all: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $from30, datetime_leq: $to, requestHost: "${HOST}" }
        limit: 1
      ) { count }
      week: rumPageloadEventsAdaptiveGroups(
        filter: { datetime_geq: $from7, datetime_leq: $to, requestHost: "${HOST}" }
        limit: 1
      ) { count }
    }
  }
}`;

const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

async function getStats(env) {
  const now = new Date();
  const iso = (d) => new Date(now.getTime() - d * 864e5).toISOString();

  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        account: env.CLOUDFLARE_ACCOUNT_ID,
        from30: iso(30),
        from7: iso(7),
        to: now.toISOString(),
      },
    }),
  });

  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors.map((e) => e.message).join('; '));
  }

  const acct = payload.data?.viewer?.accounts?.[0];
  if (!acct) throw new Error('account not found in analytics response');

  return {
    total: acct.all?.[0]?.count ?? 0,
    week: acct.week?.[0]?.count ?? 0,
    updated: now.toISOString(),
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname !== '/api/stats') {
      return env.ASSETS.fetch(request);
    }

    if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
      return json({ error: 'analytics not configured' }, 503, {
        'Cache-Control': 'no-store',
      });
    }

    // Edge cache: each miss costs one GraphQL round trip against the account.
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), request);
    const hit = await cache.match(cacheKey);
    if (hit) return hit;

    try {
      const stats = await getStats(env);
      const res = json(stats, 200, {
        'Cache-Control': `public, max-age=${CACHE_TTL}`,
      });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    } catch (err) {
      // Degrade quietly: the page hides the counter when this fails.
      return json({ error: String(err?.message || err) }, 502, {
        'Cache-Control': 'no-store',
      });
    }
  },
};
