-- HL-1738: deleting a glossary or memory used to leave its project links behind. Remove those
-- links, which point at nothing, before the foreign keys that stop it from happening again.
DELETE FROM "project_glossaries" AS pg
WHERE NOT EXISTS (SELECT 1 FROM "glossaries" AS g WHERE g."id" = pg."glossary_id");--> statement-breakpoint
DELETE FROM "project_memories" AS pm
WHERE NOT EXISTS (SELECT 1 FROM "memories" AS m WHERE m."id" = pm."memory_id");--> statement-breakpoint
ALTER TABLE "project_glossaries" ADD CONSTRAINT "project_glossaries_glossary_id_glossaries_id_fk" FOREIGN KEY ("glossary_id") REFERENCES "public"."glossaries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_memories" ADD CONSTRAINT "project_memories_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_project_glossaries_glossary_id" ON "project_glossaries" USING btree ("glossary_id");--> statement-breakpoint
CREATE INDEX "idx_project_memories_memory_id" ON "project_memories" USING btree ("memory_id");