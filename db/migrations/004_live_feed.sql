-- The connection details a laptop and a phone swap so the phone's video can go
-- straight from one to the other. The video itself never reaches the server.

ALTER TABLE live_sessions
  ADD COLUMN feed_id      text,
  ADD COLUMN feed_offer   text,
  ADD COLUMN feed_answer  text;
