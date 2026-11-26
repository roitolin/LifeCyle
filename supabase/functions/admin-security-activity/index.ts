import { createClient } from 'npm:@supabase/supabase-js@2';

const dayMs = 24 * 60 * 60 * 1000;
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

type FirewallAction = {
  action: string;
  count: number;
  host: string;
  public_ip: string;
  ruleId: string | null;
  ruleName: string | null;
  startTime: string;
  endTime: string;
};

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function toEvent(row: FirewallAction) {
  const rule = row.ruleName || row.ruleId || 'Firewall rule';
  const category = row.ruleId === 'sys_dos_mitigation'
    ? 'ddos'
    : /\bsql[\s_-]*injection\b|\bsqli\b/i.test(rule)
      ? 'sql_injection'
      : 'firewall';

  return {
    category,
    rule: row.ruleId === 'sys_dos_mitigation' ? 'DDoS mitigation' : rule,
    action: row.action,
    count: row.count,
    host: row.host,
    ip: row.public_ip,
    startTime: row.startTime,
    endTime: row.endTime,
  };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);

  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!bearer) return json({ error: 'Sign in to view security activity.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Authorization is unavailable.' }, 503);

  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Validate the session in Auth and read the current role from the database.
    const { data: { user }, error: sessionError } = await admin.auth.getUser(bearer);
    if (sessionError || !user) return json({ error: 'Your session is invalid or expired.' }, 401);

    const { data: actor, error: roleError } = await admin.from('users')
      .select('role, disabled').eq('id', user.id).maybeSingle();
    if (roleError) return json({ error: 'Authorization is unavailable.' }, 503);
    if (actor?.role !== 'super_admin' || actor.disabled) {
      return json({ error: 'Only super admins can view security activity.' }, 403);
    }

    const token = Deno.env.get('VERCEL_FIREWALL_READ_TOKEN')?.trim();
    const projectId = Deno.env.get('VERCEL_FIREWALL_PROJECT_ID')?.trim();
    if (!token || !projectId) return json({ status: 'not_configured' });

    const now = Date.now();
    const params = new URL(request.url).searchParams;
    const cursor = params.get('cursor');
    const through = cursor ? Number(params.get('through')) : now;
    if (!Number.isSafeInteger(through) || through > now || through < now - dayMs || (cursor && cursor.length > 4096)) {
      return json({ error: 'Refresh the activity list before loading older results.' }, 400);
    }

    const url = new URL('https://api.vercel.com/v1/security/firewall/events');
    url.search = new URLSearchParams({
      projectId,
      sort: 'startTime:desc',
      limit: '50',
      startTimestamp: String(through - dayMs),
      endTimestamp: String(through),
    }).toString();
    const teamId = Deno.env.get('VERCEL_FIREWALL_TEAM_ID')?.trim();
    if (teamId) url.searchParams.set('teamId', teamId);
    if (cursor) url.searchParams.set('cursor', cursor);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.warn('Firewall activity provider returned status', response.status);
      return json({ error: response.status === 401 || response.status === 403
        ? 'Vercel denied access to this project’s firewall activity.'
        : 'Vercel firewall activity is temporarily unavailable.' }, 502);
    }

    const data = await response.json() as {
      actions?: FirewallAction[];
      pagination?: { next?: string | null };
    };
    if (!Array.isArray(data?.actions)) return json({ error: 'Vercel returned an unexpected activity response.' }, 502);

    return json({
      status: 'ready',
      events: data.actions.map(toEvent),
      cursor: typeof data.pagination?.next === 'string' ? data.pagination.next : null,
      through,
    });
  } catch {
    return json({ error: 'Security activity is temporarily unavailable.' }, 502);
  }
});
