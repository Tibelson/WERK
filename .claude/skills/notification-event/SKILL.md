---
name: notification-event
description: Use when a WERK event should notify someone by SMS or push (application accepted, job reminder, completion prompt, payment confirmation, report resolved).
---

# Notification event

Owned by the **notifications** module (`ratings`, `notification_log`). The rule that governs everything here: **a notification failure must never block or roll back the business write.** A poster creating a job must succeed even when the SMS provider is down.

## Steps
1. The use case finishes its transaction and **commits**. Only then enqueue the notification — never inside the transaction.
2. Enqueue a background job with the recipient, template id and the data it needs. Call `notify(event)` from the notifications module's public API.
3. The background job resolves the channel and calls the provider interface in `shared/providers/`. Every call gets a **timeout** and a **retry with backoff**.
4. Write the outcome to `notification_log` — queued, sent, failed with reason. This is what you read when a user says "I never got the message".
5. On permanent failure, give up and leave the log entry. Do not touch the business row.

## Choosing the channel
| Recipient | Channel |
|---|---|
| Smartphone user with the app | Push (FCM / APNs), SMS as fallback |
| Feature-phone user (Kojo) | **SMS only** |
| Anything security-critical (OTP) | SMS |

SMS costs real money per message and is the only channel some users have. Don't send chatty notifications — every SMS must be worth a cedi to the person receiving it.

## Content rules
- **Never put an OTP, full phone number or ID number in a push payload.** Push goes through Google/Apple servers.
- Keep SMS to one segment (160 chars) where possible; include the job short code (e.g. `J4821`) so the user can act over USSD.
- Write for someone with no app open: `"WERK: Mr Mensah accepted you for Waiter, Sat 8am, Adum. GHS 80/shift. Code J4821."`
- Plain English, no jargon, no emoji-only meaning.

## Idempotency
A retried background job must not send twice. Key the notification on (event id, recipient, template) and check `notification_log` before sending.

## Test
With the provider fake: provider throws → business row unchanged and a `failed` log entry exists; retry succeeds → exactly one send; the same event processed twice → one send. Never call a real provider in a test.
