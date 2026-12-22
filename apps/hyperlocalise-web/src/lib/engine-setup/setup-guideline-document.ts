/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { UPLOADED_GUIDELINES_CONTEXT_MAX_LENGTH } from "@/lib/knowledge-memory/uploaded-guidelines-context";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import { mergeEngineSetupKnowledge } from "./merge-knowledge-sections";
import type { EngineRulePayload, EngineVoicePayload } from "./types";

/**
 * Managed title for the guideline document the engine-setup wizard maintains.
 * Users can edit the document through the normal document flow; the wizard
 * finds it again by matching this exact title.
 */
export const ENGINE_SETUP_DOCUMENT_TITLE = "Setup wizard guidance";

const ENGINE_SETUP_DOCUMENT_FILENAME = "setup-wizard-guidance.md";

/** Room for a document's heading and separators in the translation prompt, besides its title. */
const SECTION_OVERHEAD = 40;

export type UpsertSetupGuidelineDocumentError = { code: "setup_document_too_long" };

async function resolveOrganizationSlug(organizationId: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: schema.organizations.slug })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, organizationId))
    .limit(1);
  return row?.slug ?? null;
}

function findSetupDocument(documents: GuidelineDocument[]) {
  return documents.find(
    (document) => document.projectId === null && document.title === ENGINE_SETUP_DOCUMENT_TITLE,
  );
}

export async function findSetupGuidelineDocument(input: {
  organizationSlug: string;
}): Promise<{ id: string; revisionId: string } | null> {
  const guidelines = createGoSvcServerClient().guidelines;
  const existing = findSetupDocument(await guidelines.listDocuments(input.organizationSlug));
  return existing ? { id: existing.id, revisionId: existing.revisionId } : null;
}

/**
 * Whether a translation has room for these always-applied documents together. It omits the ones
 * that do not fit, so turning the setting on for one more must not push another out.
 */
export function fitAlwaysApplied(documents: { title: string; length: number }[]) {
  const total = documents.reduce(
    (sum, document) => sum + document.length + document.title.length + SECTION_OVERHEAD,
    0,
  );
  return total <= UPLOADED_GUIDELINES_CONTEXT_MAX_LENGTH;
}

async function fitsBesideAlwaysApplied(
  organizationSlug: string,
  content: string,
  documents: GuidelineDocument[],
) {
  const setup = { title: ENGINE_SETUP_DOCUMENT_TITLE, length: content.length };
  const others = documents.filter((document) => document.mandatory);
  // `characterCount` counts an emoji once and the prompt counts it twice, so it can only rule a
  // fit out. Otherwise measure the text itself.
  const atLeast = others.map(({ title, characterCount }) => ({ title, length: characterCount }));
  if (!fitAlwaysApplied([setup, ...atLeast])) return false;

  const guidelines = createGoSvcServerClient().guidelines;
  const measured = await mapWithConcurrency(others, 5, async ({ id, title, byteSize }) => {
    const document = await guidelines.getDocument(organizationSlug, id);
    // A file that is still being processed has no text yet; its byte size stands in.
    return { title, length: document.content?.length || byteSize };
  });
  return fitAlwaysApplied([setup, ...measured]);
}

/** Reads the current wizard-managed setup guidance, or "" when absent. */
export async function readSetupGuidelineDocumentContent(input: {
  organizationSlug: string;
}): Promise<string> {
  const guidelines = createGoSvcServerClient().guidelines;
  const existing = await findSetupGuidelineDocument(input);
  if (!existing) return "";
  const document = await guidelines.getDocument(input.organizationSlug, existing.id);
  return document.content ?? "";
}

export async function readSetupGuidelineDocumentContentByOrganization(input: {
  organizationId: string;
}): Promise<string> {
  const slug = await resolveOrganizationSlug(input.organizationId);
  if (!slug) return "";
  return readSetupGuidelineDocumentContent({ organizationSlug: slug });
}

/**
 * Merges wizard voice/rules into the managed setup guideline document,
 * creating it when absent. Returns the revision id when a new revision was
 * committed, or null when the content is unchanged.
 */
export async function upsertSetupGuidelineDocument(input: {
  organizationSlug: string;
  voice: EngineVoicePayload | null;
  rules: EngineRulePayload[];
  sourceUrl: string;
}): Promise<
  Result<{ documentId: string; revisionId: string | null }, UpsertSetupGuidelineDocumentError>
> {
  const guidelines = createGoSvcServerClient().guidelines;
  const documents = await guidelines.listDocuments(input.organizationSlug);
  const existing = findSetupDocument(documents);
  const current = existing
    ? ((await guidelines.getDocument(input.organizationSlug, existing.id)).content ?? "")
    : "";
  const merged = mergeEngineSetupKnowledge({
    content: current,
    voice: input.voice,
    rules: input.rules,
    sourceUrl: input.sourceUrl,
  });
  if (isErr(merged)) return err({ code: "setup_document_too_long" });
  if (existing && merged.value === current) {
    return ok({ documentId: existing.id, revisionId: null });
  }
  const file = new File([merged.value], ENGINE_SETUP_DOCUMENT_FILENAME, { type: "text/markdown" });
  const upload = { file, filename: ENGINE_SETUP_DOCUMENT_FILENAME };
  if (existing) {
    const updated = await guidelines.replaceDocument(input.organizationSlug, existing.id, upload);
    return ok({ documentId: updated.id, revisionId: updated.revisionId });
  }
  const created = await guidelines.uploadDocument(input.organizationSlug, {
    ...upload,
    title: ENGINE_SETUP_DOCUMENT_TITLE,
    isGlobal: true,
    // Brand voice seldom resembles a single string, so search would leave it out.
    mandatory: await fitsBesideAlwaysApplied(input.organizationSlug, merged.value, documents),
  });
  return ok({ documentId: created.id, revisionId: created.revisionId });
}
