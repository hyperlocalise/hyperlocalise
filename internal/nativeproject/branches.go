package nativeproject

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Pool is a pgx pool that can open a transaction. A transaction satisfies DB.
type Pool interface {
	DB
	Begin(context.Context) (pgx.Tx, error)
}

// Error is a branch operation the caller can map to an HTTP status.
type Error struct {
	Code string
}

func (e *Error) Error() string { return e.Code }

func branchErr(code string) error { return &Error{Code: code} }

// AsError reports a branch error code.
func AsError(err error) (string, bool) {
	var failure *Error
	if errors.As(err, &failure) {
		return failure.Code, true
	}
	return "", false
}

const (
	branchNameMax  = 128
	branchTitleMax = 256
)

// Go's regexp is RE2 and has no lookahead, so "//" is rejected separately.
var branchNamePattern = regexp.MustCompile(`^[A-Za-z0-9._](?:[A-Za-z0-9._/-]{0,126}[A-Za-z0-9._])?$`)

// NormalizeBranchName trims space and surrounding slashes, matching the web app.
func NormalizeBranchName(value string) string {
	return strings.Trim(strings.TrimSpace(value), "/")
}

// ValidBranchName reports whether name is a native version branch name.
func ValidBranchName(value string) bool {
	name := NormalizeBranchName(value)
	if name == "" || len(name) > branchNameMax || strings.Contains(name, "//") {
		return false
	}
	// The table check rejects a name that starts or ends with '.', '/' or '-'.
	edges := "./-"
	if strings.ContainsAny(name[:1], edges) || strings.ContainsAny(name[len(name)-1:], edges) {
		return false
	}
	return branchNamePattern.MatchString(name)
}

// BranchRecord is one project_branches row plus file and key counts.
type BranchRecord struct {
	ID                 string     `json:"id"`
	ProjectID          string     `json:"projectId"`
	Name               string     `json:"name"`
	Title              *string    `json:"title"`
	BaseBranchID       *string    `json:"baseBranchId"`
	IsDefault          bool       `json:"isDefault"`
	IsProtected        bool       `json:"isProtected"`
	Status             string     `json:"status"`
	LastSyncedAt       *time.Time `json:"lastSyncedAt"`
	CreatedByUserID    *string    `json:"createdByUserId"`
	MergedAt           *time.Time `json:"mergedAt"`
	MergedIntoBranchID *string    `json:"mergedIntoBranchId"`
	CreatedAt          time.Time  `json:"createdAt"`
	UpdatedAt          time.Time  `json:"updatedAt"`
	FileCount          int        `json:"fileCount"`
	KeyCount           int        `json:"keyCount"`
}

// MergeChange is one key the source branch would write onto the target.
//
// Kind is added (the target lacks the key), changed (only the source side changed what it
// writes), conflicted (both sides changed a value differently, or the target removed a key the
// source changed) or removed (the source removed a key the target still shows, by deleting it or
// by an upload without it, which hides it; applied, as hiding the key, only when asked).
type MergeChange struct {
	Kind             string  `json:"kind"`
	SourcePath       *string `json:"sourcePath"`
	Key              string  `json:"key"`
	SourceText       string  `json:"sourceText"`
	TargetSourceText *string `json:"targetSourceText"`
	// SourceChanged: the source text changed on the source side alone and is written.
	SourceChanged bool `json:"sourceChanged"`
	// SourceConflicted: both sides changed the source text; written only with use_branch.
	SourceConflicted bool `json:"sourceConflicted"`
	// Translations are written: they changed on the source side alone, and the source text is
	// not in conflict.
	Translations []MergeTranslation `json:"translations"`
	// ConflictedTranslations changed on both sides, or on the source side of a key whose source
	// text is in conflict; written only with use_branch.
	ConflictedTranslations []MergeTranslation `json:"conflictedTranslations"`
	// targetID is the target's string that a removal hides.
	targetID string
}

// MergeTranslation is one locale on a merge change.
type MergeTranslation struct {
	Locale string `json:"locale"`
	Text   string `json:"text"`
	Status string `json:"status"`
}

type branchRow struct {
	ID                 string
	OrganizationID     string
	ProjectID          string
	Name               string
	Title              *string
	BaseBranchID       *string
	IsDefault          bool
	IsProtected        bool
	Status             string
	LastSyncedAt       *time.Time
	CreatedByUserID    *string
	MergedAt           *time.Time
	MergedIntoBranchID *string
	CreatedAt          time.Time
	UpdatedAt          time.Time
}

const branchColumns = `id, organization_id, project_id, name, title, base_branch_id, is_default, is_protected,
	status, last_synced_at, created_by_user_id, merged_at, merged_into_branch_id, created_at, updated_at`

func scanBranch(row pgx.Row) (branchRow, error) {
	var record branchRow
	err := row.Scan(
		&record.ID, &record.OrganizationID, &record.ProjectID, &record.Name, &record.Title, &record.BaseBranchID,
		&record.IsDefault, &record.IsProtected, &record.Status, &record.LastSyncedAt, &record.CreatedByUserID,
		&record.MergedAt, &record.MergedIntoBranchID, &record.CreatedAt, &record.UpdatedAt,
	)
	return record, err
}

