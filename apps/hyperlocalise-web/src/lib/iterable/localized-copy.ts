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

import { isIterableNotFound, type IterableClient } from "./client";
import {
  ITERABLE_EMAIL_CLIENT_TEMPLATE_PREFIX,
  ITERABLE_INAPP_CLIENT_TEMPLATE_PREFIX,
} from "./constants";
import { parseIterableContent } from "./content";
import { isIterableInPlaceHtmlEditor } from "./editor";
import { readIterableResource } from "./remote";

export type IterableSyncState = typeof schema.iterableTemplateSyncStates.$inferSelect;

/** Names of the templates that a push makes. An import leaves them out. */
const LOCALIZED_COPY_NAME = /^HL .+ \(localized(?: in-app)?(?: \d+)?\)$/;

export function isIterableLocalizedCopyName(name: string): boolean {
  return LOCALIZED_COPY_NAME.test(name.trim());
}

/**
 * Whether translations go to a template of our own. Iterable does not let the API change a
 * drag-and-drop template.
 */
export function needsIterableLocalizedCopy(state: IterableSyncState): boolean {
  return (
    (state.resourceKind === "email" || state.resourceKind === "in_app") &&
    !isIterableInPlaceHtmlEditor(state.editorKind)
  );
}

/** The copy that an earlier push made, or null when there is none or somebody deleted it. */
export async function findIterableLocalizedCopy(
  client: IterableClient,
  state: IterableSyncState,
): Promise<string | null> {
  if (state.cloneTemplateId) {
    try {
      await readIterableResource(client, state.resourceKind, state.cloneTemplateId);
      return state.cloneTemplateId;
    } catch (error) {
      if (!isIterableNotFound(error)) {
        throw error;
      }
    }
  }
  if (state.resourceKind !== "email") {
    return null;
  }
  const existing = await client
    .getByClientTemplateId(`${ITERABLE_EMAIL_CLIENT_TEMPLATE_PREFIX}${state.sourceId}`)
    .catch((error: unknown) => {
      if (isIterableNotFound(error)) {
        return null;
      }
      throw error;
    });
  return existing ? String(existing.templateId) : null;
}

/** Makes the copy, or gives it the text and sender that the source template has now. */
async function saveIterableLocalizedCopy(
  client: IterableClient,
  state: IterableSyncState,
  sourceContent: string,
): Promise<string> {
  const sourceId = Number(state.sourceId);
  const fields = parseIterableContent(state.resourceKind, sourceContent, state.handlebarsTokens);
  if (state.resourceKind === "email") {
    const clientTemplateId = `${ITERABLE_EMAIL_CLIENT_TEMPLATE_PREFIX}${state.sourceId}`;
    const source = await client.getEmailTemplate(sourceId);
    await client.upsertEmailTemplate({
      clientTemplateId,
      name: `HL ${state.sourceName} (localized)`,
      fromName: source.fromName,
      fromEmail: source.fromEmail,
      replyToEmail: source.replyToEmail,
      subject: fields.subject,
      preheaderText: fields.preheaderText,
      html: fields.html,
      plainText: fields.plainText,
    });
    const saved = await client.getByClientTemplateId(clientTemplateId);
    if (!saved) {
      throw new Error("Iterable did not save the template for the translations. Try again.");
    }
    return String(saved.templateId);
  }
  // Iterable finds only emails by our own ID, so the name has the ID of the source.
  const name = `HL ${state.sourceName} (localized in-app ${state.sourceId})`;
  const source = await client.getInAppTemplate(sourceId);
  await client.upsertInAppTemplate({
    clientTemplateId: `${ITERABLE_INAPP_CLIENT_TEMPLATE_PREFIX}${state.sourceId}`,
    name,
    html: fields.html ?? "",
    inAppDisplaySettings: source.inAppDisplaySettings,
    webInAppDisplaySettings: source.webInAppDisplaySettings,
    ...(source.inboxMetadata ? { inboxMetadata: source.inboxMetadata } : {}),
  });
  const saved = (await client.listAllTemplates("InApp")).find((item) => item.name === name);
  if (!saved) {
    throw new Error("Iterable did not save the template for the translations. Try again.");
  }
  return String(saved.templateId);
}

/** The template that gets the translations, up to date with the source. */
export async function prepareIterableLocalizedCopy(
  client: IterableClient,
  state: IterableSyncState,
  sourceContent: string,
  existingId: string | null,
): Promise<string> {
  if (existingId && state.extra.copyContentHash === state.sourceContentHash) {
    return existingId;
  }
  state.cloneTemplateId = await saveIterableLocalizedCopy(client, state, sourceContent);
  state.extra = { ...state.extra, copyContentHash: state.sourceContentHash };
  await db
    .update(schema.iterableTemplateSyncStates)
    .set({ cloneTemplateId: state.cloneTemplateId, extra: state.extra, updatedAt: new Date() })
    .where(eq(schema.iterableTemplateSyncStates.id, state.id));
  return state.cloneTemplateId;
}
