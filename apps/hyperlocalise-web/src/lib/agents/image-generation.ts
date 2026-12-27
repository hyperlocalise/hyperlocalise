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
import { generateImage } from "ai";

import { withAgentRuntimeUsageMetering } from "@/lib/billing/agent-runtime-usage";
import { getManagedAiPricingConfig } from "@/lib/billing/managed-ai-pricing";
import { getManagedImageModel, hyperlocaliseImageModelId } from "@/lib/providers/language-model";

export type ImageGenerationResult = {
  image: Buffer;
  mimeType: string;
  prompt: string;
};

export type ImageGenerationOptions = {
  signal?: AbortSignal;
  /**
   * PNG the size of the image: its transparent pixels are where the model may
   * redraw, everything opaque is kept.
   */
  mask?: Buffer;
  /** Ask the model for a transparent background (background removal). */
  transparentBackground?: boolean;
  /** Images sent after the source for the model to take from; the prompt names them. */
  references?: Buffer[];
};

export type ImageGenerationBilling = {
  organizationId: string;
  projectId: string | null;
  operationKey: string;
  source?: string;
  interactionId?: string | null;
  dimensions?: Record<string, string | number | boolean | null>;
};

function getImageModel() {
  return getManagedImageModel();
}

function imageGenerationId(providerMetadata: unknown) {
  if (!providerMetadata || typeof providerMetadata !== "object") return undefined;
  const gateway = Reflect.get(providerMetadata, "gateway");
  if (!gateway || typeof gateway !== "object") return undefined;
  const generationId = Reflect.get(gateway, "generationId");
  return typeof generationId === "string" ? generationId : undefined;
}

/**
 * Generates a new image from the uploaded source image and user intent.
 */
async function generateImageFromPrompt(
  imageBuffer: Buffer,
  prompt: string,
  options: ImageGenerationOptions = {},
): Promise<{
  image: Buffer;
  mimeType: string;
  imageCount: number;
  tokenUsage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  } | null;
  providerGenerationId?: string;
}> {
  const model = getImageModel();

  const result = await generateImage({
    model,
    prompt: {
      images: [imageBuffer, ...(options.references ?? [])],
      text: prompt,
      ...(options.mask ? { mask: options.mask } : {}),
    },
    n: 1,
    ...(options.transparentBackground
      ? { providerOptions: { openai: { background: "transparent" } } }
      : {}),
    abortSignal: options.signal,
  });

  const generatedImage = result.images[0];
  if (!generatedImage) {
    throw new Error("No image was generated");
  }

  return {
    image: Buffer.from(generatedImage.uint8Array),
    mimeType: generatedImage.mediaType,
    imageCount: result.images.length,
    tokenUsage:
      (result.usage?.totalTokens ?? 0) > 0
        ? {
            inputTokens: result.usage.inputTokens ?? 0,
            outputTokens: result.usage.outputTokens ?? 0,
            totalTokens: result.usage.totalTokens ?? 0,
          }
        : null,
    providerGenerationId: imageGenerationId(result.providerMetadata),
  };
}

/**
 * End-to-end image regeneration pipeline:
 * 1. Send the source image and interpreted user intent to the image model
 * 2. Return the generated image buffer and the prompt used
 */
export async function regenerateImageFromAttachment(
  imageBuffer: Buffer,
  _mimeType: string,
  userText: string,
  billing?: ImageGenerationBilling,
  options: ImageGenerationOptions = {},
): Promise<ImageGenerationResult> {
  // The AI SDK image prompt accepts the source image as a Buffer and infers media type from bytes.
  const prompt = userText.trim();
  if (!prompt) {
    throw new Error("Image generation prompt is required");
  }

  const run = async () => {
    const generated = await generateImageFromPrompt(imageBuffer, prompt, options);
    return {
      image: generated.image,
      mimeType: generated.mimeType,
      prompt,
      billing: {
        imageCount: generated.imageCount,
        tokenUsage: generated.tokenUsage,
        providerGenerationId: generated.providerGenerationId,
      },
    };
  };

  if (!billing) {
    const result = await run();
    return { image: result.image, mimeType: result.mimeType, prompt: result.prompt };
  }

  const source = billing.source ?? "image_localization";
  const dimensions = {
    surface: "image",
    agent_surface: "image_localization",
    ...billing.dimensions,
  };
  const result = await withAgentRuntimeUsageMetering({
    organizationId: billing.organizationId,
    projectId: billing.projectId,
    operationKey: billing.operationKey,
    source,
    interactionId: billing.interactionId,
    dimensions,
    run,
    meter: (generated) => ({
      lineItemId: "media.image",
      unit: "image",
      quantity: generated.billing.imageCount,
      modelId: hyperlocaliseImageModelId,
      providerGenerationId: generated.billing.providerGenerationId,
    }),
    extractTokenUsage: (generated) =>
      generated.billing.tokenUsage ?? {
        inputTokens: 0,
        outputTokens: generated.billing.imageCount,
        totalTokens: generated.billing.imageCount,
      },
    aiCreditModelId: (generated) =>
      generated.billing.tokenUsage
        ? hyperlocaliseImageModelId
        : getManagedAiPricingConfig().imageModelId,
    aiCreditCredentialSource: "gateway",
  });
  return { image: result.image, mimeType: result.mimeType, prompt: result.prompt };
}
