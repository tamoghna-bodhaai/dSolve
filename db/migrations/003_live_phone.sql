-- A phone can be the camera for a live session open on another screen. The
-- code in the QR link lets it send pictures to this one session, nothing else.

ALTER TABLE live_sessions
  ADD COLUMN phone_code     text UNIQUE,
  ADD COLUMN phone_expires  timestamptz,
  ADD COLUMN phone_seen     timestamptz,
  ADD COLUMN checking_since timestamptz,
  ADD COLUMN page           text;