// ListBranches returns every branch on the project, default first.
func ListBranches(ctx context.Context, db DB, projectID string) ([]BranchRecord, error) {
	rows, err := db.Query(ctx, `
		select b.id, b.project_id, b.name, b.title, b.base_branch_id, b.is_default, b.is_protected,
			b.status, b.last_synced_at, b.created_by_user_id, b.merged_at, b.merged_into_branch_id,
			b.created_at, b.updated_at,
			coalesce(f.file_count, 0), coalesce(k.key_count, 0)
		from project_branches b
		left join (
			select branch_name, count(*)::int as file_count
			from repository_source_files
			where project_id = $1
			group by branch_name
		) f on f.branch_name = b.name
		left join (
			select branch_name, count(*)::int as key_count
			from project_translation_keys
			where project_id = $1
			group by branch_name
		) k on k.branch_name = b.name
		where b.project_id = $1
		order by b.is_default desc, b.name`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	records := []BranchRecord{}
	for rows.Next() {
		var record BranchRecord
		if err := rows.Scan(
			&record.ID, &record.ProjectID, &record.Name, &record.Title, &record.BaseBranchID,
			&record.IsDefault, &record.IsProtected, &record.Status, &record.LastSyncedAt,
			&record.CreatedByUserID, &record.MergedAt, &record.MergedIntoBranchID,
			&record.CreatedAt, &record.UpdatedAt, &record.FileCount, &record.KeyCount,
		); err != nil {
			return nil, err
		}
		records = append(records, record)
	}
	return records, rows.Err()
}

// CreateBranchInput is a new version branch.
type CreateBranchInput struct {
	OrganizationID  string
	ProjectID       string
	Name            string
	Title           *string
	BaseBranchName  *string
	CreatedByUserID string
	Clone           *bool
	// BaseBranchID, when set, is the only branch to start from. Another one that took its name since
	// is refused as branch_not_found.
	BaseBranchID string
	// BeforeCommit runs last in the transaction that makes the branch, so what it writes is saved
	// with the branch or not at all. May be nil.
	BeforeCommit BranchHook
}

// BranchHook gets the branch that a transaction made or merged into.
type BranchHook func(ctx context.Context, tx pgx.Tx, branchID, branchName string) error

func (hook BranchHook) run(ctx context.Context, tx pgx.Tx, branch branchRow) error {
	if hook == nil {
		return nil
	}
	return hook(ctx, tx, branch.ID, branch.Name)
}

// CheckCreateBranch reports why CreateBranch would refuse input, without making anything. It returns
// the ID of the branch that the new one would start from.
func CheckCreateBranch(ctx context.Context, db DB, input CreateBranchInput) (baseID string, err error) {
	base, err := checkCreateBranch(ctx, db, input)
	if err != nil {
		return "", err
	}
	return base.ID, nil
}

// checkCreateBranch returns the branch that the new one starts from.
func checkCreateBranch(ctx context.Context, db DB, input CreateBranchInput) (*branchRow, error) {
	name := NormalizeBranchName(input.Name)
	if !ValidBranchName(name) {
		return nil, branchErr("invalid_branch_name")
	}
	if input.BaseBranchName != nil && strings.TrimSpace(*input.BaseBranchName) != "" && !ValidBranchName(*input.BaseBranchName) {
		return nil, branchErr("invalid_branch_name")
	}
	if err := validateBranchTitle(trimmedTitle(input.Title)); err != nil {
		return nil, err
	}
	taken, err := findActiveByName(ctx, db, input.ProjectID, name)
	if err != nil {
		return nil, err
	}
	if taken != nil {
		return nil, branchErr("branch_name_taken")
	}
	// Files and strings belong to a branch by name, so the new branch would take over what a merged
	// branch of that name kept.
	if kept, err := branchHasContent(ctx, db, input.ProjectID, name); err != nil {
		return nil, err
	} else if kept {
		return nil, branchErr("branch_name_taken")
	}
	base, err := resolveBaseBranch(ctx, db, input.ProjectID, input.BaseBranchName)
	if err != nil {
		return nil, err
	}
	if base == nil || (input.BaseBranchID != "" && input.BaseBranchID != base.ID) {
		return nil, branchErr("branch_not_found")
	}
	return base, nil
}

// CreateBranch clones an active branch. clone defaults to true.
func CreateBranch(ctx context.Context, pool Pool, input CreateBranchInput) (BranchRecord, error) {
	base, err := checkCreateBranch(ctx, pool, input)
	if err != nil {
		return BranchRecord{}, err
	}
	name, title := NormalizeBranchName(input.Name), trimmedTitle(input.Title)
	tx, err := pool.Begin(ctx)
	if err != nil {
		return BranchRecord{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(input.CreatedByUserID)); err != nil {
		return BranchRecord{}, err
	}
	created, err := scanBranch(tx.QueryRow(ctx, `
		insert into project_branches (organization_id, project_id, name, title, base_branch_id, created_by_user_id)
		values ($1, $2, $3, $4, $5, $6)
		returning `+branchColumns,
		input.OrganizationID, input.ProjectID, name, title, base.ID, nullableUser(input.CreatedByUserID)))
	if err != nil {
		if mapped := mapWriteError(err); mapped != nil {
			return BranchRecord{}, mapped
		}
		return BranchRecord{}, err
	}
	if input.Clone == nil || *input.Clone {
		if err := copyBranchContent(ctx, tx, input.ProjectID, base.Name, name); err != nil {
			return BranchRecord{}, err
		}
	}
	if err := recordClonedKeys(ctx, tx, input.ProjectID, created.ID, name, base.Name); err != nil {
		return BranchRecord{}, err
	}
	if err := input.BeforeCommit.run(ctx, tx, created); err != nil {
		return BranchRecord{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return BranchRecord{}, err
	}
	return recordWithCounts(ctx, pool, input.ProjectID, created)
}

// UpdateBranchInput patches one active branch. TitleSet distinguishes an omitted title from a cleared one.
type UpdateBranchInput struct {
	ProjectID   string
	Name        string
	Title       *string
	TitleSet    bool
	IsProtected *bool
}

// UpdateBranch changes a title, the protect flag, or both.
func UpdateBranch(ctx context.Context, db DB, input UpdateBranchInput) (BranchRecord, error) {
	row, err := findActiveByName(ctx, db, input.ProjectID, NormalizeBranchName(input.Name))
	if err != nil {
		return BranchRecord{}, err
	}
	if row == nil {
		return BranchRecord{}, branchErr("branch_not_found")
	}
	title := row.Title
	if input.TitleSet {
		title = trimmedTitle(input.Title)
		if err := validateBranchTitle(title); err != nil {
			return BranchRecord{}, err
		}
	}
	// Protection is written only when asked for, so a new title cannot undo a change made meanwhile.
	updated, err := scanBranch(db.QueryRow(ctx, `
		update project_branches
		set title = $2, is_protected = coalesce($3, is_protected), updated_at = now()
		where id = $1
		returning `+branchColumns, row.ID, title, input.IsProtected))
	if errors.Is(err, pgx.ErrNoRows) {
		return BranchRecord{}, branchErr("branch_not_found")
	}
	if err != nil {
		return BranchRecord{}, err
	}
	return recordWithCounts(ctx, db, input.ProjectID, updated)
}

// DeleteBranch removes an unprotected, non-default branch that has no active children, and its
// files, keys and screenshots. It returns the screenshot images the caller deletes from object storage.
// actorUserID names the person deleting it in the sync change log; empty records the system.
func DeleteBranch(ctx context.Context, pool Pool, projectID, name, actorUserID string) ([]ScreenshotObject, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	name = NormalizeBranchName(name)
	// Locked before it is read, so protecting the branch at the same time is either seen here or
	// finds the branch gone.
	if _, err := tx.Exec(ctx, `
		select 1 from project_branches
		where project_id = $1 and name = $2 and status = 'active'
		for update`, projectID, name); err != nil {
		return nil, err
	}
	row, err := findActiveByName(ctx, tx, projectID, name)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, branchErr("branch_not_found")
	}
	if row.IsDefault {
		return nil, branchErr("cannot_delete_default")
	}
	if row.IsProtected {
		return nil, branchErr("protected_branch")
	}
	if child, err := hasActiveChild(ctx, tx, row.ID); err != nil {
		return nil, err
	} else if child {
		return nil, branchErr("cannot_delete_with_children")
	}
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actorUserID)); err != nil {
		return nil, err
	}
	removed, err := deleteBranchScreenshots(ctx, tx, row.ID)
	if err != nil {
		return nil, err
	}
	if err := deleteBranchContent(ctx, tx, projectID, row.Name); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `delete from project_branches where id = $1`, row.ID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return removed, nil
}

// PreviewMerge diffs source onto its parent, or onto targetName when set.
func PreviewMerge(ctx context.Context, db DB, projectID, sourceName string, targetName *string) ([]MergeChange, error) {
	if err := validateOptionalBranchName(targetName); err != nil {
		return nil, err
	}
	source, target, err := mergePair(ctx, db, projectID, sourceName, targetName)
	if err != nil {
		return nil, err
	}
	comparison, err := compareBranches(ctx, db, projectID, source, target)
	if err != nil {
		return nil, err
	}
	return comparison.preview(ctx, db)
}

// mergeBaseSide: a branch's recorded base is what it shares with its parent, so it holds only
// when merging into the parent.
func mergeBaseSide(source, target *branchRow) branchBaseSide {
	if source.BaseBranchID != nil && *source.BaseBranchID == target.ID {
		return branchBaseOnFrom
	}
	return branchBaseNone
}

// MergeBranchInput merges source onto target. An empty target uses the parent.
type MergeBranchInput struct {
	ProjectID   string
	SourceName  string
	TargetName  *string
	Strategy    string
	DeleteAfter *bool
	// PropagateRemovals hides on the target the keys the source branch removed.
	PropagateRemovals bool
	// ActorUserID is recorded on the revisions and sync changes the merge writes; empty records
	// the system.
	ActorUserID string
	// SourceID and TargetID, when set, are the only branches to merge. Another one that took a name
	// since is refused as branch_not_found.
	SourceID, TargetID string
	// BeforeCommit runs last in the transaction that merges, with the target. What it writes is
	// saved with the merge or not at all. It runs again when the merge starts over. May be nil.
	BeforeCommit BranchHook
}

// CheckMergeBranch reports why MergeBranch would refuse input, without merging anything. It returns
// the IDs of the branches that would be merged.
func CheckMergeBranch(ctx context.Context, db DB, input MergeBranchInput) (sourceID, targetID string, err error) {
	if err := validateOptionalBranchName(input.TargetName); err != nil {
		return "", "", err
	}
	source, target, err := checkMergeBranch(ctx, db, input)
	if err != nil {
		return "", "", err
	}
	return source.ID, target.ID, nil
}

func checkMergeBranch(ctx context.Context, db DB, input MergeBranchInput) (source, target *branchRow, err error) {
	source, target, err = mergePair(ctx, db, input.ProjectID, input.SourceName, input.TargetName)
	if err != nil {
		return nil, nil, err
	}
	if (input.SourceID != "" && input.SourceID != source.ID) || (input.TargetID != "" && input.TargetID != target.ID) {
		return nil, nil, branchErr("branch_not_found")
	}
	if child, err := hasActiveChild(ctx, db, source.ID); err != nil {
		return nil, nil, err
	} else if child {
		return nil, nil, branchErr("has_child_branches")
	}
	return source, target, nil
}

// MergeBranch copies accepted changes onto the parent and marks the source merged.
// deleteAfter defaults to true, which removes the source branch's files and keys after moving
// their history (revisions, comments and issue links) onto the matching strings of the target. The source
// branch's screenshots always move to the target. It returns the screenshot images a merge
// replaced, which the caller deletes from object storage.
//
// A string that somebody saves while the merge runs makes it start over, so that the save is
// compared too. After a few tries it returns branch_busy, and nothing is merged.
func MergeBranch(ctx context.Context, pool Pool, input MergeBranchInput) (BranchRecord, []ScreenshotObject, error) {
	if err := validateOptionalBranchName(input.TargetName); err != nil {
		return BranchRecord{}, nil, err
	}
	var record BranchRecord
	var removed []ScreenshotObject
	err := untilUnchanged(ctx, func() error {
		var err error
		record, removed, err = mergeBranchOnce(ctx, pool, input)
		return err
	})
	return record, removed, err
}

