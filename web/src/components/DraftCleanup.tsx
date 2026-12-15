'use client';

import { useEffect } from 'react';
import { POSTED_COOKIE, clearDraft, isDraftId } from '@/lib/jobDraft';

/**
 * After a job is posted, the server action leaves a short-lived cookie naming
 * the draft it came from. This clears that draft from the device (and only
 * that one, in case a new draft was started in another tab), then the cookie.
 * Renders nothing.
 */
export function DraftCleanup() {
  useEffect(() => {
    const match = document.cookie
      .split('; ')
      .find((c) => c.startsWith(`${POSTED_COOKIE}=`));
    if (!match) return;
    const id = decodeURIComponent(match.slice(POSTED_COOKIE.length + 1));
    if (isDraftId(id)) {
      try {
        clearDraft(window.localStorage, id);
      } catch {
        /* storage unavailable */
      }
    }
    document.cookie = `${POSTED_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  }, []);
  return null;
}
