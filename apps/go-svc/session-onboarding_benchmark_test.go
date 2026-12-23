package main

import (
	"context"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkSyncSessionUserUnchanged times saving a signed-in user who has not changed, alone and
// while another request has the user's row locked for up to 50 ms. It needs DATABASE_URL and
// VALKEY_URL, with the migrations applied. To compare with an older version, check out only
// session-onboarding.go from it and run this again.
func BenchmarkSyncSessionUserUnchanged(b *testing.B) {
	const lockHeld = 50 * time.Millisecond
	scope := testenv.Seed(b, testenv.Options{Role: "admin"})
	ctx := b.Context()
	first := "Ada"
	workos := &fakeOnboardingWorkos{user: workosSessionUser{Email: scope.WorkOSUserID + "@example.com", FirstName: &first}}
	api := &sessionOnboardingAPI{pool: scope.Pool, workos: workos}
	userID, _, err := api.syncSessionUser(ctx, scope.Pool, scope.WorkOSUserID)
	require.NoError(b, err)

	b.Run("NoOtherRequest", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, _, err := api.syncSessionUser(ctx, scope.Pool, scope.WorkOSUserID); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("UserLockedFor50ms", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			b.StopTimer()
			tx, err := scope.Pool.Begin(ctx)
			require.NoError(b, err)
			_, err = tx.Exec(ctx, `select 1 from users where id=$1 for no key update`, userID)
			require.NoError(b, err)
			saved, released := make(chan struct{}), make(chan struct{})
			go func() {
				defer close(released)
				select {
				case <-saved:
				case <-time.After(lockHeld):
				}
				_ = tx.Rollback(context.Background())
			}()
			b.StartTimer()

			_, _, err = api.syncSessionUser(ctx, scope.Pool, scope.WorkOSUserID)

			b.StopTimer()
			close(saved)
			<-released
			require.NoError(b, err)
			b.StartTimer()
		}
	})
}
