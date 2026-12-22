package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Links from a shared audience or flag to the experiments that use it, one row for each use. A row
// without a variant is the experiment itself: its audience applies to every variant.
const (
	hyperlabAudienceLinksSQL = `
		select e.audience_id as item_id, e.id as experiment_id, null::uuid as variant_id, null::uuid as assignment_id
		from experiments e where e.organization_id = $1 and e.audience_id is not null
		union all
		select v.audience_id, v.experiment_id, v.id, null::uuid
		from experiment_variants v inner join experiments e on e.id = v.experiment_id
		where e.organization_id = $1 and v.audience_id is not null`
	hyperlabFlagLinksSQL = `
		select a.flag_id as item_id, v.experiment_id, v.id as variant_id, a.id as assignment_id
		from experiment_flag_assignments a
		inner join experiment_variants v on v.id = a.variant_id
		inner join experiments e on e.id = v.experiment_id
		where e.organization_id = $1`
)

type hyperlabUsageProject struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type hyperlabUsageDistribution struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	BranchName      string `json:"branchName"`
	ProjectID       string `json:"projectId"`
	ReleaseSequence *int   `json:"releaseSequence"`
}

type hyperlabUsageVariant struct {
	ID                string          `json:"id"`
	Key               string          `json:"key"`
	RolloutPercentage int             `json:"rolloutPercentage"`
	IsControl         bool            `json:"isControl"`
	AssignmentID      *string         `json:"assignmentId"`
	Enabled           *bool           `json:"enabled"`
	Payload           json.RawMessage `json:"payload"`
	// Distribution is nil without one, and when it belongs to a project the member cannot open.
	Distribution       *hyperlabUsageDistribution `json:"distribution"`
	DistributionHidden bool                       `json:"distributionHidden"`
}

type hyperlabUsageExperiment struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
	// Delivery is the state visitors see: draft, scheduled, running, ended or archived.
	Delivery     string  `json:"delivery"`
	StartAt      any     `json:"startAt"`
	EndAt        any     `json:"endAt"`
	AudienceName *string `json:"audienceName"`
	// WholeExperiment is true when the experiment itself uses the audience, not only a variant.
	WholeExperiment bool                   `json:"wholeExperiment"`
	Variants        []hyperlabUsageVariant `json:"variants"`
	Projects        []hyperlabUsageProject `json:"projects"`
	// HiddenProjectCount counts projects the member cannot open. Their names are not sent.
	HiddenProjectCount int `json:"hiddenProjectCount"`
}

type hyperlabUsage struct {
	// Revision changes when an experiment starts or stops using the item, or changes delivery
	// state, so a save can tell that the reviewed impact is out of date.
	Revision    string                     `json:"revision"`
	Experiments []*hyperlabUsageExperiment `json:"experiments"`
}

func newHyperlabUsage() *hyperlabUsage {
	usage := &hyperlabUsage{Experiments: []*hyperlabUsageExperiment{}}
	usage.Revision = usage.revision()
	return usage
}

func (u *hyperlabUsage) revision() string {
	lines := make([]string, 0, len(u.Experiments))
	for _, item := range u.Experiments {
		variants := make([]string, 0, len(item.Variants))
		for _, variant := range item.Variants {
			variants = append(variants, variant.ID)
		}
		slices.Sort(variants)
		lines = append(lines, fmt.Sprintf("%s|%s|%t|%s", item.ID, item.Delivery, item.WholeExperiment, strings.Join(variants, ",")))
	}
	slices.Sort(lines)
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	return hex.EncodeToString(sum[:8])
}

