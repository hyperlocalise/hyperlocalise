CREATE TABLE "user_session_devices" (
	"workos_session_id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"device_name" text NOT NULL,
	"platform" text NOT NULL,
	"erase_key_hash" text NOT NULL,
	"erase_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_session_devices" ADD CONSTRAINT "user_session_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_session_devices_erase_key_hash_key" ON "user_session_devices" USING btree ("erase_key_hash");--> statement-breakpoint
CREATE INDEX "idx_user_session_devices_user_id" ON "user_session_devices" USING btree ("user_id");