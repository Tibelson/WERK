/**
 * API access for server components and server actions.
 *
 * Always go through `authedApi()` rather than the bare client, so no page can
 * accidentally call a protected endpoint without a token — which is the bug
 * that otherwise shows up as a confusing error state instead of a redirect.
 */

import 'server-only';
import { redirect } from 'next/navigation';
import { createApiClient } from './client';
import { getSession } from '@/lib/auth/session';

/** Client carrying the signed-in user's token. Redirects to sign-in if absent. */
export async function authedApi() {
  const session = await getSession();
  if (!session) redirect('/signin');
  return createApiClient({ accessToken: session.accessToken });
}

/** Client for a page that may render signed-out. Returns null when there's no session. */
export async function maybeAuthedApi() {
  const session = await getSession();
  if (!session) return null;
  return createApiClient({ accessToken: session.accessToken });
}
