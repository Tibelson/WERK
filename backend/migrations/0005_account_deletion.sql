-- 0005_account_deletion.sql — right to erasure (DELETE /v1/me, Act 843).
-- Append-only: never edit an applied migration (rules/database.md).
--
-- A deleted account keeps its row, because finished agreements, payment
-- records, reports and ratings that the other party relies on point at it.
-- Everything that identifies the person is erased: the phone number becomes
-- NULL (so the number can sign up again as a new account), the name and area
-- are cleared, and deleted_at is set.

ALTER TABLE users
  ADD COLUMN deleted_at timestamptz,
  ALTER COLUMN phone DROP NOT NULL;

-- Only a deleted account may have no phone number. The E.164 check still
-- applies whenever a number is present (a NULL passes a CHECK).
ALTER TABLE users
  ADD CONSTRAINT users_phone_unless_deleted CHECK (phone IS NOT NULL OR deleted_at IS NOT NULL);
