package contenteditor

import (
	"context"
	"errors"
	"path"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/jackc/pgx/v5"
)

const (
	MaxHiddenBatch = 200
)

// Editor is the part of the content editor the REST API and Harmonia share: who may open
// a file, and the saves both make. Its pool may be a transaction.
type Editor struct {
	Pool Pool
	// AfterCommit, when set, receives the work that must wait for the caller's transaction, such
	// as asking the web app to email about a notification it has to be able to read. The caller
	// runs it with a pool once the transaction commits, and drops it on a rollback. When nil, the
	// work runs at once.
	AfterCommit func(func(ctx context.Context, db DB))
}

type Actor struct {
	MutationID                                     string // Harmonia operation for sync_changes only.
	UserID, OrganizationID, OrganizationSlug, Role string
	// Vendor is set for a person in a vendor team, who reaches the editor only through open tasks
	// they own (vendor-access.go). Their role decides what they may do there.
	Vendor bool
	// TaskScope is set when the person reaches the project through open tasks they own and not
	// through the team rule (vendor-access.go). The request was already held to those tasks'
	// files and languages; branch is the file branch it named.
	TaskScope *EditorTaskScope
	Branch    string
	// GrantScope is set when the person reaches the project only through project access grants
	// (project-access.go): their edits and approvals are held to the grants' roles and languages.
	GrantScope *ProjectGrantScope
}

func (a Actor) IsVendor() bool {
	return a.Vendor
}

func (a Actor) CanRead() bool {
	// A vendor reaches the editor only through a task: the wrapper lets one in only with a task
	// scope. Within it their role decides, as for anyone.
	if a.IsVendor() && a.TaskScope == nil {
		return false
	}
	switch a.Role {
	case "admin", "localization_manager", "member", "developer", "translator", "reviewer":
		return true
	default:
		return false
	}
}

func (a Actor) CanEdit() bool {
	if a.IsVendor() && a.TaskScope == nil {
		return false
	}
	if !a.roleCanEdit() {
		return false
	}
	// A change that names no language needs edit on every language of the project.
	return a.GrantScope == nil || a.GrantScope.AllowsAllLocales(ProjectGrantEdit)
}

func (a Actor) roleCanEdit() bool {
	switch a.Role {
	case "admin", "localization_manager", "developer", "translator", "reviewer":
		return true
	default:
		return false
	}
}

// CanEditAnyLocale is the first check of a change that names its language, which then also
// calls CanEditLocale.
func (a Actor) CanEditAnyLocale() bool {
	if a.IsVendor() && a.TaskScope == nil {
		return false
	}
	if !a.roleCanEdit() {
		return false
	}
	return a.GrantScope == nil || a.GrantScope.AllowsAny(ProjectGrantEdit)
}

func (a Actor) CanEditLocale(locale string) bool {
	return a.CanEditAnyLocale() && (a.GrantScope == nil || a.GrantScope.AllowsLocale(ProjectGrantEdit, locale))
}

// roleCanApprove is the reviews:approve roles. Translators and developers never approve.
func (a Actor) roleCanApprove() bool {
	switch a.Role {
	case "admin", "localization_manager", "reviewer":
		return true
	default:
		return false
	}
}

// CanApproveLocale needs an approving role, and holds grant-only people to their grants.
func (a Actor) CanApproveLocale(locale string) bool {
	if a.IsVendor() && a.TaskScope == nil {
		return false
	}
	if !a.roleCanApprove() {
		return false
	}
	return a.GrantScope == nil || a.GrantScope.AllowsLocale(ProjectGrantApprove, locale)
}

// CanResolveComment lets the person who started a thread resolve and reopen it, and anyone who
// can approve in its language. An older issue without an author is open to every editor. It is
// judged on the comment's own language, which can differ from the one the editor is open in.
func (a Actor) CanResolveComment(commentType string, authorUserID, parentID *string, locale string) bool {
	// The resolve and reopen routes are closed to someone here only through a task.
	if a.TaskScope != nil || parentID != nil || !a.CanEditLocale(locale) {
		return false
	}
	if authorUserID == nil && commentType == "issue" {
		return true
	}
	return (authorUserID != nil && *authorUserID == a.UserID) || a.CanApproveLocale(locale)
}

// CanEditComment lets people change only their own words. Issues are changed as queries.
func (a Actor) CanEditComment(commentType string, authorUserID *string, locale string) bool {
	return commentType == "comment" && authorUserID != nil && *authorUserID == a.UserID && a.CanEditLocale(locale)
}

// CanDeleteComment is the author, and the people who can delete the comments of several strings at
// once (CanManageSegments), unless they are here through a task.
func (a Actor) CanDeleteComment(commentType string, authorUserID *string, locale string) bool {
	return a.CanEditComment(commentType, authorUserID, locale) ||
		(commentType == "comment" && a.TaskScope == nil && a.CanManageSegments())
}

// SetCommentRights says on a comment what the person asking may do with it.
func (a Actor) SetCommentRights(comment *Comment, locale string) {
	comment.CanResolve = a.CanResolveComment(comment.Type, comment.AuthorUserID, comment.ParentCommentID, locale)
	comment.CanEdit = a.CanEditComment(comment.Type, comment.AuthorUserID, locale)
	comment.CanDelete = a.CanDeleteComment(comment.Type, comment.AuthorUserID, locale)
}

// CanManageSegments is the manager roles: hiding, locking, unlocking and limiting the length of
// strings shape what translators may change, so translators, reviewers and developers do not.
func (a Actor) CanManageSegments() bool {
	if a.IsVendor() {
		return false
	}
	switch a.Role {
	case "admin", "localization_manager":
		return a.grantAllowsManage()
	default:
		return false
	}
}

