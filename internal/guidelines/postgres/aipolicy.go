package postgres

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
)

// AIPolicy tells whether AI is switched off for a scope, for guidelines.WithAIPolicy.
func AIPolicy(db aipolicy.DB) func(context.Context, guidelines.Scope) (bool, error) {
	return func(ctx context.Context, scope guidelines.Scope) (bool, error) {
		disabledBy, err := aipolicy.Read(ctx, db, scope.OrganizationID, scope.ProjectID)
		return disabledBy != aipolicy.On, err
	}
}
