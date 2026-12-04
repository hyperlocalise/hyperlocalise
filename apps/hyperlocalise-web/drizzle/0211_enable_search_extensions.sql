-- Trigram indexes for editor search (pg_trgm) and GIN indexes that lead with a scalar column,
-- such as memory_entries (memory_id, search_vector) (btree_gin).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gin;