// loadHyperlabUsage returns what uses each shared item, by item id. With itemID it reads one item.
// Experiments are visible to the whole workspace, but the projects they deliver from are not.
func loadHyperlabUsage(ctx context.Context, db hyperlabQueryer, actor workspaceActor, links string, itemID *string) (map[string]*hyperlabUsage, error) {
	projectVisible := formatQaProjectTeamAccessSQL(3, 4, 1)
	rows, err := db.Query(ctx, `
		select l.item_id::text, e.id::text, e.name, e.status::text, e.start_at, e.end_at, aud.name,
			v.id::text, v.key, v.rollout_percentage, v.is_control, a.id::text, a.enabled, a.payload,
			d.id::text, d.name, d.branch_name, d.project_id::text, live.sequence,
			coalesce((select true from projects p where p.id = d.project_id and `+projectVisible+`), false)
		from (`+links+`) l
		inner join experiments e on e.id = l.experiment_id
		left join experiment_audiences aud on aud.id = e.audience_id
		left join experiment_variants v on v.id = l.variant_id
		left join experiment_flag_assignments a on a.id = l.assignment_id
		left join ota_experiment_bindings b on b.variant_id = v.id
		left join ota_distributions d on d.id = b.distribution_id
		left join lateral (`+liveReleaseSQL+`) live on true
		where ($2::uuid is null or l.item_id = $2)
		order by e.name, e.id, v.created_at, v.id`,
		actor.organizationID, itemID, actor.orgWideProjectAccess(), actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	usages := map[string]*hyperlabUsage{}
	byExperiment := map[string][]*hyperlabUsageExperiment{}
	now := time.Now()
	for rows.Next() {
		var item, variantID, variantKey, assignmentID, audienceName *string
		var distributionID, distributionName, branchName, projectID *string
		var experiment hyperlabExperiment
		var rollout, sequence *int
		var isControl, enabled *bool
		var payload json.RawMessage
		var visible bool
		if err := rows.Scan(&item, &experiment.ID, &experiment.Name, &experiment.Status, &experiment.StartAt, &experiment.EndAt, &audienceName,
			&variantID, &variantKey, &rollout, &isControl, &assignmentID, &enabled, &payload,
			&distributionID, &distributionName, &branchName, &projectID, &sequence, &visible); err != nil {
			return nil, err
		}
		usage := usages[*item]
		if usage == nil {
			usage = newHyperlabUsage()
			usages[*item] = usage
		}
		// Rows are ordered by experiment, so an item's current experiment is its last one.
		var current *hyperlabUsageExperiment
		if last := len(usage.Experiments) - 1; last >= 0 && usage.Experiments[last].ID == experiment.ID {
			current = usage.Experiments[last]
		} else {
			current = &hyperlabUsageExperiment{
				ID: experiment.ID, Name: experiment.Name, Status: experiment.Status,
				Delivery: experimentDelivery(experiment, now), AudienceName: audienceName,
				StartAt: isoTime(&experiment.StartAt), EndAt: isoTime(&experiment.EndAt),
				Variants: []hyperlabUsageVariant{}, Projects: []hyperlabUsageProject{},
			}
			usage.Experiments = append(usage.Experiments, current)
			byExperiment[experiment.ID] = append(byExperiment[experiment.ID], current)
		}
		if variantID == nil {
			current.WholeExperiment = true
			continue
		}
		variant := hyperlabUsageVariant{
			ID: *variantID, Key: *variantKey, RolloutPercentage: *rollout, IsControl: *isControl,
			AssignmentID: assignmentID, Enabled: enabled, Payload: payload,
			DistributionHidden: distributionID != nil && !visible,
		}
		if distributionID != nil && visible {
			variant.Distribution = &hyperlabUsageDistribution{
				ID: *distributionID, Name: *distributionName, BranchName: *branchName, ProjectID: *projectID, ReleaseSequence: sequence,
			}
		}
		current.Variants = append(current.Variants, variant)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()
	for _, usage := range usages {
		usage.Revision = usage.revision()
	}
	return usages, addHyperlabUsageProjects(ctx, db, actor, byExperiment)
}

func addHyperlabUsageProjects(ctx context.Context, db hyperlabQueryer, actor workspaceActor, byExperiment map[string][]*hyperlabUsageExperiment) error {
	if len(byExperiment) == 0 {
		return nil
	}
	ids := make([]string, 0, len(byExperiment))
	for id := range byExperiment {
		ids = append(ids, id)
	}
	rows, err := db.Query(ctx, `
		select v.experiment_id::text, p.id::text, p.name, `+formatQaProjectTeamAccessSQL(3, 4, 1)+`
		from projects p
		inner join ota_distributions d on d.project_id = p.id
		inner join ota_experiment_bindings b on b.distribution_id = d.id
		inner join experiment_variants v on v.id = b.variant_id
		where p.organization_id = $1 and v.experiment_id = any($2::uuid[])
		group by v.experiment_id, p.id
		order by p.name, p.id`, actor.organizationID, ids, actor.orgWideProjectAccess(), actor.userID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var experimentID string
		var project hyperlabUsageProject
		var visible bool
		if err := rows.Scan(&experimentID, &project.ID, &project.Name, &visible); err != nil {
			return err
		}
		for _, item := range byExperiment[experimentID] {
			if visible {
				item.Projects = append(item.Projects, project)
			} else {
				item.HiddenProjectCount++
			}
		}
	}
	return rows.Err()
}

func loadHyperlabItemUsage(ctx context.Context, db hyperlabQueryer, actor workspaceActor, links, itemID string) (*hyperlabUsage, error) {
	usages, err := loadHyperlabUsage(ctx, db, actor, links, &itemID)
	if err != nil {
		return nil, err
	}
	return usageOrEmpty(usages, itemID), nil
}

func usageOrEmpty(usages map[string]*hyperlabUsage, id string) *hyperlabUsage {
	if usage := usages[id]; usage != nil {
		return usage
	}
	return newHyperlabUsage()
}

// usageGuard describes a shared item that must not disappear while an experiment refers to it.
type usageGuard struct {
	links, lock, remove string
	notFound            error
	inUseCode, inUse    string
}

// deleteUnlessUsed refuses the delete while any experiment refers to the item, a draft or an
// archived one included: those can start later, and would then reach everyone or miss their flag.
// Whatever links to the item locks its row first (`for key share`), so an experiment cannot start
// using it between the check and the delete.
func (h *handler) deleteUnlessUsed(ctx context.Context, actor workspaceActor, id string, guard usageGuard) error {
	tx, err := h.workspace.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var locked string
	err = tx.QueryRow(ctx, guard.lock, id, actor.organizationID).Scan(&locked)
	if isNoRows(err) {
		return guard.notFound
	}
	if err != nil {
		return err
	}
	usage, err := loadHyperlabItemUsage(ctx, tx, actor, guard.links, id)
	if err != nil {
		return err
	}
	if len(usage.Experiments) > 0 {
		return workspaceFailureDetails(http.StatusConflict, guard.inUseCode, guard.inUse, map[string]any{"usage": usage})
	}
	if _, err = tx.Exec(ctx, guard.remove, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// audienceReview is what the member saw before saving. Both parts are optional: older clients send
// neither and save as before.
type audienceReview struct {
	updatedAt, usageRevision string
}

func parseAudienceReview(fields map[string]json.RawMessage) (audienceReview, error) {
	var review audienceReview
	for name, target := range map[string]*string{
		"expectedUpdatedAt": &review.updatedAt, "expectedUsageRevision": &review.usageRevision,
	} {
		if raw, ok := fields[name]; ok {
			if err := json.Unmarshal(raw, target); err != nil {
				return review, err
			}
		}
	}
	return review, nil
}

// updateAudience saves with the audience locked, so an experiment that is starting to use it is
// either in the usage checked here or waits for the new rules.
func (h *handler) updateAudience(ctx context.Context, actor workspaceActor, audienceID string, update sqlSet, review audienceReview) (hyperlabAudience, error) {
	if len(update.sets) == 0 {
		return h.findAudience(ctx, actor.organizationID, audienceID)
	}
	tx, err := h.workspace.pool.Begin(ctx)
	if err != nil {
		return hyperlabAudience{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	current, err := scanAudience(tx.QueryRow(ctx, `
		select id, organization_id, name, description, criterion, created_at, updated_at
		from experiment_audiences where id=$1 and organization_id=$2 for update`, audienceID, actor.organizationID))
	if isNoRows(err) {
		return current, workspaceFailure(404, "audience_not_found", "Audience was not found.")
	}
	if err != nil {
		return current, err
	}
	if review.updatedAt != "" && review.updatedAt != isoTime(&current.UpdatedAt) {
		return current, workspaceFailureDetails(http.StatusConflict, "audience_changed",
			"Someone else changed this audience. Review the latest rules before saving.", map[string]any{"audience": current.public()})
	}
	if review.usageRevision != "" {
		usage, err := loadHyperlabItemUsage(ctx, tx, actor, hyperlabAudienceLinksSQL, audienceID)
		if err != nil {
			return current, err
		}
		if usage.Revision != review.usageRevision {
			return current, workspaceFailureDetails(http.StatusConflict, "audience_usage_changed",
				"The experiments using this audience changed. Review them before saving.", map[string]any{"usage": usage})
		}
	}
	update.set("updated_at", time.Now().UTC())
	query := fmt.Sprintf(`update experiment_audiences set %s where id=$%d returning id, organization_id, name, description, criterion, created_at, updated_at`,
		strings.Join(update.sets, ", "), len(update.args)+1)
	audience, err := scanAudience(tx.QueryRow(ctx, query, append(update.args, audienceID)...))
	if err != nil {
		return audience, err
	}
	return audience, tx.Commit(ctx)
}

var (
	errInvalidJSONValue = errors.New("invalid json value")
	errDuplicateJSONKey = errors.New("duplicate json key")
)

// checkJSONValue refuses JSON that would not be stored as written: PostgreSQL keeps only the last
// of two equal keys, and cannot store a NUL character. It returns the repeated key.
func checkJSONValue(raw json.RawMessage) (string, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	key, err := checkJSONNode(decoder)
	if err != nil {
		return key, err
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return "", errInvalidJSONValue
	}
	return "", nil
}

func checkJSONNode(decoder *json.Decoder) (string, error) {
	token, err := decoder.Token()
	if err != nil {
		return "", errInvalidJSONValue
	}
	switch value := token.(type) {
	case string:
		if strings.ContainsRune(value, 0) {
			return "", errInvalidJSONValue
		}
	case json.Delim:
		seen := map[string]struct{}{}
		for decoder.More() {
			if value == '{' {
				name, err := decoder.Token()
				key, ok := name.(string)
				if err != nil || !ok || strings.ContainsRune(key, 0) {
					return "", errInvalidJSONValue
				}
				if _, repeated := seen[key]; repeated {
					return key, errDuplicateJSONKey
				}
				seen[key] = struct{}{}
			}
			if key, err := checkJSONNode(decoder); err != nil {
				return key, err
			}
		}
		if _, err := decoder.Token(); err != nil {
			return "", errInvalidJSONValue
		}
	}
	return "", nil
}

// jsonValueFailure turns a refused JSON value into the response the editor explains.
func jsonValueFailure(raw json.RawMessage, invalidCode string) error {
	key, err := checkJSONValue(raw)
	switch {
	case errors.Is(err, errDuplicateJSONKey):
		return workspaceFailureDetails(http.StatusBadRequest, "duplicate_json_key",
			"The JSON value repeats a key. Keep one of them.", map[string]any{"key": key})
	case err != nil:
		return workspaceFailure(http.StatusBadRequest, invalidCode, "Request payload is invalid")
	default:
		return nil
	}
}

// lockExperimentFlag reads a flag for an assignment and keeps it from being deleted until the
// assignment is saved.
func lockExperimentFlag(ctx context.Context, tx pgx.Tx, organizationID, flagID string) (string, error) {
	var id, kind string
	err := tx.QueryRow(ctx, `select id::text, kind::text from experiment_flags where id=$1 and organization_id=$2 for key share`,
		flagID, organizationID).Scan(&id, &kind)
	if isNoRows(err) {
		return "", workspaceFailure(404, "flag_not_found", "Flag was not found.")
	}
	if err == nil && kind == "config" {
		return "", workspaceFailure(400, "flag_is_config", "An always-on setting cannot be used in an experiment")
	}
	return id, err
}
