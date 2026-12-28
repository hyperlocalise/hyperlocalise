package nativeproject

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// DB is the part of a pgx pool or transaction this package uses.
type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

const (
	defaultMemoryNameFallback = "Translation memory"
	maxDefaultMemoryNameRunes = 200

	SourceChangeStayApproved = "stay_approved"
	SourceChangeNeedsReview  = "needs_review"

	// What a project asks of a translation before delivering it (projects.delivery_requirement).
	DeliveryAny        = "any"
	DeliveryApproved   = "approved"
	DeliveryOneReview  = "one_review"
	DeliveryTwoReviews = "two_reviews"
)

// ValidDeliveryRequirement is whether projects.delivery_requirement can hold value.
func ValidDeliveryRequirement(value string) bool {
	switch value {
	case DeliveryAny, DeliveryApproved, DeliveryOneReview, DeliveryTwoReviews:
		return true
	}
	return false
}

var (
	// ErrTeamNotFound means the team is not in the workspace, or the actor is not a member.
	ErrTeamNotFound = errors.New("team not found")
	// ErrMemoryNotFound means a translation memory is not in the workspace.
	ErrMemoryNotFound = errors.New("translation memory not found")
	// ErrGlossaryNotFound means a glossary is not in the workspace.
	ErrGlossaryNotFound = errors.New("glossary not found")
	// ErrGlossarySourceLocale means a glossary's source locale differs from the project's.
	ErrGlossarySourceLocale = errors.New("glossary source locale differs from the project source locale")
	// ErrJobTemplateNotFound means a job template is not in the workspace, or is archived.
	ErrJobTemplateNotFound = errors.New("job template not found")
)

// Actor is who creates the project.
type Actor struct {
	OrganizationID string
	UserID         string
	// CanReadAllTeams is true for workspace admins and localization managers, who may put a
	// project in any team and are not added to it.
	CanReadAllTeams bool
}

// Settings are the content editor settings a project starts with. The zero value is the
// project defaults.
type Settings struct {
	AutomaticallyGroupIdenticalStrings bool
	SourceTextEditable                 bool
	// SourceReviewRequired asks for source text to be approved before it is translated.
	SourceReviewRequired bool
	// ApprovedTranslationsOnSourceChange is SourceChangeStayApproved or SourceChangeNeedsReview
	// (or "", which means SourceChangeNeedsReview).
	ApprovedTranslationsOnSourceChange string
	// DeliveryRequirement is a Delivery constant (or "", which means DeliveryAny).
	DeliveryRequirement string
	// Pretranslation nil is DefaultPretranslation.
	Pretranslation *Pretranslation
	// QACheckPolicy and QAScoringPolicy are validated JSON policies (see internal/qapolicy).
	// Nil keeps the column defaults.
	QACheckPolicy   json.RawMessage
	QAScoringPolicy json.RawMessage
	// PlaceholderPatterns are validated custom placeholder regular expressions.
	PlaceholderPatterns []string
}

// Input is a validated native project. Locales must already be canonical, and the source locale
// must not be a target locale.
type Input struct {
	Name               string
	Description        string
	TranslationContext string
	SourceLocale       string
	TargetLocales      []string
	// TeamID nil puts the project in the actor's first team, creating a default team if the
	// workspace has none.
	TeamID *string
	// TeamFromTemplate marks TeamID as a template's team, not one the actor asked for. When the
	// actor may not use that team, the project goes to their first team instead of failing.
	TeamFromTemplate bool
	Settings         Settings
	// MemoryIDs and GlossaryIDs attach in order: the first has the highest priority, and the
	// first memory is the one the project writes to (the others are read-only). With no
	// memories, the project gets its own new, writable translation memory.
	MemoryIDs   []string
	GlossaryIDs []string
	// MemoryRoles sets how the project uses each memory in MemoryIDs, by memory ID. Empty keeps
	// the default above. A memory missing from a non-empty map is a reference memory, and a role
	// the memory cannot take (working or master on an external, draft or archived memory) falls
	// back to reference.
	MemoryRoles map[string]MemoryRole
	// DefaultJobTemplateID is the job template the create-job dialog preselects. An ID that is
	// not an active job template of the workspace is dropped.
	DefaultJobTemplateID *string
	// DueAt is when the whole project is due; nil for no date.
	DueAt *time.Time
}

