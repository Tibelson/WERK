'use client';

import { useEffect } from 'react';
import { clearDraft } from '@/lib/jobDraft';

/**
 * After the account is deleted (`DELETE /v1/me` 204: "clear local data"),
 * remove what WERK kept on this device: the job draft. The service worker's
 * cache holds only public static files, so there is nothing personal there.
 */
export function ClearLocalData() {
  useEffect(() => {
    try {
      clearDraft(window.localStorage);
    } catch {
      /* storage unavailable */
    }
  }, []);
  return null;
}
