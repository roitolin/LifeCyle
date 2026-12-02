import { verifiedCheckoutDestination } from '../_shared/checkoutReturn.ts';

Deno.serve(async request => {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (request.method !== 'GET') return new Response('Method not allowed.', { status: 405, headers });
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const destination = secret ? await verifiedCheckoutDestination(request.url, secret) : null;
  if (!destination) return new Response('Invalid checkout return link.', { status: 400, headers });
  return new Response(null, { status: 303, headers: { ...headers, Location: destination } });
});
