// Package projecttemplate stores project templates: a saved source locale, target locales,
// translation context, team, translation memories, glossaries, content editor settings, and a
// default job template that new native projects start from. go-svc serves templates to the web app and the public API
// serves them to API keys; both go through this package.
package projecttemplate

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/text/language"
)

const (
	MaxNameLength               = 200
	MaxDescriptionLength        = 2_000
	MaxProjectNameLength        = 200
	MaxProjectDescriptionLength = 10_000
	MaxTranslationContextLength = 20_000
	MaxTargetLocales            = 50
	MaxLocaleLength             = 50
	// MaxResources caps the memories and the glossaries a template attaches, each.
	MaxResources = 50
	// MaxTemplates caps the templates a workspace lists in one response.
	MaxTemplates = 500
)

var (
	ErrNotFound  = errors.New("project template not found")
	ErrNameTaken = errors.New("a project template with this name already exists")
)

// ValidationError names the field that failed validation.
type ValidationError struct {
	Field   string
	Message string
}

func (e ValidationError) Error() string { return e.Field + ": " + e.Message }

func invalid(field, message string) error { return ValidationError{Field: field, Message: message} }

// Template is a stored project template.
type Template struct {
	ID                                 string   `json:"id"`
	Name                               string   `json:"name"`
	Description                        string   `json:"description"`
	SourceLocale                       string   `json:"sourceLocale"`
	TargetLocales                      []string `json:"targetLocales"`
	ProjectDescription                 string   `json:"projectDescription"`
	TranslationContext                 string   `json:"translationContext"`
	TeamID                             *string  `json:"teamId"`
	AutomaticallyGroupIdenticalStrings bool     `json:"automaticallyGroupIdenticalStrings"`
	SourceTextEditable                 bool     `json:"sourceTextEditable"`
	SourceReviewRequired               bool     `json:"sourceReviewRequired"`
	ApprovedTranslationsOnSourceChange string   `json:"approvedTranslationsOnSourceChange"`
	// DeliveryRequirement is what new projects ask of a translation before delivering it.
	DeliveryRequirement string                       `json:"deliveryRequirement"`
	Pretranslation      nativeproject.Pretranslation `json:"pretranslation"`
	MemoryIDs           []string                     `json:"memoryIds"`
	// MemoryRoles is each memory's role in new projects, by memory ID. Empty on templates saved
	// before roles: the first active native memory is then working and the rest are reference.
	MemoryRoles          map[string]MemoryRole `json:"memoryRoles"`
	GlossaryIDs          []string              `json:"glossaryIds"`
	DefaultJobTemplateID *string               `json:"defaultJobTemplateId"`
	// QACheckPolicy and QAScoringPolicy are copied to new projects; null keeps the project
	// default. See internal/qapolicy.
	QACheckPolicy   json.RawMessage `json:"qaCheckPolicy"`
	QAScoringPolicy json.RawMessage `json:"qaScoringPolicy"`
	// PlaceholderPatterns are custom placeholder regular expressions copied to new projects.
	PlaceholderPatterns []string  `json:"placeholderPatterns"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

// Fields are a template's editable values.
type Fields struct {
	Name                               string
	Description                        string
	SourceLocale                       string
	TargetLocales                      []string
	ProjectDescription                 string
	TranslationContext                 string
	TeamID                             *string
	AutomaticallyGroupIdenticalStrings bool
	SourceTextEditable                 bool
	SourceReviewRequired               bool
	ApprovedTranslationsOnSourceChange string
	DeliveryRequirement                string
	// Pretranslation's zero value is nativeproject.DefaultPretranslation.
	Pretranslation nativeproject.Pretranslation
	MemoryIDs      []string
	// MemoryRoles holds roles for memories in MemoryIDs only.
	MemoryRoles          map[string]MemoryRole
	GlossaryIDs          []string
	DefaultJobTemplateID *string
	// QACheckPolicy and QAScoringPolicy nil keep the project default.
	QACheckPolicy       json.RawMessage
	QAScoringPolicy     json.RawMessage
	PlaceholderPatterns []string
}

// Fields returns the template's editable values.
func (t Template) Fields() Fields {
	return Fields{
		Name:                               t.Name,
		Description:                        t.Description,
		SourceLocale:                       t.SourceLocale,
		TargetLocales:                      append([]string(nil), t.TargetLocales...),
		ProjectDescription:                 t.ProjectDescription,
		TranslationContext:                 t.TranslationContext,
		TeamID:                             t.TeamID,
		AutomaticallyGroupIdenticalStrings: t.AutomaticallyGroupIdenticalStrings,
		SourceTextEditable:                 t.SourceTextEditable,
		SourceReviewRequired:               t.SourceReviewRequired,
		ApprovedTranslationsOnSourceChange: t.ApprovedTranslationsOnSourceChange,
		DeliveryRequirement:                t.DeliveryRequirement,
		Pretranslation:                     t.Pretranslation,
		MemoryIDs:                          append([]string(nil), t.MemoryIDs...),
		MemoryRoles:                        maps.Clone(t.MemoryRoles),
		GlossaryIDs:                        append([]string(nil), t.GlossaryIDs...),
		DefaultJobTemplateID:               t.DefaultJobTemplateID,
		QACheckPolicy:                      cloneRaw(t.QACheckPolicy),
		QAScoringPolicy:                    cloneRaw(t.QAScoringPolicy),
		PlaceholderPatterns:                append([]string(nil), t.PlaceholderPatterns...),
	}
}

func cloneRaw(raw json.RawMessage) json.RawMessage {
	if raw == nil {
		return nil
	}
	return append(json.RawMessage(nil), raw...)
}

// Nullable is a JSON field that distinguishes absent, null, and a value.
type Nullable[T any] struct {
	Set   bool
	Value *T
}

func (n *Nullable[T]) UnmarshalJSON(raw []byte) error {
	n.Set = true
	if bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		n.Value = nil
		return nil
	}
	var value T
	if err := json.Unmarshal(raw, &value); err != nil {
		return err
	}
	n.Value = &value
	return nil
}

// Body is the JSON body that creates a template, or with absent fields, patches one.
type Body struct {
	Name                               *string                            `json:"name"`
	Description                        *string                            `json:"description"`
	SourceLocale                       *string                            `json:"sourceLocale"`
	TargetLocales                      *[]string                          `json:"targetLocales"`
	ProjectDescription                 *string                            `json:"projectDescription"`
	TranslationContext                 *string                            `json:"translationContext"`
	TeamID                             Nullable[string]                   `json:"teamId"`
	AutomaticallyGroupIdenticalStrings *bool                              `json:"automaticallyGroupIdenticalStrings"`
	SourceTextEditable                 *bool                              `json:"sourceTextEditable"`
	SourceReviewRequired               *bool                              `json:"sourceReviewRequired"`
	ApprovedTranslationsOnSourceChange *string                            `json:"approvedTranslationsOnSourceChange"`
	DeliveryRequirement                *string                            `json:"deliveryRequirement"`
	Pretranslation                     *nativeproject.PretranslationPatch `json:"pretranslation"`
	MemoryIDs                          *[]string                          `json:"memoryIds"`
	MemoryRoles                        *map[string]MemoryRole             `json:"memoryRoles"`
	GlossaryIDs                        *[]string                          `json:"glossaryIds"`
	DefaultJobTemplateID               Nullable[string]                   `json:"defaultJobTemplateId"`
	QACheckPolicy                      Nullable[json.RawMessage]          `json:"qaCheckPolicy"`
	QAScoringPolicy                    Nullable[json.RawMessage]          `json:"qaScoringPolicy"`
	PlaceholderPatterns                *[]string                          `json:"placeholderPatterns"`
}

// Empty reports whether the body sets no field.
func (b Body) Empty() bool {
	return b.Name == nil && b.Description == nil && b.SourceLocale == nil && b.TargetLocales == nil &&
		b.ProjectDescription == nil && b.TranslationContext == nil && !b.TeamID.Set &&
		b.AutomaticallyGroupIdenticalStrings == nil && b.SourceTextEditable == nil && b.SourceReviewRequired == nil &&
		b.ApprovedTranslationsOnSourceChange == nil && b.DeliveryRequirement == nil && b.Pretranslation == nil && b.MemoryIDs == nil && b.MemoryRoles == nil && b.GlossaryIDs == nil &&
		!b.DefaultJobTemplateID.Set && !b.QACheckPolicy.Set && !b.QAScoringPolicy.Set && b.PlaceholderPatterns == nil
}

// ApplyTo returns base with the body's fields set. Create applies a body to Fields{}.
func (b Body) ApplyTo(base Fields) Fields {
	out := base
	if b.Name != nil {
		out.Name = *b.Name
	}
	if b.Description != nil {
		out.Description = *b.Description
	}
	if b.SourceLocale != nil {
		out.SourceLocale = *b.SourceLocale
	}
	if b.TargetLocales != nil {
		out.TargetLocales = *b.TargetLocales
	}
	if b.ProjectDescription != nil {
		out.ProjectDescription = *b.ProjectDescription
	}
	if b.TranslationContext != nil {
		out.TranslationContext = *b.TranslationContext
	}
	if b.TeamID.Set {
		out.TeamID = b.TeamID.Value
	}
	if b.AutomaticallyGroupIdenticalStrings != nil {
		out.AutomaticallyGroupIdenticalStrings = *b.AutomaticallyGroupIdenticalStrings
	}
	if b.SourceTextEditable != nil {
		out.SourceTextEditable = *b.SourceTextEditable
	}
	if b.SourceReviewRequired != nil {
		out.SourceReviewRequired = *b.SourceReviewRequired
	}
	if b.ApprovedTranslationsOnSourceChange != nil {
		out.ApprovedTranslationsOnSourceChange = *b.ApprovedTranslationsOnSourceChange
	}
	if b.DeliveryRequirement != nil {
		out.DeliveryRequirement = *b.DeliveryRequirement
	}
	if b.Pretranslation != nil {
		out.Pretranslation = b.Pretranslation.ApplyTo(withDefaultPretranslation(out.Pretranslation))
	}
	if b.MemoryIDs != nil {
		out.MemoryIDs = *b.MemoryIDs
	}
	if b.MemoryRoles != nil {
		out.MemoryRoles = maps.Clone(*b.MemoryRoles)
	}
	if b.GlossaryIDs != nil {
		out.GlossaryIDs = *b.GlossaryIDs
	}
	if b.DefaultJobTemplateID.Set {
		out.DefaultJobTemplateID = b.DefaultJobTemplateID.Value
	}
	if b.QACheckPolicy.Set {
		out.QACheckPolicy = nil
		if b.QACheckPolicy.Value != nil {
			out.QACheckPolicy = *b.QACheckPolicy.Value
		}
	}
	if b.QAScoringPolicy.Set {
		out.QAScoringPolicy = nil
		if b.QAScoringPolicy.Value != nil {
			out.QAScoringPolicy = *b.QAScoringPolicy.Value
		}
	}
	if b.PlaceholderPatterns != nil {
		out.PlaceholderPatterns = *b.PlaceholderPatterns
	}
	return out
}

// MemoryRole is how new projects use one of the template's memories.
type MemoryRole = nativeproject.MemoryRole

// memoryRolesFor checks roles and keeps those of memories still in memoryIDs, so removing a
// memory drops its role. Every role must be working, master or reference.
func memoryRolesFor(roles map[string]MemoryRole, memoryIDs []string) (map[string]MemoryRole, error) {
	if len(roles) == 0 {
		return nil, nil
	}
	out := make(map[string]MemoryRole, len(roles))
	for _, id := range memoryIDs {
		role, ok := roles[id]
		if !ok {
			continue
		}
		if !nativeproject.ValidMemoryRole(role.Role) {
			return nil, invalid("memoryRoles", "memoryRoles must be working, master or reference")
		}
		if role.Role != projectmemory.RoleMaster {
			role.AutoPromote = true
		}
		out[id] = role
	}
	return out, nil
}

// withDefaultPretranslation treats the zero value as unset.
func withDefaultPretranslation(p nativeproject.Pretranslation) nativeproject.Pretranslation {
	if p == (nativeproject.Pretranslation{}) {
		return nativeproject.DefaultPretranslation()
	}
	return p
}

// CanonicalLocale follows go-svc's project locale rules: underscores become hyphens and the tag
// is canonicalized, so "en_us" becomes "en-US".
func CanonicalLocale(raw string) (string, bool) {
	locale := strings.ReplaceAll(strings.TrimSpace(raw), "_", "-")
	if locale == "" || utf16Length(locale) > MaxLocaleLength {
		return "", false
	}
	tag, err := language.Parse(locale)
	if err != nil || tag == language.Und {
		return "", false
	}
	return tag.String(), true
}

// CanonicalTargetLocales canonicalizes locales, drops case-insensitive duplicates, and rejects an
// empty list, more than 50, or one holding the source locale.
func CanonicalTargetLocales(raw []string, sourceLocale string) ([]string, error) {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		locale, ok := CanonicalLocale(item)
		if !ok {
			return nil, invalid("targetLocales", "targetLocales must hold valid locale tags")
		}
		key := strings.ToLower(locale)
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, locale)
	}
	if len(out) == 0 || len(out) > MaxTargetLocales {
		return nil, invalid("targetLocales", "targetLocales must hold 1 to 50 locales")
	}
	if _, clash := seen[strings.ToLower(sourceLocale)]; clash {
		return nil, invalid("targetLocales", "targetLocales cannot include the source locale")
	}
	return out, nil
}

// Normalize trims and validates fields, canonicalizes locales, and removes duplicate resource IDs.
func Normalize(f Fields) (Fields, error) {
	out := f
	out.Name = strings.TrimSpace(f.Name)
	if out.Name == "" || utf16Length(out.Name) > MaxNameLength {
		return Fields{}, invalid("name", "name must be 1 to 200 characters")
	}
	if utf16Length(f.Description) > MaxDescriptionLength {
		return Fields{}, invalid("description", "description must be at most 2,000 characters")
	}
	if utf16Length(f.ProjectDescription) > MaxProjectDescriptionLength {
		return Fields{}, invalid("projectDescription", "projectDescription must be at most 10,000 characters")
	}
	if utf16Length(f.TranslationContext) > MaxTranslationContextLength {
		return Fields{}, invalid("translationContext", "translationContext must be at most 20,000 characters")
	}
	source, ok := CanonicalLocale(f.SourceLocale)
	if !ok {
		return Fields{}, invalid("sourceLocale", "sourceLocale must be a valid locale tag")
	}
	out.SourceLocale = source
	targets, err := CanonicalTargetLocales(f.TargetLocales, source)
	if err != nil {
		return Fields{}, err
	}
	out.TargetLocales = targets
	if f.TeamID != nil {
		team := strings.TrimSpace(*f.TeamID)
		if _, err := uuid.Parse(team); err != nil {
			return Fields{}, invalid("teamId", "teamId must be a team ID")
		}
		out.TeamID = &team
	}
	if f.DefaultJobTemplateID != nil {
		jobTemplate, err := uuid.Parse(strings.TrimSpace(*f.DefaultJobTemplateID))
		if err != nil {
			return Fields{}, invalid("defaultJobTemplateId", "defaultJobTemplateId must be a job template ID")
		}
		id := jobTemplate.String()
		out.DefaultJobTemplateID = &id
	}
	switch f.ApprovedTranslationsOnSourceChange {
	case "":
		out.ApprovedTranslationsOnSourceChange = nativeproject.SourceChangeNeedsReview
	case nativeproject.SourceChangeStayApproved, nativeproject.SourceChangeNeedsReview:
	default:
		return Fields{}, invalid("approvedTranslationsOnSourceChange", "approvedTranslationsOnSourceChange must be stay_approved or needs_review")
	}
	if f.DeliveryRequirement == "" {
		out.DeliveryRequirement = nativeproject.DeliveryAny
	} else if !nativeproject.ValidDeliveryRequirement(f.DeliveryRequirement) {
		return Fields{}, invalid("deliveryRequirement", "deliveryRequirement must be any, approved, one_review or two_reviews")
	}
	out.Pretranslation = withDefaultPretranslation(f.Pretranslation)
	if out.Pretranslation.Validate() != nil {
		return Fields{}, invalid("pretranslation", "pretranslation.memoryThreshold must be 50 to 100, and lockExactMatches needs confirmExactMatches")
	}
	if out.MemoryIDs, err = uniqueIDs(f.MemoryIDs, "memoryIds"); err != nil {
		return Fields{}, err
	}
	if out.MemoryRoles, err = memoryRolesFor(f.MemoryRoles, out.MemoryIDs); err != nil {
		return Fields{}, err
	}
	if out.GlossaryIDs, err = uniqueIDs(f.GlossaryIDs, "glossaryIds"); err != nil {
		return Fields{}, err
	}
	if out.QACheckPolicy, err = qapolicy.NormalizeCheckPolicyJSON(f.QACheckPolicy); err != nil {
		return Fields{}, invalid("qaCheckPolicy", "qaCheckPolicy must configure every QA check with an error or warning severity, or be null")
	}
	if out.QAScoringPolicy, err = qapolicy.NormalizeScoringPolicyJSON(f.QAScoringPolicy); err != nil {
		return Fields{}, invalid("qaScoringPolicy", "qaScoringPolicy must be a valid QA scoring policy, or null")
	}
	if out.PlaceholderPatterns, err = segmentvalidate.NormalizePlaceholderPatterns(f.PlaceholderPatterns); err != nil {
		return Fields{}, invalid("placeholderPatterns", strings.TrimPrefix(err.Error(), segmentvalidate.ErrInvalidPlaceholderPatterns.Error()+": "))
	}
	return out, nil
}

func uniqueIDs(raw []string, field string) ([]string, error) {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		id, err := uuid.Parse(strings.TrimSpace(item))
		if err != nil {
			return nil, invalid(field, field+" must hold IDs")
		}
		key := id.String()
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, key)
	}
	if len(out) > MaxResources {
		return nil, invalid(field, field+" must hold at most 50 IDs")
	}
	return out, nil
}

// ProjectRequest is a request to create a project, optionally from a template. Fields left nil
// come from the template.
type ProjectRequest struct {
	Name               string    `json:"name"`
	Description        *string   `json:"description"`
	TranslationContext *string   `json:"translationContext"`
	SourceLocale       *string   `json:"sourceLocale"`
	TargetLocales      *[]string `json:"targetLocales"`
	TeamID             *string   `json:"teamId"`
}

// ProjectInput merges the request over the template (nil for none) into a validated project.
func ProjectInput(t *Template, req ProjectRequest) (nativeproject.Input, error) {
	if t == nil {
		return mergeProjectRequest(nativeproject.Input{}, req)
	}
	return ProjectInputFromFields(t.Fields(), req)
}

// ProjectInputFromFields is ProjectInput for values that are not a stored template, such as those
// FromProject reads.
func ProjectInputFromFields(f Fields, req ProjectRequest) (nativeproject.Input, error) {
	pretranslation := withDefaultPretranslation(f.Pretranslation)
	return mergeProjectRequest(nativeproject.Input{
		Description:        f.ProjectDescription,
		TranslationContext: f.TranslationContext,
		SourceLocale:       f.SourceLocale,
		TargetLocales:      f.TargetLocales,
		TeamID:             f.TeamID,
		TeamFromTemplate:   f.TeamID != nil,
		Settings: nativeproject.Settings{
			AutomaticallyGroupIdenticalStrings: f.AutomaticallyGroupIdenticalStrings,
			SourceTextEditable:                 f.SourceTextEditable,
			SourceReviewRequired:               f.SourceReviewRequired,
			ApprovedTranslationsOnSourceChange: f.ApprovedTranslationsOnSourceChange,
			DeliveryRequirement:                f.DeliveryRequirement,
			Pretranslation:                     &pretranslation,
			QACheckPolicy:                      f.QACheckPolicy,
			QAScoringPolicy:                    f.QAScoringPolicy,
			PlaceholderPatterns:                f.PlaceholderPatterns,
		},
		MemoryIDs:            f.MemoryIDs,
		MemoryRoles:          f.MemoryRoles,
		GlossaryIDs:          f.GlossaryIDs,
		DefaultJobTemplateID: f.DefaultJobTemplateID,
	}, req)
}

func mergeProjectRequest(in nativeproject.Input, req ProjectRequest) (nativeproject.Input, error) {
	in.Name = strings.TrimSpace(req.Name)
	if in.Name == "" || utf16Length(in.Name) > MaxProjectNameLength {
		return nativeproject.Input{}, invalid("name", "name must be 1 to 200 characters")
	}
	if req.Description != nil {
		in.Description = *req.Description
	}
	if utf16Length(in.Description) > MaxProjectDescriptionLength {
		return nativeproject.Input{}, invalid("description", "description must be at most 10,000 characters")
	}
	if req.TranslationContext != nil {
		in.TranslationContext = *req.TranslationContext
	}
	if utf16Length(in.TranslationContext) > MaxTranslationContextLength {
		return nativeproject.Input{}, invalid("translationContext", "translationContext must be at most 20,000 characters")
	}
	if req.SourceLocale != nil {
		in.SourceLocale = *req.SourceLocale
	}
	source, ok := CanonicalLocale(in.SourceLocale)
	if !ok {
		return nativeproject.Input{}, invalid("sourceLocale", "sourceLocale must be a valid locale tag")
	}
	in.SourceLocale = source
	if req.TargetLocales != nil {
		in.TargetLocales = *req.TargetLocales
	}
	targets, err := CanonicalTargetLocales(in.TargetLocales, source)
	if err != nil {
		return nativeproject.Input{}, err
	}
	in.TargetLocales = targets
	if req.TeamID != nil {
		team := strings.TrimSpace(*req.TeamID)
		if _, err := uuid.Parse(team); err != nil {
			return nativeproject.Input{}, invalid("teamId", "teamId must be a team ID")
		}
		in.TeamID = &team
		in.TeamFromTemplate = false
	}
	return in, nil
}

// DB is the part of a pgx pool or transaction this package uses.
type DB = nativeproject.DB

const templateColumns = `
	t.id::text, t.name, t.description, t.source_locale, t.target_locales,
	t.project_description, t.translation_context, t.team_id::text,
	t.automatically_group_identical_strings, t.source_text_editable, t.source_review_required,
	t.approved_translations_on_source_change, t.delivery_requirement,
	t.pretranslation_memory_threshold, t.pretranslation_confirm_exact_matches,
	t.pretranslation_lock_exact_matches, t.pretranslation_ai_fill,
	t.pretranslation_strict_terminology, t.pretranslation_memory_examples,
	coalesce((select jsonb_agg(m.memory_id::text order by m.priority, m.memory_id)
		from project_template_memories m where m.template_id = t.id), '[]'::jsonb),
	coalesce((select jsonb_object_agg(m.memory_id::text, jsonb_build_object('role', m.role, 'autoPromote', m.auto_promote))
		from project_template_memories m where m.template_id = t.id and m.role is not null), '{}'::jsonb),
	coalesce((select jsonb_agg(g.glossary_id::text order by g.priority, g.glossary_id)
		from project_template_glossaries g where g.template_id = t.id), '[]'::jsonb),
	t.default_job_template_id::text, t.qa_check_policy, t.qa_scoring_policy, t.placeholder_patterns,
	t.created_at, t.updated_at`

func scan(row pgx.Row) (Template, error) {
	var t Template
	var targets, memories, memoryRoles, glossaries, checkPolicy, scoringPolicy, placeholderPatterns []byte
	if err := row.Scan(&t.ID, &t.Name, &t.Description, &t.SourceLocale, &targets,
		&t.ProjectDescription, &t.TranslationContext, &t.TeamID,
		&t.AutomaticallyGroupIdenticalStrings, &t.SourceTextEditable, &t.SourceReviewRequired,
		&t.ApprovedTranslationsOnSourceChange, &t.DeliveryRequirement,
		&t.Pretranslation.MemoryThreshold, &t.Pretranslation.ConfirmExactMatches,
		&t.Pretranslation.LockExactMatches, &t.Pretranslation.AIFill, &t.Pretranslation.StrictTerminology,
		&t.Pretranslation.MemoryExamples,
		&memories, &memoryRoles, &glossaries,
		&t.DefaultJobTemplateID, &checkPolicy, &scoringPolicy, &placeholderPatterns,
		&t.CreatedAt, &t.UpdatedAt); err != nil {
		return Template{}, err
	}
	t.QACheckPolicy = nullableRaw(checkPolicy)
	t.QAScoringPolicy = nullableRaw(scoringPolicy)
	t.MemoryRoles = map[string]MemoryRole{}
	if err := json.Unmarshal(memoryRoles, &t.MemoryRoles); err != nil {
		return Template{}, fmt.Errorf("decode project template memory roles: %w", err)
	}
	for _, field := range []struct {
		raw  []byte
		into *[]string
	}{{targets, &t.TargetLocales}, {memories, &t.MemoryIDs}, {glossaries, &t.GlossaryIDs}, {placeholderPatterns, &t.PlaceholderPatterns}} {
		if err := json.Unmarshal(field.raw, field.into); err != nil {
			return Template{}, fmt.Errorf("decode project template: %w", err)
		}
		if *field.into == nil {
			*field.into = []string{}
		}
	}
	return t, nil
}

// nullableRaw keeps a stored jsonb value, treating SQL null as no value.
func nullableRaw(raw []byte) json.RawMessage {
	if len(raw) == 0 {
		return nil
	}
	return json.RawMessage(raw)
}

// jsonbArg passes a validated JSON value to a ::jsonb parameter, or SQL null.
func jsonbArg(raw json.RawMessage) any {
	if len(raw) == 0 {
		return nil
	}
	return string(raw)
}

// List returns the workspace's templates by name.
func List(ctx context.Context, db DB, organizationID string) ([]Template, error) {
	rows, err := db.Query(ctx, `select `+templateColumns+`
		from project_templates t where t.organization_id = $1
		order by lower(t.name), t.id limit $2`, organizationID, MaxTemplates)
	if err != nil {
		return nil, fmt.Errorf("list project templates: %w", err)
	}
	defer rows.Close()
	out := []Template{}
	for rows.Next() {
		t, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// Get returns one of the workspace's templates.
func Get(ctx context.Context, db DB, organizationID, templateID string) (Template, error) {
	if _, err := uuid.Parse(templateID); err != nil {
		return Template{}, ErrNotFound
	}
	t, err := scan(db.QueryRow(ctx, `select `+templateColumns+`
		from project_templates t where t.organization_id = $1 and t.id = $2`, organizationID, templateID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Template{}, ErrNotFound
	}
	return t, err
}

// Create validates fields and their resources, and stores a new template.
func Create(ctx context.Context, tx DB, organizationID, userID string, f Fields) (Template, error) {
	f, err := Normalize(f)
	if err != nil {
		return Template{}, err
	}
	if err := checkResources(ctx, tx, organizationID, f, nil); err != nil {
		return Template{}, err
	}
	targets, err := json.Marshal(f.TargetLocales)
	if err != nil {
		return Template{}, err
	}
	placeholders, err := json.Marshal(f.PlaceholderPatterns)
	if err != nil {
		return Template{}, err
	}
	var id string
	err = tx.QueryRow(ctx, `
		insert into project_templates (
			organization_id, created_by_user_id, updated_by_user_id, name, description,
			source_locale, target_locales, project_description, translation_context, team_id,
			automatically_group_identical_strings, source_text_editable,
			approved_translations_on_source_change, default_job_template_id,
			pretranslation_memory_threshold, pretranslation_confirm_exact_matches,
			pretranslation_lock_exact_matches, pretranslation_ai_fill, pretranslation_strict_terminology,
			qa_check_policy, qa_scoring_policy, placeholder_patterns, delivery_requirement, source_review_required,
			pretranslation_memory_examples
		) values ($1,$2,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
			$19::jsonb,$20::jsonb,$21::jsonb,$22,$23,$24)
		returning id::text`,
		organizationID, userID, f.Name, f.Description, f.SourceLocale, targets,
		f.ProjectDescription, f.TranslationContext, f.TeamID,
		f.AutomaticallyGroupIdenticalStrings, f.SourceTextEditable, f.ApprovedTranslationsOnSourceChange,
		f.DefaultJobTemplateID,
		f.Pretranslation.MemoryThreshold, f.Pretranslation.ConfirmExactMatches,
		f.Pretranslation.LockExactMatches, f.Pretranslation.AIFill, f.Pretranslation.StrictTerminology,
		jsonbArg(f.QACheckPolicy), jsonbArg(f.QAScoringPolicy), placeholders, f.DeliveryRequirement, f.SourceReviewRequired,
		f.Pretranslation.MemoryExamples,
	).Scan(&id)
	if isUniqueViolation(err) {
		return Template{}, ErrNameTaken
	}
	if err != nil {
		return Template{}, fmt.Errorf("insert project template: %w", err)
	}
	if err := writeResources(ctx, tx, id, f); err != nil {
		return Template{}, err
	}
	return Get(ctx, tx, organizationID, id)
}

// Update replaces a template's fields.
func Update(ctx context.Context, tx DB, organizationID, userID, templateID string, f Fields) (Template, error) {
	if _, err := uuid.Parse(templateID); err != nil {
		return Template{}, ErrNotFound
	}
	f, err := Normalize(f)
	if err != nil {
		return Template{}, err
	}
	var currentJobTemplate *string
	err = tx.QueryRow(ctx, `select default_job_template_id::text from project_templates where organization_id=$1 and id=$2`,
		organizationID, templateID).Scan(&currentJobTemplate)
	if errors.Is(err, pgx.ErrNoRows) {
		return Template{}, ErrNotFound
	}
	if err != nil {
		return Template{}, fmt.Errorf("load project template: %w", err)
	}
	if err := checkResources(ctx, tx, organizationID, f, currentJobTemplate); err != nil {
		return Template{}, err
	}
	targets, err := json.Marshal(f.TargetLocales)
	if err != nil {
		return Template{}, err
	}
	placeholders, err := json.Marshal(f.PlaceholderPatterns)
	if err != nil {
		return Template{}, err
	}
	tag, err := tx.Exec(ctx, `
		update project_templates set
			name=$3, description=$4, source_locale=$5, target_locales=$6::jsonb,
			project_description=$7, translation_context=$8, team_id=$9,
			automatically_group_identical_strings=$10, source_text_editable=$11,
			approved_translations_on_source_change=$12, updated_by_user_id=$13,
			default_job_template_id=$14,
			pretranslation_memory_threshold=$15, pretranslation_confirm_exact_matches=$16,
			pretranslation_lock_exact_matches=$17, pretranslation_ai_fill=$18,
			pretranslation_strict_terminology=$19,
			qa_check_policy=$20::jsonb, qa_scoring_policy=$21::jsonb, placeholder_patterns=$22::jsonb,
			delivery_requirement=$23, source_review_required=$24, pretranslation_memory_examples=$25,
			updated_at=now()
		where organization_id=$1 and id=$2`,
		organizationID, templateID, f.Name, f.Description, f.SourceLocale, targets,
		f.ProjectDescription, f.TranslationContext, f.TeamID,
		f.AutomaticallyGroupIdenticalStrings, f.SourceTextEditable, f.ApprovedTranslationsOnSourceChange, userID,
		f.DefaultJobTemplateID,
		f.Pretranslation.MemoryThreshold, f.Pretranslation.ConfirmExactMatches,
		f.Pretranslation.LockExactMatches, f.Pretranslation.AIFill, f.Pretranslation.StrictTerminology,
		jsonbArg(f.QACheckPolicy), jsonbArg(f.QAScoringPolicy), placeholders, f.DeliveryRequirement, f.SourceReviewRequired,
		f.Pretranslation.MemoryExamples)
	if isUniqueViolation(err) {
		return Template{}, ErrNameTaken
	}
	if err != nil {
		return Template{}, fmt.Errorf("update project template: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Template{}, ErrNotFound
	}
	if err := writeResources(ctx, tx, templateID, f); err != nil {
		return Template{}, err
	}
	return Get(ctx, tx, organizationID, templateID)
}

// Delete removes a template. Projects created from it keep their settings.
func Delete(ctx context.Context, db DB, organizationID, templateID string) error {
	if _, err := uuid.Parse(templateID); err != nil {
		return ErrNotFound
	}
	tag, err := db.Exec(ctx, `delete from project_templates where organization_id=$1 and id=$2`, organizationID, templateID)
	if err != nil {
		return fmt.Errorf("delete project template: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// FromProject returns a native project's settings and attachments as template fields named
// name. The caller checks the actor may read the project.
func FromProject(ctx context.Context, db DB, organizationID, projectID, name string) (Fields, error) {
	var (
		f            Fields
		sourceLocale *string
		targets      []byte
		memories     []byte
		memoryRoles  []byte
		glossaries   []byte
		checkPolicy  []byte
		scoring      []byte
		placeholders []byte
	)
	err := db.QueryRow(ctx, `
		select p.source_locale, p.target_locales, p.description, p.translation_context, p.team_id::text,
			p.automatically_group_identical_strings, p.source_text_editable, p.source_review_required,
			p.approved_translations_on_source_change, p.delivery_requirement,
			p.pretranslation_memory_threshold, p.pretranslation_confirm_exact_matches,
			p.pretranslation_lock_exact_matches, p.pretranslation_ai_fill,
			p.pretranslation_strict_terminology, p.pretranslation_memory_examples,
			coalesce((select jsonb_agg(m.memory_id::text order by m.priority, m.created_at)
				from project_memories m where m.project_id = p.id), '[]'::jsonb),
			coalesce((select jsonb_object_agg(m.memory_id::text, jsonb_build_object(
					'role', case when m.writable then 'working' when m.master_promotion <> 'none' then 'master' else 'reference' end,
					'autoPromote', m.master_promotion <> 'manual'))
				from project_memories m where m.project_id = p.id), '{}'::jsonb),
			coalesce((select jsonb_agg(g.glossary_id::text order by g.priority, g.created_at)
				from project_glossaries g where g.project_id = p.id), '[]'::jsonb),
			(select jt.id::text from job_templates jt
				where jt.id = p.default_job_template_id and jt.organization_id = p.organization_id
					and jt.archived_at is null),
			p.qa_check_policy, p.qa_scoring_policy, p.placeholder_patterns
		from projects p
		where p.organization_id = $1 and p.id = $2 and p.source = 'native'`,
		organizationID, projectID,
	).Scan(&sourceLocale, &targets, &f.ProjectDescription, &f.TranslationContext, &f.TeamID,
		&f.AutomaticallyGroupIdenticalStrings, &f.SourceTextEditable, &f.SourceReviewRequired, &f.ApprovedTranslationsOnSourceChange, &f.DeliveryRequirement,
		&f.Pretranslation.MemoryThreshold, &f.Pretranslation.ConfirmExactMatches,
		&f.Pretranslation.LockExactMatches, &f.Pretranslation.AIFill, &f.Pretranslation.StrictTerminology,
		&f.Pretranslation.MemoryExamples,
		&memories, &memoryRoles, &glossaries, &f.DefaultJobTemplateID, &checkPolicy, &scoring, &placeholders)
	if errors.Is(err, pgx.ErrNoRows) {
		return Fields{}, ErrNotFound
	}
	if err != nil {
		return Fields{}, fmt.Errorf("load project for template: %w", err)
	}
	if sourceLocale != nil {
		f.SourceLocale = *sourceLocale
	}
	for _, field := range []struct {
		raw  []byte
		into *[]string
	}{{targets, &f.TargetLocales}, {memories, &f.MemoryIDs}, {glossaries, &f.GlossaryIDs}, {placeholders, &f.PlaceholderPatterns}} {
		if len(field.raw) == 0 {
			continue
		}
		if err := json.Unmarshal(field.raw, field.into); err != nil {
			return Fields{}, fmt.Errorf("decode project for template: %w", err)
		}
	}
	if err := json.Unmarshal(memoryRoles, &f.MemoryRoles); err != nil {
		return Fields{}, fmt.Errorf("decode project memory roles for template: %w", err)
	}
	// A project's stored QA policy is kept only when it still validates; otherwise the
	// template falls back to the project default rather than failing to save.
	if normalized, err := qapolicy.NormalizeCheckPolicyJSON(checkPolicy); err == nil {
		f.QACheckPolicy = normalized
	}
	if normalized, err := qapolicy.NormalizeScoringPolicyJSON(scoring); err == nil {
		f.QAScoringPolicy = normalized
	}
	if normalized, err := segmentvalidate.NormalizePlaceholderPatterns(f.PlaceholderPatterns); err == nil {
		f.PlaceholderPatterns = normalized
	} else {
		f.PlaceholderPatterns = nil
	}
	f.Name = name
	return f, nil
}

// checkResources checks the template's team, memories, glossaries and job template.
// currentJobTemplate is the job template already stored on the template, if any.
func checkResources(ctx context.Context, db DB, organizationID string, f Fields, currentJobTemplate *string) error {
	if f.TeamID != nil {
		var found string
		err := db.QueryRow(ctx, `select id from teams where id=$1 and organization_id=$2 and not is_vendor`, *f.TeamID, organizationID).Scan(&found)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: %s", nativeproject.ErrTeamNotFound, *f.TeamID)
		}
		if err != nil {
			return err
		}
	}
	for _, id := range f.MemoryIDs {
		var found string
		var native bool
		err := db.QueryRow(ctx, `select id, source='native' from memories where id=$1 and organization_id=$2`, id, organizationID).Scan(&found, &native)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: %s", nativeproject.ErrMemoryNotFound, id)
		}
		if err != nil {
			return err
		}
		if role := f.MemoryRoles[id].Role; !native && role != "" && role != projectmemory.RoleReference {
			return invalid("memoryRoles", "Only a native memory can be a working or master memory")
		}
	}
	for _, id := range f.GlossaryIDs {
		if _, err := nativeproject.CheckGlossary(ctx, db, organizationID, id, f.SourceLocale); err != nil {
			return err
		}
	}
	if f.DefaultJobTemplateID != nil {
		if err := nativeproject.CheckJobTemplate(ctx, db, organizationID, *f.DefaultJobTemplateID, currentJobTemplate); err != nil {
			return err
		}
	}
	return nil
}

func writeResources(ctx context.Context, tx DB, templateID string, f Fields) error {
	if _, err := tx.Exec(ctx, `delete from project_template_memories where template_id=$1`, templateID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from project_template_glossaries where template_id=$1`, templateID); err != nil {
		return err
	}
	for priority, id := range f.MemoryIDs {
		var role *string
		autoPromote := true
		if r, ok := f.MemoryRoles[id]; ok {
			role = &r.Role
			autoPromote = r.AutoPromote
		}
		if _, err := tx.Exec(ctx, `
			insert into project_template_memories (template_id, memory_id, priority, role, auto_promote)
			values ($1,$2,$3,$4,$5)`,
			templateID, id, priority, role, autoPromote); err != nil {
			return err
		}
	}
	for priority, id := range f.GlossaryIDs {
		if _, err := tx.Exec(ctx, `insert into project_template_glossaries (template_id, glossary_id, priority) values ($1,$2,$3)`,
			templateID, id, priority); err != nil {
			return err
		}
	}
	return nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func utf16Length(value string) int {
	n := 0
	for _, r := range value {
		n += len(utf16.Encode([]rune{r}))
	}
	return n
}
