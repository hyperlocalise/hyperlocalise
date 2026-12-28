package syncsvc

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

type fakeLocalStore struct {
	readSnapshot storage.CatalogSnapshot
	applied      ApplyPullPlan
	synced       []storage.Entry
	syncedErr    error
}

func (f *fakeLocalStore) RecordSynced(_ context.Context, entries []storage.Entry) error {
	f.synced = append(f.synced, entries...)
	return f.syncedErr
}

func (f *fakeLocalStore) ReadSnapshot(_ context.Context, _ LocalReadRequest) (storage.CatalogSnapshot, error) {
	return f.readSnapshot, nil
}

func (f *fakeLocalStore) BuildPushSnapshot(_ context.Context, _ LocalReadRequest) (storage.CatalogSnapshot, error) {
	return f.readSnapshot, nil
}

func (f *fakeLocalStore) ApplyPull(_ context.Context, plan ApplyPullPlan) (ApplyResult, error) {
	f.applied = plan
	applied := make([]storage.EntryID, 0, len(plan.Creates)+len(plan.Updates))
	for _, e := range plan.Creates {
		applied = append(applied, e.ID())
	}
	for _, e := range plan.Updates {
		applied = append(applied, e.ID())
	}
	return ApplyResult{Applied: applied}, nil
}

type fakeAdapter struct {
	pullResult  storage.PullResult
	pullResults []storage.PullResult
	pullReqs    []storage.PullRequest
	pushReq     storage.PushRequest
	pushResult  storage.PushResult
	pushErr     error
}

func (f *fakeAdapter) Name() string                       { return "fake" }
func (f *fakeAdapter) Capabilities() storage.Capabilities { return storage.Capabilities{} }
func (f *fakeAdapter) Pull(_ context.Context, req storage.PullRequest) (storage.PullResult, error) {
	f.pullReqs = append(f.pullReqs, req)
	if len(f.pullResults) > 0 {
		result := f.pullResults[0]
		f.pullResults = f.pullResults[1:]
		return result, nil
	}
	return f.pullResult, nil
}

func (f *fakeAdapter) Push(_ context.Context, req storage.PushRequest) (storage.PushResult, error) {
	f.pushReq = req
	return f.pushResult, f.pushErr
}

func TestPullUpdatesDraftFromCuratedRemote(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour brouillon",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour",
				}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{
			DryRun:                false,
			ApplyCuratedOverDraft: true,
		},
	})
	if err != nil {
		t.Fatalf("pull sync: %v", err)
	}
	if got := len(report.Updates); got != 1 {
		t.Fatalf("expected 1 update, got %d", got)
	}
	if got := len(local.applied.Updates); got != 1 {
		t.Fatalf("expected local apply 1 update, got %d", got)
	}
	if got := local.applied.Updates[0].Provenance.State; got != storage.StateCurated {
		t.Fatalf("expected curated state, got %q", got)
	}
}

func TestPullConflictForCuratedLocalMismatch(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginHuman,
					State:  storage.StateCurated,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour remote"}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{
			DryRun:                true,
			ApplyCuratedOverDraft: true,
		},
	})
	if err != nil {
		t.Fatalf("pull sync dry-run: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
}

func TestPushSkipsDraftAgainstCuratedRemote(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local draft",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour curated",
					Provenance: storage.EntryProvenance{
						Origin: storage.OriginHuman,
						State:  storage.StateCurated,
					},
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if got := len(adapter.pushReq.Entries); got != 0 {
		t.Fatalf("expected no pushed entries, got %d", got)
	}
}

func TestPushUpdatesRemoteWhenMismatchIsSafe(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local curated",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginHuman,
					State:  storage.StateCurated,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour remote draft",
					Provenance: storage.EntryProvenance{
						Origin: storage.OriginLLM,
						State:  storage.StateDraft,
					},
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Updates); got != 1 {
		t.Fatalf("expected 1 update, got %d", got)
	}
	if got := len(report.Conflicts); got != 0 {
		t.Fatalf("expected 0 conflicts, got %d", got)
	}
}

