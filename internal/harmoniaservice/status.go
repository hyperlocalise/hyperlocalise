package harmoniaservice

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// The kinds of status. sync_changes does not hold them: see StatusWatcher.
const (
	kindJob          harmoniafeed.EntityKind = "job"
	kindQARun        harmoniafeed.EntityKind = "qa_run"
	kindSourceImport harmoniafeed.EntityKind = "source_import"
)

// Scopes serves the kinds of scope besides whole files.
func Scopes(files Authorizer, statuses *StatusWatcher, lists *ListWatcher, queriesAllowed PlanCheck) map[harmoniav1.ScopeKind]harmoniagateway.ScopeSource {
	language := LanguageStore{Pool: files.Pool}
	list := harmoniagateway.ScopeSource{
		Authorizer: ListAuthorizer{Files: files},
		Store:      ListStore{Watcher: lists},
		Kinds:      []harmoniafeed.EntityKind{kindList},
		Watch:      lists.Watch,
	}
	return map[harmoniav1.ScopeKind]harmoniagateway.ScopeSource{
		harmoniav1.ScopeKind_SCOPE_KIND_FILE_STRINGS: {
			Authorizer: files,
			Store:      Store{Pool: files.Pool},
			Kinds: []harmoniafeed.EntityKind{
				harmoniafeed.KindTranslation, harmoniafeed.KindTranslationKey,
				harmoniafeed.KindTranslationComment, harmoniafeed.KindSegmentLock,
			},
			Family: harmoniafeed.FamilyEditor,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_FILE_ACTIVITY: {
			Authorizer: files,
			Store:      FileActivityStore{Pool: files.Pool},
			Kinds:      []harmoniafeed.EntityKind{harmoniafeed.KindTranslation, harmoniafeed.KindTranslationKey},
			Family:     harmoniafeed.FamilyEditor,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS: {
			Authorizer: StatusAuthorizer{Files: files},
			Store:      StatusStore{Pool: files.Pool},
			Kinds:      []harmoniafeed.EntityKind{kindJob, kindQARun, kindSourceImport},
			Watch:      statuses.Watch,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES: {
			Authorizer: QueryAuthorizer{Files: files, Allowed: queriesAllowed},
			Store:      QueryStore{Pool: files.Pool},
			Kinds:      []harmoniafeed.EntityKind{harmoniafeed.KindQuery, harmoniafeed.KindQueryReply},
			Family:     harmoniafeed.FamilyQueries,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_LANGUAGE_RESOURCES: {
			Authorizer: LanguageAuthorizer{Files: files},
			Store:      language,
			Kinds:      []harmoniafeed.EntityKind{harmoniafeed.KindGlossaryConcept, harmoniafeed.KindDictionary},
			Family:     harmoniafeed.FamilyLanguage,
			Topics:     language.Topics,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_PROGRESS: {
			Authorizer: ListAuthorizer{Files: files},
			Store:      ProgressStore{Pool: files.Pool},
			Kinds:      []harmoniafeed.EntityKind{harmoniafeed.KindTranslation, harmoniafeed.KindTranslationKey},
			Family:     harmoniafeed.FamilyEditor,
		},
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS:   list,
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_FILES:        list,
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS:      list,
		harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS:         list,
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_GUIDELINES: list,
	}
}

// StatusAuthorizer holds a project status scope to those who reach the whole of a native project:
// its team, or an org-wide role. That is the narrowest of the REST rules for the three kinds of
// row, the QA reports'. Anyone else, such as a vendor or a person with a grant for some
// languages, is refused and keeps polling what they may read.
type StatusAuthorizer struct{ Files Authorizer }

func (a StatusAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	actor, err := a.Files.actor(ctx, identity, scope.GetOrganizationId(), false)
	if err != nil {
		return err
	}
	if !actor.CanRead() {
		return harmoniagateway.ErrPermissionDenied
	}
	project, err := a.Files.nativeProject(ctx, actor, scope.GetProjectId())
	if err != nil {
		return err
	}
	if !project.ViaTeam && !actor.HasOrgWideProjectAccess() {
		return harmoniagateway.ErrPermissionDenied
	}
	return nil
}

// nativeProject is a native project that the person can open, or ErrNotFound.
func (a Authorizer) nativeProject(ctx context.Context, actor contenteditor.Actor, projectID string) (contenteditor.Project, error) {
	project, err := harmoniagateway.SharedInPass(ctx, projectKey{actor.OrganizationID, projectID}, func() (contenteditor.Project, error) {
		return (&contenteditor.Editor{Pool: a.Pool}).OwnedProject(ctx, actor, projectID)
	})
	var missing *contenteditor.Error
	switch {
	case errors.As(err, &missing) && missing.Code == "project_not_found":
		return contenteditor.Project{}, harmoniagateway.ErrNotFound
	case err != nil:
		return contenteditor.Project{}, err
	case project.ID != projectID || project.Source != "native":
		return contenteditor.Project{}, harmoniagateway.ErrNotFound
	}
	return project, nil
}

// StatusStore reads where a project's jobs, QA scans and source file imports stand.
type StatusStore struct{ Pool contenteditor.Pool }

// maxSnapshotStatuses limits each kind in a snapshot. A repository's first sync can leave
// thousands of files waiting, and clients do not need them all: see entities.proto.
const maxSnapshotStatuses = 200

// statusQueries read each kind of status in a project: $1 organization, $2 project. active picks
// what a snapshot holds, and id is the column changes are looked up by.
var statusQueries = []struct {
	kind             harmoniafeed.EntityKind
	sql, active, ids string
}{
	{
		kindJob,
		`select j.id, j.status::text, coalesce(j.workflow_run_id, ''), coalesce((
            select e.id::text from job_events e where e.job_id = j.id
            order by e.created_at desc, e.id desc limit 1), ''), j.updated_at
        from jobs j where j.organization_id = $1::uuid and j.project_id = $2`,
		` and j.status in ('queued', 'running') order by j.updated_at desc`,
		` and j.id = any($3::text[])`,
	},
	{
		kindQARun,
		`select r.id::text, r.status, r.updated_at
        from translation_qa_runs r where r.organization_id = $1::uuid and r.project_id = $2`,
		` and r.status in ('queued', 'running') order by r.created_at desc`,
		` and r.id = any($3::uuid[])`,
	},
	{
		kindSourceImport,
		`select v.id::text, v.repository_source_file_id::text, v.ingest_state::text
        from repository_source_file_versions v where v.organization_id = $1::uuid and v.project_id = $2`,
		` and v.ingest_state in ('pending', 'ingesting') order by v.created_at desc`,
		` and v.id = any($3::uuid[])`,
	},
}

func (s StatusStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	tx, cursor, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	var records []*harmoniav1.Record
	for _, query := range statusQueries {
		read, err := readStatuses(ctx, tx, query.kind, query.sql+query.active+fmt.Sprintf(" limit %d", maxSnapshotStatuses),
			scope.GetOrganizationId(), scope.GetProjectId())
		if err != nil {
			return "", err
		}
		records = append(records, read...)
	}
	for page := range slices.Chunk(records, pageSize) {
		if err := emit(page); err != nil {
			return "", err
		}
	}
	return cursor, tx.Commit(ctx)
}

// Changes sends each status once, as it is now. One that is gone was deleted.
func (s StatusStore) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	rows := map[statusKey]*harmoniav1.Record{}
	for _, query := range statusQueries {
		var wanted []string
		for _, c := range changes {
			if c.Kind == query.kind {
				wanted = append(wanted, c.EntityID)
			}
		}
		if len(wanted) == 0 {
			continue
		}
		read, err := readStatuses(ctx, s.Pool, query.kind, query.sql+query.ids, scope.GetOrganizationId(), scope.GetProjectId(), wanted)
		if err != nil {
			return nil, err
		}
		for _, record := range read {
			rows[statusKey{query.kind, recordID(record)}] = record
		}
	}
	out := make([]*harmoniav1.Change, 0, len(changes))
	for _, c := range changes {
		if record := rows[statusKey{c.Kind, c.EntityID}]; record != nil {
			out = append(out, &harmoniav1.Change{Change: &harmoniav1.Change_Upsert{Upsert: record}})
		} else {
			out = append(out, &harmoniav1.Change{Change: &harmoniav1.Change_Tombstone{Tombstone: &harmoniav1.Tombstone{
				Kind: entityKind(c.Kind), Id: c.EntityID,
			}}})
		}
	}
	return out, nil
}

func readStatuses(ctx context.Context, db contenteditor.DB, kind harmoniafeed.EntityKind, sql string, args ...any) ([]*harmoniav1.Record, error) {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("read %s status: %w", kind, err)
	}
	records, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (*harmoniav1.Record, error) {
		var updatedAt time.Time
		switch kind {
		case kindJob:
			job := &harmoniav1.JobStatus{}
			err := row.Scan(&job.Id, &job.Status, &job.WorkflowRunId, &job.LastEventId, &updatedAt)
			job.UpdatedAt = timestamppb.New(updatedAt)
			return &harmoniav1.Record{Entity: &harmoniav1.Record_JobStatus{JobStatus: job}}, err
		case kindQARun:
			scan := &harmoniav1.QaScanStatus{}
			err := row.Scan(&scan.Id, &scan.Status, &updatedAt)
			scan.UpdatedAt = timestamppb.New(updatedAt)
			return &harmoniav1.Record{Entity: &harmoniav1.Record_QaScanStatus{QaScanStatus: scan}}, err
		case kindSourceImport:
			file := &harmoniav1.SourceImportStatus{}
			err := row.Scan(&file.Id, &file.FileId, &file.State)
			return &harmoniav1.Record{Entity: &harmoniav1.Record_SourceImportStatus{SourceImportStatus: file}}, err
		default:
			return nil, fmt.Errorf("unknown status kind %q", kind)
		}
	})
	if err != nil {
		return nil, fmt.Errorf("read %s status: %w", kind, err)
	}
	return records, nil
}
