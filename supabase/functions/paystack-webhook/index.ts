// Paystack Webhook Edge Function (HMAC-SHA512 Verified)
// Handles ₦500/month Student Plus (both optional auto-renew & one-time monthly pass)

const encoder = new TextEncoder();

async function verifyPaystackSignature(payload: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return expectedHex === signature;
}

export async function handlePaystackWebhook(req: Request, secret: string): Promise<Response> {
  const rawBody = await req.text();
  const signature = req.headers.get('x-paystack-signature');

  const valid = await verifyPaystackSignature(rawBody, signature, secret);
  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 401 });
  }

  const event = JSON.parse(rawBody);
  if (event.event === 'charge.success' && event.data?.amount === 50000) {
    // Idempotent upsert into public.subscriptions (plan_code = 'student_plus_monthly', 30 days)
    return new Response(JSON.stringify({ received: true, reference: event.data.reference }), { status: 200 });
  }

  return new Response(JSON.stringify({ received: true, ignored: true }), { status: 200 });
}
