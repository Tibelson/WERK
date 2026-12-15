/**
 * Typed domain errors.
 *
 * Use cases throw these, never raw strings (rules/backend-modules.md). Channels
 * map them to status codes and to the `ErrorCode` enum in openapi.yaml, so the
 * same rule produces the same answer on http, USSD and sync.
 *
 * These are **expected outcomes**, not alerts: SlotsFull means the product
 * worked. They log at warn and map to 4xx (observability skill).
 */

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'NOT_ALLOWED'
  | 'NOT_FOUND'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'RATE_LIMITED'
  | 'JOB_FILLED'
  | 'SLOTS_FULL'
  | 'ALREADY_APPLIED'
  | 'ALREADY_RATED'
  | 'NOT_COMPLETED'
  | 'REPORT_OPEN'
  | 'IMAGE_TOO_LARGE'
  | 'CONSENT_REQUIRED'
  | 'PHONE_TAKEN'
  | 'ACCOUNT_HAS_ACTIVE_WORK'
  | 'IDEMPOTENCY_KEY_REUSED';

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly field?: string;

  constructor(code: ErrorCode, message: string, status: number, field?: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

export class ValidationFailed extends DomainError {
  constructor(message = 'Some details need fixing.', field?: string) {
    super('VALIDATION_FAILED', message, 400, field);
  }
}
export class Unauthorized extends DomainError {
  constructor(message = 'Please sign in again.') {
    super('UNAUTHORIZED', message, 401);
  }
}
export class NotAllowed extends DomainError {
  constructor(message = 'You do not have permission to do that.') {
    super('NOT_ALLOWED', message, 403);
  }
}
export class NotFound extends DomainError {
  constructor(message = 'That is no longer available.') {
    super('NOT_FOUND', message, 404);
  }
}
export class OtpInvalid extends DomainError {
  constructor(message = 'That code is not correct.') {
    super('OTP_INVALID', message, 401);
  }
}
export class RateLimited extends DomainError {
  constructor(message = 'Too many tries. Please wait a moment.') {
    super('RATE_LIMITED', message, 429);
  }
}
export class JobFilled extends DomainError {
  constructor(message = 'This job was filled before your application reached us.') {
    super('JOB_FILLED', message, 409);
  }
}
export class SlotsFull extends DomainError {
  constructor(message = 'All slots for this job are already filled.') {
    super('SLOTS_FULL', message, 409);
  }
}
export class AlreadyApplied extends DomainError {
  constructor(message = 'You have already applied for this job.') {
    super('ALREADY_APPLIED', message, 409);
  }
}
export class AlreadyRated extends DomainError {
  constructor(message = 'You have already left a rating.') {
    super('ALREADY_RATED', message, 409);
  }
}
export class NotCompleted extends DomainError {
  constructor(message = 'Both sides need to confirm the work is done first.') {
    super('NOT_COMPLETED', message, 409);
  }
}
export class ReportOpen extends DomainError {
  constructor(message = 'This is on hold while a reported problem is reviewed.') {
    super('REPORT_OPEN', message, 409);
  }
}
export class ConsentRequired extends DomainError {
  constructor(message = 'Please agree before continuing.') {
    super('CONSENT_REQUIRED', message, 400);
  }
}

export class ImageTooLarge extends DomainError {
  constructor(message = 'That photo is too large. Take it again at a lower quality.') {
    super('IMAGE_TOO_LARGE', message, 413, 'image');
  }
}
export class AccountHasActiveWork extends DomainError {
  constructor(message = 'Finish or report your accepted jobs before deleting your account.') {
    super('ACCOUNT_HAS_ACTIVE_WORK', message, 409);
  }
}
export class PhoneTaken extends DomainError {
  constructor(message = 'That number already has a WERK account.') {
    super('PHONE_TAKEN', message, 409, 'phone');
  }
}

export function isDomainError(err: unknown): err is DomainError {
  return err instanceof DomainError;
}
