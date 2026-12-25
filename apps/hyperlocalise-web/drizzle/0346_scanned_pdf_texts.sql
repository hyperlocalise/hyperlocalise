CREATE TABLE "scanned_pdf_texts" (
	"stored_file_id" text PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"sha256" text NOT NULL,
	"pages" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scanned_pdf_texts" ADD CONSTRAINT "scanned_pdf_texts_stored_file_id_stored_files_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scanned_pdf_texts" ADD CONSTRAINT "scanned_pdf_texts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_scanned_pdf_texts_org_sha256" ON "scanned_pdf_texts" USING btree ("organization_id","sha256");