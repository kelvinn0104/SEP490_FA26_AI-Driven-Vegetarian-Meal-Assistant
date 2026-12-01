-- Additive. Existing chat messages keep their original plain-text sources.
ALTER TABLE veggieai."ChatMessage" ADD COLUMN IF NOT EXISTS "CitationsJson" TEXT;
