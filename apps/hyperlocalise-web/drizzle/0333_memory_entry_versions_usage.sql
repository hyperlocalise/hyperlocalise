CREATE TABLE "memory_entry_usage" (
	"memory_entry_id" uuid PRIMARY KEY NOT NULL,
	"suggested_count" bigint NOT NULL,
	"first_suggested_at" timestamp with time zone NOT NULL,
	"last_suggested_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memory_entry_versions" (
	"memory_entry_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"source_locale" text NOT NULL,
	"target_locale" text NOT NULL,
	"source_text" text NOT NULL,
	"target_text" text NOT NULL,
	"replaced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memory_entry_versions_memory_entry_id_version_pk" PRIMARY KEY("memory_entry_id","version")
);
--> statement-breakpoint
ALTER TABLE "memory_entry_usage" ADD CONSTRAINT "memory_entry_usage_memory_entry_id_memory_entries_id_fk" FOREIGN KEY ("memory_entry_id") REFERENCES "public"."memory_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_entry_versions" ADD CONSTRAINT "memory_entry_versions_memory_entry_id_memory_entries_id_fk" FOREIGN KEY ("memory_entry_id") REFERENCES "public"."memory_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_memory_entry_usage_first_suggested_at" ON "memory_entry_usage" USING btree ("first_suggested_at");