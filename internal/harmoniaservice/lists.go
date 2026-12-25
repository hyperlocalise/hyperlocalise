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
	projectsList    = "projects"
	filesList       = "files"
	tasksList       = "tasks"
	personTasksList = "person-tasks"
	guidelinesList  = "guidelines"
)

// listPollInterval is longer than a status's: nobody waits for a list, and its marks read more rows.
const listPollInterval = 2 * time.Second

// ListAuthorizer holds a list to those who may read it over REST. A list's row only says that
// something changed, so a person who sees part of the list may follow it. A vendor may follow
// their own tasks and nothing else, and those of someone else are closed to everyone.
type ListAuthorizer struct{ Files Authorizer }

func (a ListAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	isPersons := scope.GetKind() == harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS
	actor, err := a.Files.actor(ctx, identity, scope.GetOrganizationId(), isPersons)
	if err != nil {
		return err
	}
	if isPersons {
		if scope.GetUserId() != actor.UserID {
			return harmoniagateway.ErrPermissionDenied
		}
		return nil
	}
	if !actor.CanRead() {
		return harmoniagateway.ErrPermissionDenied
	}
	if scope.GetKind() == harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_FILES {
		_, err = a.Files.nativeProject(ctx, actor, scope.GetProjectId())
	}
	return err
}

// NewListWatcher tells which lists changed. Dozens of places in three codebases write projects,
// files, jobs and guidelines, and none of them logs it, so the watcher compares marks as
// StatusWatcher does.
func NewListWatcher(db contenteditor.DB) *StatusWatcher {
	w := newStatusWatcher(func(ctx context.Context, lists []string) (statusReading, error) {
		return readListMarks(ctx, db, lists)
	}, listPollInterval)
	w.key = listKey
	return w
}

