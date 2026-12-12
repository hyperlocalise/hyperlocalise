-- HL-1158: until now every attached native memory received job drafts. Keep writing to each
-- project's first memory (the one searched first, which project creation made for it) and make
-- the other attachments read-only, so a project's drafts stop landing in shared memories.
UPDATE "project_memories" pm
SET "writable" = true
FROM (
    SELECT DISTINCT ON ("project_id") "id"
    FROM "project_memories"
    ORDER BY "project_id", "priority", "created_at", "id"
) first_attachment
WHERE pm."id" = first_attachment."id";