func (a Actor) CanReviewApprove() bool {
	if !a.roleCanApprove() {
		return false
	}
	return a.GrantScope == nil || a.GrantScope.AllowsAllLocales(ProjectGrantApprove)
}

// grantAllowsManage is false for a grant-only person without a manager grant on every language.
func (a Actor) grantAllowsManage() bool {
	return a.GrantScope == nil || a.GrantScope.AllowsAllLocales(ProjectGrantManage)
}

// HasOrgWideProjectAccess mirrors Hono hasOrganizationWideProjectAccess: the teams:write roles,
// never a vendor.
func (a Actor) HasOrgWideProjectAccess() bool {
	if a.IsVendor() {
		return false
	}
	return a.Role == "admin" || a.Role == "localization_manager"
}

// CanWriteMemories is memories:write: translation memories are shared across projects, so
// deleting an entry from one project's editor is for managers only.
func (a Actor) CanWriteMemories() bool {
	if a.IsVendor() {
		return false
	}
	return (a.Role == "admin" || a.Role == "localization_manager") && a.grantAllowsManage()
}

func (a Actor) CanManageGlossaries() bool {
	return a.Role == "admin" || a.Role == "localization_manager"
}

func (a Actor) CanWriteProjectTeam() bool {
	// A vendor never has the whole workspace, whatever their role (vendor-access.go).
	return !a.Vendor && (a.Role == "admin" || a.Role == "localization_manager")
}

type Project struct {
	ID           string
	Source       string
	SourceLocale string
	TeamID       *string
	TeamName     *string
	TeamSlug     *string
	// ViaTeam is true when the caller reaches all of it org-wide or through its team, not through
	// project access grants alone or an owning team limited to some languages, so the editor
	// need not look the grants up.
	ViaTeam bool
}

type Error struct {
	Status        int
	Code, Message string
	// Details is extra data for the client, sent as "details" when set.
	Details map[string]any
}

func (e *Error) Error() string { return e.Code }

func Failure(status int, code, message string) error {
	return &Error{Status: status, Code: code, Message: message}
}

func MissingProject() error {
	return Failure(404, "project_not_found", "Project not found")
}

func (api *Editor) OwnedProject(ctx context.Context, actor Actor, rawProjectID string) (Project, error) {
	projectID := NormalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return Project{}, MissingProject()
	}
	var project Project
	err := api.Pool.QueryRow(ctx, `
        select p.id, p.source, coalesce(p.source_locale, ''), p.team_id, t.name, t.slug,
               (`+FormatQaProjectTeamAccessSQL(3, 4, 2)+` and ($3 or cardinality(p.owning_team_locales) = 0))
        from projects p
        left join teams t on t.id = p.team_id
        where p.id = $1 and p.organization_id = $2
        and `+FormatProjectReadAccessSQL(3, 4, 2),
		projectID, actor.OrganizationID, actor.CanWriteProjectTeam(), actor.UserID,
	).Scan(&project.ID, &project.Source, &project.SourceLocale, &project.TeamID, &project.TeamName, &project.TeamSlug, &project.ViaTeam)
	if errors.Is(err, pgx.ErrNoRows) {
		return Project{}, MissingProject()
	}
	if err != nil {
		return Project{}, err
	}
	return project, nil
}

// TaskScopedProject is the project for a person who reaches it through open tasks they own,
// with those tasks' files and languages. It returns a nil scope when they own none there.
func (api *Editor) TaskScopedProject(ctx context.Context, actor Actor, rawProjectID string) (Project, *EditorTaskScope, error) {
	projectID := NormalizeDictionaryProjectID(rawProjectID)
	if projectID == "" {
		return Project{}, nil, nil
	}
	scope, err := LoadEditorTaskScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, projectID)
	if err != nil || scope == nil {
		return Project{}, nil, err
	}
	// The team's name is not theirs to see, so it is left out.
	var project Project
	err = api.Pool.QueryRow(ctx, `
        select p.id, p.source, coalesce(p.source_locale, '')
        from projects p
        where p.id = $1 and p.organization_id = $2`,
		projectID, actor.OrganizationID,
	).Scan(&project.ID, &project.Source, &project.SourceLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return Project{}, nil, nil
	}
	if err != nil {
		return Project{}, nil, err
	}
	return project, scope, nil
}

func Trim(value string) string {
	return strings.TrimSpace(value)
}

func IsAllFiles(sourcePath string) bool {
	trimmed := Trim(sourcePath)
	return trimmed == "" || trimmed == "*"
}

func FilenameFromSourcePath(sourcePath string) string {
	base := path.Base(strings.ReplaceAll(sourcePath, "\\", "/"))
	if base == "." || base == "/" || base == "" {
		return sourcePath
	}
	return base
}

// GroupIdentitySQL is what makes strings identical. Media strings only match
// themselves. An Office string also carries its inline tags, because its placeholders record
// only their position: a bold label and an italic one share text but not tags. HTML
// placeholder names already encode their markup, so HTML tags add nothing.
func GroupIdentitySQL(alias string) string {
	officeTags := "case when strpos(" + alias + ".source_text, chr(30) || 'HLOXPH_') > 0 and " + alias + ".inline_tags is not null" +
		" then chr(31) || " + alias + ".inline_tags::text else '' end"
	return "case when " + sourcereview.MediaSQL(alias) + " then 'media:' || " + alias + ".id::text else 'text:' || " + alias + ".source_text || " + officeTags + " end"
}

func ParseUUID(raw string) (string, error) {
	id := Trim(raw)
	if uuid.Validate(id) != nil {
		return "", Failure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	return id, nil
}

func CanonicalID(id string) string {
	parsed, err := uuid.Parse(Trim(id))
	if err != nil {
		return Trim(id)
	}
	return parsed.String()
}
