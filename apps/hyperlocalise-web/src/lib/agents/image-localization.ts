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

import { regenerateImageFromAttachment } from "@/lib/agents/image-generation";

export type ImageLocalizationAttachment = NonNullable<Message["attachments"]>[number];

type LocalizeImageAttachmentInput = {
  attachment: ImageLocalizationAttachment;
  sourceLocale?: string | null;
  targetLocale?: string | null;
  instructions?: string | null;
  contextLines?: Array<string | null | undefined>;
  billing?: {
    organizationId: string;
    projectId: string | null;
    operationKey: string;
    source?: string;
    interactionId?: string | null;
    dimensions?: Record<string, string | number | boolean | null>;
  };
};

export function getImageAttachments(message: Message): ImageLocalizationAttachment[] {
  return (message.attachments ?? []).filter((attachment) => {
    return attachment.type === "image" || attachment.mimeType?.toLowerCase().startsWith("image/");
  });
}

export async function getImageAttachmentData(
  imageAttachment: ImageLocalizationAttachment,
): Promise<Buffer> {
  if (imageAttachment.fetchData) {
    const data = await imageAttachment.fetchData();
    return Buffer.isBuffer(data) ? data : Buffer.from(data);
  }

  const { data } = imageAttachment;
  if (Buffer.isBuffer(data)) {
    return Promise.resolve(data);
  }
  if (data instanceof Blob) {
    return data.arrayBuffer().then((arrayBuffer) => Buffer.from(arrayBuffer));
  }

  throw new Error(`Image attachment ${imageAttachment.name ?? "attachment"} has no data`);
}

function extensionFromMimeType(mimeType: string) {
  const normalizedMimeType = mimeType.toLowerCase().split(";")[0]?.trim();
  switch (normalizedMimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      if (normalizedMimeType?.startsWith("image/")) {
        return normalizedMimeType.slice("image/".length).replace(/\+xml$/, "");
      }
      return "png";
  }
}

function filenameLocaleSuffix(targetLocale: string | null | undefined) {
  return targetLocale
    ? `-${targetLocale.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`
    : "-localized";
}

export function localizedImageOutputFilename(
  filename: string | undefined,
  targetLocale: string | null | undefined,
  mimeType: string,
) {
  const suffix = filenameLocaleSuffix(targetLocale);
  const extension = extensionFromMimeType(mimeType);
  if (!filename) {
    return `image${suffix}.${extension}`;
  }

  const extensionStart = filename.lastIndexOf(".");
  if (extensionStart <= 0) {
    return `${filename}${suffix}.${extension}`;
  }

  return `${filename.slice(0, extensionStart)}${suffix}.${extension}`;
}

export function buildImageLocalizationPrompt(input: LocalizeImageAttachmentInput) {
  const { attachment, sourceLocale, targetLocale, instructions, contextLines } = input;
  return [
    "Use the attached image as the visual source and generate a localized version.",
    "Preserve the original layout, style, composition, brand treatment, and visual hierarchy unless the user explicitly asks for a change.",
    "Keep all amounts, dates, and figures exact, formatted according to the target locale's number and date conventions.",
    sourceLocale ? `Source locale: ${sourceLocale}` : "Source locale: auto-detect",
    targetLocale ? `Target locale: ${targetLocale}` : null,
    instructions ? `User instructions: ${instructions}` : null,
    ...(contextLines ?? []),
    attachment.name ? `Source filename: ${attachment.name}` : null,
  ]
    .filter((line): line is string => line !== null && line !== undefined)
    .join("\n");
}

export async function localizeImageAttachment(input: LocalizeImageAttachmentInput) {
  const image = await getImageAttachmentData(input.attachment);
  const prompt = buildImageLocalizationPrompt(input);
  const result = input.billing
    ? await regenerateImageFromAttachment(
        image,
        input.attachment.mimeType ?? "image/png",
        prompt,
        input.billing,
      )
    : await regenerateImageFromAttachment(image, input.attachment.mimeType ?? "image/png", prompt);
  const mimeType = result.mimeType || "image/png";

  return {
    data: result.image,
    filename: localizedImageOutputFilename(input.attachment.name, input.targetLocale, mimeType),
    mimeType,
    prompt: result.prompt,
  };
}
