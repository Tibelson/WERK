import { logger, maskPhone } from '../log.ts';
import type { SmsMessage, SmsProvider } from './index.ts';

/**
 * Africa's Talking SMS (https://developers.africastalking.com/docs/sms/sending).
 *
 * With the username `sandbox` messages go to their simulator, not to real
 * phones, which is what the course demo uses. Called only through
 * `notifications.notify`, after the business write has committed, so an outage
 * here is logged and never rolls anything back.
 */
export class AfricasTalkingSms implements SmsProvider {
  private readonly url: string;

  constructor(
    private readonly opts: { username: string; apiKey: string; senderId?: string; timeoutMs?: number },
  ) {
    this.url =
      opts.username === 'sandbox'
        ? 'https://api.sandbox.africastalking.com/version1/messaging'
        : 'https://api.africastalking.com/version1/messaging';
  }

  async send(msg: SmsMessage): Promise<{ id: string }> {
    const body = new URLSearchParams({ username: this.opts.username, to: msg.to, message: msg.body });
    if (this.opts.senderId) body.set('from', this.opts.senderId);

    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        apiKey: this.opts.apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 5000),
    });
    if (!res.ok) throw new Error(`africastalking http ${res.status}`);

    const data = (await res.json()) as {
      SMSMessageData?: { Recipients?: { status: string; messageId: string }[] };
    };
    const r = data.SMSMessageData?.Recipients?.[0];
    if (!r || r.status !== 'Success') throw new Error(`africastalking rejected: ${r?.status ?? 'no recipient'}`);

    logger.info({ event: 'sms.sent', to: maskPhone(msg.to), provider: 'africastalking' }, 'sms sent');
    return { id: r.messageId };
  }
}
