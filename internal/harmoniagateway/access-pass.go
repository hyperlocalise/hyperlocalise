package harmoniagateway

import "context"

// accessPass holds what the access checks of one recheck pass found. A connection checks its
// subscriptions one after the other, so it needs no lock. It ends with the pass: the next one, and
// every new subscription, finds out again.
type accessPass struct{ found map[any]any }

type accessPassKey struct{}

// WithAccessPass starts a recheck pass.
func WithAccessPass(ctx context.Context) context.Context {
	return withPass(ctx, newAccessPass())
}

func newAccessPass() *accessPass { return &accessPass{found: map[any]any{}} }

func withPass(ctx context.Context, pass *accessPass) context.Context {
	return context.WithValue(ctx, accessPassKey{}, pass)
}

// SharedInPass returns what find found for key earlier in the recheck pass that ctx belongs to, and
// calls find when it is the first to ask, or outside a pass. A tab follows many scopes of one
// workspace, and an Authorizer would read the same person and project for each. An error is not
// kept. A pass is for one identity, but key must name everything else that find depends on, and have a
// type of its own.
func SharedInPass[K comparable, V any](ctx context.Context, key K, find func() (V, error)) (V, error) {
	pass, _ := ctx.Value(accessPassKey{}).(*accessPass)
	if pass == nil {
		return find()
	}
	if found, ok := pass.found[key].(V); ok {
		return found, nil
	}
	found, err := find()
	if err == nil {
		pass.found[key] = found
	}
	return found, err
}
