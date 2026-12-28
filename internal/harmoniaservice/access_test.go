package harmoniaservice

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/stretchr/testify/require"
)

// A list that a vendor may follow must not open the others that the same pass checks after it.
func TestAVendorFoundByAnotherCheckIsStillRefused(t *testing.T) {
	ctx := harmoniagateway.WithAccessPass(t.Context())
	vendor := contenteditor.Actor{UserID: "u1", OrganizationID: "org", Role: "reviewer", Vendor: true}
	_, err := harmoniagateway.SharedInPass(ctx, actorKey{"org"}, func() (contenteditor.Actor, error) { return vendor, nil })
	require.NoError(t, err)

	// Without a session or a database, only what the pass holds can answer.
	found, err := Authorizer{}.actor(ctx, harmoniagateway.Identity{}, "org", true)
	require.NoError(t, err)
	require.Equal(t, vendor, found)
	_, err = Authorizer{}.actor(ctx, harmoniagateway.Identity{}, "org", false)
	require.ErrorIs(t, err, harmoniagateway.ErrPermissionDenied)
	_, err = Authorizer{}.actor(ctx, harmoniagateway.Identity{}, "another", true)
	require.ErrorIs(t, err, harmoniagateway.ErrPermissionDenied, "another workspace is looked up")
}
