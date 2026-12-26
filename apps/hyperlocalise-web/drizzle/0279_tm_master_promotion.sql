ALTER TABLE "project_memories" ADD COLUMN "master_promotion" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_template_memories" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "project_template_memories" ADD COLUMN "auto_promote" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "project_memories" ADD CONSTRAINT "project_memories_master_promotion_check" CHECK ("project_memories"."master_promotion" in ('none', 'manual', 'auto'));--> statement-breakpoint
ALTER TABLE "project_memories" ADD CONSTRAINT "project_memories_master_not_writable" CHECK (not ("project_memories"."master_promotion" <> 'none' and "project_memories"."writable"));--> statement-breakpoint
ALTER TABLE "project_template_memories" ADD CONSTRAINT "project_template_memories_role_check" CHECK ("project_template_memories"."role" IS NULL OR "project_template_memories"."role" IN ('working', 'master', 'reference'));