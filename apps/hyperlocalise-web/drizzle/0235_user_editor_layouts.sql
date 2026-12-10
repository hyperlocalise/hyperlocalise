CREATE TABLE "user_editor_layouts" (
	"user_id" uuid NOT NULL,
	"family" text NOT NULL,
	"model" jsonb NOT NULL,
	"hidden_views" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_editor_layouts_user_id_family_pk" PRIMARY KEY("user_id","family")
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "editor_tips_seen" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_editor_layouts" ADD CONSTRAINT "user_editor_layouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;