// Create inserts a native project and its attachments inside tx, and returns its ID. Callers
// check the workspace's project limit and record activity.
func Create(ctx context.Context, tx DB, actor Actor, in Input) (string, error) {
	teamID, err := ResolveTeam(ctx, tx, actor, in.TeamID)
	if in.TeamFromTemplate && errors.Is(err, ErrTeamNotFound) {
		teamID, err = ResolveTeam(ctx, tx, actor, nil)
	}
	if err != nil {
		return "", err
	}
	targetLocalesJSON, err := json.Marshal(in.TargetLocales)
	if err != nil {
		return "", err
	}
	sourceChange := in.Settings.ApprovedTranslationsOnSourceChange
	if sourceChange == "" {
		// A source change takes approval away unless the project chooses to keep it.
		sourceChange = SourceChangeNeedsReview
	}
	delivery := in.Settings.DeliveryRequirement
	if delivery == "" {
		delivery = DeliveryAny
	}
	pretranslation := DefaultPretranslation()
	if in.Settings.Pretranslation != nil {
		pretranslation = *in.Settings.Pretranslation
	}
	if err := pretranslation.Validate(); err != nil {
		return "", err
	}

	projectID := "project_" + uuid.NewString()
	createdID, err := InsertWithAllocatedIdentifier(ctx, tx, actor.OrganizationID, in.Name,
		func(ctx context.Context, identifier string) (string, error) {
			var id string
			err := tx.QueryRow(ctx, `
				insert into projects (
					id, organization_id, team_id, created_by_user_id, name, identifier,
					description, translation_context, source, source_locale, target_locales,
					automatically_group_identical_strings, source_text_editable,
					approved_translations_on_source_change, default_job_template_id,
					pretranslation_memory_threshold, pretranslation_confirm_exact_matches,
					pretranslation_lock_exact_matches, pretranslation_ai_fill,
					pretranslation_strict_terminology, delivery_requirement, due_at, source_review_required,
					pretranslation_memory_examples
				) values ($1,$2,$3,$4,$5,$6,$7,$8,'native',$9,$10::jsonb,$11,$12,$13,
					(select jt.id from job_templates jt
						where jt.id::text = $14 and jt.organization_id = $2 and jt.archived_at is null),
					$15,$16,$17,$18,$19,$20,$21,$22,$23)
				on conflict (organization_id, identifier) do nothing
				returning id`,
				projectID, actor.OrganizationID, teamID, actor.UserID, in.Name, identifier,
				in.Description, in.TranslationContext, in.SourceLocale, targetLocalesJSON,
				in.Settings.AutomaticallyGroupIdenticalStrings, in.Settings.SourceTextEditable, sourceChange,
				in.DefaultJobTemplateID,
				pretranslation.MemoryThreshold, pretranslation.ConfirmExactMatches,
				pretranslation.LockExactMatches, pretranslation.AIFill, pretranslation.StrictTerminology,
				delivery, in.DueAt, in.Settings.SourceReviewRequired, pretranslation.MemoryExamples,
			).Scan(&id)
			return id, err
		},
	)
	if err != nil {
		return "", err
	}

	if err := applyQASettings(ctx, tx, createdID, in.Settings); err != nil {
		return "", err
	}

	if err := attachMemories(ctx, tx, actor.OrganizationID, createdID, in.MemoryIDs, in.MemoryRoles); err != nil {
		return "", err
	}
	if err := attachGlossaries(ctx, tx, actor.OrganizationID, createdID, in.SourceLocale, in.GlossaryIDs); err != nil {
		return "", err
	}
	if err := EnsureDefaultMemory(ctx, tx, actor.OrganizationID, createdID, in.Name, actor.UserID); err != nil {
		return "", err
	}

	if !actor.CanReadAllTeams {
		if _, err := tx.Exec(ctx, `
			insert into team_memberships(team_id,user_id,role) values($1,$2,'member')
			on conflict(team_id,user_id) do nothing`,
			teamID, actor.UserID); err != nil {
			return "", err
		}
	}
	if err := EnsureDefaultBranch(ctx, tx, actor.OrganizationID, createdID, actor.UserID); err != nil {
		return "", err
	}
	return createdID, nil
}

