package main

import (
	"context"
	"sync/atomic"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	gosvcvalkey "github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/valkey"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

func TestOrganizationMembershipCacheLiveValkey(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	membershipID := "om_live_" + scope.Slug
	var calls atomic.Int32
	live := func(context.Context, string) (*workos.UserOrganizationMembership, error) {
		calls.Add(1)
		return &workos.UserOrganizationMembership{
			ID:             membershipID,
			UserID:         scope.WorkOSUserID,
			OrganizationID: "org_live",
			Status:         "active",
			Role:           &workos.SlimRole{Slug: "admin"},
		}, nil
	}
	first := publicauth.NewCachedMembershipLookup(live, scope.Valkey)
	member, err := first(t.Context(), membershipID)
	require.NoError(t, err)
	require.Equal(t, "admin", member.Role.Slug)
	require.Equal(t, int32(1), calls.Load())

	second := publicauth.NewCachedMembershipLookup(live, scope.Valkey)
	member, err = second(t.Context(), membershipID)
	require.NoError(t, err)
	require.Equal(t, "admin", member.Role.Slug)
	require.Equal(t, int32(1), calls.Load())
}

// HL-1708: without Valkey, a member's first request called a nil client and answered 500.
func TestOrganizationMembershipLookupWithoutValkey(t *testing.T) {
	var client *gosvcvalkey.Client
	var calls atomic.Int32
	lookup := publicauth.NewCachedMembershipLookup(func(context.Context, string) (*workos.UserOrganizationMembership, error) {
		calls.Add(1)
		return &workos.UserOrganizationMembership{
			ID:             "om_no_valkey",
			UserID:         "user_no_valkey",
			OrganizationID: "org_no_valkey",
			Status:         "active",
			Role:           &workos.SlimRole{Slug: "admin"},
		}, nil
	}, membershipCacheStore(client))

	for range 2 {
		member, err := lookup(t.Context(), "om_no_valkey")
		require.NoError(t, err)
		require.Equal(t, "admin", member.Role.Slug)
	}
	// The process still keeps the answer in its own memory.
	require.Equal(t, int32(1), calls.Load())
}
