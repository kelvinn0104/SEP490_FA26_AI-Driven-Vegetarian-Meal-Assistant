-- VeggieAI AI-assisted Moderator review.
-- Existing project stores database migrations as SQL scripts in BE/database/migrations.
BEGIN;

ALTER TABLE veggieai."ModerationLog"
    ADD COLUMN IF NOT EXISTS "AiDetails" JSONB,
    ADD COLUMN IF NOT EXISTS "AiDecisionMismatch" BOOLEAN;

DO $$
DECLARE c RECORD;
BEGIN
    FOR c IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'veggieai."ModerationLog"'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%RiskLevel%'
    LOOP
        EXECUTE format('ALTER TABLE veggieai."ModerationLog" DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;


-- Convert old rule-based risk labels to the new public vocabulary.
UPDATE veggieai."ModerationLog"
SET "RiskLevel" = CASE "RiskLevel"
    WHEN 'low' THEN 'safe'
    WHEN 'medium' THEN 'warning'
    WHEN 'high' THEN 'danger'
    ELSE "RiskLevel"
END
WHERE "RiskLevel" IN ('low', 'medium', 'high');

ALTER TABLE veggieai."ModerationLog"
    ADD CONSTRAINT "CK_ModerationLog_RiskLevel"
    CHECK ("RiskLevel" IN ('safe', 'warning', 'danger', 'unknown'));

CREATE INDEX IF NOT EXISTS "IX_ModerationLog_RiskLevel"
    ON veggieai."ModerationLog" ("RiskLevel", "ReviewedAt" DESC);

COMMIT;