func TestPushForceConflictsAllowsDraftOverwrite(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local draft",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour curated",
					Provenance: storage.EntryProvenance{
						Origin: storage.OriginHuman,
						State:  storage.StateCurated,
					},
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{
			DryRun:         true,
			ForceConflicts: true,
		},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Updates); got != 1 {
		t.Fatalf("expected 1 update, got %d", got)
	}
	if got := len(report.Conflicts); got != 0 {
		t.Fatalf("expected 0 conflicts, got %d", got)
	}
}

func TestPushKeepsPartialAppliedOnAdapterError(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local curated",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginHuman,
					State:  storage.StateCurated,
				},
			}},
		},
	}
	partialID := storage.EntryID{Key: "hello", Locale: "fr"}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{Snapshot: storage.CatalogSnapshot{}},
		pushResult: storage.PushResult{Applied: []storage.EntryID{partialID}},
		pushErr:    errors.New("remote failure"),
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: false},
	})
	if err == nil {
		t.Fatalf("expected error")
	}
	if got := len(report.Applied); got != 1 {
		t.Fatalf("expected 1 partial applied entry, got %d", got)
	}
	if report.Applied[0] != partialID {
		t.Fatalf("unexpected partial applied id: got %+v, want %+v", report.Applied[0], partialID)
	}
}

func TestPushConflictsUnknownProvenanceMismatch(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginUnknown,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour remote",
					Provenance: storage.EntryProvenance{
						Origin: storage.OriginHuman,
						State:  storage.StateCurated,
					},
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if report.Conflicts[0].Reason != conflictReasonUnknownProvenance {
		t.Fatalf("unexpected conflict reason: %q", report.Conflicts[0].Reason)
	}
	if got := len(report.Updates); got != 0 {
		t.Fatalf("expected 0 updates, got %d", got)
	}

	forced, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true, ForceConflicts: true},
	})
	if err != nil {
		t.Fatalf("push sync force dry-run: %v", err)
	}
	if got := len(forced.Conflicts); got != 0 {
		t.Fatalf("expected 0 conflicts with force, got %d", got)
	}
	if got := len(forced.Updates); got != 1 {
		t.Fatalf("expected 1 update with force, got %d", got)
	}
}

func TestPullConflictsUnknownProvenanceMismatch(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "handwritten-local",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginUnknown,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "remote-curated"}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{DryRun: false, ApplyCuratedOverDraft: false},
	})
	if err != nil {
		t.Fatalf("pull sync: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if report.Conflicts[0].Reason != conflictReasonUnknownProvenance {
		t.Fatalf("unexpected conflict reason: %q", report.Conflicts[0].Reason)
	}
	if got := len(report.Updates); got != 0 {
		t.Fatalf("expected 0 updates, got %d", got)
	}
	if got := len(local.applied.Updates); got != 0 {
		t.Fatalf("expected no local apply, got %d", got)
	}
}

func TestPushUsesKeyPrefixScopeForBaseline(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{Key: "checkout.submit", Locale: "fr", Value: "Valider"}},
		},
	}
	adapter := &fakeAdapter{pullResult: storage.PullResult{Snapshot: storage.CatalogSnapshot{}}}

	_, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Read:    LocalReadRequest{Locales: []string{"fr"}, KeyPrefixes: []string{"checkout."}},
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(adapter.pullReqs); got != 1 {
		t.Fatalf("expected 1 baseline pull, got %d", got)
	}
	if got := adapter.pullReqs[0].KeyPrefixes; len(got) != 1 || got[0] != "checkout." {
		t.Fatalf("unexpected baseline key prefixes: %+v", got)
	}
}