func mergeBranchOnce(ctx context.Context, pool Pool, input MergeBranchInput) (BranchRecord, []ScreenshotObject, error) {
	source, target, err := checkMergeBranch(ctx, pool, input)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	comparison, err := compareBranches(ctx, pool, input.ProjectID, source, target)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(input.ActorUserID)); err != nil {
		return BranchRecord{}, nil, err
	}
	synced, err := mergeComparedKeys(ctx, tx, input, source, target, comparison)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	if err := lockUnchangedBranch(ctx, tx, input.ProjectID, source.Name, comparison.from); err != nil {
		return BranchRecord{}, nil, err
	}
	if err := copyAddedFiles(ctx, tx, source, target.Name); err != nil {
		return BranchRecord{}, nil, err
	}
	pairs, err := loadBranchKeyPairs(ctx, tx, input.ProjectID, source.Name, target.Name)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	if err := moveBranchJobs(ctx, tx, input.ProjectID, source.Name, target.Name, pairs); err != nil {
		return BranchRecord{}, nil, err
	}
	removed, err := moveBranchScreenshots(ctx, tx, input.ProjectID, source, target, pairs)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	marked, err := tx.Exec(ctx, `
		update project_branches
		set status = 'merged', merged_at = now(), merged_into_branch_id = $2, is_default = false, updated_at = now()
		where id = $1 and status = 'active'`, source.ID, target.ID)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	if marked.RowsAffected() == 0 {
		// Another merge of the same branch finished first.
		return BranchRecord{}, nil, branchErr("cannot_merge_merged_branch")
	}
	if err := synced.forget(ctx, tx, source.ID); err != nil {
		return BranchRecord{}, nil, err
	}
	if input.DeleteAfter == nil || *input.DeleteAfter {
		if err := moveBranchHistory(ctx, tx, input.ProjectID, source.Name, target.Name, pairs); err != nil {
			return BranchRecord{}, nil, err
		}
		if err := deleteBranchContent(ctx, tx, input.ProjectID, source.Name); err != nil {
			return BranchRecord{}, nil, err
		}
	}
	if err := input.BeforeCommit.run(ctx, tx, *target); err != nil {
		return BranchRecord{}, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return BranchRecord{}, nil, err
	}
	refreshed, err := findByID(ctx, pool, target.ID)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	if refreshed == nil {
		return BranchRecord{}, nil, branchErr("branch_not_found")
	}
	record, err := recordWithCounts(ctx, pool, input.ProjectID, *refreshed)
	if err != nil {
		return BranchRecord{}, nil, err
	}
	return record, removed, nil
}

// mergeComparedKeys writes the strings that differ onto the target, a batch at a time.
func mergeComparedKeys(ctx context.Context, tx pgx.Tx, input MergeBranchInput, source, target *branchRow, comparison branchComparison) (syncedKeys, error) {
	synced, usable, err := findSyncedKeys(ctx, tx, *source)
	if err != nil {
		return syncedKeys{}, err
	}
	applier := newBranchApplier(tx, source.OrganizationID, input.ProjectID, source.Name, target.Name, input.Strategy, applyOptions{
		baseSide:          comparison.baseSide,
		propagateRemovals: input.PropagateRemovals,
		actorUserID:       input.ActorUserID,
	})
	for batch := range comparison.batches(branchApplyGroup, input.PropagateRemovals) {
		sourceKeys, targetKeys, err := comparison.loadComparedKeys(ctx, tx, batch)
		if err != nil {
			return syncedKeys{}, err
		}
		changes := comparison.changes(sourceKeys, targetKeys)
		if usable && comparison.baseSide == branchBaseOnFrom {
			ids := make([]string, len(targetKeys))
			for i, key := range targetKeys {
				ids[i] = key.id
			}
			if applier.opts.baseSettings, err = loadSyncedSettings(ctx, tx, `branch_id = $1 and parent_key_id = any($2::uuid[])`, source.ID, ids); err != nil {
				return syncedKeys{}, err
			}
		}
		if err := applier.applyChanges(ctx, changes, sourceKeys, targetKeys); err != nil {
			return syncedKeys{}, err
		}
	}
	// The strings' places are read now. A place that changed since the branches were compared makes
	// the merge start over, as any other change on the source branch does.
	return synced, applier.placeAdded(ctx, func(path string) ([]positionedKey, error) {
		keys, _, err := loadPositionedKeys(ctx, tx, input.ProjectID, source.Name, path)
		return keys, err
	})
}

// SyncBranch brings the parent's changes since the last sync (or the branch point) into the
// branch: new strings, and source text and translations the parent changed. A value the branch
// changed too is a conflict, kept as the branch has it unless strategy is use_branch (the
// parent's side). The parent's values then become the branch's base.
//
// As with MergeBranch, a string the sync writes that somebody saves on the branch meanwhile makes
// it start over, and it returns branch_busy after a few tries.
func SyncBranch(ctx context.Context, pool Pool, projectID, name, strategy string) (BranchRecord, error) {
	var record BranchRecord
	err := untilUnchanged(ctx, func() error {
		var err error
		record, err = syncBranchOnce(ctx, pool, projectID, name, strategy)
		return err
	})
	return record, err
}

