package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Problems that keep an experiment from starting, or that the team should know about first.
const (
	issueNoControl          = "no_control"
	issueSplitTotal         = "split_total"
	issueEndedSchedule      = "ended_schedule"
	issueNoEnabledFlag      = "no_enabled_flag"
	issueVariantWithoutFlag = "variant_without_flag"
	issuePackWithoutFlag    = "pack_without_flag"
	issuePackRevoked        = "pack_revoked"
	issuePackUnpublished    = "pack_unpublished"
	issuePackFormatMismatch = "pack_format_mismatch"
	issuePackLocaleLimited  = "pack_locale_limited"
	issueFlagConflict       = "flag_conflict"
)

type hyperlabIssue struct {
	Code     string `json:"code"`
	Blocking bool   `json:"blocking"`
	// Set when the issue is about one variant.
	VariantID        string `json:"variantId,omitempty"`
	VariantKey       string `json:"variantKey,omitempty"`
	DistributionName string `json:"distributionName,omitempty"`
	// Locales other variants translate and this one does not.
	Locales []string `json:"locales,omitempty"`
	// The other experiment, for flag_conflict.
	FlagKey        string `json:"flagKey,omitempty"`
	ExperimentID   string `json:"experimentId,omitempty"`
	ExperimentName string `json:"experimentName,omitempty"`
}

func (i hyperlabIssue) key() string { return i.Code + "\x00" + i.VariantID }

type hyperlabQueryer interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

type readinessVariant struct {
	id, key                   string
	isControl                 bool
	rollout                   int
	assignments, enabledFlags int
	distributionName, format  *string
	revoked, released         bool
	locales                   []string
}

