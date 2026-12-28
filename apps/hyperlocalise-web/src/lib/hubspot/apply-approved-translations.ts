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
import { applyHtmlIngestTranslations } from "@/lib/projects/files/html-ingest-entries";

import {
  buildEmailDocument,
  buildEmailHtmlDocument,
  emailHtmlKinds,
  extractEmailStyleSettings,
  flattenHubspotDocument,
  readEmailHtmlDocument,
  unflattenHubspotDocument,
  type HubspotJson,
  type HubspotStringTree,
} from "./document";
import { hasSameFieldShape } from "./email-sections";

/**
 * Overlay approved keys onto the remote locale document. Unapproved keys keep
 * remote copy, then source. Applying onto the stored source envelope would
 * write source-language text over an existing HubSpot locale copy.
 */
export function applyApprovedHubspotTranslations(input: {
  source: HubspotStringTree;
  remote?: HubspotStringTree | null;
  approved: Record<string, string>;
}): HubspotStringTree {
  const remoteFlat = input.remote ? flattenHubspotDocument(input.remote) : {};
  // Follows the source instead of splitting the keys: the value of a form's option may have a dot.
  const merge = (source: HubspotStringTree, prefix: string): HubspotStringTree =>
    Object.fromEntries(
      Object.entries(source).map(([key, value]) => {
        const path = `${prefix}${key}`;
        return [
          key,
          typeof value === "string"
            ? (input.approved[path] ?? remoteFlat[path] ?? value)
            : merge(value, `${path}.`),
        ];
      }),
    );
  return merge(input.source, "");
}

/**
 * Rebuild the stored HTML envelope with remote field values, then apply
 * approved ingest keys. Section order, kinds and tags stay those of the stored
 * source so html.* keys still match: a remote field with other tags is left out.
 */
export function applyApprovedHubspotHtmlTranslations(input: {
  storedEnvelopeHtml: string;
  remoteEnvelopeHtml?: string | null;
  approved: Record<string, string>;
}): string {
  const remote = input.remoteEnvelopeHtml?.trim();
  if (!remote) {
    return applyHtmlIngestTranslations(input.storedEnvelopeHtml, input.approved);
  }
  const sourceTree = readEmailHtmlDocument(input.storedEnvelopeHtml);
  const kinds = emailHtmlKinds(sourceTree);
  const sourceFlat = flattenHubspotDocument(sourceTree);
  const remoteFlat = Object.fromEntries(
    Object.entries(flattenHubspotDocument(readEmailHtmlDocument(remote))).filter(([field, text]) =>
      hasSameFieldShape(field, sourceFlat[field] ?? "", text, kinds[field] ?? "text"),
    ),
  );
  const envelope = applyApprovedHubspotTranslations({
    source: sourceTree,
    remote: unflattenHubspotDocument(remoteFlat),
    approved: {},
  });
  const rebuilt = buildEmailHtmlDocument(envelope, {
    kinds,
    styleSettings:
      extractEmailStyleSettings(remote) ?? extractEmailStyleSettings(input.storedEnvelopeHtml),
  });
  return applyHtmlIngestTranslations(rebuilt, input.approved);
}

export function buildHubspotEmailRemoteEnvelopeHtml(input: {
  storedEnvelopeHtml: string;
  remote: {
    subject: string;
    widgets: HubspotJson;
    styleSettings?: HubspotJson;
  };
}): string {
  const sourceTree = readEmailHtmlDocument(input.storedEnvelopeHtml);
  const overlay = applyApprovedHubspotTranslations({
    source: sourceTree,
    remote: buildEmailDocument({
      subject: input.remote.subject,
      widgets: input.remote.widgets,
    }),
    approved: {},
  });
  return buildEmailHtmlDocument(overlay, {
    kinds: emailHtmlKinds(sourceTree),
    styleSettings:
      input.remote.styleSettings ?? extractEmailStyleSettings(input.storedEnvelopeHtml),
  });
}
