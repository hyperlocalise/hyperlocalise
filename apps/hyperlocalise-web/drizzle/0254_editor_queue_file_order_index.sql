-- HL-1182: the editor queue, translationKeysQueueOrderBy and OTA snapshots read a file's keys in
-- position, key, id order. Files whose format has no order keep position null, so the index needs
-- key and id too, or every page sorts all of that file's keys.
DROP INDEX "idx_project_translation_keys_file_position";--> statement-breakpoint
CREATE INDEX "idx_project_translation_keys_file_position" ON "project_translation_keys" USING btree ("repository_source_file_id","position","key","id");