func loadReadinessVariants(ctx context.Context, db hyperlabQueryer, experimentID string) ([]readinessVariant, error) {
	rows, err := db.Query(ctx, `
		select v.id::text, v.key, v.is_control, v.rollout_percentage,
			(select count(*) from experiment_flag_assignments a where a.variant_id = v.id),
			(select count(*) from experiment_flag_assignments a where a.variant_id = v.id and a.enabled),
			d.name, coalesce(live.format, d.format::text), d.revoked_at is not null, live.languages is not null,
			coalesce(live.languages, '[]'::jsonb)
		from experiment_variants v
		left join ota_experiment_bindings b on b.variant_id = v.id
		left join ota_distributions d on d.id = b.distribution_id
		left join lateral (`+liveReleaseSQL+`) live on true
		where v.experiment_id = $1
		order by v.created_at, v.id`, experimentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var variants []readinessVariant
	for rows.Next() {
		var item readinessVariant
		var languages json.RawMessage
		if err := rows.Scan(&item.id, &item.key, &item.isControl, &item.rollout, &item.assignments,
			&item.enabledFlags, &item.distributionName, &item.format, &item.revoked, &item.released,
			&languages); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(languages, &item.locales); err != nil {
			return nil, err
		}
		variants = append(variants, item)
	}
	return variants, rows.Err()
}

// liveReleaseSQL reads what apps get from distribution d now. It must stay cheap: contents can be
// many megabytes, so only two manifest fields are read. The format is the published one: the saved
// setting can already have changed for the next release.
const liveReleaseSQL = `
	select r.sequence, r.manifest->'languages' as languages, r.manifest->>'format' as format from ota_releases r
	where r.distribution_id = d.id and r.status = 'success'
	order by r.sequence desc limit 1`

func experimentIssues(item hyperlabExperiment, variants []readinessVariant, now time.Time) []hyperlabIssue {
	issues := []hyperlabIssue{}
	block := func(code string, variant *readinessVariant) {
		issue := hyperlabIssue{Code: code, Blocking: true}
		if variant != nil {
			issue.VariantID, issue.VariantKey = variant.id, variant.key
			if variant.distributionName != nil {
				issue.DistributionName = *variant.distributionName
			}
		}
		issues = append(issues, issue)
	}
	if !item.EndAt.After(now) {
		block(issueEndedSchedule, nil)
	}
	controls, total, enabled := 0, 0, 0
	formats := map[string]struct{}{}
	locales := map[string]struct{}{}
	for _, variant := range variants {
		if variant.isControl {
			controls++
		}
		total += variant.rollout
		enabled += variant.enabledFlags
		if variant.released && !variant.revoked {
			formats[publicOtaFormat(*variant.format)] = struct{}{}
			for _, locale := range variant.locales {
				locales[locale] = struct{}{}
			}
		}
	}
	if controls != 1 {
		block(issueNoControl, nil)
	}
	if total != experimentBucketCount {
		block(issueSplitTotal, nil)
	}
	if enabled == 0 {
		block(issueNoEnabledFlag, nil)
	}
	if len(formats) > 1 {
		block(issuePackFormatMismatch, nil)
	}
	for i := range variants {
		variant := &variants[i]
		if variant.distributionName == nil {
			// Nobody gets a variant with no share, so one can join a running test before its flags.
			if !variant.isControl && variant.assignments == 0 && variant.rollout > 0 {
				block(issueVariantWithoutFlag, variant)
			}
			continue
		}
		if variant.enabledFlags == 0 {
			// Apps read the pack from a flag's answer, so without one it is never delivered.
			block(issuePackWithoutFlag, variant)
		}
		switch {
		case variant.revoked:
			block(issuePackRevoked, variant)
		case !variant.released:
			block(issuePackUnpublished, variant)
		default:
			var missing []string
			for locale := range locales {
				if !slices.Contains(variant.locales, locale) {
					missing = append(missing, locale)
				}
			}
			if len(missing) > 0 {
				slices.Sort(missing)
				issues = append(issues, hyperlabIssue{
					Code: issuePackLocaleLimited, VariantID: variant.id, VariantKey: variant.key,
					DistributionName: *variant.distributionName, Locales: missing,
				})
			}
		}
	}
	return issues
}

// loadFlagConflicts finds other active experiments that answer the same flag at the same time.
// The newest one whose audience matches wins, so the older test silently loses visitors.
func loadFlagConflicts(ctx context.Context, db hyperlabQueryer, item hyperlabExperiment) ([]hyperlabIssue, error) {
	rows, err := db.Query(ctx, `
		select distinct f.key, other.id::text, other.name
		from experiment_variants v
		inner join experiment_flag_assignments a on a.variant_id = v.id
		inner join experiment_flags f on f.id = a.flag_id
		inner join experiment_flag_assignments oa on oa.flag_id = a.flag_id
		inner join experiment_variants ov on ov.id = oa.variant_id
		inner join experiments other on other.id = ov.experiment_id
		where v.experiment_id = $1 and other.id <> $1 and other.organization_id = $2
			and other.status = 'active' and other.start_at < $4 and other.end_at > greatest($3, now())
		order by f.key, other.name`, item.ID, item.OrganizationID, item.StartAt, item.EndAt)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var issues []hyperlabIssue
	for rows.Next() {
		issue := hyperlabIssue{Code: issueFlagConflict}
		if err := rows.Scan(&issue.FlagKey, &issue.ExperimentID, &issue.ExperimentName); err != nil {
			return nil, err
		}
		issues = append(issues, issue)
	}
	return issues, rows.Err()
}

func blockingIssues(issues []hyperlabIssue) []hyperlabIssue {
	return slices.DeleteFunc(slices.Clone(issues), func(issue hyperlabIssue) bool { return !issue.Blocking })
}

func (h *handler) getHyperlabReadiness(r *http.Request, actor workspaceActor) (any, int, error) {
	experimentID, err := pathUUID(r, "experimentId")
	if err != nil {
		return nil, 0, err
	}
	item, err := h.findExperiment(r.Context(), actor.organizationID, experimentID)
	if err != nil {
		return nil, 0, err
	}
	variants, err := loadReadinessVariants(r.Context(), h.workspace.pool, item.ID)
	if err != nil {
		return nil, 0, err
	}
	conflicts, err := loadFlagConflicts(r.Context(), h.workspace.pool, item)
	if err != nil {
		return nil, 0, err
	}
	issues := append(experimentIssues(item, variants, time.Now()), conflicts...)
	return map[string]any{"readiness": map[string]any{
		"ready": len(blockingIssues(issues)) == 0, "issues": issues,
	}}, http.StatusOK, nil
}

// mutateExperiment runs change with the experiment locked, so two members cannot leave its split
// or allocations half updated. It then refuses the change when it would start an experiment that
// cannot run, or break one that is running. Problems a running experiment already had do not block
// unrelated edits.
func (h *handler) mutateExperiment(
	ctx context.Context,
	organizationID, experimentID string,
	change func(tx pgx.Tx, current hyperlabExperiment) error,
) (before, after hyperlabExperiment, err error) {
	tx, err := h.workspace.pool.Begin(ctx)
	if err != nil {
		return before, after, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	before, err = scanExperiment(tx.QueryRow(ctx, experimentSelect+` where id=$1 and organization_id=$2 for update`,
		experimentID, organizationID))
	if isNoRows(err) {
		return before, after, workspaceFailure(404, "experiment_not_found", "Experiment was not found.")
	}
	if err != nil {
		return before, after, err
	}
	now := time.Now()
	known := map[string]struct{}{}
	if before.Status == "active" {
		variants, err := loadReadinessVariants(ctx, tx, before.ID)
		if err != nil {
			return before, after, err
		}
		for _, issue := range experimentIssues(before, variants, now) {
			known[issue.key()] = struct{}{}
		}
		// Ending an experiment is how it is stopped.
		known[issueEndedSchedule+"\x00"] = struct{}{}
	}
	if err = change(tx, before); err != nil {
		return before, after, err
	}
	after, err = scanExperiment(tx.QueryRow(ctx, experimentSelect+` where id=$1`, before.ID))
	if err != nil {
		return before, after, err
	}
	if after.Status == "active" {
		variants, err := loadReadinessVariants(ctx, tx, after.ID)
		if err != nil {
			return before, after, err
		}
		issues := slices.DeleteFunc(blockingIssues(experimentIssues(after, variants, now)), func(issue hyperlabIssue) bool {
			_, ok := known[issue.key()]
			return ok
		})
		if len(issues) > 0 {
			return before, after, workspaceFailureDetails(http.StatusConflict, "experiment_not_ready",
				"Fix the listed problems before this experiment can run.", map[string]any{"issues": issues})
		}
	}
	return before, after, tx.Commit(ctx)
}

func (h *handler) publishExperimentActivity(ctx context.Context, actor workspaceActor, eventType, experimentID string, payload map[string]any) {
	payload["resourceId"] = experimentID
	publishActivityEvent(ctx, h.workspace.activityLog, "hyperlab", activityLogEventInput{
		ActorKind: "user", ActorUserID: actor.userID, EventType: eventType,
		OrganizationID: actor.organizationID, Payload: payload,
		TargetID: experimentID, TargetKind: "hyperlab_experiment",
	})
}

func (h *handler) publishExperimentPartActivity(ctx context.Context, actor workspaceActor, experimentID, part string) {
	h.publishExperimentActivity(ctx, actor, "hyperlab_experiment_updated", experimentID, map[string]any{"part": part})
}

func validTimezone(name string) error {
	// "Local" is the server's own zone.
	if name == "Local" {
		return errors.New("invalid timezone")
	}
	_, err := time.LoadLocation(name)
	return err
}