func TestPushPostVerifyDetectsMismatch(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour local"}},
		},
	}
	adapter := &fakeAdapter{
		pullResults: []storage.PullResult{
			{
				Snapshot: storage.CatalogSnapshot{
					Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour remote"}},
				},
			},
			{
				Snapshot: storage.CatalogSnapshot{
					Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour after push but wrong"}},
				},
			},
		},
		pushResult: storage.PushResult{Applied: []storage.EntryID{{Key: "hello", Locale: "fr"}}},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: false, ForceConflicts: true},
	})
	if err == nil {
		t.Fatalf("expected post-push verification error")
	}
	if got := len(report.Conflicts); got == 0 {
		t.Fatalf("expected post-push verification conflict")
	}
	if got := len(adapter.pullReqs); got != 2 {
		t.Fatalf("expected baseline and verification pulls, got %d", got)
	}
	verifyReq := adapter.pullReqs[1]
	if got := len(verifyReq.EntryIDs); got != 1 || verifyReq.EntryIDs[0] != (storage.EntryID{Key: "hello", Locale: "fr"}) {
		t.Fatalf("unexpected verification entry ids: %+v", verifyReq.EntryIDs)
	}
	if got := len(verifyReq.Locales); got != 1 || verifyReq.Locales[0] != "fr" {
		t.Fatalf("expected verification pull locales [fr], got %+v", verifyReq.Locales)
	}
	if report.Conflicts[len(report.Conflicts)-1].Reason != "post_push_remote_mismatch" {
		t.Fatalf("unexpected conflict reason: %+v", report.Conflicts)
	}
}

func TestPushPostVerifyUsesAppliedLocalesWhenAdapterIgnoresEntryIDs(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour"}},
		},
	}
	adapter := &localeOnlyAdapter{
		baseline: storage.PullResult{Snapshot: storage.CatalogSnapshot{}},
		byLocale: map[string]storage.CatalogSnapshot{
			"fr": {Entries: []storage.Entry{{Key: "hello", Locale: "fr", Value: "bonjour"}}},
		},
		pushResult: storage.PushResult{Applied: []storage.EntryID{{Key: "hello", Locale: "fr"}}},
	}

	if _, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
	}); err != nil {
		t.Fatalf("push: %v", err)
	}
	if got := len(adapter.pullReqs); got != 2 {
		t.Fatalf("expected baseline and verification pulls, got %d", got)
	}
	if got := adapter.pullReqs[1].Locales; len(got) != 1 || got[0] != "fr" {
		t.Fatalf("expected verification locales [fr], got %+v", adapter.pullReqs[1].Locales)
	}
}

type localeOnlyAdapter struct {
	baseline   storage.PullResult
	byLocale   map[string]storage.CatalogSnapshot
	pullReqs   []storage.PullRequest
	pushResult storage.PushResult
	pulled     int
}

func (a *localeOnlyAdapter) Name() string                       { return "locale-only" }
func (a *localeOnlyAdapter) Capabilities() storage.Capabilities { return storage.Capabilities{} }
func (a *localeOnlyAdapter) Pull(_ context.Context, req storage.PullRequest) (storage.PullResult, error) {
	a.pullReqs = append(a.pullReqs, req)
	a.pulled++
	if a.pulled == 1 {
		return a.baseline, nil
	}
	if len(req.Locales) == 0 {
		return storage.PullResult{}, nil
	}
	var entries []storage.Entry
	for _, locale := range req.Locales {
		snap, ok := a.byLocale[locale]
		if !ok {
			continue
		}
		entries = append(entries, snap.Entries...)
	}
	return storage.PullResult{Snapshot: storage.CatalogSnapshot{Entries: entries}}, nil
}

func (a *localeOnlyAdapter) Push(_ context.Context, _ storage.PushRequest) (storage.PushResult, error) {
	return a.pushResult, nil
}

func TestPullDoesNotApplyCuratedOverDraftWhenDisabled(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "hello",
				Locale: "fr",
				Value:  "bonjour local draft",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "hello",
					Locale: "fr",
					Value:  "bonjour curated",
				}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{
			DryRun:                true,
			ApplyCuratedOverDraft: false,
		},
	})
	if err != nil {
		t.Fatalf("pull sync dry-run: %v", err)
	}
	if got := len(report.Updates); got != 0 {
		t.Fatalf("expected 0 updates, got %d", got)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
}

