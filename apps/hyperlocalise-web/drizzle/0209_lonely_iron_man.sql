DROP INDEX "idx_provider_webhook_subscriptions_org";--> statement-breakpoint
DROP INDEX "idx_provider_webhook_subscriptions_credential";--> statement-breakpoint
DROP INDEX "idx_tms_agent_automation_settings_org";--> statement-breakpoint
DROP INDEX "idx_glossaries_external_provider";--> statement-breakpoint
DROP INDEX "idx_glossary_terms_concept_id";--> statement-breakpoint
DROP INDEX "idx_memories_external_provider";--> statement-breakpoint
DROP INDEX "idx_memory_entries_memory_locale_pair";--> statement-breakpoint
DROP INDEX "idx_memory_entries_search_vector";--> statement-breakpoint
DROP INDEX "idx_spellcheck_word_library_words_library_locale";--> statement-breakpoint
DROP INDEX "idx_github_auto_review_repositories_org";--> statement-breakpoint
DROP INDEX "idx_github_installation_repositories_org";--> statement-breakpoint
DROP INDEX "idx_github_installation_repositories_installation";--> statement-breakpoint
DROP INDEX "idx_github_repository_automation_commit_results_job";--> statement-breakpoint
DROP INDEX "idx_connectors_org";--> statement-breakpoint
DROP INDEX "idx_organization_api_keys_org";--> statement-breakpoint
DROP INDEX "idx_tms_links_org";--> statement-breakpoint
DROP INDEX "idx_contentful_connections_org";--> statement-breakpoint
DROP INDEX "idx_webflow_connections_org";--> statement-breakpoint
DROP INDEX "idx_storyblok_connections_org";--> statement-breakpoint
DROP INDEX "idx_mcp_server_connections_org";--> statement-breakpoint
DROP INDEX "idx_braze_connection_settings_org";--> statement-breakpoint
DROP INDEX "idx_customer_io_connection_settings_org";--> statement-breakpoint
DROP INDEX "idx_iterable_connection_settings_org";--> statement-breakpoint
DROP INDEX "idx_google_drive_file_sync_automation";--> statement-breakpoint
DROP INDEX "idx_google_drive_folders_org";--> statement-breakpoint
DROP INDEX "idx_external_tms_files_provider_project";--> statement-breakpoint
DROP INDEX "idx_translation_qa_findings_run";--> statement-breakpoint
DROP INDEX "idx_issue_sheet_comments_issue_path";--> statement-breakpoint
DROP INDEX "idx_issue_sheet_subscriptions_issue";--> statement-breakpoint
DROP INDEX "idx_workspace_guideline_projects_org";--> statement-breakpoint
DROP INDEX "idx_project_file_string_repository_contexts_file";--> statement-breakpoint
DROP INDEX "idx_project_visual_context_bindings_screenshot";--> statement-breakpoint
DROP INDEX "idx_project_cat_string_overlays_file";--> statement-breakpoint
DROP INDEX "idx_project_cat_segment_locks_locale";--> statement-breakpoint
DROP INDEX "idx_workspace_resource_usage_sync_states_org";--> statement-breakpoint
DROP INDEX "idx_localisation_audit_leads_audit";--> statement-breakpoint
DROP INDEX "idx_linked_domains_org";--> statement-breakpoint
DROP INDEX "idx_domain_research_keywords_domain";--> statement-breakpoint
DROP INDEX "idx_domain_research_serp_domain";--> statement-breakpoint
DROP INDEX "idx_domain_research_tracked_domain";--> statement-breakpoint
DROP INDEX "idx_experiment_flag_assignments_flag_id";--> statement-breakpoint
DROP INDEX "idx_experiment_variants_experiment_id";--> statement-breakpoint
DROP INDEX "idx_organization_cdn_destinations_org";--> statement-breakpoint
DROP INDEX "idx_ota_distributions_project_id";--> statement-breakpoint
DROP INDEX "idx_translation_qa_findings_run_locale";--> statement-breakpoint
ALTER TABLE "project_translation_keys" ADD COLUMN "source_word_count" integer;--> statement-breakpoint
CREATE INDEX "idx_memory_entries_memory_search_vector" ON "memory_entries" USING gin ("memory_id","search_vector");--> statement-breakpoint
CREATE INDEX "idx_jobs_project_updated_at" ON "jobs" USING btree ("project_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_jobs_org_updated_at" ON "jobs" USING btree ("organization_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_jobs_project_status" ON "jobs" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "idx_jobs_org_status" ON "jobs" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "idx_workspace_automation_runs_org_created" ON "workspace_automation_runs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_project_translation_comments_project" ON "project_translation_comments" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "idx_project_translation_keys_search_trgm" ON "project_translation_keys" USING gin ("project_id",normalize("key" || chr(31) || "source_text" || chr(31) || coalesce("context", ''), NFC) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_project_translation_keys_source_file_version" ON "project_translation_keys" USING btree ("source_file_version_id") WHERE "project_translation_keys"."source_file_version_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_project_translation_revisions_translation_key" ON "project_translation_revisions" USING btree ("translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_project_translation_revisions_project" ON "project_translation_revisions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "idx_project_translation_revisions_source_job" ON "project_translation_revisions" USING btree ("source_job_id") WHERE "project_translation_revisions"."source_job_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_project_translation_revisions_restored_from" ON "project_translation_revisions" USING btree ("restored_from_revision_id") WHERE "project_translation_revisions"."restored_from_revision_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_project_translations_text_trgm" ON "project_translations" USING gin ("project_id","target_locale",normalize("text", NFC) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_project_translations_source_job" ON "project_translations" USING btree ("source_job_id") WHERE "project_translations"."source_job_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_translation_quality_estimates_translation_key" ON "translation_quality_estimates" USING btree ("translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_project_image_variants_source_job" ON "project_image_variants" USING btree ("source_job_id") WHERE "project_image_variants"."source_job_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_project_video_variants_source_job" ON "project_video_variants" USING btree ("source_job_id") WHERE "project_video_variants"."source_job_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_issue_sheet_issues_org_status" ON "issue_sheet_issues" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "idx_project_visual_context_bindings_translation_key" ON "project_visual_context_bindings" USING btree ("translation_key_id");--> statement-breakpoint
CREATE INDEX "idx_project_cat_segment_locks_string" ON "project_cat_segment_locks" USING btree ("organization_id","project_id","external_string_id");--> statement-breakpoint
CREATE INDEX "idx_translation_qa_findings_run_locale" ON "translation_qa_findings" USING btree ("run_id","target_locale","key","id");