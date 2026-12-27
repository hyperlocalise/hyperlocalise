CREATE TABLE "translation_progress_counts" (
	"project_id" text NOT NULL,
	"branch_name" text NOT NULL,
	"file_id" uuid,
	"target_locale" text NOT NULL,
	"plural_category" text NOT NULL,
	"phrases" integer NOT NULL,
	"words" integer NOT NULL,
	"translated_phrases" integer NOT NULL,
	"translated_words" integer NOT NULL,
	"approved_phrases" integer NOT NULL,
	"approved_words" integer NOT NULL,
	"last_activity_at" timestamp with time zone,
	CONSTRAINT "translation_progress_counts_key" UNIQUE NULLS NOT DISTINCT("project_id","branch_name","file_id","target_locale","plural_category")
);
--> statement-breakpoint
CREATE TABLE "translation_progress_marks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "translation_progress_marks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"branch_name" text NOT NULL,
	"file_id" uuid,
	"target_locale" text
);
--> statement-breakpoint
CREATE TABLE "translation_progress_projects" (
	"project_id" text PRIMARY KEY NOT NULL,
	"rules_version" integer NOT NULL,
	"counted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "translation_progress_counts" ADD CONSTRAINT "translation_progress_counts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_progress_projects" ADD CONSTRAINT "translation_progress_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_translation_progress_marks_project" ON "translation_progress_marks" USING btree ("project_id","branch_name");
--> statement-breakpoint

-- Project and file progress add up `translation_progress_counts`. These triggers note, in the
-- transaction that changes a string or a translation, which files and languages must be counted
-- again, so a count is never trusted after a change, whoever wrote it: go-svc, the web app, the
-- public API or a job. No count is kept here: go-svc counts (translation-progress-counts.go).
--
-- One statement adds one row for each file and language it changed, however many strings it holds.
CREATE FUNCTION mark_translation_progress() RETURNS trigger AS $$
BEGIN
    IF TG_TABLE_NAME = 'project_translations' THEN
        IF TG_OP = 'INSERT' THEN
            INSERT INTO translation_progress_marks (project_id, branch_name, file_id, target_locale)
            SELECT DISTINCT k.project_id, k.branch_name, k.repository_source_file_id, n.target_locale
            FROM progress_new n JOIN project_translation_keys k ON k.id = n.translation_key_id;
        ELSIF TG_OP = 'UPDATE' THEN
            INSERT INTO translation_progress_marks (project_id, branch_name, file_id, target_locale)
            SELECT DISTINCT k.project_id, k.branch_name, k.repository_source_file_id, c.target_locale
            FROM (
                SELECT n.translation_key_id, n.target_locale FROM progress_new n
                UNION
                SELECT o.translation_key_id, o.target_locale FROM progress_old o
            ) c JOIN project_translation_keys k ON k.id = c.translation_key_id;
        ELSE
            -- Translations deleted with their string find no string. Its own delete marks the file.
            INSERT INTO translation_progress_marks (project_id, branch_name, file_id, target_locale)
            SELECT DISTINCT k.project_id, k.branch_name, k.repository_source_file_id, o.target_locale
            FROM progress_old o JOIN project_translation_keys k ON k.id = o.translation_key_id;
        END IF;
    ELSIF TG_OP = 'INSERT' THEN
        INSERT INTO translation_progress_marks (project_id, branch_name, file_id)
        SELECT DISTINCT n.project_id, n.branch_name, n.repository_source_file_id FROM progress_new n;
    ELSIF TG_OP = 'UPDATE' THEN
        -- Only what progress reads: an import that moves strings or changes their context costs no
        -- count. A new source_word_count is the count of the same text.
        INSERT INTO translation_progress_marks (project_id, branch_name, file_id)
        SELECT DISTINCT v.project_id, v.branch_name, v.file_id
        FROM progress_new n JOIN progress_old o ON o.id = n.id
        CROSS JOIN LATERAL (VALUES
            (n.project_id, n.branch_name, n.repository_source_file_id),
            (o.project_id, o.branch_name, o.repository_source_file_id)
        ) AS v(project_id, branch_name, file_id)
        WHERE (n.source_text, n.is_hidden, n.plural_target_only, n.plural_category,
                n.project_id, n.branch_name, n.repository_source_file_id)
            IS DISTINCT FROM (o.source_text, o.is_hidden, o.plural_target_only, o.plural_category,
                o.project_id, o.branch_name, o.repository_source_file_id);
    ELSE
        -- Nothing is left to count when the whole project is deleted.
        INSERT INTO translation_progress_marks (project_id, branch_name, file_id)
        SELECT c.project_id, c.branch_name, c.repository_source_file_id
        FROM (SELECT DISTINCT o.project_id, o.branch_name, o.repository_source_file_id FROM progress_old o) c
        WHERE EXISTS (SELECT 1 FROM projects p WHERE p.id = c.project_id);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER project_translations_progress_insert AFTER INSERT ON project_translations
    REFERENCING NEW TABLE AS progress_new
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint
CREATE TRIGGER project_translations_progress_update AFTER UPDATE ON project_translations
    REFERENCING OLD TABLE AS progress_old NEW TABLE AS progress_new
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint
CREATE TRIGGER project_translations_progress_delete AFTER DELETE ON project_translations
    REFERENCING OLD TABLE AS progress_old
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_progress_insert AFTER INSERT ON project_translation_keys
    REFERENCING NEW TABLE AS progress_new
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_progress_update AFTER UPDATE ON project_translation_keys
    REFERENCING OLD TABLE AS progress_old NEW TABLE AS progress_new
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint
CREATE TRIGGER project_translation_keys_progress_delete AFTER DELETE ON project_translation_keys
    REFERENCING OLD TABLE AS progress_old
    FOR EACH STATEMENT EXECUTE FUNCTION mark_translation_progress();--> statement-breakpoint

-- Fire in sessions with session_replication_role = replica too, as the sync log's triggers do.
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_progress_insert;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_progress_update;--> statement-breakpoint
ALTER TABLE project_translations ENABLE ALWAYS TRIGGER project_translations_progress_delete;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_progress_insert;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_progress_update;--> statement-breakpoint
ALTER TABLE project_translation_keys ENABLE ALWAYS TRIGGER project_translation_keys_progress_delete;--> statement-breakpoint

-- Marks are deleted when someone looks at a project's progress. For projects that change but that
-- nobody looks at, this deletes the marks that repeat another one, and those of deleted projects.
-- Returns the marks deleted. go-svc takes the same lock while it counts, so a mark never
-- disappears between a count and the change it stands for.
CREATE FUNCTION compact_translation_progress_marks(min_marks integer, max_projects integer) RETURNS integer AS $$
DECLARE
    project text;
    deleted_rows integer;
    total integer := 0;
BEGIN
    FOR project IN
        SELECT m.project_id FROM translation_progress_marks m
        GROUP BY m.project_id
        HAVING count(*) >= min_marks
            AND count(*) > count(DISTINCT (m.branch_name, m.file_id, m.target_locale))
        ORDER BY count(*) DESC
        LIMIT max_projects
    LOOP
        CONTINUE WHEN NOT pg_try_advisory_xact_lock(hashtext('translation_progress'), hashtext(project));
        -- Not a join: this table grows faster than its statistics follow, and a plan made for a few rows
        -- sorted the project's marks again for each one.
        DELETE FROM translation_progress_marks
        WHERE project_id = project AND id NOT IN (
            SELECT max(id) FROM translation_progress_marks
            WHERE project_id = project
            GROUP BY branch_name, file_id, target_locale
        );
        GET DIAGNOSTICS deleted_rows = ROW_COUNT;
        total := total + deleted_rows;
    END LOOP;
    -- Two runs at once must not wait for each other's rows.
    DELETE FROM translation_progress_marks
    WHERE id = ANY (ARRAY(
        SELECT m.id FROM translation_progress_marks m
        WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.id = m.project_id)
        FOR UPDATE SKIP LOCKED
    ));
    GET DIAGNOSTICS deleted_rows = ROW_COUNT;
    RETURN total + deleted_rows;
END;
$$ LANGUAGE plpgsql;
