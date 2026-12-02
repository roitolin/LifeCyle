// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2';
import { consumeUserRateLimit } from '../_shared/security.ts';
import { BANK_PAYOUT_CHANNEL_CODES, xenditPayoutChannelCode } from '../_shared/xenditPayoutChannels.ts';

const XENDIT_PAYOUTS_URL = 'https://api.xendit.co/v2/payouts';
const MAX_BODY_BYTES = 8 * 1024;

function corsHeaders(request: Request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('origin') || '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function basicAuth(secretKey: string) {
  return `Basic ${btoa(`${secretKey}:`)}`;
}

function isObviouslyLiveKey(secretKey: string) {
  const key = secretKey.trim().toLowerCase();
  return key.startsWith('xnd_production_') ||
    key.startsWith('sk_live_') ||
    /^(?:live|production)[_-]/.test(key);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function errorCode(value: unknown) {
  if (typeof value === 'object' && value !== null && 'error_code' in value) {
    const code = String((value as { error_code?: unknown }).error_code || '').trim();
    if (code) return code.slice(0, 80);
  }
  return 'payout_request_failed';
}

function generateNumericReferenceNo() {
  const nowStr = String(Date.now());
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += String(Math.floor(Math.random() * 10));
  }
  return `7${nowStr}${suffix}`.slice(0, 19);
}

