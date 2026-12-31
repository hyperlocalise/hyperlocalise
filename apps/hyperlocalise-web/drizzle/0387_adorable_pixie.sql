CREATE TABLE "memory_kept_translations" (
	"memory_id" uuid NOT NULL,
	"source_locale" text NOT NULL,
	"target_locale" text NOT NULL,
	"source_hash" text NOT NULL,
	"translations_hash" text NOT NULL,
	"kept_by_user_id" uuid,
	"kept_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memory_kept_translations_memory_id_source_locale_target_locale_source_hash_pk" PRIMARY KEY("memory_id","source_locale","target_locale","source_hash")
);
--> statement-breakpoint
ALTER TABLE "memory_kept_translations" ADD CONSTRAINT "memory_kept_translations_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_kept_translations" ADD CONSTRAINT "memory_kept_translations_kept_by_user_id_users_id_fk" FOREIGN KEY ("kept_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_memory_kept_translations_kept_by" ON "memory_kept_translations" USING btree ("kept_by_user_id");