CREATE TABLE "project_translation_comment_followers" (
	"comment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"following" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_translation_comment_followers_comment_id_user_id_pk" PRIMARY KEY("comment_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "project_translation_comment_followers" ADD CONSTRAINT "project_translation_comment_followers_comment_id_project_translation_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."project_translation_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_translation_comment_followers" ADD CONSTRAINT "project_translation_comment_followers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_project_translation_comment_followers_user" ON "project_translation_comment_followers" USING btree ("user_id");