func syncBranchOnce(ctx context.Context, pool Pool, projectID, name, strategy string) (BranchRecord, error) {
	branch, err := findActiveByName(ctx, pool, projectID, NormalizeBranchName(name))
	if err != nil {
		return BranchRecord{}, err
	}
	if branch == nil || branch.BaseBranchID == nil {
		return BranchRecord{}, branchErr("branch_not_found")
	}
	base, err := findByID(ctx, pool, *branch.BaseBranchID)
	if err != nil {
		return BranchRecord{}, err
	}
	if base == nil || base.Status != "active" {
		return BranchRecord{}, branchErr("branch_not_found")
	}
	// The parent is read once. An import or an edit that commits there while the sync runs is left
	// for the next sync: what the sync writes, the bases it records and the keys it marks as
	// received all come from this one read.
	parentKeys, err := loadKeySnapshots(ctx, pool, projectID, base.Name)
	if err != nil {
		return BranchRecord{}, err
	}
	branchKeys, err := loadKeySnapshots(ctx, pool, projectID, branch.Name)
	if err != nil {
		return BranchRecord{}, err
	}
	synced, err := loadSyncedKeys(ctx, pool, *branch)
	if err != nil {
		return BranchRecord{}, err
	}
	changes := diffKeySnapshots(parentKeys, branchKeys, branchBaseOnTo, *branch, synced.settings)
	written := map[string]bool{}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return BranchRecord{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Syncing brings in the parent's writes; no person made them on this branch.
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem("")); err != nil {
		return BranchRecord{}, err
	}
	applier := newBranchApplier(tx, branch.OrganizationID, projectID, base.Name, branch.Name, strategy, applyOptions{
		baseSide:     branchBaseOnTo,
		baseSettings: synced.settings,
		written:      written,
		keepHidden:   true,
	})
	if err := applier.applyChanges(ctx, changes, parentKeys, branchKeys); err != nil {
		return BranchRecord{}, err
	}
	if err := applier.placeAdded(ctx, func(path string) ([]positionedKey, error) {
		return positionedSnapshots(parentKeys, path), nil
	}); err != nil {
		return BranchRecord{}, err
	}
	if err := rebaseBranch(ctx, tx, projectID, branch.Name, parentKeys, branchKeys); err != nil {
		return BranchRecord{}, err
	}
	if err := synced.record(ctx, tx, branch.ID, parentKeys, branchKeys, written); err != nil {
		return BranchRecord{}, err
	}
	if _, err := tx.Exec(ctx, `
		update project_branches set last_synced_at = now(), updated_at = now() where id = $1`, branch.ID); err != nil {
		return BranchRecord{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return BranchRecord{}, err
	}
	refreshed, err := findByID(ctx, pool, branch.ID)
	if err != nil {
		return BranchRecord{}, err
	}
	if refreshed == nil {
		return BranchRecord{}, branchErr("branch_not_found")
	}
	return recordWithCounts(ctx, pool, projectID, *refreshed)
}

// AssertWritable rejects a missing or protected active branch. An empty name is main.
func AssertWritable(ctx context.Context, db DB, projectID, branchName string) (string, error) {
	name := NormalizeBranchName(branchName)
	if name == "" {
		name = DefaultBranchName
	}
	if !ValidBranchName(name) {
		return "", branchErr("invalid_branch_name")
	}
	row, err := findActiveByName(ctx, db, projectID, name)
	if err != nil {
		return "", err
	}
	if row == nil {
		return "", branchErr("branch_not_found")
	}
	if row.IsProtected {
		return "", branchErr("protected_branch")
	}
	return row.Name, nil
}

// ValidStrategy reports a merge or sync conflict strategy.
func ValidStrategy(value string) bool {
	return value == "use_branch" || value == "use_base"
}

func findActiveByName(ctx context.Context, db DB, projectID, name string) (*branchRow, error) {
	row, err := scanBranch(db.QueryRow(ctx, `
		select `+branchColumns+`
		from project_branches
		where project_id = $1 and name = $2 and status = 'active'`, projectID, name))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

// branchHasContent reports whether any file or string is stored under a branch name. Only a branch
// merged with DeleteAfter false keeps them once it is no longer active.
func branchHasContent(ctx context.Context, db DB, projectID, name string) (bool, error) {
	var found bool
	err := db.QueryRow(ctx, `
		select exists(select 1 from repository_source_files where project_id = $1 and branch_name = $2)
			or exists(select 1 from project_translation_keys where project_id = $1 and branch_name = $2)`,
		projectID, name).Scan(&found)
	return found, err
}

func findByID(ctx context.Context, db DB, id string) (*branchRow, error) {
	row, err := scanBranch(db.QueryRow(ctx, `
		select `+branchColumns+` from project_branches where id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func resolveBaseBranch(ctx context.Context, db DB, projectID string, name *string) (*branchRow, error) {
	if name != nil && strings.TrimSpace(*name) != "" {
		return findActiveByName(ctx, db, projectID, NormalizeBranchName(*name))
	}
	row, err := scanBranch(db.QueryRow(ctx, `
		select `+branchColumns+`
		from project_branches
		where project_id = $1 and is_default and status = 'active'
		limit 1`, projectID))
	if errors.Is(err, pgx.ErrNoRows) {
		return findActiveByName(ctx, db, projectID, DefaultBranchName)
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func hasActiveChild(ctx context.Context, db DB, branchID string) (bool, error) {
	var exists bool
	err := db.QueryRow(ctx, `
		select exists(
			select 1 from project_branches where base_branch_id = $1 and status = 'active'
		)`, branchID).Scan(&exists)
	return exists, err
}

func recordWithCounts(ctx context.Context, db DB, projectID string, row branchRow) (BranchRecord, error) {
	record := BranchRecord{
		ID: row.ID, ProjectID: row.ProjectID, Name: row.Name, Title: row.Title,
		BaseBranchID: row.BaseBranchID, IsDefault: row.IsDefault, IsProtected: row.IsProtected,
		Status: row.Status, LastSyncedAt: row.LastSyncedAt, CreatedByUserID: row.CreatedByUserID,
		MergedAt: row.MergedAt, MergedIntoBranchID: row.MergedIntoBranchID,
		CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt,
	}
	err := db.QueryRow(ctx, `
		select
			(select count(*)::int from repository_source_files where project_id = $1 and branch_name = $2),
			(select count(*)::int from project_translation_keys where project_id = $1 and branch_name = $2)`,
		projectID, row.Name).Scan(&record.FileCount, &record.KeyCount)
	return record, err
}

// moveBranchJobs moves the jobs on a merged branch to the branch it merged into, so they open
// the same files and strings there once the merged branch's content is gone. A file job moves to
// the latest upload of the file at the same path; a key job to the string with the same key in
// the same file. A file or string the target lacks stays where it was.
func moveBranchJobs(ctx context.Context, db DB, projectID, fromName, toName string, pairs branchKeyPairs) error {
	if _, err := db.Exec(ctx, `
		update translation_job_details tjd
		set source_file_version_id = latest.id
		from repository_source_file_versions v
		join repository_source_files sf on sf.id = v.repository_source_file_id
		join repository_source_files tf on tf.project_id = sf.project_id
			and tf.branch_name = $3 and tf.source_path = sf.source_path
		join lateral (
			select id from repository_source_file_versions
			where repository_source_file_id = tf.id
			order by created_at desc, id desc
			limit 1
		) latest on true
		where tjd.source_file_version_id = v.id
			and sf.project_id = $1 and sf.branch_name = $2`,
		projectID, fromName, toName); err != nil {
		return fmt.Errorf("move branch file jobs: %w", err)
	}
	if _, err := db.Exec(ctx, `
		with pairs as (`+branchKeyPairsSQL+`), moved as (
			select jk.job_id, p.from_key_id as from_id, p.to_key_id as to_id
			from pairs p
			join translation_job_keys jk on jk.translation_key_id = p.from_key_id
		), linked as (
			insert into translation_job_keys (job_id, translation_key_id)
			select job_id, to_id from moved
			on conflict do nothing
		)
		delete from translation_job_keys d
		using moved m
		where d.job_id = m.job_id and d.translation_key_id = m.from_id`,
		pairs.from, pairs.to); err != nil {
		return fmt.Errorf("move branch key jobs: %w", err)
	}
	// The branch a job names opens the editor there and finds an upload saved without its file.
	if _, err := db.Exec(ctx, `
		update jobs
		set input_payload = jsonb_set(input_payload, '{branch}', to_jsonb($3::text)), updated_at = now()
		where project_id = $1 and input_payload->>'branch' = $2`,
		projectID, fromName, toName); err != nil {
		return fmt.Errorf("move branch jobs: %w", err)
	}
	return nil
}

func deleteBranchContent(ctx context.Context, db DB, projectID, name string) error {
	if _, err := db.Exec(ctx, `
		delete from project_translation_keys
		where project_id = $1 and branch_name = $2 and repository_source_file_id is null`,
		projectID, name); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `
		delete from repository_source_files
		where project_id = $1 and branch_name = $2`, projectID, name)
	return err
}

func mergePair(ctx context.Context, db DB, projectID, sourceName string, targetName *string) (*branchRow, *branchRow, error) {
	source, err := findActiveByName(ctx, db, projectID, NormalizeBranchName(sourceName))
	if err != nil {
		return nil, nil, err
	}
	if source == nil {
		var merged bool
		if err := db.QueryRow(ctx, `
			select exists(
				select 1 from project_branches where project_id = $1 and name = $2 and status = 'merged'
			)`, projectID, NormalizeBranchName(sourceName)).Scan(&merged); err != nil {
			return nil, nil, err
		}
		if merged {
			return nil, nil, branchErr("cannot_merge_merged_branch")
		}
		return nil, nil, branchErr("branch_not_found")
	}
	resolved := ""
	if targetName != nil && strings.TrimSpace(*targetName) != "" {
		resolved = NormalizeBranchName(*targetName)
	} else if source.BaseBranchID != nil {
		base, err := findByID(ctx, db, *source.BaseBranchID)
		if err != nil {
			return nil, nil, err
		}
		if base != nil {
			resolved = base.Name
		}
	}
	if resolved == "" {
		resolved = DefaultBranchName
	}
	if resolved == source.Name {
		return nil, nil, branchErr("cannot_merge_into_self")
	}
	target, err := findActiveByName(ctx, db, projectID, resolved)
	if err != nil {
		return nil, nil, err
	}
	if target == nil {
		return nil, nil, branchErr("branch_not_found")
	}
	return source, target, nil
}

func trimmedTitle(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func validateBranchTitle(title *string) error {
	if title != nil && len([]rune(*title)) > branchTitleMax {
		return branchErr("invalid_branch_title")
	}
	return nil
}

func validateOptionalBranchName(name *string) error {
	if name == nil || strings.TrimSpace(*name) == "" {
		return nil
	}
	if !ValidBranchName(*name) {
		return branchErr("invalid_branch_name")
	}
	return nil
}

func nullableUser(id string) any {
	if id == "" {
		return nil
	}
	return id
}

func mapWriteError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}
	switch pgErr.Code {
	case "23505":
		return branchErr("branch_name_taken")
	case "23514":
		return branchErr("invalid_branch_name")
	default:
		return nil
	}
}

type keySnapshot struct {
	id             string
	key            string
	sourcePath     *string
	sourceText     string
	context        *string
	keyType        *string
	maxLength      *int
	pluralCategory *string
	pluralTarget   bool
	tags           []string
	isHidden       bool
	createdAt      time.Time
	updatedAt      time.Time
	baseSourceText *string
	translations   []translationSnapshot
	// What an import and the editor recorded for the string, which a merge or sync carries over.
	importedSourceText *string
	designURL          *string
	hiddenBySyncAt     *time.Time
	contextEditedAt    *time.Time
	metadata           string
	inlineTags         *string
	position           *int
	// Who approved the source text and when, in a project that reviews it before translation.
	sourceApprovedAt *time.Time
	sourceApprovedBy *string
	// stamp changes with every write to the string or its translations (see keyStampSQL).
	stamp string
}

type translationSnapshot struct {
	locale           string
	text             string
	status           string
	provenance       string
	origin           string
	reviewedByUserID *string
	reviewedAt       *time.Time
	sourceOutdated   bool
	updatedAt        time.Time
	baseText         *string
	baseStatus       *string
}

func (t translationSnapshot) mergeTranslation() MergeTranslation {
	return MergeTranslation{Locale: t.locale, Text: t.text, Status: t.status}
}

// removedByUpload reports whether an upload or a sync without the key hid it. Such a key counts
// as removed from its branch: ingest keeps the row only so its translations are not lost.
func (k keySnapshot) removedByUpload() bool {
	return k.isHidden && k.hiddenBySyncAt != nil
}

func (k keySnapshot) translation(locale string) *translationSnapshot {
	for i := range k.translations {
		if k.translations[i].locale == locale {
			return &k.translations[i]
		}
	}
	return nil
}

// loadKeySnapshots reads a branch's keys with their translations in one statement. Two would each
// see their own moment, and an edit committing between them would pair the earlier source text with
// the later translation.
func loadKeySnapshots(ctx context.Context, db DB, projectID, branchName string) ([]keySnapshot, error) {
	return queryKeySnapshots(ctx, db, `project_translation_keys k`, `where k.project_id = $1 and k.branch_name = $2`, projectID, branchName)
}

// loadKeySnapshotsByID reads the strings with the ids, in their order.
func loadKeySnapshotsByID(ctx context.Context, db DB, ids [][16]byte) ([]keySnapshot, error) {
	return queryKeySnapshots(ctx, db, `unnest($1::uuid[]) with ordinality as wanted(id, place)
		join project_translation_keys k on k.id = wanted.id`, `order by wanted.place`, ids)
}

// queryKeySnapshots reads the strings k that from gives, with rest after it in the statement.
func queryKeySnapshots(ctx context.Context, db DB, from, rest string, args ...any) ([]keySnapshot, error) {
	rows, err := db.Query(ctx, `
		select k.id, k.key, k.source_text, k.context, k.type, k.max_length, k.tags, k.is_hidden, f.source_path,
			k.created_at, k.updated_at, k.branch_base_source_text, k.plural_category, k.plural_target_only,
			k.imported_source_text, k.design_url, k.hidden_by_sync_at, k.context_edited_at,
			k.metadata::text, k.inline_tags::text, k.position, k.source_approved_at, k.source_approved_by_user_id::text,
			coalesce(translations.list, '[]'), `+keyStampSQL+`
		from `+from+`
		cross join lateral (
			select `+translationStampSQL+` as stamp, json_agg(json_build_object(
				'locale', t.target_locale, 'text', t.text, 'status', t.status, 'provenance', t.provenance,
				'origin', t.origin, 'reviewedByUserId', t.reviewed_by_user_id, 'reviewedAt', t.reviewed_at,
				'updatedAt', t.updated_at, 'baseText', t.branch_base_text, 'baseStatus', t.branch_base_status,
				'sourceOutdated', t.source_outdated)) as list
			from project_translations t
			where t.translation_key_id = k.id
		) translations
		left join repository_source_files f on f.id = k.repository_source_file_id
		`+rest, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	keys := []keySnapshot{}
	for rows.Next() {
		var snap keySnapshot
		var translations []translationRow
		if err := rows.Scan(
			&snap.id, &snap.key, &snap.sourceText, &snap.context, &snap.keyType, &snap.maxLength,
			&snap.tags, &snap.isHidden, &snap.sourcePath, &snap.createdAt, &snap.updatedAt, &snap.baseSourceText,
			&snap.pluralCategory, &snap.pluralTarget,
			&snap.importedSourceText, &snap.designURL, &snap.hiddenBySyncAt, &snap.contextEditedAt, &snap.metadata, &snap.inlineTags, &snap.position,
			&snap.sourceApprovedAt, &snap.sourceApprovedBy,
			&translations, &snap.stamp,
		); err != nil {
			return nil, err
		}
		if snap.tags == nil {
			snap.tags = []string{}
		}
		for _, t := range translations {
			snap.translations = append(snap.translations, translationSnapshot{
				locale: t.Locale, text: t.Text, status: t.Status, provenance: t.Provenance, origin: t.Origin,
				reviewedByUserID: t.ReviewedByUserID, reviewedAt: t.ReviewedAt, sourceOutdated: t.SourceOutdated,
				updatedAt: t.UpdatedAt, baseText: t.BaseText, baseStatus: t.BaseStatus,
			})
		}
		keys = append(keys, snap)
	}
	return keys, rows.Err()
}

// translationRow is one translation in the JSON that loadKeySnapshots reads.
type translationRow struct {
	Locale           string     `json:"locale"`
	Text             string     `json:"text"`
	Status           string     `json:"status"`
	Provenance       string     `json:"provenance"`
	Origin           string     `json:"origin"`
	ReviewedByUserID *string    `json:"reviewedByUserId"`
	ReviewedAt       *time.Time `json:"reviewedAt"`
	UpdatedAt        time.Time  `json:"updatedAt"`
	BaseText         *string    `json:"baseText"`
	BaseStatus       *string    `json:"baseStatus"`
	SourceOutdated   bool       `json:"sourceOutdated"`
}

// keyIdentity names a string on any branch: its file's path and its key. PostgreSQL text cannot hold
// the separator, so two different strings never share a name.
func keyIdentity(path *string, key string) string {
	const separator = "\x00"
	if path == nil {
		return separator + key
	}
	return *path + separator + key
}

// branchBaseSide says which side of a comparison holds the recorded base: the branch's rows do,
// so a merge into the parent reads it from the source and a sync from the parent from the target.
type branchBaseSide int

const (
	branchBaseNone branchBaseSide = iota
	branchBaseOnFrom
	branchBaseOnTo
)

// branchCut is when the branch last agreed with its parent: its last sync, or its creation.
func branchCut(branch branchRow) time.Time {
	if branch.LastSyncedAt != nil {
		return *branch.LastSyncedAt
	}
	return branch.CreatedAt
}

func translationValue(t *translationSnapshot) *BranchValue {
	if t == nil {
		return nil
	}
	return &BranchValue{Text: t.text, Status: t.status}
}

// keyBase is the key's recorded base, when the side holding bases has the key and recorded one.
func keyBase(baseKey *keySnapshot) (BranchBase, bool) {
	if baseKey == nil || baseKey.baseSourceText == nil {
		return BranchBase{}, false
	}
	return BranchBase{Known: true, Value: &BranchValue{Text: *baseKey.baseSourceText}}, true
}

func translationBase(baseKey *keySnapshot, known bool, locale string) BranchBase {
	if !known {
		return BranchBase{}
	}
	t := baseKey.translation(locale)
	if t == nil || t.baseText == nil {
		return BranchBase{Known: true}
	}
	status := ""
	if t.baseStatus != nil {
		status = *t.baseStatus
	}
	return BranchBase{Known: true, Value: &BranchValue{Text: *t.baseText, Status: status}}
}

// keyChangedSinceBase reports whether a key's source text or any translation differs from its
// recorded base.
func keyChangedSinceBase(key keySnapshot) bool {
	if key.baseSourceText == nil || *key.baseSourceText != key.sourceText {
		return true
	}
	for _, t := range key.translations {
		if t.baseText == nil || *t.baseText != t.text || t.baseStatus == nil || *t.baseStatus != t.status {
			return true
		}
	}
	return false
}

// diffKeySnapshots lists what copying one branch's keys onto another's would write, comparing each
// value with its base (see DecideBranchValue). branch is the version branch of the pair; its cut
// stands in for the base where none was recorded. received holds the parent keys the branch
// received, for a sync; nil when that is not known.
func diffKeySnapshots(fromKeys, toKeys []keySnapshot, baseSide branchBaseSide, branch branchRow, received map[string]*branchSettings) []MergeChange {
	recordedBase := func(key keySnapshot) bool { return key.baseSourceText != nil }
	baseKeys := fromKeys
	if baseSide == branchBaseOnTo {
		baseKeys = toKeys
	}
	return diffKeySnapshotsOfPart(fromKeys, toKeys, baseSide, branch, slices.ContainsFunc(baseKeys, recordedBase), received)
}

// diffKeySnapshotsOfPart is diffKeySnapshots on a part of the keys: any fromKeys, with all toKeys of
// the same path and key, and any other toKeys that no key of the from branch matches. recordedBase
// reports whether any key at all of the side that holds the bases has one.
func diffKeySnapshotsOfPart(fromKeys, toKeys []keySnapshot, baseSide branchBaseSide, branch branchRow, recordedBase bool, received map[string]*branchSettings) []MergeChange {
	cut := branchCut(branch)
	toByID := map[string]keySnapshot{}
	for _, key := range toKeys {
		toByID[keyIdentity(key.sourcePath, key.key)] = key
	}
	fromIDs := map[string]bool{}
	// Keys the branch had from its parent and an upload to the branch removed.
	removedIDs := map[string]bool{}
	// A sync reads the base from the branch (the receiving side); a branch made without cloning,
	// or before bases were recorded, has none, and every parent key it lacks is new to it.
	// A sync brings in every parent key and moves the cut, so after one a missing key is a removed
	// one even when the branch has no key left to hold a base.
	toRecordedBase := baseSide == branchBaseOnTo && (branch.LastSyncedAt != nil || recordedBase)
	changes := []MergeChange{}
	for _, from := range fromKeys {
		identity := keyIdentity(from.sourcePath, from.key)
		fromIDs[identity] = true
		to, ok := toByID[identity]
		if from.removedByUpload() && (baseSide != branchBaseOnTo || !ok) {
			// One hidden before the branch point was removed on the parent, not here.
			if baseSide == branchBaseOnFrom && from.baseSourceText != nil && from.hiddenBySyncAt.After(branch.CreatedAt) {
				removedIDs[identity] = true
			}
			continue
		}
		if ok && baseSide != branchBaseOnTo && to.removedByUpload() {
			if baseSide == branchBaseOnFrom && !from.isHidden && !to.hiddenBySyncAt.After(branch.CreatedAt) {
				// It was removed before the branch point and an upload to the branch brought it back.
				from.baseSourceText = nil
			}
			ok = false
		}
		if !ok {
			if change, include := missingTargetChange(from, baseSide, branch, toRecordedBase, received); include {
				changes = append(changes, change)
			}
			continue
		}
		var baseKey *keySnapshot
		switch baseSide {
		case branchBaseOnFrom:
			baseKey = &from
		case branchBaseOnTo:
			baseKey = &to
		}
		sourceBase, known := keyBase(baseKey)
		targetText := to.sourceText
		change := MergeChange{
			Kind: "changed", SourcePath: from.sourcePath, Key: from.key, SourceText: from.sourceText,
			TargetSourceText: &targetText, Translations: []MergeTranslation{}, ConflictedTranslations: []MergeTranslation{},
		}
		switch DecideBranchValue(sourceBase,
			BranchSide{Value: &BranchValue{Text: from.sourceText}, UpdatedAfterCut: from.updatedAt.After(cut)},
			BranchSide{Value: &BranchValue{Text: to.sourceText}, UpdatedAfterCut: to.updatedAt.After(cut)},
		) {
		case BranchValueApply:
			change.SourceChanged = true
		case BranchValueConflict:
			change.SourceConflicted = true
		}
		for _, t := range from.translations {
			target := to.translation(t.locale)
			targetUpdated := target != nil && target.updatedAt.After(cut)
			decision := DecideBranchValue(translationBase(baseKey, known, t.locale),
				BranchSide{Value: translationValue(&t), UpdatedAfterCut: t.updatedAt.After(cut)},
				BranchSide{Value: translationValue(target), UpdatedAfterCut: targetUpdated},
			)
			if (change.SourceChanged || change.SourceConflicted) && approvedForNewSource(t, target) {
				decision = BranchValueApply
			}
			switch decision {
			case BranchValueApply:
				// A translation belongs to the source text it was written for, so while that is
				// in conflict it follows the same choice.
				if change.SourceConflicted {
					change.ConflictedTranslations = append(change.ConflictedTranslations, t.mergeTranslation())
				} else {
					change.Translations = append(change.Translations, t.mergeTranslation())
				}
			case BranchValueConflict:
				change.ConflictedTranslations = append(change.ConflictedTranslations, t.mergeTranslation())
			}
		}
		if !change.SourceChanged && !change.SourceConflicted && len(change.Translations) == 0 && len(change.ConflictedTranslations) == 0 {
			continue
		}
		if change.SourceConflicted || len(change.ConflictedTranslations) > 0 {
			change.Kind = "conflicted"
		}
		changes = append(changes, change)
	}
	// Keys the branch removed: only a branch that recorded its base can tell a removal from a
	// key it never had.
	if baseSide == branchBaseOnFrom && recordedBase {
		for _, to := range toKeys {
			identity := keyIdentity(to.sourcePath, to.key)
			if to.isHidden {
				continue
			}
			if !removedIDs[identity] && (fromIDs[identity] || to.createdAt.After(branch.CreatedAt)) {
				continue
			}
			targetText := to.sourceText
			changes = append(changes, MergeChange{
				Kind: "removed", SourcePath: to.sourcePath, Key: to.key, SourceText: to.sourceText,
				TargetSourceText: &targetText, Translations: []MergeTranslation{}, ConflictedTranslations: []MergeTranslation{},
				targetID: to.id,
			})
		}
	}
	return changes
}

// approvedForNewSource reports whether the from side approved, for source text it changed, a
// translation that reads the same on both sides. Its text and status hide that approval, so
// without this the new source text would send the receiving side's translation back to review.
// Every source writer flags the translations it leaves behind (source_outdated), and approving
// one again clears the flag.
func approvedForNewSource(from translationSnapshot, to *translationSnapshot) bool {
	return from.status == "approved" && !from.sourceOutdated &&
		branchValuesEqual(translationValue(&from), translationValue(to))
}

// missingTargetChange is the change for a key the receiving side lacks, or removed by an upload.
func missingTargetChange(from keySnapshot, baseSide branchBaseSide, branch branchRow, toRecordedBase bool, received map[string]*branchSettings) (MergeChange, bool) {
	translations := make([]MergeTranslation, 0, len(from.translations))
	for _, t := range from.translations {
		translations = append(translations, t.mergeTranslation())
	}
	added := MergeChange{
		Kind: "added", SourcePath: from.sourcePath, Key: from.key, SourceText: from.sourceText,
		SourceChanged: true, Translations: translations, ConflictedTranslations: []MergeTranslation{},
	}
	switch baseSide {
	case branchBaseOnFrom:
		if from.baseSourceText == nil {
			// Added on the branch (or a branch without a recorded base).
			return added, true
		}
		// The key was there at the branch point and the target removed it since: bringing it
		// back is a conflict, and only worth raising if the branch changed it.
		if !keyChangedSinceBase(from) {
			return MergeChange{}, false
		}
		return MergeChange{
			Kind: "conflicted", SourcePath: from.sourcePath, Key: from.key, SourceText: from.sourceText,
			SourceConflicted: true, Translations: []MergeTranslation{}, ConflictedTranslations: translations,
		}, true
	case branchBaseOnTo:
		// Syncing from the parent: a key the branch received and no longer has is one it removed.
		if received != nil {
			_, had := received[from.id]
			return added, !had
		}
		// A branch from before received keys were recorded: go by the key's age instead.
		if toRecordedBase && !from.createdAt.After(branchCut(branch)) {
			return MergeChange{}, false
		}
		return added, true
	default:
		return added, true
	}
}

func copyBranchContent(ctx context.Context, db DB, projectID, fromName, toName string) error {
	if _, err := db.Exec(ctx, `
		insert into repository_source_files (
			organization_id, project_id, source_path, branch_name,
			segmentation_settings, message_format, placeholder_patterns, import_settings,
			segment_edits, is_hidden
		)
		select organization_id, project_id, source_path, $3,
			segmentation_settings, message_format, placeholder_patterns, import_settings,
			segment_edits, is_hidden
		from repository_source_files
		where project_id = $1 and branch_name = $2`, projectID, fromName, toName); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		insert into repository_source_file_versions (
			repository_source_file_id, organization_id, project_id, source_path, stored_file_id,
			source_hash, commit_sha, workflow_run_id, uploaded_by_user_id, uploaded_by_api_key_id,
			upload_surface, keep_approved_translations, ingest_state, ingest_error, ingested_at,
			ingest_workflow_run_id, sync_report
		)
		select nf.id, v.organization_id, v.project_id, v.source_path, v.stored_file_id,
			v.source_hash, v.commit_sha, v.workflow_run_id, v.uploaded_by_user_id, v.uploaded_by_api_key_id,
			v.upload_surface, v.keep_approved_translations, v.ingest_state, v.ingest_error, v.ingested_at,
			v.ingest_workflow_run_id, v.sync_report
		from repository_source_files ofile
		join repository_source_files nf
			on nf.project_id = ofile.project_id and nf.source_path = ofile.source_path and nf.branch_name = $3
		join lateral (
			select * from repository_source_file_versions
			where repository_source_file_id = ofile.id
			order by created_at desc, id desc
			limit 1
		) v on true
		where ofile.project_id = $1 and ofile.branch_name = $2`, projectID, fromName, toName); err != nil {
		return err
	}
	// Point the clone at the copied version when that version is the one the
	// source file has reconciled. Downloads and source-text edits read this id.
	if _, err := db.Exec(ctx, `
		update repository_source_files nf
		set reconciled_source_file_version_id = (
			select id
			from repository_source_file_versions
			where repository_source_file_id = nf.id
			order by created_at desc, id desc
			limit 1
		)
		from repository_source_files ofile
		where ofile.project_id = $1 and ofile.branch_name = $2
			and nf.project_id = ofile.project_id and nf.branch_name = $3
			and nf.source_path = ofile.source_path
			and ofile.reconciled_source_file_version_id = (
				select id
				from repository_source_file_versions
				where repository_source_file_id = ofile.id
				order by created_at desc, id desc
				limit 1
			)`, projectID, fromName, toName); err != nil {
		return err
	}
	// One statement copies the strings with their translations, so both come from the same moment. An
	// edit on the parent that commits meanwhile comes whole with the next sync. Counting the copied
	// strings writes them, and logs them, before their translations. Joining them would compare each
	// with every other: PostgreSQL expects one row when it has no statistics for the parent's strings.
	_, err := db.Exec(ctx, `
		with source as materialized (
			select k.id as source_id, gen_random_uuid() as id, nf.id as file_id
			from project_translation_keys k
			left join repository_source_files ofile on ofile.id = k.repository_source_file_id
			left join repository_source_files nf
				on nf.project_id = k.project_id and nf.branch_name = $3 and nf.source_path = ofile.source_path
			where k.project_id = $1 and k.branch_name = $2
		), copied as (
			insert into project_translation_keys (
				id, organization_id, project_id, repository_source_file_id, key, branch_name,
				source_text, normalized_source_text, imported_source_text, context, context_edited_at, type,
				plural_category, plural_target_only,
				max_length, position, tags, design_url, is_hidden, hidden_by_sync_at, metadata, inline_tags,
				branch_base_source_text, source_approved_at, source_approved_by_user_id
			)
			select s.id, k.organization_id, k.project_id, s.file_id, k.key, $3,
				k.source_text, k.normalized_source_text, k.imported_source_text, k.context, k.context_edited_at, k.type,
				k.plural_category, k.plural_target_only,
				k.max_length, k.position, k.tags, k.design_url, k.is_hidden, k.hidden_by_sync_at, k.metadata, k.inline_tags,
				k.source_text, k.source_approved_at, k.source_approved_by_user_id
			from source s
			join project_translation_keys k on k.id = s.source_id
			returning id
		)
		insert into project_translations (
			organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin, metadata,
			reviewed_by_user_id, reviewed_at, source_outdated, branch_base_text, branch_base_status
		)
		select t.organization_id, t.project_id, s.id, t.target_locale, t.text, t.status, t.provenance, t.origin, t.metadata,
			t.reviewed_by_user_id, t.reviewed_at, t.source_outdated, t.text, t.status
		from source s
		join project_translations t on t.translation_key_id = s.source_id
		where (select count(*) from copied) > 0`, projectID, fromName, toName)
	return err
}

// positionedKey is a string with its place in its file, from 1.
type positionedKey struct {
	id       string
	key      string
	position int
}

// placeAddedKeys gives the strings a merge or sync added to a file their place in it. added maps
// each key to its id on the target.
func placeAddedKeys(ctx context.Context, db DB, projectID, targetBranch, path string, source []positionedKey, added map[string]string) error {
	target, total, err := loadPositionedKeys(ctx, db, projectID, targetBranch, path)
	if err != nil {
		return err
	}
	// The target's own strings have no order, as on a branch made before branches copied it.
	// Placed strings would jump ahead of them, so these stay unordered too.
	if len(target) == 0 && total > len(added) {
		return nil
	}
	moved := positionsWithAdded(source, target, added)
	if len(moved) == 0 {
		return nil
	}
	ids := make([]string, len(moved))
	positions := make([]int, len(moved))
	for i, key := range moved {
		ids[i], positions[i] = key.id, key.position
	}
	// A new place is not an edit, so updated_at stays: diffKeySnapshots compares it with the cut.
	if _, err := db.Exec(ctx, `
		update project_translation_keys k
		set position = placed.position
		from unnest($1::uuid[], $2::int[]) as placed(id, position)
		where k.id = placed.id`, ids, positions); err != nil {
		return fmt.Errorf("place added branch keys: %w", err)
	}
	return nil
}

// positionedSnapshots returns the strings of a file that have a place, in order, as they were read.
func positionedSnapshots(snapshots []keySnapshot, path string) []positionedKey {
	keys := []positionedKey{}
	for _, snap := range snapshots {
		if snap.position != nil && snap.sourcePath != nil && *snap.sourcePath == path {
			keys = append(keys, positionedKey{id: snap.id, key: snap.key, position: *snap.position})
		}
	}
	slices.SortFunc(keys, func(a, b positionedKey) int {
		return cmp.Or(cmp.Compare(a.position, b.position), cmp.Compare(a.key, b.key), cmp.Compare(a.id, b.id))
	})
	return keys
}

// loadPositionedKeys returns the strings of a file on a branch that have a place, in order, and
// how many strings the file has in all.
func loadPositionedKeys(ctx context.Context, db DB, projectID, branchName, path string) ([]positionedKey, int, error) {
	rows, err := db.Query(ctx, `
		select k.id::text, k.key, k.position
		from project_translation_keys k
		join repository_source_files f on f.id = k.repository_source_file_id
		where f.project_id = $1 and f.branch_name = $2 and f.source_path = $3
		order by k.position, k.key, k.id`, projectID, branchName, path)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	keys := []positionedKey{}
	total := 0
	for rows.Next() {
		var key positionedKey
		var position *int
		if err := rows.Scan(&key.id, &key.key, &position); err != nil {
			return nil, 0, err
		}
		total++
		if position != nil {
			key.position = *position
			keys = append(keys, key)
		}
	}
	return keys, total, rows.Err()
}

// positionsWithAdded puts each added string after the string it follows on the source branch, or
// first when it follows none the target has. The target's strings keep their order, and move down
// only where there is no gap. It returns the strings whose position is new. source and target are
// in order; added strings the source has no place for are left out.
func positionsWithAdded(source, target []positionedKey, added map[string]string) []positionedKey {
	onTarget := make(map[string]bool, len(target))
	for _, key := range target {
		onTarget[key.key] = true
	}
	first := []positionedKey{}
	after := map[string][]positionedKey{}
	previous := ""
	hasPrevious := false
	for _, key := range source {
		if id, ok := added[key.key]; ok {
			placed := positionedKey{id: id, key: key.key}
			if hasPrevious {
				after[previous] = append(after[previous], placed)
			} else {
				first = append(first, placed)
			}
		} else if onTarget[key.key] {
			previous, hasPrevious = key.key, true
		}
	}
	moved := []positionedKey{}
	last := 0
	place := func(key positionedKey) {
		position := max(key.position, last+1)
		last = position
		if position != key.position {
			key.position = position
			moved = append(moved, key)
		}
	}
	for _, key := range first {
		place(key)
	}
	for _, key := range target {
		place(key)
		for _, next := range after[key.key] {
			place(next)
		}
	}
	return moved
}

// branchKeyPairs pairs strings of two branches that have the same file path and key: from[i] is the
// id on one branch and to[i] the id on the other.
type branchKeyPairs struct {
	from, to [][16]byte
}

// branchKeyPairsSQL is the pairs given as the parameters $1 and $2.
const branchKeyPairsSQL = `select * from unnest($1::uuid[], $2::uuid[]) as pair(from_key_id, to_key_id)`

// loadBranchKeyPairs pairs the strings here, not with a join. PostgreSQL knows nothing about a branch
// made or filled a moment ago and expects it to have one string, so it compares each string of one
// branch with every string of the other. That takes minutes on a large project.
func loadBranchKeyPairs(ctx context.Context, db DB, projectID, fromName, toName string) (branchKeyPairs, error) {
	rows, err := db.Query(ctx, `
		select k.id, k.branch_name = $3, f.source_path, k.key
		from project_translation_keys k
		left join repository_source_files f on f.id = k.repository_source_file_id
		where k.project_id = $1 and k.branch_name in ($2, $3)`, projectID, fromName, toName)
	if err != nil {
		return branchKeyPairs{}, fmt.Errorf("pair branch keys: %w", err)
	}
	defer rows.Close()
	// Both branches can be large, so this holds no text.
	type stringOnBranch struct{ id, identity [16]byte }
	from, to := []stringOnBranch{}, []stringOnBranch{}
	for rows.Next() {
		var key string
		var onTo bool
		var path *string
		var found stringOnBranch
		if err := rows.Scan(&found.id, &onTo, &path, &key); err != nil {
			return branchKeyPairs{}, fmt.Errorf("pair branch keys: %w", err)
		}
		found.identity = identityDigest(path, key)
		if onTo {
			to = append(to, found)
		} else {
			from = append(from, found)
		}
	}
	if err := rows.Err(); err != nil {
		return branchKeyPairs{}, fmt.Errorf("pair branch keys: %w", err)
	}
	slices.SortFunc(to, func(a, b stringOnBranch) int { return slices.Compare(a.identity[:], b.identity[:]) })
	pairs := branchKeyPairs{from: make([][16]byte, 0, len(from)), to: make([][16]byte, 0, len(from))}
	for _, key := range from {
		first, _ := slices.BinarySearchFunc(to, key.identity, func(other stringOnBranch, identity [16]byte) int {
			return slices.Compare(other.identity[:], identity[:])
		})
		// Strings in no file can share a key.
		for _, other := range to[first:] {
			if other.identity != key.identity {
				break
			}
			pairs.from = append(pairs.from, key.id)
			pairs.to = append(pairs.to, other.id)
		}
	}
	return pairs, nil
}

// rebaseBranch records the parent's values as the branch's base after a sync, so the next merge or
// sync compares against what both sides now share. parentKeys are the values the sync copied, not
// the parent's current ones: a change the parent made since would otherwise read as already synced,
// and the branch's older value as a change to merge over it. branchKeys are the branch's keys before
// the sync; only bases that differ are written.
//
// A locked translation the branch did not change keeps its base: the sync skipped the parent's
// newer one, and taking that as the base would make the old text look like the branch's own change.
func rebaseBranch(ctx context.Context, db DB, projectID, branchName string, parentKeys, branchKeys []keySnapshot) error {
	before := make(map[string]keySnapshot, len(branchKeys))
	for _, key := range branchKeys {
		before[keyIdentity(key.sourcePath, key.key)] = key
	}
	var keyPaths, textPaths []*string
	var keys, sourceTexts, textKeys, locales []string
	var texts, statuses []*string
	addText := func(key keySnapshot, locale string, text, status *string) {
		textPaths = append(textPaths, key.sourcePath)
		textKeys = append(textKeys, key.key)
		locales = append(locales, locale)
		texts = append(texts, text)
		statuses = append(statuses, status)
	}
	for _, parent := range parentKeys {
		branch := before[keyIdentity(parent.sourcePath, parent.key)]
		if branch.baseSourceText == nil || *branch.baseSourceText != parent.sourceText {
			keyPaths = append(keyPaths, parent.sourcePath)
			keys = append(keys, parent.key)
			sourceTexts = append(sourceTexts, parent.sourceText)
		}
		for _, t := range parent.translations {
			held := branch.translation(t.locale)
			if held == nil || held.baseText == nil || *held.baseText != t.text ||
				held.baseStatus == nil || *held.baseStatus != t.status {
				addText(parent, t.locale, &t.text, &t.status)
			}
		}
		// The parent has no translation here, so there is none to share.
		for _, held := range branch.translations {
			if held.baseText != nil && parent.translation(held.locale) == nil {
				addText(parent, held.locale, nil, nil)
			}
		}
	}
	if len(keys) > 0 {
		if _, err := db.Exec(ctx, `
			update project_translation_keys bk
			set branch_base_source_text = v.source_text
			from unnest($3::text[], $4::text[], $5::text[]) as v(source_path, key, source_text)
			where bk.project_id = $1 and bk.branch_name = $2 and bk.key = v.key
				and (select f.source_path from repository_source_files f where f.id = bk.repository_source_file_id)
					is not distinct from v.source_path`,
			projectID, branchName, keyPaths, keys, sourceTexts); err != nil {
			return fmt.Errorf("rebase branch keys: %w", err)
		}
	}
	if len(textKeys) > 0 {
		if _, err := db.Exec(ctx, `
			update project_translations bt
			set branch_base_text = v.text, branch_base_status = v.status::project_translation_status
			from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
				as v(source_path, key, locale, text, status)
			join project_translation_keys bk on bk.project_id = $1 and bk.branch_name = $2 and bk.key = v.key
			left join repository_source_files f on f.id = bk.repository_source_file_id
			where bt.translation_key_id = bk.id and bt.target_locale = v.locale
				and f.source_path is not distinct from v.source_path
				and not (
					bt.branch_base_text is not distinct from bt.text
					and bt.branch_base_status is not distinct from bt.status
					and exists (
						select 1 from project_cat_segment_locks l
						where l.organization_id = bt.organization_id and l.project_id = bt.project_id
							and l.external_string_id = bt.translation_key_id::text and l.target_locale = bt.target_locale
					)
				)`,
			projectID, branchName, textPaths, textKeys, locales, texts, statuses); err != nil {
			return fmt.Errorf("rebase branch translations: %w", err)
		}
	}
	return nil
}

// moveBranchHistory moves a merged branch's revisions, comments, issue links and activity onto the
// matching strings of the target, and its localized images and videos onto the matching files,
// before the branch's content is deleted, so they stay with the target.
func moveBranchHistory(ctx context.Context, db DB, projectID, branchName, targetName string, pairs branchKeyPairs) error {
	if _, err := db.Exec(ctx, `
		with pairs as (`+branchKeyPairsSQL+`)
		update project_translation_revisions r
		set translation_id = tt.id, translation_key_id = tt.translation_key_id
		from pairs p
		join project_translations bt on bt.translation_key_id = p.from_key_id
		join project_translations tt on tt.translation_key_id = p.to_key_id and tt.target_locale = bt.target_locale
		where r.translation_id = bt.id`, pairs.from, pairs.to); err != nil {
		return fmt.Errorf("move branch revisions: %w", err)
	}
	if _, err := db.Exec(ctx, `
		with pairs as (`+branchKeyPairsSQL+`)
		update project_translation_comments c
		set translation_key_id = p.to_key_id
		from pairs p
		where c.translation_key_id = p.from_key_id`, pairs.from, pairs.to); err != nil {
		return fmt.Errorf("move branch comments: %w", err)
	}
	if err := moveBranchQueries(ctx, db, projectID, pairs); err != nil {
		return fmt.Errorf("move branch issues: %w", err)
	}
	// The editor's Activity panel finds a string's events by its ID. Only the events of work that
	// moves: a lock or a hidden string on the branch says nothing about the target's string.
	if _, err := db.Exec(ctx, `
		with pairs as (`+branchKeyPairsSQL+`)
		update organization_activity_events e
		set target_id = p.to_key_id::text,
			payload = jsonb_set(e.payload, '{segmentId}', to_jsonb(p.to_key_id::text))
		from pairs p
		join projects on projects.id = $3
		where e.organization_id = projects.organization_id and e.target_kind = 'string_segment'
			and e.payload->>'segmentId' = p.from_key_id::text
			and e.event_type in (
				'string_segment_translation_updated', 'string_segment_approved',
				'string_segment_status_changed', 'string_segment_commented'
			)`, pairs.from, pairs.to, projectID); err != nil {
		return fmt.Errorf("move branch activity: %w", err)
	}
	// A project has one variant per path and locale, whatever the branch, and it goes with the
	// file row it points at.
	for _, table := range []string{"project_image_variants", "project_video_variants"} {
		if _, err := db.Exec(ctx, `
			update `+table+` v
			set repository_source_file_id = tf.id
			from repository_source_files sf
			join repository_source_files tf on tf.project_id = sf.project_id
				and tf.branch_name = $3 and tf.source_path = sf.source_path
			where v.repository_source_file_id = sf.id and sf.project_id = $1 and sf.branch_name = $2`,
			projectID, branchName, targetName); err != nil {
			return fmt.Errorf("move branch %s: %w", table, err)
		}
	}
	return nil
}

// copyAddedFiles gives the target the files uploaded on the branch that no merged string brought
// along, such as an image or a file without strings. A file that has a string from the branch
// point is one the target removed since, so it stays removed.
func copyAddedFiles(ctx context.Context, db DB, source *branchRow, targetBranch string) error {
	rows, err := db.Query(ctx, `
		select sf.source_path
		from repository_source_files sf
		where sf.project_id = $1 and sf.branch_name = $2 and sf.created_at > $4
			and not exists (
				select 1 from repository_source_files tf
				where tf.project_id = sf.project_id and tf.branch_name = $3 and tf.source_path = sf.source_path
			)
			and not exists (
				select 1 from project_translation_keys k
				where k.repository_source_file_id = sf.id and k.branch_base_source_text is not null
			)
		order by sf.source_path`, source.ProjectID, source.Name, targetBranch, source.CreatedAt)
	if err != nil {
		return fmt.Errorf("find files added on the branch: %w", err)
	}
	paths, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("scan files added on the branch: %w", err)
	}
	for _, path := range paths {
		if _, err := copyBranchFile(ctx, db, source.ProjectID, source.Name, path, targetBranch); err != nil {
			return fmt.Errorf("copy file added on the branch: %w", err)
		}
	}
	return nil
}

// copyBranchFile makes a branch's file on the target branch, with its settings and latest
// version, and returns the new file's id. It returns pgx.ErrNoRows when the branch has no such file.
func copyBranchFile(ctx context.Context, db DB, projectID, sourceBranch, sourcePath, targetBranch string) (string, error) {
	var created string
	if err := db.QueryRow(ctx, `
		insert into repository_source_files (
			organization_id, project_id, source_path, branch_name,
			segmentation_settings, segment_edits, message_format, placeholder_patterns, import_settings, is_hidden
		)
		select organization_id, project_id, source_path, $4,
			segmentation_settings, segment_edits, message_format, placeholder_patterns, import_settings, is_hidden
		from repository_source_files
		where project_id = $1 and branch_name = $2 and source_path = $3
		returning id::text`,
		projectID, sourceBranch, sourcePath, targetBranch).Scan(&created); err != nil {
		return "", err
	}
	return created, copyLatestVersion(ctx, db, projectID, sourceBranch, sourcePath, created)
}

func copyLatestVersion(ctx context.Context, db DB, projectID, sourceBranch, sourcePath, targetFileID string) error {
	_, err := db.Exec(ctx, `
		insert into repository_source_file_versions (
			repository_source_file_id, organization_id, project_id, source_path, stored_file_id,
			source_hash, commit_sha, workflow_run_id, uploaded_by_user_id, uploaded_by_api_key_id,
			upload_surface, keep_approved_translations, ingest_state, ingest_error, ingested_at,
			ingest_workflow_run_id, sync_report
		)
		select $4::uuid, v.organization_id, v.project_id, v.source_path, v.stored_file_id,
			v.source_hash, v.commit_sha, v.workflow_run_id, v.uploaded_by_user_id, v.uploaded_by_api_key_id,
			v.upload_surface, v.keep_approved_translations, v.ingest_state, v.ingest_error, v.ingested_at,
			v.ingest_workflow_run_id, v.sync_report
		from repository_source_files f
		join lateral (
			select * from repository_source_file_versions
			where repository_source_file_id = f.id
			order by created_at desc, id desc
			limit 1
		) v on true
		where f.project_id = $1 and f.branch_name = $2 and f.source_path = $3`,
		projectID, sourceBranch, sourcePath, targetFileID)
	if err != nil {
		return err
	}
	_, err = db.Exec(ctx, `
		update repository_source_files target
		set reconciled_source_file_version_id = (
			select id from repository_source_file_versions
			where repository_source_file_id = target.id
			order by created_at desc, id desc
			limit 1
		)
		where target.id = $4::uuid
			and exists (
				select 1
				from repository_source_files source
				join lateral (
					select id from repository_source_file_versions
					where repository_source_file_id = source.id
					order by created_at desc, id desc
					limit 1
				) latest on latest.id = source.reconciled_source_file_version_id
				where source.project_id = $1 and source.branch_name = $2 and source.source_path = $3
			)`,
		projectID, sourceBranch, sourcePath, targetFileID)
	return err
}
