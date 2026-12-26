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

import {
  isIterableNotFound,
  type IterableClient,
  type IterableEmailTemplate,
  type IterableInAppTemplate,
} from "./client";
import { isIterableContentEmpty, type IterableFields } from "./content";
import { classifyIterableHtmlEditor } from "./editor";
import { iterableSnippetLocaleCopyName } from "./source-path";
import type { IterableEditorKind, IterableResourceKind } from "./types";

function emailFields(email: IterableEmailTemplate): IterableFields {
  return {
    subject: email.subject ?? "",
    preheaderText: email.preheaderText ?? "",
    html: email.html ?? "",
    plainText: email.plainText ?? "",
  };
}

function inAppFields(inApp: IterableInAppTemplate): IterableFields {
  return {
    title: inApp.title ?? inApp.inboxMetadata?.title ?? "",
    subtitle: inApp.subtitle ?? inApp.inboxMetadata?.subtitle ?? "",
    icon: inApp.icon ?? inApp.inboxMetadata?.icon ?? "",
    html: inApp.html ?? "",
  };
}

/** Reads a template or snippet. Without a locale, that is what Iterable shows by default. */
export async function readIterableResource(
  client: IterableClient,
  kind: IterableResourceKind,
  id: string,
  locale?: string,
): Promise<{ name: string; fields: IterableFields; editorKind: IterableEditorKind }> {
  switch (kind) {
    case "email": {
      const email = await client.getEmailTemplate(Number(id), locale);
      return {
        name: email.name,
        fields: emailFields(email),
        editorKind: classifyIterableHtmlEditor(email),
      };
    }
    case "in_app": {
      const inApp = await client.getInAppTemplate(Number(id), locale);
      return {
        name: inApp.name,
        fields: inAppFields(inApp),
        editorKind: classifyIterableHtmlEditor(inApp),
      };
    }
    case "push": {
      const push = await client.getPushTemplate(Number(id), locale);
      return {
        name: push.name,
        fields: { title: push.title ?? "", message: push.message ?? "" },
        editorKind: "wysiwyg",
      };
    }
    case "sms": {
      const sms = await client.getSmsTemplate(Number(id), locale);
      return { name: sms.name, fields: { message: sms.message ?? "" }, editorKind: "wysiwyg" };
    }
    case "snippet": {
      const snippet = await client.getSnippet(id);
      return {
        name: snippet.name,
        fields: { content: snippet.content ?? "" },
        editorKind: "wysiwyg",
      };
    }
  }
}

export type IterableLocale = {
  /** As the project has it. */
  projectLocale: string;
  /** As Iterable has it. */
  code: string;
};

/**
 * Reads what a template has in a language, or null when it has nothing. A snippet has no languages: its
 * translation is another snippet.
 */
export async function readIterableLocale(
  client: IterableClient,
  kind: IterableResourceKind,
  id: string,
  locale: IterableLocale,
): Promise<IterableFields | null> {
  try {
    const { fields } =
      kind === "snippet"
        ? await readIterableResource(
            client,
            kind,
            iterableSnippetLocaleCopyName(id, locale.projectLocale),
          )
        : await readIterableResource(client, kind, id, locale.code);
    return isIterableContentEmpty(fields) ? null : fields;
  } catch (error) {
    if (isIterableNotFound(error)) {
      return null;
    }
    throw error;
  }
}
