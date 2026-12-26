CREATE TABLE "translation_grammar_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"translation_id" uuid NOT NULL,
	"mistakes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_hash" text NOT NULL,
	"target_hash" text NOT NULL,
	"check_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "translation_grammar_checks" ADD CONSTRAINT "translation_grammar_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_grammar_checks" ADD CONSTRAINT "translation_grammar_checks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_grammar_checks" ADD CONSTRAINT "translation_grammar_checks_translation_id_project_translations_id_fk" FOREIGN KEY ("translation_id") REFERENCES "public"."project_translations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "translation_grammar_checks_translation" ON "translation_grammar_checks" USING btree ("translation_id");--> statement-breakpoint
CREATE INDEX "idx_translation_grammar_checks_organization" ON "translation_grammar_checks" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_translation_grammar_checks_project" ON "translation_grammar_checks" USING btree ("project_id");