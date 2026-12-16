// Package aisdk is a Go client for the Vercel AI SDK decision protocol.
//
// ExperimentalDecide mirrors experimental_decide from AI SDK 7.0.128+ (the
// former experimental_evaluate): it posts typed Choice, Score, and Boolean
// questions plus one shared state to AI Gateway's /decision-model endpoint.
// State is sent as ordered parts: text, JSON, and inline files (images are
// supported by Gateway today). The default model is TypeSafe AI's Jev
// (typesafe-ai/jev); Google's default Gemini Decision 2 is GeminiDecisionModelID.
//
// Decisions are not available on the OpenAI-compatible /v1 chat endpoints.
// The default base URL is https://ai-gateway.vercel.sh/v4/ai.
//
// NewGoogleClient calls the Gemini Decisions API in Google AI Studio directly
// (POST {base}/decisions with GEMINI_API_KEY), with the same request and
// result types. The wire mapping follows @ai-sdk/google's decision model.
//
// See docs/adr/2026-12-07-gemini-decision-model-design.md.
package aisdk
