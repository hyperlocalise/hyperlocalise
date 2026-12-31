ALTER TABLE "mcp_sessions" ADD COLUMN "client_name" text;--> statement-breakpoint
ALTER TABLE "mcp_sessions" ADD COLUMN "client_host" text;--> statement-breakpoint
ALTER TABLE "mcp_sessions" ADD COLUMN "last_used_at" timestamp with time zone;