// applyQASettings stores the QA check policy, QA scoring policy and placeholder patterns a
// project starts with, for example from a project template. Unset values keep the defaults.
func applyQASettings(ctx context.Context, tx DB, projectID string, settings Settings) error {
	if len(settings.QACheckPolicy) == 0 && len(settings.QAScoringPolicy) == 0 && len(settings.PlaceholderPatterns) == 0 {
		return nil
	}
	var checkPolicy, scoringPolicy, placeholderPatterns any
	if len(settings.QACheckPolicy) > 0 {
		checkPolicy = string(settings.QACheckPolicy)
	}
	if len(settings.QAScoringPolicy) > 0 {
		scoringPolicy = string(settings.QAScoringPolicy)
	}
	if len(settings.PlaceholderPatterns) > 0 {
		encoded, err := json.Marshal(settings.PlaceholderPatterns)
		if err != nil {
			return err
		}
		placeholderPatterns = string(encoded)
	}
	_, err := tx.Exec(ctx, `
		update projects set
			qa_check_policy = coalesce($2::jsonb, qa_check_policy),
			qa_scoring_policy = coalesce($3::jsonb, qa_scoring_policy),
			placeholder_patterns = coalesce($4::jsonb, placeholder_patterns)
		where id = $1`,
		projectID, checkPolicy, scoringPolicy, placeholderPatterns)
	return err
}

// EnsureDefaultBranch creates the `main` version branch when the native project has none.
func EnsureDefaultBranch(ctx context.Context, tx DB, organizationID, projectID, createdByUserID string) error {
	var createdBy any
	if createdByUserID != "" {
		createdBy = createdByUserID
	}
	_, err := tx.Exec(ctx, `
		insert into project_branches (organization_id, project_id, name, is_default, created_by_user_id)
		select $1, $2, $3, true, $4
		where not exists (
			select 1 from project_branches
			where project_id = $2 and name = $3 and status = 'active'
		)`,
		organizationID, projectID, DefaultBranchName, createdBy)
	return err
}

// ResolveTeam returns teamID when the actor may use it, or the actor's first team. A workspace
// with no team gets a default team.
func ResolveTeam(ctx context.Context, tx DB, actor Actor, teamID *string) (string, error) {
	if teamID != nil {
		if _, err := uuid.Parse(*teamID); err != nil {
			return "", ErrTeamNotFound
		}
		var found string
		var err error
		if actor.CanReadAllTeams {
			err = tx.QueryRow(ctx, `select id from teams where id=$1 and organization_id=$2 and not is_vendor`,
				*teamID, actor.OrganizationID).Scan(&found)
		} else {
			err = tx.QueryRow(ctx, `
				select t.id from teams t join team_memberships m on m.team_id=t.id
				where t.id=$1 and t.organization_id=$2 and m.user_id=$3 and not t.is_vendor`,
				*teamID, actor.OrganizationID, actor.UserID).Scan(&found)
		}
		if isNoRows(err) {
			return "", ErrTeamNotFound
		}
		if err != nil {
			return "", err
		}
		return found, nil
	}

	var activeTeamID string
	var err error
	if actor.CanReadAllTeams {
		err = tx.QueryRow(ctx, `select id from teams where organization_id=$1 and not is_vendor order by slug limit 1`,
			actor.OrganizationID).Scan(&activeTeamID)
	} else {
		err = tx.QueryRow(ctx, `
			select t.id from teams t join team_memberships m on m.team_id=t.id
			where t.organization_id=$1 and m.user_id=$2 and not t.is_vendor
			order by t.slug limit 1`,
			actor.OrganizationID, actor.UserID).Scan(&activeTeamID)
	}
	if err == nil {
		return activeTeamID, nil
	}
	if !isNoRows(err) {
		return "", err
	}

	var defaultTeamID string
	err = tx.QueryRow(ctx, `
		insert into teams(organization_id,slug,name) values($1,'default','Default team')
		on conflict(organization_id,slug) do update set slug=excluded.slug
		returning id`,
		actor.OrganizationID).Scan(&defaultTeamID)
	return defaultTeamID, err
}

