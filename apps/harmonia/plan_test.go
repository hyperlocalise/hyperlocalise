package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCachedPlanCheck(t *testing.T) {
	now := time.Now()
	calls, allowed, failure := 0, true, errors.New("billing is down")
	check := cachedPlanCheck(func(context.Context, string) (bool, error) {
		calls++
		return allowed, failure
	}, func() time.Time { return now })

	_, err := check(t.Context(), "org-1")
	require.ErrorIs(t, err, failure, "an unknown plan is an error, not a refusal")

	failure = nil
	for range 3 {
		got, err := check(t.Context(), "org-1")
		require.NoError(t, err)
		require.True(t, got)
	}
	require.Equal(t, 2, calls, "the answer is remembered")

	now, failure = now.Add(planCheckTTL), errors.New("billing is down")
	got, err := check(t.Context(), "org-1")
	require.NoError(t, err)
	require.True(t, got, "the last answer holds while billing is down")

	allowed, failure = false, nil
	got, err = check(t.Context(), "org-1")
	require.NoError(t, err)
	require.False(t, got, "a plan that changed is seen")
}

func TestQueriesPlanCheckWithoutBilling(t *testing.T) {
	check, err := queriesPlanCheck(settings{})
	require.NoError(t, err)
	require.Nil(t, check)

	check, err = queriesPlanCheck(settings{localPlans: true})
	require.NoError(t, err)
	allowed, err := check(t.Context(), "org-1")
	require.NoError(t, err)
	require.True(t, allowed)
}
