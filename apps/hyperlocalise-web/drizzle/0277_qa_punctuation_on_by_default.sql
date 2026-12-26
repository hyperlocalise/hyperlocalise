-- HL-1376: ending punctuation differences are a warning by default. A policy whose
-- punctuation_mismatch is still the old default (off, warning, no locale levels, no must fix) never
-- set it, so it moves to the new default. A policy that changed it in any way keeps its setting.
UPDATE "projects"
SET "qa_check_policy" = jsonb_set("qa_check_policy", '{punctuation_mismatch}', '{"enabled":true,"severity":"warning"}'::jsonb)
WHERE "qa_check_policy" -> 'punctuation_mismatch' = '{"enabled":false,"severity":"warning"}'::jsonb;--> statement-breakpoint
UPDATE "project_templates"
SET "qa_check_policy" = jsonb_set("qa_check_policy", '{punctuation_mismatch}', '{"enabled":true,"severity":"warning"}'::jsonb)
WHERE "qa_check_policy" -> 'punctuation_mismatch' = '{"enabled":false,"severity":"warning"}'::jsonb;
