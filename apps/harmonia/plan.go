package main

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
)

// Access to an open subscription is checked every 30 seconds, for each person. The plan is asked
// for once in this time for each workspace.
const planCheckTTL = time.Minute

// queriesPlanCheck reports whether a workspace's plan includes queries, as go-svc's REST API does.
// Without a billing key nobody may sync them.
func queriesPlanCheck(settings settings) (harmoniaservice.PlanCheck, error) {
	if settings.localPlans {
		return func(context.Context, string) (bool, error) { return true, nil }, nil
	}
	if settings.autumnAPIKey == "" {
		slog.Warn("harmonia denies queries", "reason", "AUTUMN_API_KEY not configured")
		return nil, nil
	}
	client, err := autumn.NewClient(autumn.Config{SecretKey: settings.autumnAPIKey, BaseURL: settings.autumnAPIURL})
	if err != nil {
		return nil, err
	}
	return cachedPlanCheck(func(ctx context.Context, organizationID string) (bool, error) {
		response, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.QueriesBoard})
		return response.Allowed, err
	}, time.Now), nil
}

// cachedPlanCheck remembers each answer for planCheckTTL. While check fails, the last answer holds.
func cachedPlanCheck(check harmoniaservice.PlanCheck, now func() time.Time) harmoniaservice.PlanCheck {
	type answer struct {
		allowed bool
		at      time.Time
	}
	var mu sync.Mutex
	answers := map[string]answer{}
	return func(ctx context.Context, organizationID string) (bool, error) {
		mu.Lock()
		last, known := answers[organizationID]
		mu.Unlock()
		if known && now().Sub(last.at) < planCheckTTL {
			return last.allowed, nil
		}
		allowed, err := check(ctx, organizationID)
		if err != nil {
			if known {
				return last.allowed, nil
			}
			return false, err
		}
		mu.Lock()
		answers[organizationID] = answer{allowed, now()}
		mu.Unlock()
		return allowed, nil
	}
}