async function readJson(request: Request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) throw new Error('body_too_large');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) throw new Error('body_too_large');
  return JSON.parse(raw);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(request) });
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const xenditSecretKey = Deno.env.get('XENDIT_SECRET_KEY')?.trim() || '';
  if (!supabaseUrl || !serviceRoleKey || !xenditSecretKey) {
    return jsonResponse(request, { error: 'Shop withdrawals are not configured.' }, 503);
  }
  if (isObviouslyLiveKey(xenditSecretKey)) {
    return jsonResponse(request, { error: 'Test withdrawals are disabled for live Xendit keys.' }, 503);
  }

  const accessToken = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return jsonResponse(request, { error: 'Sign in before withdrawing shop earnings.' }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonResponse(request, { error: 'Your session is invalid or expired.' }, 401);
  }

  const { data: actor, error: actorError } = await admin
    .from('users')
    .select('disabled')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (actorError) {
    console.error('Unable to authorize shop withdrawal:', actorError.code || 'unknown');
    return jsonResponse(request, { error: 'Unable to authorize this withdrawal.' }, 500);
  }
  if (!actor || actor.disabled) {
    return jsonResponse(request, { error: 'This account cannot request shop withdrawals.' }, 403);
  }

  let input: { requestId?: unknown; amount?: unknown; payoutChannelCode?: unknown };
  try {
    input = await readJson(request);
  } catch (error) {
    const status = error instanceof Error && error.message === 'body_too_large' ? 413 : 400;
    return jsonResponse(request, { error: 'Invalid withdrawal request.' }, status);
  }

  const requestedPayoutChannelCode = input?.payoutChannelCode == null
    ? ''
    : String(input.payoutChannelCode).trim().toUpperCase();
  if (requestedPayoutChannelCode && !BANK_PAYOUT_CHANNEL_CODES.includes(requestedPayoutChannelCode)) {
    return jsonResponse(request, { error: 'Shop withdrawals can only be sent to a supported bank account.' }, 400);
  }

  const rateLimit = await consumeUserRateLimit(admin, 'shop-manual-withdrawal', userData.user.id, 10, 5 * 60);
  if (rateLimit.unavailable) {
    return jsonResponse(request, { error: 'Security checks are temporarily unavailable.' }, 503);
  }
  if (!rateLimit.allowed) {
    return jsonResponse(request, {
      error: 'Too many withdrawal requests. Please wait before trying again.',
      retryAfterSeconds: rateLimit.retryAfterSeconds,
    }, 429);
  }

  const rawAmount = input?.amount;
  const requestedAmount = typeof rawAmount === 'number' || typeof rawAmount === 'string' ? Number(rawAmount) : null;
  const requestId = String(input?.requestId || '').trim().toLowerCase();
  if (rawAmount != null && (
    requestedAmount === null || !Number.isFinite(requestedAmount) ||
    requestedAmount <= 0 || Math.round(requestedAmount * 100) / 100 !== requestedAmount
  )) {
    return jsonResponse(request, { error: 'Enter a positive withdrawal amount with up to two decimal places.' }, 400);
  }
  if (requestedAmount !== null && requestedAmount > 100_000) {
    return jsonResponse(request, { error: 'The maximum withdrawal is ₱100,000 per day.' }, 400);
  }
  if ((requestId && !isUuid(requestId)) || (requestedAmount === null && !requestId) || (requestedAmount !== null && requestId)) {
    return jsonResponse(request, { error: 'Enter a valid withdrawal amount or select a paid sale.' }, 400);
  }

  const payoutReferenceId = `lifecycle-withdrawal-${crypto.randomUUID()}`;
  const referenceNo = generateNumericReferenceNo();
  const { data: withdrawal, error: reserveError } = await admin.rpc('reserve_shop_withdrawal', {
    p_shop_id: userData.user.id,
    p_amount: requestedAmount,
    p_channel_code: requestedPayoutChannelCode,
    p_reference_id: payoutReferenceId,
    p_reference_no: referenceNo,
    p_service_request_id: requestId || null,
  });
  if (reserveError || !withdrawal) {
    if (reserveError?.code === '23505') {
      return jsonResponse(request, {
        error: 'You already requested a withdrawal today. You can request another after midnight Philippine time.',
      }, 409);
    }
    if (reserveError?.code && ['23514', '22023', '42501', 'P0002'].includes(reserveError.code)) {
      const status = reserveError.code === '42501' ? 403 : reserveError.code === 'P0002' ? 404 : 409;
      return jsonResponse(request, { error: reserveError.message }, status);
    }
    console.error('Unable to reserve a shop withdrawal:', reserveError?.code || 'unknown');
    return jsonResponse(request, { error: 'Unable to record your withdrawal request.' }, 500);
  }

  if (withdrawal.alreadyInitiated) {
    return jsonResponse(request, { accepted: true, ...withdrawal, withdrawalId: withdrawal.id });
  }

  let providerResponse: Response | null = null;
  let providerBody: { id?: string; status?: string; amount?: number; currency?: string; failure_code?: string } | null = null;
  try {
    providerResponse = await fetch(XENDIT_PAYOUTS_URL, {
      method: 'POST',
      headers: {
        Authorization: basicAuth(xenditSecretKey),
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Idempotency-key': payoutReferenceId,
      },
      body: JSON.stringify({
        reference_id: payoutReferenceId,
        channel_code: xenditPayoutChannelCode(withdrawal.channelCode),
        channel_properties: {
          account_holder_name: withdrawal.accountName,
          account_number: withdrawal.accountNumber,
        },
        amount: withdrawal.payoutAmount,
        currency: 'PHP',
        description: `LifeCycle shop withdrawal (${referenceNo})`,
        metadata: {
          purpose: 'lifecycle_shop_payout',
          withdrawal_id: withdrawal.id,
          reference_no: referenceNo,
        },
      }),
    });
    providerBody = await providerResponse.json().catch(() => null);
  } catch (error) {
    console.error('Xendit withdrawal request failed:', error instanceof Error ? error.name : 'unknown');
  }

  let payoutStatus = 'in_progress';
  let payoutId: string | null = null;
  const payoutAmount = Number(withdrawal.payoutAmount);
  const providerId = typeof providerBody?.id === 'string' ? providerBody.id.trim() : '';
  const responseMatches = providerId && (providerBody?.amount == null || Number(providerBody.amount) === payoutAmount)
    && (providerBody?.currency == null || providerBody.currency === 'PHP');
  const rejectedByProvider = providerResponse?.status != null && [400, 401, 403, 404, 422].includes(providerResponse.status);
  if ((providerResponse?.ok && responseMatches) || rejectedByProvider) {
    payoutId = providerResponse?.ok && responseMatches ? providerId.slice(0, 128) : null;
    const rawStatus = String(providerBody?.status || '').toLowerCase();
    const providerStatus = rejectedByProvider ? 'failed'
      : ['succeeded', 'failed', 'cancelled', 'reversed'].includes(rawStatus) ? rawStatus : 'pending';
    const { data: result, error } = await admin.rpc('record_shop_withdrawal_provider_status', {
      p_reference_id: payoutReferenceId,
      p_payout_id: payoutId,
      p_provider_status: providerStatus,
      p_amount: payoutAmount,
      p_failure_code: rejectedByProvider ? errorCode(providerBody) : providerBody?.failure_code || null,
    });
    if (error) console.error('Unable to save the provider withdrawal status:', error.code || 'unknown');
    if (result?.payoutStatus) payoutStatus = result.payoutStatus;
  }

  // If the provider response was ambiguous, keep the reservation until reconciliation.
  return jsonResponse(request, {
    accepted: true,
    alreadyInitiated: false,
    withdrawalId: withdrawal.id,
    payoutStatus,
    payoutId,
    referenceNo,
    payoutAmount,
    createdAt: withdrawal.createdAt,
    withdrawalDay: withdrawal.withdrawalDay,
  });
});