// CheckJobTemplate returns ErrJobTemplateNotFound unless jobTemplateID is an active job template
// of the workspace. current is the value already stored, which stays valid after its template is
// archived so that saving other fields does not fail.
func CheckJobTemplate(ctx context.Context, db DB, organizationID, jobTemplateID string, current *string) error {
	if _, err := uuid.Parse(jobTemplateID); err != nil {
		return fmt.Errorf("%w: %s", ErrJobTemplateNotFound, jobTemplateID)
	}
	if current != nil && strings.EqualFold(*current, jobTemplateID) {
		return nil
	}
	var found bool
	if err := db.QueryRow(ctx, `
		select exists(select 1 from job_templates
			where id=$1 and organization_id=$2 and archived_at is null)`,
		jobTemplateID, organizationID).Scan(&found); err != nil {
		return err
	}
	if !found {
		return fmt.Errorf("%w: %s", ErrJobTemplateNotFound, jobTemplateID)
	}
	return nil
}

// MemoryRole is how a new project uses one attached translation memory.
type MemoryRole struct {
	// Role is projectmemory.RoleWorking, RoleMaster or RoleReference.
	Role string `json:"role"`
	// AutoPromote, for a master, promotes approved translations when a task chain finishes.
	AutoPromote bool `json:"autoPromote"`
}

// ValidMemoryRole reports whether role names a memory role.
func ValidMemoryRole(role string) bool {
	switch role {
	case projectmemory.RoleWorking, projectmemory.RoleMaster, projectmemory.RoleReference:
		return true
	}
	return false
}

// attachMemories attaches memoryIDs in priority order. With no roles, the first native, active
// memory is writable (working): approved translations and job drafts go into it. The others are
// read-only, searched only. With roles, each memory takes its role. An external, draft or
// archived memory is never written to, so it is never working or master.
func attachMemories(ctx context.Context, tx DB, organizationID, projectID string, memoryIDs []string, roles map[string]MemoryRole) error {
	writablePicked := false
	for priority, memoryID := range memoryIDs {
		var found string
		var canWrite bool
		err := tx.QueryRow(ctx, `select id, source='native' and status='active' from memories where id::text=$1 and organization_id=$2`,
			memoryID, organizationID).Scan(&found, &canWrite)
		if isNoRows(err) {
			return fmt.Errorf("%w: %s", ErrMemoryNotFound, memoryID)
		}
		if err != nil {
			return err
		}
		if len(roles) > 0 {
			writable, masterPromotion := memoryRoleState(roles[memoryID], canWrite)
			if _, err := tx.Exec(ctx, `
				insert into project_memories (organization_id, project_id, memory_id, priority, writable, master_promotion)
				values ($1,$2,$3,$4,$5,$6)
				on conflict (project_id, memory_id) do update set
					priority=excluded.priority, writable=excluded.writable,
					master_promotion=excluded.master_promotion, updated_at=now()`,
				organizationID, projectID, found, priority, writable, masterPromotion); err != nil {
				return err
			}
			continue
		}
		if _, err := tx.Exec(ctx, `
			insert into project_memories (organization_id, project_id, memory_id, priority, writable)
			values ($1,$2,$3,$4,$5)
			on conflict (project_id, memory_id) do update set
				priority=excluded.priority,
				writable=(project_memories.writable or excluded.writable) and project_memories.master_promotion = 'none',
				updated_at=now()`,
			organizationID, projectID, found, priority, canWrite && !writablePicked); err != nil {
			return err
		}
		writablePicked = writablePicked || canWrite
	}
	return nil
}

