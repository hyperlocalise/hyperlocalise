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
/**
 * Loaded before the web app in the Docker e2e stack (`NODE_OPTIONS` in docker-compose.e2e.yml).
 * The app names managed models by id ("openai/..."), and the AI SDK sends those to Vercel AI
 * Gateway over the gateway's own protocol. This sends them to `AI_GATEWAY_BASE_URL` instead, as
 * OpenAI requests, which the AI mock answers. Decisions and videos keep the gateway's protocol,
 * because the mock knows it.
 */
import { createOpenAI } from "@ai-sdk/openai";
import { createGateway } from "ai";

const baseURL = process.env.AI_GATEWAY_BASE_URL;
if (!baseURL) {
  throw new Error("AI_GATEWAY_BASE_URL must point at the AI mock");
}

const apiKey = process.env.AI_GATEWAY_API_KEY;
const openai = createOpenAI({ baseURL, apiKey });
const gateway = createGateway({ baseURL, apiKey });
// The OpenAI provider allows options such as reasoning only for model ids without the vendor.
const withoutVendor = (modelId) => modelId.replace(/^openai\//, "");

globalThis.AI_SDK_DEFAULT_PROVIDER = {
  specificationVersion: "v4",
  languageModel: (modelId) => openai.languageModel(withoutVendor(modelId)),
  embeddingModel: (modelId) => openai.embeddingModel(withoutVendor(modelId)),
  imageModel: (modelId) => openai.imageModel(withoutVendor(modelId)),
  decisionModel: (modelId) => gateway.decisionModel(modelId),
  videoModel: (modelId) => gateway.videoModel(modelId),
};
