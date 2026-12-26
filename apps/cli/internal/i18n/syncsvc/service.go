package syncsvc

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

const (
	PolicyConservativeCurationPull = "conservative_curation_pull"
)

type LocalReadRequest struct {
	Locales     []string
	KeyPrefixes []string
}

type PullOptions struct {
	DryRun                bool
	FailOnConflict        bool
	ApplyCuratedOverDraft bool
	Policy                string
}

type PushOptions struct {
	DryRun         bool
	FailOnConflict bool
	ForceConflicts bool
}

type LocalStore interface {
	ReadSnapshot(ctx context.Context, req LocalReadRequest) (storage.CatalogSnapshot, error)
	ApplyPull(ctx context.Context, plan ApplyPullPlan) (ApplyResult, error)
	BuildPushSnapshot(ctx context.Context, req LocalReadRequest) (storage.CatalogSnapshot, error)
	// RecordSynced remembers that the TMS has these entries as they are in the local file.
	RecordSynced(ctx context.Context, entries []storage.Entry) error
}

type Service struct {
	now func() time.Time
}

func New() *Service {
	return &Service{now: time.Now}
}

type PullInput struct {
	Adapter storage.StorageAdapter
	Local   LocalStore
	Request storage.PullRequest
	Read    LocalReadRequest
	Options PullOptions
}

type PushInput struct {
	Adapter storage.StorageAdapter
	Local   LocalStore
	Read    LocalReadRequest
	Options PushOptions
}

type Report struct {
	Action    string             `json:"action"`
	Creates   []storage.Entry    `json:"creates,omitempty"`
	Updates   []storage.Entry    `json:"updates,omitempty"`
	Unchanged []storage.EntryID  `json:"unchanged,omitempty"`
	Conflicts []storage.Conflict `json:"conflicts,omitempty"`
	Risky     []RiskChange       `json:"risky,omitempty"`
	Warnings  []storage.Warning  `json:"warnings,omitempty"`
	Applied   []storage.EntryID  `json:"applied,omitempty"`
	Skipped   []storage.EntryID  `json:"skipped,omitempty"`
}

type ApplyPullPlan struct {
	Creates []storage.Entry
	Updates []storage.Entry
}

type ApplyResult struct {
	Applied []storage.EntryID
}

func (s *Service) Pull(ctx context.Context, in PullInput) (Report, error) {
	localSnapshot, err := in.Local.ReadSnapshot(ctx, in.Read)
	if err != nil {
		return Report{}, fmt.Errorf("read local snapshot: %w", err)
	}

	if err := ctx.Err(); err != nil {
		return Report{}, err
	}
	remoteResult, err := in.Adapter.Pull(ctx, in.Request)
	if err != nil {
		return Report{}, fmt.Errorf("pull remote snapshot: %w", err)
	}

	normal := normalText(in.Adapter)
	keepLocalSpelling(normal, localSnapshot.Entries, remoteResult.Snapshot.Entries)
	report := buildPullReport(localSnapshot, remoteResult.Snapshot, in.Options, normal)
	report.Action = "pull"
	report.Warnings = append(report.Warnings, remoteResult.Warnings...)

	if in.Options.FailOnConflict && len(report.Conflicts) > 0 {
		return report, fmt.Errorf("pull conflicts detected: %d", len(report.Conflicts))
	}

	if in.Options.DryRun {
		return report, nil
	}

	if err := ctx.Err(); err != nil {
		return report, err
	}
	apply, err := in.Local.ApplyPull(ctx, ApplyPullPlan{
		Creates: withSyncedHash(report.Creates, normal),
		Updates: withSyncedHash(report.Updates, normal),
	})
	if err != nil {
		return report, fmt.Errorf("apply pull plan: %w", err)
	}
	report.Applied = apply.Applied
	s.recordSynced(ctx, in.Local, withSyncedHash(pushedEntries(localSnapshot, report.Unchanged, nil), normal), &report)

	return report, nil
}