func TestPullBlocksPlaceholderRegression(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "greeting",
				Locale: "fr",
				Value:  "Bonjour {{name}}",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "greeting",
					Locale: "fr",
					Value:  "Bonjour",
				}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{
			DryRun:                true,
			ApplyCuratedOverDraft: true,
		},
	})
	if err != nil {
		t.Fatalf("pull sync dry-run: %v", err)
	}
	if got := len(report.Updates); got != 0 {
		t.Fatalf("expected no updates, got %d", got)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if report.Conflicts[0].Reason != conflictReasonInvariantViolation {
		t.Fatalf("unexpected conflict reason: %q", report.Conflicts[0].Reason)
	}
	if len(report.Warnings) == 0 || !strings.Contains(report.Warnings[0].Message, "placeholder parity mismatch") {
		t.Fatalf("expected placeholder parity warning, got %+v", report.Warnings)
	}
}

func TestPullBlocksICUParityRegression(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "cart.items",
				Locale: "fr",
				Value:  "{count, plural, one {# article} other {# articles}}",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginLLM,
					State:  storage.StateDraft,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "cart.items",
					Locale: "fr",
					Value:  "{count, plural, one {# article}}",
				}},
			},
		},
	}

	report, err := svc.Pull(context.Background(), PullInput{
		Adapter: adapter,
		Local:   local,
		Options: PullOptions{
			DryRun:                true,
			ApplyCuratedOverDraft: true,
		},
	})
	if err != nil {
		t.Fatalf("pull sync dry-run: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if len(report.Warnings) == 0 || !strings.Contains(report.Warnings[0].Message, "ICU parity mismatch") {
		t.Fatalf("expected ICU parity warning, got %+v", report.Warnings)
	}
}

func TestPushBlocksUnbalancedICURegression(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "cart.items",
				Locale: "fr",
				Value:  "{count, plural, one {# article} other {# articles}",
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "cart.items",
					Locale: "fr",
					Value:  "{count, plural, one {# article} other {# articles}}",
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Conflicts); got != 1 {
		t.Fatalf("expected 1 conflict, got %d", got)
	}
	if got := len(adapter.pushReq.Entries); got != 0 {
		t.Fatalf("expected no pushed entries, got %d", got)
	}
	if len(report.Warnings) == 0 || !strings.Contains(report.Warnings[0].Message, "invalid ICU/braces structure") {
		t.Fatalf("expected invalid ICU structure warning, got %+v", report.Warnings)
	}
	if got := len(report.Risky); got == 0 {
		t.Fatalf("expected risky placeholder edit entry")
	}
	if report.Risky[0].Code != RiskCodePlaceholderEdit {
		t.Fatalf("unexpected risk code: %q", report.Risky[0].Code)
	}
}

func TestPushFlagsLengthSpikeAsRisk(t *testing.T) {
	svc := New()
	local := &fakeLocalStore{
		readSnapshot: storage.CatalogSnapshot{
			Entries: []storage.Entry{{
				Key:    "homepage.subtitle",
				Locale: "fr",
				Value:  "Une phrase locale tres longue qui depasse clairement la baseline",
				Provenance: storage.EntryProvenance{
					Origin: storage.OriginHuman,
					State:  storage.StateCurated,
				},
			}},
		},
	}
	adapter := &fakeAdapter{
		pullResult: storage.PullResult{
			Snapshot: storage.CatalogSnapshot{
				Entries: []storage.Entry{{
					Key:    "homepage.subtitle",
					Locale: "fr",
					Value:  "Short text",
					Provenance: storage.EntryProvenance{
						Origin: storage.OriginHuman,
						State:  storage.StateCurated,
					},
				}},
			},
		},
	}

	report, err := svc.Push(context.Background(), PushInput{
		Adapter: adapter,
		Local:   local,
		Options: PushOptions{DryRun: true},
	})
	if err != nil {
		t.Fatalf("push sync dry-run: %v", err)
	}
	if got := len(report.Updates); got != 1 {
		t.Fatalf("expected 1 update, got %d", got)
	}
	if got := len(report.Risky); got == 0 {
		t.Fatalf("expected at least one risky change")
	}
	found := false
	for _, risk := range report.Risky {
		if risk.Code == RiskCodeLengthSpike {
			found = true
			if risk.Ratio < defaultLengthSpikeRatio {
				t.Fatalf("expected length spike ratio >= threshold, got %f", risk.Ratio)
			}
		}
	}
	if !found {
		t.Fatalf("expected length spike risk code in %+v", report.Risky)
	}
}

