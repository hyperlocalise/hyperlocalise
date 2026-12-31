DROP TABLE "lokalise_user_connections" CASCADE;--> statement-breakpoint
DROP TABLE "lokalise_user_oauth_states" CASCADE;--> statement-breakpoint
DROP TABLE "phrase_user_connections" CASCADE;--> statement-breakpoint
DROP TABLE "phrase_user_oauth_states" CASCADE;--> statement-breakpoint
-- Every member now connects their own Lokalise, Phrase or Smartling account in WorkOS Pipes. The
-- row stays, so projects keep their link and work again once a member signs in, but its secret
-- goes. An API-token Phrase row was for Phrase Strings, whose address means nothing to Phrase TMS.
UPDATE "organization_external_tms_provider_credentials"
SET "auth_mode" = CASE WHEN "provider_kind" = 'smartling' THEN 'pat' ELSE 'oauth' END,
    "base_url" = CASE WHEN "provider_kind" = 'phrase' AND "auth_mode" <> 'oauth' THEN NULL ELSE "base_url" END,
    "region" = NULL,
    "oauth_expires_at" = NULL,
    "validation_status" = 'unvalidated',
    "validation_message" = NULL,
    "last_validated_at" = NULL,
    "encryption_algorithm" = 'none',
    "ciphertext" = '',
    "iv" = '',
    "auth_tag" = '',
    "masked_secret_suffix" = ''
WHERE "provider_kind" IN ('lokalise', 'phrase', 'smartling');
