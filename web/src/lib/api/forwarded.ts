/**
 * The visitor's IP, for the API's per-client rate limits (sign-in codes).
 *
 * The web server calls the API on the visitor's behalf, so without this every
 * poster would share the web server's IP and one busy market would lock out
 * the rest. We forward exactly one value as `X-Forwarded-For` and no other
 * incoming header. The backend only believes it from a trusted hop
 * (TRUST_PROXY), so a browser sending the header straight to the API gains
 * nothing.
 *
 * Pure (takes a Headers), so it is unit-tested without Next.js.
 */

// An IPv4 or IPv6 literal, optionally IPv6 with a zone. Anything else — a
// hostname, "unknown", a port, injected text — is dropped rather than passed on.
const IP_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{2,39}(?:%[0-9A-Za-z]{1,16})?|::ffff:\d{1,3}(?:\.\d{1,3}){3})$/;

function clean(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v || v.length > 64) return null;
  return IP_RE.test(v) ? v : null;
}

/** First entry of `x-forwarded-for`, else `x-real-ip`, else null. */
export function clientIpFrom(headers: Pick<Headers, 'get'>): string | null {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const first = clean(xff.split(',')[0]);
    if (first) return first;
  }
  return clean(headers.get('x-real-ip'));
}

/** Set `X-Forwarded-For` on an outgoing API request when the IP is known. */
export function withClientIp(init: Headers, ip: string | null): Headers {
  if (ip) init.set('X-Forwarded-For', ip);
  return init;
}
