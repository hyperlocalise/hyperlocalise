package harmoniaservice

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

// kindList is a list as a whole. sync_changes does not hold it: see ListWatcher.
const kindList harmoniafeed.EntityKind = "list"

// The ids of the lists, as clients see them.
const (
	projectsList    = "projects"
	filesList       = "files"
	progressList    = "progress"
	tasksList       = "tasks"
	personTasksList = "person-tasks"
	guidelinesList  = "guidelines"
)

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
	if scope.GetProjectId() != "" {
		_, err = a.Files.nativeProject(ctx, actor, scope.GetProjectId())
	}
	return err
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
type ListStore struct{ Watcher *ListWatcher }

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
	return listStatus(id, marks[statusKey{kindList, id}]), cursor, nil
}

// ProgressStore says that a project's strings or translations changed, and with them the progress of
// its files. The change log has all of those, so the feed carries this, and nothing is polled. The
// mark is where in the log the project is: what changed is not in it.
type ProgressStore struct{ Pool contenteditor.Pool }

func (s ProgressStore) Snapshot(ctx context.Context, _ *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	var cursor string
	if err := s.Pool.QueryRow(ctx, `select pg_current_snapshot()::text`).Scan(&cursor); err != nil {
		return "", fmt.Errorf("read the current snapshot: %w", err)
	}
	return cursor, emit([]*harmoniav1.Record{listStatus(progressList, cursor)})
}

func (s ProgressStore) Changes(_ context.Context, _ *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	if len(changes) == 0 {
		return nil, nil
	}
	mark := strconv.FormatInt(changes[len(changes)-1].Seq, 10)
	return []*harmoniav1.Change{{Change: &harmoniav1.Change_Upsert{Upsert: listStatus(progressList, mark)}}}, nil
}

func listStatus(id, mark string) *harmoniav1.Record {
	return &harmoniav1.Record{Entity: &harmoniav1.Record_ListStatus{ListStatus: &harmoniav1.ListStatus{Id: id, Mark: mark}}}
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

// offeredTaskSQL matches a task (the job j) that nobody has and that an entry of its audience offers
// to the person w, for a role that they have. to picks the entry e by whom it names.
func offeredTaskSQL(to string) string {
	return `j.owner_user_id is null and j.assignment_mode = 'claim' and j.id in (
                select e.job_id from job_audience_entries e
                join organization_memberships o on o.organization_id = w.organization_id and o.user_id = w.user_id
                where ` + to + ` and (e.roles is null or o.role = any(e.roles)))`
}

// personTasksSQL is the open tasks that the person w has, can take, or manages, each once. Every way
// to a task is a lookup of its own, so that it can use the index on its owner or on whom its audience
// names. One condition with "or" can use none of them, and reads every open task of the workspace.
var personTasksSQL = func() string {
	var ways []string
	for _, way := range []string{
		`j.owner_user_id = w.user_id`,
		offeredTaskSQL(`e.user_id = w.user_id`),
		offeredTaskSQL(`e.team_id in (select m.team_id from team_memberships m where m.user_id = w.user_id)`),
		managedTaskSQL,
	} {
		ways = append(ways, `
            select j.id, j.xmin::text as version from jobs j
            where j.organization_id = w.organization_id and j.status in ('queued', 'waiting_for_review') and `+way)
	}
	return strings.Join(ways, `
            union`)
}()

// listMarksSQL reads the marks of lists, by kind: those of the organizations $1, for files those of
// the projects $1, and for a person's tasks those of the people $2 in the organizations $1, pair by
// pair. A row's xmin is another one after every write, also by a writer that leaves updated_at alone. The sums do not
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
var listMarksSQL = map[string]string{
	projectsList: `
select pg_current_snapshot()::text, o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(p.id, ' ', p.xmin), 0)))
        from projects p where p.organization_id = o.id and p.source = 'native'),` + accessMarksSQL + `,
    (select concat(count(*), ':', sum(hashtextextended(concat(j.id, ' ', j.project_id), 0)))
        from jobs j where j.organization_id = o.id and j.status in ('queued', 'running', 'waiting_for_review'))))
from unnest($1::uuid[]) o(id)`,
	filesList: `
select pg_current_snapshot()::text, p.id, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(f.id, ' ', f.xmin), 0)))
        from repository_source_files f where f.project_id = p.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(v.id, ' ', v.ingest_state), 0)))
        from repository_source_file_versions v
        where v.project_id = p.id and v.ingest_state in ('pending', 'ingesting')),
    (select concat(count(*), ':', sum(hashtextextended(concat(j.id, ' ', j.status), 0)))
        from jobs j where j.project_id = p.id and j.status in ('queued', 'running', 'waiting_for_review'))))
from unnest($1::text[]) p(id)`,
	tasksList: `
select pg_current_snapshot()::text, o.id::text, md5(concat_ws('|',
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
from unnest($1::uuid[]) o(id)`,
	personTasksList: `
select pg_current_snapshot()::text, concat(w.organization_id, '/', w.user_id), md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(t.id, ' ', t.version), 0)))
        from (` + personTasksSQL + `) t
        where not exists (select 1 from external_job_details x where x.job_id = t.id)),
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
from unnest($1::uuid[], $2::uuid[]) w(organization_id, user_id)`,
	guidelinesList: `
select pg_current_snapshot()::text, o.id::text, md5(concat_ws('|',
    (select concat(count(*), ':', sum(hashtextextended(concat(d.id, ' ', d.xmin), 0)))
        from guideline_documents d where d.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat_ws(' ', s.document_id, s.url, s.title,
            s.connected_by_workos_user_id, s.incomplete::text, 'error', s.error_code), 0)))
        from guideline_document_sources s where s.organization_id = o.id),
    (select concat(count(*), ':', sum(hashtextextended(concat(g.id, ' ', g.xmin), 0)))
        from guideline_document_projects g where g.organization_id = o.id)))
from unnest($1::uuid[]) o(id)`,
}

// readListMarks reads lists of one kind, by the keys that listKey gives them.
func readListMarks(ctx context.Context, db contenteditor.DB, kind string, lists []string) (statusReading, error) {
	reading := statusReading{marks: make(map[string]map[statusKey]string, len(lists))}
	owners, people := make([]string, 0, len(lists)), []string{}
	for _, list := range lists {
		_, owner, _ := strings.Cut(list, "/")
		if kind == personTasksList {
			organization, person, _ := strings.Cut(owner, "/")
			owner, people = organization, append(people, person)
		}
		owners = append(owners, owner)
	}
	args := []any{owners}
	if kind == personTasksList {
		args = append(args, people)
	}
	rows, err := db.Query(ctx, listMarksSQL[kind], args...)
	if err != nil {
		return reading, fmt.Errorf("read %s list marks: %w", kind, err)
	}
	var owner, mark string
	_, err = pgx.ForEachRow(rows, []any{&reading.cursor, &owner, &mark}, func() error {
		reading.marks[kind+"/"+owner] = map[statusKey]string{{kindList, kind}: mark}
		return nil
	})
	if err != nil {
		return reading, fmt.Errorf("read %s list marks: %w", kind, err)
	}
	return reading, nil
}
