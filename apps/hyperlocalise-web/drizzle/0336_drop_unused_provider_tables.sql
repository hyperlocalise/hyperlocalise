ALTER TABLE "crowdin_oauth_states" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "provider_webhook_events" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "provider_webhook_subscriptions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "github_i18n_setup_runs" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "crowdin_oauth_states" CASCADE;--> statement-breakpoint
DROP TABLE "provider_webhook_events" CASCADE;--> statement-breakpoint
DROP TABLE "provider_webhook_subscriptions" CASCADE;--> statement-breakpoint
DROP TABLE "github_i18n_setup_runs" CASCADE;--> statement-breakpoint
DROP INDEX "idx_inbox_items_org_updated";--> statement-breakpoint
DROP TYPE "public"."provider_webhook_event_processing_status";--> statement-breakpoint
DROP TYPE "public"."provider_webhook_subscription_status";