func (s *Service) Push(ctx context.Context, in PushInput) (Report, error) {
	localSnapshot, err := in.Local.BuildPushSnapshot(ctx, in.Read)
	if err != nil {
		return Report{}, fmt.Errorf("build local push snapshot: %w", err)
	}

	if err := ctx.Err(); err != nil {
		return Report{}, err
	}
	remoteResult, err := in.Adapter.Pull(ctx, storage.PullRequest{
		Locales:     in.Read.Locales,
		KeyPrefixes: in.Read.KeyPrefixes,
	})
	if err != nil {
		return Report{}, fmt.Errorf("pull remote baseline: %w", err)
	}

	normal := normalText(in.Adapter)
	keepLocalSpelling(normal, localSnapshot.Entries, remoteResult.Snapshot.Entries)
	report, pushReq := buildPushReport(localSnapshot, remoteResult.Snapshot, in.Options, normal)
	report.Action = "push"
	report.Warnings = append(report.Warnings, remoteResult.Warnings...)
	if len(pushReq.Entries) > 0 && !in.Adapter.Capabilities().SupportsVersions {
		report.Warnings = append(report.Warnings, storage.Warning{
			Code:    "best_effort_remote_concurrency",
			Message: "remote adapter does not support atomic conditional writes; push uses a fresh baseline plus post-push verification",
		})
	}

	if in.Options.FailOnConflict && len(report.Conflicts) > 0 {
		return report, fmt.Errorf("push conflicts detected: %d", len(report.Conflicts))
	}
	if in.Options.DryRun {
		return report, nil
	}
	if len(pushReq.Entries) == 0 {
		s.recordSynced(ctx, in.Local, withSyncedHash(pushedEntries(localSnapshot, report.Unchanged, nil), normal), &report)
		return report, nil
	}

	if err := ctx.Err(); err != nil {
		return report, err
	}
	pushResult, err := in.Adapter.Push(ctx, pushReq)
	report.Applied = append(report.Applied, pushResult.Applied...)
	report.Skipped = append(report.Skipped, pushResult.Skipped...)
	report.Conflicts = append(report.Conflicts, pushResult.Conflicts...)
	report.Warnings = append(report.Warnings, pushResult.Warnings...)
	if err != nil {
		sortReport(&report)
		return report, fmt.Errorf("push remote changes: %w", err)
	}

	verifyConflicts, verifyWarnings := verifyAppliedEntries(ctx, in.Adapter, pushReq.Entries, report.Applied)
	report.Conflicts = append(report.Conflicts, verifyConflicts...)
	report.Warnings = append(report.Warnings, verifyWarnings...)
	sortReport(&report)
	if len(verifyConflicts) > 0 {
		return report, fmt.Errorf("post-push verification detected %d conflict(s)", len(verifyConflicts))
	}
	verified := report.Applied
	if len(verifyWarnings) > 0 {
		verified = nil
	}
	s.recordSynced(ctx, in.Local, withSyncedHash(pushedEntries(localSnapshot, report.Unchanged, verified), normal), &report)

	return report, nil
}

// recordSynced only warns when it fails: the sync itself is done, and the next one asks about a
// difference instead of settling it.
func (s *Service) recordSynced(ctx context.Context, local LocalStore, entries []storage.Entry, report *Report) {
	if len(entries) == 0 {
		return
	}
	if err := local.RecordSynced(ctx, entries); err != nil {
		report.Warnings = append(report.Warnings, storage.Warning{
			Code:    "sync_state_not_saved",
			Message: fmt.Sprintf("could not save what was synced: %v", err),
		})
	}
}

func buildPullReport(local, remote storage.CatalogSnapshot, opts PullOptions, normal func(string) string) Report {
	localIndex := indexEntries(local.Entries)
	remoteIndex := indexEntries(remote.Entries)
	report := Report{}

	for id, remoteEntry := range remoteIndex {
		localEntry, exists := localIndex[id]
		if !exists {
			report.Creates = append(report.Creates, markRemoteCurated(remoteEntry))
			continue
		}

		if localEntry.Value == remoteEntry.Value {
			report.Unchanged = append(report.Unchanged, id)
			continue
		}

		conflict, update := decidePullDiff(localEntry, remoteEntry, opts, normal)
		if conflict != nil {
			report.Conflicts = append(report.Conflicts, *conflict)
			continue
		}
		if diags := validateEntryInvariant(*update, localEntry); len(diags) > 0 {
			report.Conflicts = append(report.Conflicts, storage.Conflict{
				ID:          update.ID(),
				Reason:      conflictReasonInvariantViolation,
				LocalValue:  localEntry.Value,
				RemoteValue: update.Value,
				LocalState:  localEntry.Provenance.State,
				RemoteState: update.Provenance.State,
			})
			report.Risky = append(report.Risky, detectRiskyChanges(update.ID(), localEntry.Value, update.Value, diags)...)
			report.Warnings = append(report.Warnings, storage.Warning{
				Code: "invariant_violation",
				Message: formatInvariantWarning(
					"pull blocked by invariant validation",
					update.ID(),
					diags,
				),
			})
			continue
		}
		report.Risky = append(report.Risky, detectRiskyChanges(update.ID(), localEntry.Value, update.Value, nil)...)
		report.Updates = append(report.Updates, *update)
	}

	sortReport(&report)
	return report
}