// listKey names a scope's list: its id, and whose it is.
func listKey(scope *harmoniav1.Scope) string {
	organization := scope.GetOrganizationId()
	switch scope.GetKind() {
	case harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS:
		return projectsList + "/" + organization
	case harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS:
		return tasksList + "/" + organization
	case harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS:
		return personTasksList + "/" + organization + "/" + scope.GetUserId()
	case harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_GUIDELINES:
		return guidelinesList + "/" + organization
	default:
		return filesList + "/" + scope.GetProjectId()
	}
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

// accessMarksSQL is who may see which project of the organization o: its grants and teams.
const accessMarksSQL = `
    (select concat(count(*), ':', sum(hashtextextended(concat(g.id, ' ', g.xmin), 0)))
        from project_access_grants g where g.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(m.id, ' ', m.xmin), 0)))
        from team_memberships m join teams t on t.id = m.team_id where t.organization_id = o.id)`

// endedTasksInMark is how many of the tasks that ended count, the last ones to change: as many as
// REST returns in one list.
const endedTasksInMark = "100"

// taskMarkSQL is what a list shows of the job j. While a job runs, its row is written again and
// again to say that it is alive, so only what a list shows of it counts then.
const taskMarkSQL = `concat_ws(' ', j.id, j.status::text, case when j.status <> 'running' then j.xmin::text else concat_ws(' ',
        j.project_id, j.owner_user_id::text, j.owner_team_id::text, j.assignee_type::text, j.due_at::text, j.is_urgent::text) end)`

// managedTaskSQL matches a task (the job j) that was given to a vendor team which the person w
// manages. They follow it also after someone in the team took it.
const managedTaskSQL = `exists (
                select 1 from job_audience_entries e join team_memberships m on m.team_id = e.team_id join teams t on t.id = m.team_id
                where e.job_id = j.id and m.user_id = w.user_id and m.role = 'manager'
                    and t.is_vendor and t.organization_id = w.organization_id)`

// offeredTaskSQL matches a task (the job j) that nobody has and that names the person w or a team of
// theirs, for a role that they have.
const offeredTaskSQL = `(j.owner_user_id is null and j.assignment_mode = 'claim' and exists (
                select 1 from job_audience_entries e
                join organization_memberships o on o.organization_id = w.organization_id and o.user_id = w.user_id
                where e.job_id = j.id and (e.roles is null or o.role = any(e.roles)) and (e.user_id = w.user_id or e.team_id in (
                    select m.team_id from team_memberships m where m.user_id = w.user_id))))`

// listMarksSQL reads the marks of the projects lists of the organizations $1, of the files lists of
// the projects $2, of the tasks of the organizations $3, of the tasks of the people $5 in the
// organizations $4, pair by pair, and of the guidelines of the organizations $6. A row's xmin is
// another one after every write, also by a writer that leaves updated_at alone. The sums do not
// depend on the order of the rows.
//
// Who may see a project depends on its team, on grants and on teams, so those count in the lists of
// projects and tasks. Open jobs count in the lists of projects and files, for the numbers and states shown beside
// them. A new version of a file writes the file's row too.
//
// Tasks leave out the copies of another system's jobs, which no list shows. A person's tasks are
// only the open ones that they have, can take, or manage for their vendor team, with the answers to
// those, their own teams and their own grants: nothing else in the workspace moves that mark, so it
// tells a vendor nothing.
//
// The source of a guideline is checked again and again, so only what a page shows of it counts, and
// not the time of the check.
const listMarksSQL = `
select pg_current_snapshot()::text, '` + projectsList + `', o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(p.id, ' ', p.xmin), 0)))
        from projects p where p.organization_id = o.id and p.source = 'native'),` + accessMarksSQL + `,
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
from unnest($2::text[]) p(id)
union all
select pg_current_snapshot()::text, '` + tasksList + `', o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(` + taskMarkSQL + `, 0)))
        from jobs j where j.organization_id = o.id and j.status in ('queued', 'running', 'waiting_for_review')
            and not exists (select 1 from external_job_details x where x.job_id = j.id)),
    (select concat(count(*), ':', sum(hashtextextended(` + taskMarkSQL + `, 0))) from (
        select e.id, e.status, e.xmin, e.project_id, e.owner_user_id, e.owner_team_id, e.assignee_type, e.due_at, e.is_urgent from jobs e
        where e.organization_id = o.id and e.status not in ('queued', 'running', 'waiting_for_review')
        order by e.updated_at desc, e.id desc limit ` + endedTasksInMark + `) j
        where not exists (select 1 from external_job_details x where x.job_id = j.id)),
    (select concat(count(*), ':', sum(hashtextextended(concat(a.job_id, ' ', a.user_id, ' ', a.xmin), 0)))
        from jobs j join job_task_answers a on a.job_id = j.id
        where j.organization_id = o.id and j.status in ('queued', 'waiting_for_review')),
    (select concat(count(*), ':', sum(hashtextextended(concat(e.id, ' ', e.xmin), 0)))
        from jobs j join job_audience_entries e on e.job_id = j.id
        where j.organization_id = o.id and j.status in ('queued', 'waiting_for_review')),
    (select concat(count(*), ':', sum(hashtextextended(concat_ws(' ', p.id, p.team_id::text, p.name), 0)))
        from projects p where p.organization_id = o.id and p.source = 'native'),` + accessMarksSQL + `))
from unnest($3::uuid[]) o(id)
union all
select pg_current_snapshot()::text, '` + personTasksList + `', concat(w.organization_id, '/', w.user_id), md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(j.id, ' ', j.xmin), 0)))
        from jobs j where j.organization_id = w.organization_id and j.status in ('queued', 'waiting_for_review')
            and not exists (select 1 from external_job_details x where x.job_id = j.id)
            and (j.owner_user_id = w.user_id or ` + offeredTaskSQL + ` or ` + managedTaskSQL + `)),
    (select concat(count(*), ':', sum(hashtextextended(concat(a.job_id, ' ', a.user_id, ' ', a.xmin), 0)))
        from jobs j join job_task_answers a on a.job_id = j.id
        where j.organization_id = w.organization_id and j.status in ('queued', 'waiting_for_review') and ` + managedTaskSQL + `),
    (select concat(count(*), ':', sum(hashtextextended(concat(a.job_id, ' ', a.xmin), 0)))
        from job_task_answers a where a.user_id = w.user_id and a.organization_id = w.organization_id),
    (select concat(count(*), ':', sum(hashtextextended(concat(m.id, ' ', m.xmin), 0)))
        from team_memberships m join teams t on t.id = m.team_id
        where m.user_id = w.user_id and t.organization_id = w.organization_id),
    (select concat(count(*), ':', sum(hashtextextended(concat(g.id, ' ', g.xmin), 0)))
        from project_access_grants g where g.organization_id = w.organization_id and (g.user_id = w.user_id or g.team_id in (
            select m.team_id from team_memberships m where m.user_id = w.user_id)))))
from unnest($4::uuid[], $5::uuid[]) w(organization_id, user_id)
union all
select pg_current_snapshot()::text, '` + guidelinesList + `', o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(d.id, ' ', d.xmin), 0)))
        from guideline_documents d where d.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat_ws(' ', s.document_id, s.url, s.title,
            s.connected_by_workos_user_id, s.incomplete::text, 'error', s.error_code), 0)))
        from guideline_document_sources s where s.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(g.id, ' ', g.xmin), 0)))
        from guideline_document_projects g where g.organization_id = o.id)))
from unnest($6::uuid[]) o(id)`

func readListMarks(ctx context.Context, db contenteditor.DB, lists []string) (statusReading, error) {
	reading := statusReading{marks: make(map[string]map[statusKey]string, len(lists))}
	owners := map[string][]string{projectsList: {}, filesList: {}, tasksList: {}, guidelinesList: {}}
	organizations, people := []string{}, []string{}
	for _, list := range lists {
		id, owner, _ := strings.Cut(list, "/")
		if id == personTasksList {
			organization, person, _ := strings.Cut(owner, "/")
			organizations, people = append(organizations, organization), append(people, person)
			continue
		}
		owners[id] = append(owners[id], owner)
	}
	rows, err := db.Query(ctx, listMarksSQL, owners[projectsList], owners[filesList], owners[tasksList],
		organizations, people, owners[guidelinesList])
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
