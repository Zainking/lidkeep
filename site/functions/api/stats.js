// GET /api/stats — page views for the site, read from Cloudflare Web Analytics.
//
// Runs as a Pages Function, so the API token stays server-side and never
// reaches the browser. Responses are cached at the edge for 5 minutes because
// every miss costs a GraphQL query against the account.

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

const json = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });

async function queryAnalytics(env, variables) {
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: QUERY, variables }),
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
  };
}

export async function onRequestGet(context) {
  const { env, request } = context;

  if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
    return json({ error: 'analytics not configured' }, 503, { 'Cache-Control': 'no-store' });
  }

  // Edge cache: every real request costs a GraphQL round trip, so hold results.
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).toString(), request);
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  try {
    const now = new Date();
    const iso = (offsetDays) =>
      new Date(now.getTime() - offsetDays * 864e5).toISOString();

    const stats = await queryAnalytics(env, {
      account: env.CLOUDFLARE_ACCOUNT_ID,
      from30: iso(30),
      from7: iso(7),
      to: now.toISOString(),
    });

    const res = json(
      { ...stats, updated: now.toISOString() },
      200,
      { 'Cache-Control': `public, max-age=${CACHE_TTL}` }
    );
    context.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (err) {
    // Degrade quietly: the page hides the counter when this fails.
    return json(
      { error: String(err?.message || err) },
      502,
      { 'Cache-Control': 'no-store' }
    );
  }
}
