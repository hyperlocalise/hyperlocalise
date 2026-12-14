-- HL-1157: translation memory units keep case and context, and memory fills get their own origin.
--
-- 1. project_translation_origin gains 'memory' for text a translation job filled from the memory.
-- 2. memory_entries gains context_key, generated from the unit's string key (metadata.segmentKey)
--    and context note (metadata.context), and the uniqueness key becomes
--    (memory, source locale, target locale, normalized source, context_key). One source text keeps
--    a unit per context, so a homograph keeps both translations.
-- 3. normalized_source_text no longer folds case, so "US" and "us" are separate units. It is
--    recomputed here as normalizeTranslationMemorySourceText (TS) and NormalizeSourceText (Go) do:
--    NFKC, whitespace runs (Go's unicode.IsSpace plus U+FEFF) collapsed to one space, trimmed.
-- 4. The new key is finer than the old one, so existing rows only collide where an old writer
--    normalized inconsistently. Such exact duplicates of one unit are removed, keeping the
--    approved, most recently updated row.
ALTER TYPE "public"."project_translation_origin" ADD VALUE 'memory';--> statement-breakpoint
DROP INDEX "memory_entries_memory_locale_source_key";--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN "context_key" text GENERATED ALWAYS AS (case
      when coalesce(metadata->>'segmentKey', '') = '' and coalesce(metadata->>'context', '') = '' then ''
      else md5(coalesce(metadata->>'segmentKey', '') || chr(31) || coalesce(metadata->>'context', ''))
    end) STORED NOT NULL;--> statement-breakpoint
UPDATE "memory_entries" AS e
SET "normalized_source_text" = n.normalized
FROM (
    SELECT id, btrim(regexp_replace(
        normalize("source_text", NFKC),
        '[\t\n\v\f\r \u0085   -     　﻿]+',
        ' ', 'g'), ' ') AS normalized
    FROM "memory_entries"
) AS n
WHERE e.id = n.id AND e."normalized_source_text" IS DISTINCT FROM n.normalized;--> statement-breakpoint
DELETE FROM "memory_entries" AS e
USING (
    SELECT id, row_number() OVER (
        PARTITION BY "memory_id", "source_locale", "target_locale", "normalized_source_text", "context_key"
        ORDER BY ("review_status" = 'approved') DESC, "updated_at" DESC, id
    ) AS rank
    FROM "memory_entries"
) AS d
WHERE e.id = d.id AND d.rank > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "memory_entries_memory_locale_source_context_key" ON "memory_entries" USING btree ("memory_id","source_locale","target_locale","normalized_source_text","context_key");