func buildPushReport(local, remote storage.CatalogSnapshot, opts PushOptions, normal func(string) string) (Report, storage.PushRequest) {
	localIndex := indexEntries(local.Entries)
	remoteIndex := indexEntries(remote.Entries)
	report := Report{}
	pushReq := storage.PushRequest{}

	for id, localEntry := range localIndex {
		remoteEntry, exists := remoteIndex[id]
		if !exists {
			report.Creates = append(report.Creates, localEntry)
			pushReq.Entries = append(pushReq.Entries, localEntry)
			continue
		}

		if localEntry.Value == remoteEntry.Value {
			report.Unchanged = append(report.Unchanged, id)
			continue
		}

		if diags := validateEntryInvariant(localEntry, remoteEntry); len(diags) > 0 {
			report.Conflicts = append(report.Conflicts, storage.Conflict{
				ID:          id,
				Reason:      conflictReasonInvariantViolation,
				LocalValue:  localEntry.Value,
				RemoteValue: remoteEntry.Value,
				LocalState:  localEntry.Provenance.State,
				RemoteState: remoteEntry.Provenance.State,
			})
			report.Risky = append(report.Risky, detectRiskyChanges(id, remoteEntry.Value, localEntry.Value, diags)...)
			report.Warnings = append(report.Warnings, storage.Warning{
				Code:    "invariant_violation",
				Message: formatInvariantWarning("push blocked by invariant validation", id, diags),
			})
			continue
		}

		if changedSinceSync(localEntry.SyncedHash, normal(remoteEntry.Value)) && !opts.ForceConflicts {
			report.Conflicts = append(report.Conflicts, storage.Conflict{
				ID:          id,
				Reason:      conflictReasonRemoteChanged,
				LocalValue:  localEntry.Value,
				RemoteValue: remoteEntry.Value,
				LocalState:  localEntry.Provenance.State,
				RemoteState: remoteEntry.Provenance.State,
			})
			continue
		}

		if isUnknownProvenance(localEntry.Provenance) {
			if !opts.ForceConflicts {
				report.Conflicts = append(report.Conflicts, storage.Conflict{
					ID:          id,
					Reason:      conflictReasonUnknownProvenance,
					LocalValue:  localEntry.Value,
					RemoteValue: remoteEntry.Value,
					LocalState:  localEntry.Provenance.State,
					RemoteState: remoteEntry.Provenance.State,
				})
				continue
			}
		}

		if strings.EqualFold(localEntry.Provenance.State, storage.StateDraft) &&
			strings.EqualFold(remoteEntry.Provenance.State, storage.StateCurated) {
			if !opts.ForceConflicts {
				report.Conflicts = append(report.Conflicts, storage.Conflict{
					ID:          id,
					Reason:      "draft_vs_curated_remote",
					LocalValue:  localEntry.Value,
					RemoteValue: remoteEntry.Value,
					LocalState:  localEntry.Provenance.State,
					RemoteState: remoteEntry.Provenance.State,
				})
				continue
			}
		}

		report.Risky = append(report.Risky, detectRiskyChanges(id, remoteEntry.Value, localEntry.Value, nil)...)
		report.Updates = append(report.Updates, localEntry)
		pushReq.Entries = append(pushReq.Entries, localEntry)
	}

	sortReport(&report)
	return report, pushReq
}

func decidePullDiff(localEntry, remoteEntry storage.Entry, opts PullOptions, normal func(string) string) (*storage.Conflict, *storage.Entry) {
	// Nobody touched the local text since the last sync, so there is nothing to lose.
	if onlyRemoteChanged(localEntry, remoteEntry, normal) {
		update := markRemoteCurated(remoteEntry)
		return nil, &update
	}

	localState := strings.ToLower(strings.TrimSpace(localEntry.Provenance.State))
	localOrigin := strings.ToLower(strings.TrimSpace(localEntry.Provenance.Origin))

	shouldApplyCuratedOverDraft := opts.ApplyCuratedOverDraft
	if strings.EqualFold(opts.Policy, PolicyConservativeCurationPull) {
		shouldApplyCuratedOverDraft = true
	}

	if localState == storage.StateCurated {
		return &storage.Conflict{
			ID:          localEntry.ID(),
			Reason:      "curated_value_mismatch",
			LocalValue:  localEntry.Value,
			RemoteValue: remoteEntry.Value,
			LocalState:  localEntry.Provenance.State,
			RemoteState: storage.StateCurated,
		}, nil
	}

	// Flat JSON without a sidecar is OriginUnknown. Conflict instead of silently
	// overwriting handwritten local values on first TMS pull.
	if isUnknownProvenance(localEntry.Provenance) {
		return &storage.Conflict{
			ID:          localEntry.ID(),
			Reason:      conflictReasonUnknownProvenance,
			LocalValue:  localEntry.Value,
			RemoteValue: remoteEntry.Value,
			LocalState:  localEntry.Provenance.State,
			RemoteState: storage.StateCurated,
		}, nil
	}

	if localOrigin == storage.OriginLLM && localState == storage.StateDraft && shouldApplyCuratedOverDraft {
		update := markRemoteCurated(remoteEntry)
		return nil, &update
	}
	if localOrigin == storage.OriginLLM && localState == storage.StateDraft && !shouldApplyCuratedOverDraft {
		return &storage.Conflict{
			ID:          localEntry.ID(),
			Reason:      "curated_over_draft_disabled",
			LocalValue:  localEntry.Value,
			RemoteValue: remoteEntry.Value,
			LocalState:  localEntry.Provenance.State,
			RemoteState: storage.StateCurated,
		}, nil
	}

	update := markRemoteCurated(remoteEntry)
	return nil, &update
}

