package autumn

import (
	"context"
)

// TrackRequest is a balances.track call.
type TrackRequest struct {
	CustomerID     string
	FeatureID      string
	Value          float64
	IdempotencyKey string
	Properties     map[string]any
}

type trackBody struct {
	CustomerID     string         `json:"customer_id"`
	FeatureID      string         `json:"feature_id"`
	Value          float64        `json:"value"`
	IdempotencyKey string         `json:"idempotency_key"`
	Properties     map[string]any `json:"properties,omitempty"`
}

// Track calls POST /v1/balances.track.
func (c *Client) Track(ctx context.Context, req TrackRequest) error {
	return c.post(ctx, "/v1/balances.track", c.apiVersion, trackBody(req), nil)
}

// TrackTokensRequest mirrors autumn-js trackTokens / managed-ai-credit.ts.
type TrackTokensRequest struct {
	CustomerID        string
	FeatureID         string
	ModelID           string
	InputTokens       int
	OutputTokens      int
	CacheReadTokens   *int
	CacheWriteTokens  *int
	ReasoningTokens   *int
	AudioInputTokens  *int
	AudioOutputTokens *int
	Properties        map[string]any
}

type trackTokensBody struct {
	CustomerID        string         `json:"customer_id"`
	FeatureID         string         `json:"feature_id,omitempty"`
	ModelID           string         `json:"model_id"`
	InputTokens       int            `json:"input_tokens"`
	OutputTokens      int            `json:"output_tokens"`
	CacheReadTokens   *int           `json:"cache_read_tokens,omitempty"`
	CacheWriteTokens  *int           `json:"cache_write_tokens,omitempty"`
	ReasoningTokens   *int           `json:"reasoning_tokens,omitempty"`
	AudioInputTokens  *int           `json:"audio_input_tokens,omitempty"`
	AudioOutputTokens *int           `json:"audio_output_tokens,omitempty"`
	Properties        map[string]any `json:"properties,omitempty"`
}

// TrackTokensResponse is Autumn's answer to a balances.track_tokens call.
type TrackTokensResponse struct {
	// Value is the full USD price of the call, even when the balance covered only part of it.
	// Use ChargedUSD for what the workspace paid.
	Value float64 `json:"value"`
	// Deductions is what each balance gave. It is nil when Autumn queued the call.
	Deductions []TrackDeduction `json:"deductions"`
	// Balance is the credit left, or nil when Autumn queued the call.
	Balance *Balance `json:"balance"`
}

// TrackDeduction is the amount one balance gave towards a tracked call.
type TrackDeduction struct {
	FeatureID string  `json:"feature_id"`
	Value     float64 `json:"value"`
}

// ChargedUSD is the AI credit Autumn took. It is less than Value when the balance ran out.
// A queued call has no deductions yet, and an unlimited balance may report none, so both
// count as the full price. Keep in step with chargedAiCreditUsd in managed-ai-credit.ts.
func (r TrackTokensResponse) ChargedUSD() float64 {
	if r.Deductions == nil || (r.Balance != nil && r.Balance.Unlimited) {
		return r.Value
	}
	var charged float64
	for _, deduction := range r.Deductions {
		if deduction.FeatureID == AITokens {
			charged += deduction.Value
		}
	}
	return charged
}

// TrackTokens calls POST /v1/balances.track_tokens with API version 2.3.0.
func (c *Client) TrackTokens(ctx context.Context, req TrackTokensRequest) error {
	_, err := c.TrackTokensCharged(ctx, req)
	return err
}

// TrackTokensCharged is TrackTokens that also returns the price and what Autumn charged.
func (c *Client) TrackTokensCharged(ctx context.Context, req TrackTokensRequest) (TrackTokensResponse, error) {
	var out TrackTokensResponse
	err := c.post(ctx, "/v1/balances.track_tokens", tokensAPIVersion, trackTokensBody(req), &out)
	return out, err
}
