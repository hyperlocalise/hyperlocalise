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
import type { Message } from "chat";

import {
  appendStoredFileContext,
  buildStoredFileContext,
  type StoredTranslationFileRef,
} from "@/lib/conversations/stored-file-context";
import { createStoredFile } from "@/lib/file-storage/records";
import { storedFileAppUrlFor } from "@/lib/file-storage/stored-file-app-url";
import {
  inferSupportedFileTranslationFileFormat,
  availableFileTranslationFileFormats,
} from "@/lib/translation/file-formats";

type SlackAttachment = NonNullable<Message["attachments"]>[number];

export type StoredSlackFileAttachment = StoredTranslationFileRef & {
  url: string;
};

type StoreSlackFileAttachmentsInput = {
  attachments: SlackAttachment[];
  organizationId: string;
  projectId: string | null;
  createdByUserId: string | null;
  interactionId: string;
};

function isImageAttachment(attachment: SlackAttachment) {
  return attachment.type === "image" || attachment.mimeType?.toLowerCase().startsWith("image/");
}

function attachmentFilename(attachment: SlackAttachment, index: number) {
  return attachment.name?.trim() || `slack-file-${index + 1}`;
}

function attachmentContentType(attachment: SlackAttachment) {
  return attachment.mimeType?.trim() || "application/octet-stream";
}

async function attachmentData(attachment: SlackAttachment): Promise<Buffer> {
  if (attachment.fetchData) {
    const data = await attachment.fetchData();
    return Buffer.isBuffer(data) ? data : Buffer.from(data);
  }

  const { data } = attachment;
  if (Buffer.isBuffer(data)) {
    return data;
  }

  if (data instanceof Blob) {
    return Buffer.from(await data.arrayBuffer());
  }

  throw new Error(`Slack attachment ${attachment.name ?? "file"} has no downloadable data`);
}

export function getSlackTranslationFileAttachments(message: Message) {
  return (message.attachments ?? []).filter((attachment, index) => {
    if (isImageAttachment(attachment)) {
      return false;
    }

    return inferSupportedFileTranslationFileFormat(attachmentFilename(attachment, index)) !== null;
  });
}

export function getUnsupportedSlackFileAttachments(message: Message) {
  return (message.attachments ?? []).filter((attachment, index) => {
    if (isImageAttachment(attachment)) {
      return false;
    }

    return inferSupportedFileTranslationFileFormat(attachmentFilename(attachment, index)) === null;
  });
}

export async function storeSlackFileAttachments(input: StoreSlackFileAttachmentsInput) {
  const storedFiles: StoredSlackFileAttachment[] = [];

  for (const [index, attachment] of input.attachments.entries()) {
    const filename = attachmentFilename(attachment, index);
    const fileFormat = inferSupportedFileTranslationFileFormat(filename);
    if (!fileFormat) {
      continue;
    }

    const file = await createStoredFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      createdByUserId: input.createdByUserId,
      role: "source",
      sourceKind: "chat_upload",
      sourceInteractionId: input.interactionId,
      filename,
      contentType: attachmentContentType(attachment),
      content: await attachmentData(attachment),
      metadata: {
        uploadSurface: "slack_agent",
        translationSource: true,
        slackAttachmentType: attachment.type,
        slackAttachmentUrl: attachment.url,
      },
    });
    const url = await storedFileAppUrlFor(file);
    if (!url) {
      throw new Error(`Stored Slack file ${file.id} has no retrievable URL`);
    }

    storedFiles.push({
      id: file.id,
      filename: file.filename,
      contentType: file.contentType,
      fileFormat,
      url,
    });
  }

  return storedFiles;
}

export function buildSlackStoredFileContext(files: StoredSlackFileAttachment[]) {
  return buildStoredFileContext(files);
}

export function appendSlackStoredFileContext(text: string, files: StoredSlackFileAttachment[]) {
  return appendStoredFileContext(text, files);
}

export function buildUnsupportedSlackFilesMessage(attachments: SlackAttachment[]) {
  const filenames = attachments.map(
    (attachment, index) => `- ${attachmentFilename(attachment, index)}`,
  );

  return [
    "I received the file upload, but it is not a supported text translation source yet.",
    "",
    "Supported file formats:",
    availableFileTranslationFileFormats()
      .map((format) => `\`${format}\``)
      .join(", "),
    "",
    "Unsupported files:",
    ...filenames,
  ].join("\n");
}