func TestBuildPushSnapshotSortedReportUsesCompareEntryID(t *testing.T) {
	report, _ := buildPushReport(
		storage.CatalogSnapshot{
			Entries: []storage.Entry{
				{Key: "b", Locale: "fr", Value: "2"},
				{Key: "a", Locale: "de", Value: "1"},
				{Key: "a", Locale: "fr", Value: "1"},
			},
		},
		storage.CatalogSnapshot{},
		PushOptions{},
		normalText(&fakeAdapter{}),
	)

	got := make([]storage.EntryID, 0, len(report.Creates))
	for _, e := range report.Creates {
		got = append(got, e.ID())
	}
	want := []storage.EntryID{
		{Key: "a", Locale: "de"},
		{Key: "a", Locale: "fr"},
		{Key: "b", Locale: "fr"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected sorted create order: got %+v want %+v", got, want)
	}
}

func TestCompareEntryIDOrdersLocaleThenKeyThenContext(t *testing.T) {
	tests := []struct {
		name string
		a    storage.EntryID
		b    storage.EntryID
		want int // sign only
	}{
		{
			name: "locale first",
			a:    storage.EntryID{Locale: "de", Key: "x"},
			b:    storage.EntryID{Locale: "fr", Key: "a"},
			want: -1,
		},
		{
			name: "key second",
			a:    storage.EntryID{Locale: "fr", Key: "a"},
			b:    storage.EntryID{Locale: "fr", Key: "b"},
			want: -1,
		},
		{
			name: "context third",
			a:    storage.EntryID{Locale: "fr", Key: "a", Context: "1"},
			b:    storage.EntryID{Locale: "fr", Key: "a", Context: "2"},
			want: -1,
		},
		{
			name: "equal",
			a:    storage.EntryID{Locale: "fr", Key: "a", Context: "x"},
			b:    storage.EntryID{Locale: "fr", Key: "a", Context: "x"},
			want: 0,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := compareEntryID(tt.a, tt.b)
			switch {
			case tt.want == 0 && got != 0:
				t.Fatalf("expected equal ordering, got %d", got)
			case tt.want < 0 && got >= 0:
				t.Fatalf("expected negative ordering, got %d", got)
			case tt.want > 0 && got <= 0:
				t.Fatalf("expected positive ordering, got %d", got)
			}
		})
	}
}

func frenchTitle(value, syncedValue string) storage.Entry {
	entry := storage.Entry{Key: "title", Locale: "fr", Value: value}
	if syncedValue != "" {
		entry.SyncedHash = SyncedHash(syncedValue)
	}
	return entry
}

func snapshotOf(entries ...storage.Entry) storage.CatalogSnapshot {
	return storage.CatalogSnapshot{Entries: entries}
}

