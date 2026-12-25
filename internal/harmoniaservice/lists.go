package harmoniaservice

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

// kindList is a list as a whole. sync_changes does not hold it: see NewListWatcher.
const kindList harmoniafeed.EntityKind = "list"

// The ids of the lists, as clients see them.
const (
	projectsList = "projects"
	filesList    = "files"
)

// listPollInterval is longer than a status's: nobody waits for a list, and its marks read more rows.
const listPollInterval = 2 * time.Second

// ListAuthorizer holds a list to those who may read it over REST. A list's row only says that
// something changed, so a person who sees part of the list may follow it. A vendor may not: they
// have no such lists.
type ListAuthorizer struct{ Files Authorizer }

func (a ListAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	actor, err := a.Files.actor(ctx, identity, scope.GetOrganizationId(), false)
	if err != nil {
		return err
	}
	if !actor.CanRead() {
		return harmoniagateway.ErrPermissionDenied
	}
	if scope.GetKind() == harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS {
		return nil
	}
	_, err = a.Files.nativeProject(ctx, actor, scope.GetProjectId())
	return err
}

// NewListWatcher tells which lists changed. About fifty places in three codebases write projects,
// files and jobs, and none of them logs it, so the watcher compares marks as StatusWatcher does.
func NewListWatcher(db contenteditor.DB) *StatusWatcher {
	w := newStatusWatcher(func(ctx context.Context, lists []string) (statusReading, error) {
		return readListMarks(ctx, db, lists)
	}, listPollInterval)
	w.key = listKey
	return w
}

// listKey names a scope's list: its id, and whose it is.
func listKey(scope *harmoniav1.Scope) string {
	if scope.GetKind() == harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS {
		return projectsList + "/" + scope.GetOrganizationId()
	}
	return filesList + "/" + scope.GetProjectId()
}

// ListStore answers with the mark that the watcher read last. A subscriber reads nothing itself:
// every open page of a workspace follows its projects, and all of them hear of a change at once.
type ListStore struct{ Watcher *StatusWatcher }

func (s ListStore) Snapshot(_ context.Context, scope *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	record, cursor, err := s.current(scope)
	if err != nil {
		return "", err
	}
	return cursor, emit([]*harmoniav1.Record{record})
}

func (s ListStore) Changes(_ context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	if len(changes) == 0 {
		return nil, nil
	}
	record, _, err := s.current(scope)
	if err != nil {
		return nil, err
	}
	return []*harmoniav1.Change{{Change: &harmoniav1.Change_Upsert{Upsert: record}}}, nil
}

func (s ListStore) current(scope *harmoniav1.Scope) (*harmoniav1.Record, string, error) {
	list := listKey(scope)
	marks, cursor, ok := s.Watcher.current(list)
	if !ok { // the subscription ended meanwhile
		return nil, "", harmoniafeed.ErrClosed
	}
	id, _, _ := strings.Cut(list, "/")
	return &harmoniav1.Record{Entity: &harmoniav1.Record_ListStatus{ListStatus: &harmoniav1.ListStatus{
		Id: id, Mark: marks[statusKey{kindList, id}],
	}}}, cursor, nil
}

// listMarksSQL reads the marks of the projects lists of the organizations $1, and of the files
// lists of the projects $2. A row's xmin is another one after every write, also by a writer that
// leaves updated_at alone. The sums do not depend on the order of the rows.
//
// Who may see a project depends on grants and teams, so those count in the projects list. Open jobs
// count in both, for the numbers and states shown beside a project and a file. A new version of a
// file writes the file's row too.
const listMarksSQL = `
select pg_current_snapshot()::text, '` + projectsList + `', o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(p.id, ' ', p.xmin), 0)))
        from projects p where p.organization_id = o.id and p.source = 'native'),
    (select concat(count(*), ':', sum(hashtextextended(concat(g.id, ' ', g.xmin), 0)))
        from project_access_grants g where g.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(m.id, ' ', m.xmin), 0)))
        from team_memberships m join teams t on t.id = m.team_id where t.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(j.id, ' ', j.project_id), 0)))
        from jobs j where j.organization_id = o.id and j.status in ('queued', 'running', 'waiting_for_review'))))
from unnest($1::uuid[]) o(id)
union all
select pg_current_snapshot()::text, '` + filesList + `', p.id, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(f.id, ' ', f.xmin), 0)))
        from repository_source_files f where f.project_id = p.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(v.id, ' ', v.ingest_state), 0)))
        from repository_source_file_versions v
        where v.project_id = p.id and v.ingest_state in ('pending', 'ingesting')),
    (select concat(count(*), ':', sum(hashtextextended(concat(j.id, ' ', j.status), 0)))
        from jobs j where j.project_id = p.id and j.status in ('queued', 'running', 'waiting_for_review'))))
from unnest($2::text[]) p(id)`

func readListMarks(ctx context.Context, db contenteditor.DB, lists []string) (statusReading, error) {
	reading := statusReading{marks: make(map[string]map[statusKey]string, len(lists))}
	organizations, projects := []string{}, []string{}
	for _, list := range lists {
		if id, owner, _ := strings.Cut(list, "/"); id == projectsList {
			organizations = append(organizations, owner)
		} else {
			projects = append(projects, owner)
		}
	}
	rows, err := db.Query(ctx, listMarksSQL, organizations, projects)
	if err != nil {
		return reading, fmt.Errorf("read list marks: %w", err)
	}
	var id, owner, mark string
	_, err = pgx.ForEachRow(rows, []any{&reading.cursor, &id, &owner, &mark}, func() error {
		reading.marks[id+"/"+owner] = map[statusKey]string{{kindList, id}: mark}
		return nil
	})
	if err != nil {
		return reading, fmt.Errorf("read list marks: %w", err)
	}
	return reading, nil
}
