type ReturnFields = { success_return_url?: string; cancel_return_url?: string };
type CheckoutOrigin = { platform?: unknown; returnUrl?: unknown; returnToApp?: unknown };
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

function isLoopback(url: URL) {
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

function isPaymentPath(url: URL) {
  return url.pathname === '/seller/payment' ||
    (url.pathname === '/seller' && url.searchParams.get('tab') === 'admin_payments') ||
    new RegExp(`^/user/requests/${uuid}(?:/payment)?$`, 'i').test(url.pathname);
}

async function signingKey(secret: string) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function makeSignedReturnUrls(destination: URL, apiUrl: string, secret: string): Promise<ReturnFields> {
  const bridge = new URL('/functions/v1/xendit-checkout-return', apiUrl);
  if (bridge.protocol !== 'https:') return {};
  const key = await signingKey(secret);
  const makeUrl = async (outcome: string) => {
    const result = new URL(destination);
    result.searchParams.set('xendit', outcome);
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(result.href));
    const callback = new URL(bridge);
    callback.searchParams.set('destination', result.href);
    callback.searchParams.set('signature', Array.from(new Uint8Array(signature), n => n.toString(16).padStart(2, '0')).join(''));
    return callback.href;
  };
  const [success, cancel] = await Promise.all([makeUrl('success'), makeUrl('cancelled')]);
  return { success_return_url: success, cancel_return_url: cancel };
}

export async function checkoutReturnUrls(
  request: Request,
  input: CheckoutOrigin,
  apiUrl: string,
  secret: string,
  requestId?: string,
): Promise<ReturnFields> {
  if (input.platform === 'mobile' && input.returnToApp === true) {
    return makeSignedReturnUrls(new URL('lifecycle://payment-return'), apiUrl, secret);
  }
  const origin = request.headers.get('origin');
  if (input.platform !== 'web' || !origin) return {};

  try {
    const fallback = new URL(requestId ? `/user/requests/${requestId}` : '/seller/payment', origin);
    const proposed = typeof input.returnUrl === 'string' ? new URL(input.returnUrl) : fallback;
    const belongsToFlow = requestId
      ? [fallback.pathname, `${fallback.pathname}/payment`].includes(proposed.pathname)
      : ['/seller', '/seller/payment'].includes(proposed.pathname);
    const target = proposed.origin === origin && !proposed.username && !proposed.password &&
        isPaymentPath(proposed) && belongsToFlow ? proposed : fallback;
    if (target.protocol !== 'https:' && !isLoopback(target)) return {};
    // Preserve only route state used by the payment pages.
    const destination = new URL(target.pathname, target.origin);
    if (target.pathname === '/seller') destination.searchParams.set('tab', 'admin_payments');
    if (target.pathname.endsWith('/payment') && target.searchParams.get('balance') === '1') destination.searchParams.set('balance', '1');
    if (target.hash === '#booking-payment') destination.hash = target.hash;
    if (isLoopback(target)) return await makeSignedReturnUrls(destination, apiUrl, secret);
    destination.searchParams.set('xendit', 'success');
    const success = destination.href;
    destination.searchParams.set('xendit', 'cancelled');
    return { success_return_url: success, cancel_return_url: destination.href };
  } catch {
    return {};
  }
}

export function matchesCheckoutReturnUrls(session: unknown, expected: ReturnFields) {
  if (!expected.success_return_url) return true;
  const fields = session as ReturnFields | null;
  return fields?.success_return_url === expected.success_return_url && fields?.cancel_return_url === expected.cancel_return_url;
}

export async function verifiedCheckoutDestination(callbackUrl: string, secret: string): Promise<string | null> {
  try {
    const params = new URL(callbackUrl).searchParams;
    const value = params.get('destination') || '';
    const signature = params.get('signature') || '';
    if (value.length > 512 || !/^[0-9a-f]{64}$/.test(signature)) return null;
    const target = new URL(value);
    const appReturn = ['lifecycle://payment-return?xendit=success', 'lifecycle://payment-return?xendit=cancelled'].includes(value);
    if ((!appReturn && !(isLoopback(target) && isPaymentPath(target))) || target.username || target.password) return null;
    const bytes = Uint8Array.from(signature.match(/../g)!, hex => parseInt(hex, 16));
    const valid = await crypto.subtle.verify('HMAC', await signingKey(secret), bytes, new TextEncoder().encode(value));
    return valid ? target.href : null;
  } catch {
    return null;
  }
}