func TestPullTakesRemoteTextOnlyWhenLocalTextIsAsSynced(t *testing.T) {
	curated := storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated}
	draft := storage.EntryProvenance{Origin: storage.OriginLLM, State: storage.StateDraft}
	tests := []struct {
		name       string
		local      storage.Entry
		provenance storage.EntryProvenance
		conflict   string
	}{
		{name: "pushed text", local: frenchTitle("Panier", "Panier")},
		{name: "pulled text", local: frenchTitle("Panier", "Panier"), provenance: curated},
		{name: "pushed draft", local: frenchTitle("Panier", "Panier"), provenance: draft},
		{name: "local text changed too", local: frenchTitle("Caddie", "Panier"), conflict: conflictReasonUnknownProvenance},
		{name: "pulled text changed too", local: frenchTitle("Caddie", "Panier"), provenance: curated, conflict: "curated_value_mismatch"},
		{name: "never synced", local: frenchTitle("Panier", ""), conflict: conflictReasonUnknownProvenance},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.local.Provenance = tt.provenance
			local := &fakeLocalStore{readSnapshot: snapshotOf(tt.local)}
			adapter := &fakeAdapter{pullResult: storage.PullResult{Snapshot: snapshotOf(frenchTitle("Votre panier", ""))}}
			report, err := New().Pull(context.Background(), PullInput{Adapter: adapter, Local: local})
			if err != nil {
				t.Fatalf("pull: %v", err)
			}
			if tt.conflict == "" {
				if len(report.Conflicts) != 0 || len(local.applied.Updates) != 1 || local.applied.Updates[0].Value != "Votre panier" {
					t.Fatalf("expected the remote text, got %+v", report)
				}
				return
			}
			if len(report.Conflicts) != 1 || report.Conflicts[0].Reason != tt.conflict || len(local.applied.Updates) != 0 {
				t.Fatalf("expected conflict %q, got %+v", tt.conflict, report)
			}
		})
	}
}

func TestPushKeepsRemoteTextChangedSinceSync(t *testing.T) {
	entry := frenchTitle("Panier", "Panier")
	entry.Provenance = storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated}
	for _, force := range []bool{false, true} {
		local := &fakeLocalStore{readSnapshot: snapshotOf(entry)}
		adapter := &fakeAdapter{pullResult: storage.PullResult{Snapshot: snapshotOf(frenchTitle("Votre panier", ""))}}
		report, err := New().Push(context.Background(), PushInput{Adapter: adapter, Local: local, Options: PushOptions{ForceConflicts: force}})
		if err != nil {
			t.Fatalf("push: %v", err)
		}
		if force {
			if len(adapter.pushReq.Entries) != 1 {
				t.Fatalf("expected --force-conflicts to push, got %+v", report)
			}
			continue
		}
		if len(adapter.pushReq.Entries) != 0 || len(report.Conflicts) != 1 || report.Conflicts[0].Reason != conflictReasonRemoteChanged {
			t.Fatalf("expected conflict, got %+v", report)
		}
	}
}

func TestPushRecordsWhatBothSidesHave(t *testing.T) {
	same := storage.Entry{Key: "help", Locale: "fr", Value: "Aide"}
	created := storage.Entry{Key: "pay", Locale: "fr", Value: "Payer"}
	skipped := storage.Entry{Key: "title", Locale: "fr", Value: "Panier"}
	newAdapter := func() *fakeAdapter {
		return &fakeAdapter{
			pullResults: []storage.PullResult{{Snapshot: snapshotOf(same)}, {Snapshot: snapshotOf(same, created)}},
			pushResult:  storage.PushResult{Applied: []storage.EntryID{created.ID()}, Skipped: []storage.EntryID{skipped.ID()}},
		}
	}

	local := &fakeLocalStore{readSnapshot: snapshotOf(same, created, skipped)}
	if _, err := New().Push(context.Background(), PushInput{Adapter: newAdapter(), Local: local, Options: PushOptions{DryRun: true}}); err != nil {
		t.Fatalf("dry run: %v", err)
	}
	if len(local.synced) != 0 {
		t.Fatalf("a dry run must record nothing, got %+v", local.synced)
	}

	local.syncedErr = errors.New("disk full")
	report, err := New().Push(context.Background(), PushInput{Adapter: newAdapter(), Local: local})
	if err != nil {
		t.Fatalf("push: %v", err)
	}
	same.SyncedHash, created.SyncedHash = SyncedHash(same.Value), SyncedHash(created.Value)
	if !reflect.DeepEqual(local.synced, []storage.Entry{same, created}) {
		t.Fatalf("recorded %+v", local.synced)
	}
	if !slices.ContainsFunc(report.Warnings, func(w storage.Warning) bool { return w.Code == "sync_state_not_saved" }) {
		t.Fatalf("expected a warning, got %+v", report.Warnings)
	}
}
