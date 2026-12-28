// Package workosflags reads WorkOS feature flags for go-svc and the public API.
package workosflags

import (
	"context"
	"strings"

	"github.com/workos/workos-go/v11"
)

// Checker reads flags from WorkOS. Without a client every flag is off.
type Checker struct {
	Client *workos.Client
}

// Enabled reports whether a flag is on for the organization or for the user. Both are WorkOS ids.
func (c Checker) Enabled(ctx context.Context, workosOrganizationID, workosUserID, slug string) (bool, error) {
	if c.Client == nil || strings.TrimSpace(slug) == "" {
		return false, nil
	}
	orgEnabled, err := slugEnabled(c.Client.FeatureFlags().ListOrganizationFeatureFlags(ctx, workosOrganizationID, &workos.FeatureFlagsListOrganizationFeatureFlagsParams{}), slug)
	if err != nil {
		return false, err
	}
	if orgEnabled {
		return true, nil
	}
	return slugEnabled(c.Client.FeatureFlags().ListUserFeatureFlags(ctx, workosUserID, &workos.FeatureFlagsListUserFeatureFlagsParams{}), slug)
}

func slugEnabled(iter *workos.Iterator[workos.Flag], slug string) (bool, error) {
	for iter.Next() {
		flag := iter.Current()
		if flag != nil && flag.Slug == slug && flag.Enabled {
			return true, nil
		}
	}
	return false, iter.Err()
}
