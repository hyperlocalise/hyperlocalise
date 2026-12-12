-- HL-1158: until now every attached native memory received job drafts. Keep writing to each
-- project's first native, active memory (the one searched first that can take writes, usually
-- the one project creation made for it) and make the other attachments read-only, so a
-- project's drafts stop landing in shared memories.
UPDATE "project_memories" pm
SET "writable" = true
FROM (
    SELECT DISTINCT ON (a."project_id") a."id"
    FROM "project_memories" a
    JOIN "memories" m ON m."id" = a."memory_id"
    WHERE m."source" = 'native' AND m."status" = 'active'
    ORDER BY a."project_id", a."priority", a."created_at", a."id"
) first_attachment
WHERE pm."id" = first_attachment."id";