// memoryRoleState is the stored writable flag and master promotion for a role. A memory that
// cannot be written to is always a reference memory.
func memoryRoleState(role MemoryRole, canWrite bool) (writable bool, masterPromotion string) {
	if !canWrite {
		return false, projectmemory.MasterPromotionNone
	}
	switch role.Role {
	case projectmemory.RoleWorking:
		return true, projectmemory.MasterPromotionNone
	case projectmemory.RoleMaster:
		if role.AutoPromote {
			return false, projectmemory.MasterPromotionAuto
		}
		return false, projectmemory.MasterPromotionManual
	}
	return false, projectmemory.MasterPromotionNone
}

// CheckGlossary returns the glossary's ID, or an error when it cannot attach to a native project
// with this source locale, matching go-svc's glossary attach rules.
func CheckGlossary(ctx context.Context, db DB, organizationID, glossaryID, sourceLocale string) (string, error) {
	var found, glossaryLang string
	err := db.QueryRow(ctx, `
		select id, source_locale from glossaries where id::text=$1 and organization_id=$2`,
		glossaryID, organizationID).Scan(&found, &glossaryLang)
	if isNoRows(err) {
		return "", fmt.Errorf("%w: %s", ErrGlossaryNotFound, glossaryID)
	}
	if err != nil {
		return "", err
	}
	if glossaryLang != sourceLocale {
		return "", fmt.Errorf("%w: %s", ErrGlossarySourceLocale, glossaryID)
	}
	return found, nil
}

func attachGlossaries(ctx context.Context, tx DB, organizationID, projectID, sourceLocale string, glossaryIDs []string) error {
	for priority, glossaryID := range glossaryIDs {
		found, err := CheckGlossary(ctx, tx, organizationID, glossaryID, sourceLocale)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			insert into project_glossaries (organization_id, project_id, glossary_id, priority)
			values ($1,$2,$3,$4)
			on conflict (project_id, glossary_id) do update set priority=excluded.priority, updated_at=now()`,
			organizationID, projectID, found, priority); err != nil {
			return err
		}
	}
	return nil
}

// DefaultMemoryName is the name of the translation memory a new project gets: the project name,
// cut to 200 characters.
func DefaultMemoryName(projectName string) string {
	name := strings.TrimSpace(projectName)
	if name == "" {
		return defaultMemoryNameFallback
	}
	if utf8.RuneCountInString(name) > maxDefaultMemoryNameRunes {
		return string([]rune(name)[:maxDefaultMemoryNameRunes])
	}
	return name
}

// EnsureDefaultMemory gives a project with no translation memory a new one of its own, writable
// so the project's approved translations and job drafts go into it.
func EnsureDefaultMemory(ctx context.Context, tx DB, organizationID, projectID, projectName, createdByUserID string) error {
	var hasMemory bool
	if err := tx.QueryRow(ctx, `select exists(select 1 from project_memories where project_id=$1)`, projectID).Scan(&hasMemory); err != nil {
		return err
	}
	if hasMemory {
		return nil
	}
	var memoryID string
	if err := tx.QueryRow(ctx, `
		insert into memories(organization_id,created_by_user_id,name,description,source)
		values($1,$2,$3,'','native') returning id`,
		organizationID, createdByUserID, DefaultMemoryName(projectName)).Scan(&memoryID); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `
		insert into project_memories(organization_id,project_id,memory_id,priority,writable) values($1,$2,$3,0,true)`,
		organizationID, projectID, memoryID)
	return err
}

func isNoRows(err error) bool {
	return errors.Is(err, pgx.ErrNoRows)
}
