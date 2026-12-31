package main

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

const (
	minAutoTopupUSD = 10
	maxAutoTopupUSD = 1000
	// minAutoTopupThresholdUSD is above 0, because Autumn never tops up a threshold of 0.
	minAutoTopupThresholdUSD    = 1
	maxAutoTopupMonthlyLimitUSD = 100_000
)

// autoTopupSettings are in whole US dollars, because a top-up is sold by the dollar.
type autoTopupSettings struct {
	Enabled      bool `json:"enabled"`
	ThresholdUSD int  `json:"thresholdUsd"`
	AmountUSD    int  `json:"amountUsd"`
	// MonthlyLimitUSD is null when top-ups have no limit.
	MonthlyLimitUSD *int `json:"monthlyLimitUsd"`
}

type autoTopupResponse struct {
	// Available is false on a plan that can't top up by itself.
	Available        bool `json:"available"`
	HasPaymentMethod bool `json:"hasPaymentMethod"`
	// Paused says that the billing provider stopped trying after several failed payments.
	Paused bool `json:"paused"`
	// Settings is null until someone sets it up.
	Settings *autoTopupSettings `json:"settings"`
	// ChargedThisMonthUSD is known only while there is a monthly limit.
	ChargedThisMonthUSD *float64 `json:"chargedThisMonthUsd"`
}

func autoTopupResponseOf(state autumn.AutoTopupState) autoTopupResponse {
	response := autoTopupResponse{Available: state.Available, HasPaymentMethod: state.HasPaymentMethod}
	stored := state.Settings
	if stored == nil {
		return response
	}
	response.Paused = stored.Enabled && stored.Suspension != nil
	response.Settings = &autoTopupSettings{
		Enabled: stored.Enabled, ThresholdUSD: int(stored.Threshold), AmountUSD: int(stored.Quantity),
	}
	if limit := stored.PurchaseLimit; limit != nil && limit.Limit != nil && limit.LimitType == "amount" {
		usd, charged := int(*limit.Limit), limit.ChargedUSD()
		response.Settings.MonthlyLimitUSD, response.ChargedThisMonthUSD = &usd, &charged
	}
	return response
}

func (s autoTopupSettings) valid() bool {
	limit := s.MonthlyLimitUSD
	return s.AmountUSD >= minAutoTopupUSD && s.AmountUSD <= maxAutoTopupUSD &&
		s.ThresholdUSD >= minAutoTopupThresholdUSD && s.ThresholdUSD <= maxAutoTopupUSD &&
		(limit == nil || (*limit >= s.AmountUSD && *limit <= maxAutoTopupMonthlyLimitUSD))
}

func (api *billingAPI) serveAutoTopup(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:read", "billing_read_forbidden", "Billing settings require workspace admin access")
	if !ok {
		return
	}
	if !api.autumn.HasSecretKey() {
		writeJSON(w, http.StatusOK, autoTopupResponse{})
		return
	}
	state, err := api.autumn.GetAutoTopup(ctx, actor.OrganizationID)
	if err != nil {
		writeBillingError(w, r, "auto_topup", mapAutumnBillingError(err, "Unable to load auto top-up"))
		return
	}
	writeJSON(w, http.StatusOK, autoTopupResponseOf(state))
}

func (api *billingAPI) serveSaveAutoTopup(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeBillingError(w, r, "origin", billingFailure(403, "forbidden", "Cross-origin request denied"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:write", "billing_write_forbidden", "Only workspace admins can change auto top-up")
	if !ok {
		return
	}
	var body autoTopupSettings
	if err := decodeBillingJSON(r, &body); err != nil || (body.Enabled && !body.valid()) {
		writeBillingError(w, r, "payload", billingFailure(400, "invalid_auto_topup", "Invalid auto top-up settings"))
		return
	}
	if !api.autumn.HasSecretKey() {
		writeBillingError(w, r, "availability", billingFailure(503, "billing_unavailable", "Billing is unavailable"))
		return
	}
	saved, err := api.saveAutoTopup(ctx, actor.OrganizationID, body)
	if err != nil {
		writeBillingError(w, r, "auto_topup", err)
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

// requireTopupFailuresHeard refuses auto top-up where the web app can't take Autumn's webhooks. Only
// they turn it off when each top-up fails, and AI work would go on unpaid without them.
func (api *billingAPI) requireTopupFailuresHeard(ctx context.Context, organizationID string) error {
	value, _, err := runSettingsWorkflow(ctx, api.webActions, settingsWebActions, "read_auto_topup_readiness", map[string]any{"organizationId": organizationID})
	if err != nil {
		slog.WarnContext(ctx, "auto_topup_readiness_unreadable", "organization_id", organizationID, "error", err)
	} else if answer, ok := value.(map[string]any); ok && answer["ready"] == true {
		return nil
	} else {
		slog.WarnContext(ctx, "auto_topup_webhook_not_configured", "organization_id", organizationID)
	}
	return billingFailure(503, "auto_topup_not_ready", "Auto top-up can't be turned on right now. Try again later")
}

func (api *billingAPI) saveAutoTopup(ctx context.Context, organizationID string, body autoTopupSettings) (autoTopupResponse, error) {
	state, err := api.autumn.GetAutoTopup(ctx, organizationID)
	if err != nil {
		return autoTopupResponse{}, mapAutumnBillingError(err, "Unable to load auto top-up")
	}
	settings := autumn.AutoTopup{Enabled: true, Threshold: float64(body.ThresholdUSD), Quantity: float64(body.AmountUSD)}
	if body.MonthlyLimitUSD != nil {
		settings.PurchaseLimit = autumn.MonthlyAutoTopupLimit(float64(*body.MonthlyLimitUSD))
	}
	switch {
	case !body.Enabled && state.Settings == nil:
		return autoTopupResponseOf(state), nil
	case !body.Enabled:
		// Turning it off always works, also after a change of plan, and keeps the amounts.
		settings = *state.Settings
		settings.Enabled = false
	case !state.Available:
		return autoTopupResponse{}, billingFailure(409, "auto_topup_unavailable", "This plan does not include auto top-up")
	case !state.HasPaymentMethod:
		return autoTopupResponse{}, billingFailure(409, "payment_method_required", "Add a card before you turn on auto top-up")
	}
	if settings.Enabled {
		if err := api.requireTopupFailuresHeard(ctx, organizationID); err != nil {
			return autoTopupResponse{}, err
		}
	}
	if err := api.autumn.SetAutoTopup(ctx, organizationID, settings); err != nil {
		return autoTopupResponse{}, mapAutumnBillingError(err, "Unable to save auto top-up")
	}
	// Read again, for what this month's top-ups already charged and whether they are still paused.
	state, err = api.autumn.GetAutoTopup(ctx, organizationID)
	if err != nil {
		return autoTopupResponse{}, mapAutumnBillingError(err, "Unable to load auto top-up")
	}
	return autoTopupResponseOf(state), nil
}