func isUnknownProvenance(p storage.EntryProvenance) bool {
	origin := strings.ToLower(strings.TrimSpace(p.Origin))
	return origin == "" || origin == storage.OriginUnknown
}

func markRemoteCurated(entry storage.Entry) storage.Entry {
	now := time.Now().UTC()
	entry.Provenance.Origin = storage.OriginHuman
	entry.Provenance.State = storage.StateCurated
	if entry.Provenance.UpdatedAt.IsZero() {
		entry.Provenance.UpdatedAt = now
	}
	return entry
}

func indexEntries(entries []storage.Entry) map[storage.EntryID]storage.Entry {
	out := make(map[storage.EntryID]storage.Entry, len(entries))
	for _, entry := range entries {
		out[entry.ID()] = entry
	}
	return out
}

func sortReport(report *Report) {
	slices.SortFunc(report.Unchanged, compareEntryID)
	slices.SortFunc(report.Applied, compareEntryID)
	slices.SortFunc(report.Skipped, compareEntryID)
	slices.SortFunc(report.Creates, func(a, b storage.Entry) int { return compareEntryID(a.ID(), b.ID()) })
	slices.SortFunc(report.Updates, func(a, b storage.Entry) int { return compareEntryID(a.ID(), b.ID()) })
	slices.SortFunc(report.Conflicts, func(a, b storage.Conflict) int { return compareEntryID(a.ID, b.ID) })
	slices.SortFunc(report.Risky, compareRiskChange)
}

func compareEntryID(a, b storage.EntryID) int {
	if c := strings.Compare(a.Locale, b.Locale); c != 0 {
		return c
	}
	if c := strings.Compare(a.Key, b.Key); c != 0 {
		return c
	}
	return strings.Compare(a.Context, b.Context)
}

func verifyAppliedEntries(ctx context.Context, adapter storage.StorageAdapter, pushedEntries []storage.Entry, applied []storage.EntryID) ([]storage.Conflict, []storage.Warning) {
	if len(applied) == 0 {
		return nil, nil
	}

	verifyResult, err := adapter.Pull(ctx, storage.PullRequest{
		EntryIDs: append([]storage.EntryID(nil), applied...),
		Locales:  localesFromEntryIDs(applied),
	})
	if err != nil {
		return nil, []storage.Warning{{
			Code:    "post_push_verify_failed",
			Message: fmt.Sprintf("post-push verification failed: %v", err),
		}}
	}

	keepLocalSpelling(normalText(adapter), pushedEntries, verifyResult.Snapshot.Entries)
	pushedByID := make(map[storage.EntryID]storage.Entry, len(pushedEntries))
	for _, entry := range pushedEntries {
		pushedByID[entry.ID()] = entry
	}
	verifiedByID := indexEntries(verifyResult.Snapshot.Entries)

	conflicts := make([]storage.Conflict, 0)
	for _, id := range applied {
		pushedEntry, ok := pushedByID[id]
		if !ok {
			continue
		}
		remoteEntry, exists := verifiedByID[id]
		if !exists {
			conflicts = append(conflicts, storage.Conflict{
				ID:         id,
				Reason:     "post_push_remote_missing",
				LocalValue: pushedEntry.Value,
			})
			continue
		}
		if remoteEntry.Value != pushedEntry.Value {
			conflicts = append(conflicts, storage.Conflict{
				ID:          id,
				Reason:      "post_push_remote_mismatch",
				LocalValue:  pushedEntry.Value,
				RemoteValue: remoteEntry.Value,
				LocalState:  pushedEntry.Provenance.State,
				RemoteState: remoteEntry.Provenance.State,
			})
		}
	}

	return conflicts, nil
}

func localesFromEntryIDs(ids []storage.EntryID) []string {
	seen := make(map[string]struct{}, len(ids))
	locales := make([]string, 0, len(ids))
	for _, id := range ids {
		locale := strings.TrimSpace(id.Locale)
		if locale == "" {
			continue
		}
		if _, ok := seen[locale]; ok {
			continue
		}
		seen[locale] = struct{}{}
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	return locales
}
