-- HL-1781: a guideline with "Always apply" off is now sent only with related text, so the brand
-- voice and rules in the setup wizard's document would be left out of most translations. Turn
-- "Always apply" on for it. A translation carries 6,000 characters of guidelines and omits an
-- always-applied document that does not fit, so leave a workspace alone when its wizard document
-- and the documents already always applied would not fit together. A file that is still being
-- processed has no content yet; its byte size stands in. The search index does not hold this
-- flag, so the revision stays.
UPDATE "guideline_documents" d
SET "mandatory" = true
WHERE d."project_id" IS NULL
  AND d."title" = 'Setup wizard guidance'
  AND NOT d."mandatory"
  AND (
    SELECT sum(
      CASE WHEN o."content" = '' THEN o."byte_size" ELSE char_length(o."content") END
      + char_length(o."title") + 40
    )
    FROM "guideline_documents" o
    WHERE o."organization_id" = d."organization_id"
      AND (o."id" = d."id" OR o."mandatory")
  ) <= 6000;
