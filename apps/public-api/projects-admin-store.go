package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcetext"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/language"
)

// maxProjectTargetLocales matches maxProjectTargetLocales in the web app.
const maxProjectTargetLocales = 50

const (
	// maxLocaleCodeMappingEntries bounds a project's locale code mapping.
	maxLocaleCodeMappingEntries = 200
	// maxLocaleCodeLength bounds each side of a locale code mapping entry.
	maxLocaleCodeLength = 64
)

var (
	errInvalidTargetLocales = errors.New("invalid target locales")
	errSourceInTargets      = errors.New("source locale is a target locale")
	// errLocaleCodeClash is a mapping that would write two locales to one export folder.
	errLocaleCodeClash = errors.New("locale code mapping clash")
	// localeExportCodePattern is the characters an export locale code may use: safe in paths.
	localeExportCodePattern = regexp.MustCompile(`^[A-Za-z0-9_+.-]{1,64}$`)
)

// validLocaleCodeMapping reports whether mapping has at most 200 entries, each from a non-empty
// project locale of at most 64 characters to an export code of 1 to 64 path-safe characters
// that is not "." and does not contain "..", and no two locales share an export code (compared
// ignoring case and "_" vs "-").
func validLocaleCodeMapping(mapping map[string]string) bool {
	if len(mapping) > maxLocaleCodeMappingEntries {
		return false
	}
	codes := make(map[string]bool, len(mapping))
	for locale, code := range mapping {
		if strings.TrimSpace(locale) != locale || locale == "" || len(locale) > maxLocaleCodeLength ||
			!localeExportCodePattern.MatchString(code) || code == "." || strings.Contains(code, "..") {
			return false
		}
		key := canonicalLocaleCode(code)
		if codes[key] {
			return false
		}
		codes[key] = true
	}
	return true
}

// localeCodesClash reports whether a mapped export code names another of the project's locales,
// which would write both into one folder: mapping fr-CA to "fr-FR" in a project with fr-FR.
func localeCodesClash(mapping map[string]string, targetLocales []string) bool {
	for locale, code := range mapping {
		for _, target := range targetLocales {
			if canonicalLocaleCode(target) == canonicalLocaleCode(locale) {
				continue
			}
			if _, mapped := mapping[target]; mapped {
				continue // that locale is written under its own export code
			}
			if canonicalLocaleCode(target) == canonicalLocaleCode(code) {
				return true
			}
		}
	}
	return false
}

func canonicalLocaleCode(code string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(code), "_", "-"))
}

type projectPatch struct {
	Name               *string
	Description        *string
	TranslationContext *string
	TargetLocales      []string
	// Active archives (false) or restores (true) the project. A restored project must fit
	// the workspace's project limit.
	Active         *bool // Pretranslation sets the pre-translation fields that are not nil.
	Pretranslation *nativeproject.PretranslationPatch
	// LocaleCodeMapping replaces the export code mapping when not nil; an empty map clears it.
	LocaleCodeMapping map[string]string
}

// canonicalLocale follows canonicalizeLocale in the web app, which uses
// Intl.getCanonicalLocales: "en-us" becomes "en-US" and "iw" becomes "he".
func canonicalLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	// Intl rejects underscores and private-use-only tags; x/text accepts them.
	if trimmed == "" || strings.Contains(trimmed, "_") || len(trimmed) > maxLocaleLength {
		return "", false
	}
	tag, err := language.Parse(trimmed)
	if err != nil || tag == language.Und {
		return "", false
	}
	return tag.String(), true
}

// normalizeTargetLocales follows the web app's normalizeTargetLocales: canonical tags, case-
// insensitive duplicates dropped, at most 50, and never the source locale.
func normalizeTargetLocales(raw []string, sourceLocale *string) ([]string, error) {
	seen := map[string]struct{}{}
	locales := make([]string, 0, len(raw))
	for _, item := range raw {
		locale, ok := canonicalLocale(item)
		if !ok {
			return nil, errInvalidTargetLocales
		}
		key := strings.ToLower(locale)
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		locales = append(locales, locale)
	}
	if len(locales) == 0 || len(locales) > maxProjectTargetLocales {
		return nil, errInvalidTargetLocales
	}
	if sourceLocale != nil {
		if _, clash := seen[strings.ToLower(*sourceLocale)]; clash {
			return nil, errSourceInTargets
		}
	}
	return locales, nil
}

// updateProject changes a native project's name, description, translation context, or target
// locales, as the web app's project settings do.
func (s *postgresStore) updateProject(ctx context.Context, actor principal, projectID string, patch projectPatch) (project, error) {
	var updated project
	err := s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		var active bool
		if err := tx.QueryRow(ctx, `SELECT is_active FROM projects WHERE id = $1 FOR UPDATE`, scope.ID).Scan(&active); err != nil {
			return fmt.Errorf("lock project: %w", err)
		}
		set := newSQLFilter("updated_at = now()")
		if patch.Active != nil {
			if *patch.Active && !active {
				if err := s.checkProjectLimit(ctx, tx, actor); err != nil {
					return err
				}
			}
			set.add("is_active = ?", *patch.Active)
		}
		if patch.Name != nil {
			set.add("name = ?", *patch.Name)
		}
		if patch.Description != nil {
			set.add("description = ?", *patch.Description)
		}
		if patch.TranslationContext != nil {
			set.add("translation_context = ?", *patch.TranslationContext)
		}
		if patch.Pretranslation != nil {
			var current nativeproject.Pretranslation
			if err := tx.QueryRow(ctx, `SELECT pretranslation_memory_threshold, pretranslation_confirm_exact_matches,
				pretranslation_lock_exact_matches, pretranslation_ai_fill, pretranslation_strict_terminology
				FROM projects WHERE id = $1`, scope.ID).Scan(
				&current.MemoryThreshold, &current.ConfirmExactMatches, &current.LockExactMatches, &current.AIFill,
				&current.StrictTerminology,
			); err != nil {
				return fmt.Errorf("load pre-translation settings: %w", err)
			}
			next := patch.Pretranslation.ApplyTo(current)
			if err := next.Validate(); err != nil {
				return err
			}
			set.add("pretranslation_memory_threshold = ?", next.MemoryThreshold)
			set.add("pretranslation_confirm_exact_matches = ?", next.ConfirmExactMatches)
			set.add("pretranslation_lock_exact_matches = ?", next.LockExactMatches)
			set.add("pretranslation_ai_fill = ?", next.AIFill)
			set.add("pretranslation_strict_terminology = ?", next.StrictTerminology)
		}
		if patch.LocaleCodeMapping != nil {
			encoded, err := json.Marshal(patch.LocaleCodeMapping)
			if err != nil {
				return fmt.Errorf("encode locale code mapping: %w", err)
			}
			set.add("locale_code_mapping = ?::jsonb", string(encoded))
		}
		// Checked when the mapping changes, so a stored mapping never blocks other edits.
		if patch.LocaleCodeMapping != nil {
			if err := s.checkLocaleCodeMapping(ctx, tx, scope.ID, patch); err != nil {
				return err
			}
		}
		if patch.TargetLocales != nil {
			locales, err := normalizeTargetLocales(patch.TargetLocales, scope.SourceLocale)
			if err != nil {
				return err
			}
			encoded, err := json.Marshal(locales)
			if err != nil {
				return fmt.Errorf("encode target locales: %w", err)
			}
			set.add("target_locales = ?::jsonb", string(encoded))
		}
		args := append(set.args, actor.OrganizationID, scope.ID)
		n := len(set.args)
		if _, err := tx.Exec(ctx, fmt.Sprintf(`UPDATE projects SET %s WHERE organization_id = $%d AND id = $%d`,
			strings.Join(set.conditions, ", "), n+1, n+2), args...); err != nil {
			return fmt.Errorf("update project: %w", err)
		}
		var err error
		updated, err = scanProject(tx.QueryRow(ctx, `SELECT `+projectColumns+` FROM projects p WHERE p.id = $1`, scope.ID))
		if err != nil {
			return err
		}
		// Same event and payload as the web app's project settings PATCH.
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType:  "project_settings_changed",
			TargetID:   scope.ID,
			TargetKind: "project",
			Payload:    map[string]any{"changedFields": patch.changedFields(), "projectId": scope.ID},
		})
	})
	return updated, err
}

// checkLocaleCodeMapping refuses a project update whose mapping, after the update, would write
// one locale into another's export folder.
func (s *postgresStore) checkLocaleCodeMapping(ctx context.Context, tx pgx.Tx, projectID string, patch projectPatch) error {
	var currentTargets []string
	var currentMapping map[string]string
	if err := tx.QueryRow(ctx, `SELECT target_locales, coalesce(locale_code_mapping, '{}'::jsonb) FROM projects WHERE id = $1`,
		projectID).Scan(&currentTargets, &currentMapping); err != nil {
		return fmt.Errorf("load locale code mapping: %w", err)
	}
	targets, mapping := currentTargets, currentMapping
	if patch.TargetLocales != nil {
		targets = patch.TargetLocales
	}
	if patch.LocaleCodeMapping != nil {
		mapping = patch.LocaleCodeMapping
	}
	if localeCodesClash(mapping, targets) {
		return errLocaleCodeClash
	}
	return nil
}

// changedFields names the fields a project update set, as the web app's Object.keys(payload).
func (patch projectPatch) changedFields() []string {
	fields := []string{}
	if patch.Name != nil {
		fields = append(fields, "name")
	}
	if patch.Description != nil {
		fields = append(fields, "description")
	}
	if patch.TranslationContext != nil {
		fields = append(fields, "translationContext")
	}
	if patch.TargetLocales != nil {
		fields = append(fields, "targetLocales")
	}
	if patch.Active != nil {
		fields = append(fields, "active")
	}
	if patch.Pretranslation != nil {
		fields = append(fields, "pretranslation")
	}
	if patch.LocaleCodeMapping != nil {
		fields = append(fields, "localeCodeMapping")
	}
	return fields
}

const maxStringBatchSize = 500

// stringUpsert creates the string with Key in FilePath, or updates the fields that are set.
type stringUpsert struct {
	Key          string
	FilePath     *string
	SourceText   *string
	Context      optionalString
	Type         optionalString
	MaxLength    optionalInt
	Hidden       *bool
	KeepApproved bool
}

type stringBatchResult struct {
	Created int                 `json:"created"`
	Updated int                 `json:"updated"`
	Strings []translationString `json:"strings"`
}

// errStringBatchItem names the batch item a store error came from.
type errStringBatchItem struct {
	index int
	err   error
}

func (e errStringBatchItem) Error() string { return fmt.Sprintf("strings[%d]: %v", e.index, e.err) }
func (e errStringBatchItem) Unwrap() error { return e.err }

var errStringSourceTextRequired = errors.New("sourceText is required to create a string")

// upsertStrings applies the batch in one transaction, so a failing item leaves every string as
// it was. Each item takes the same locks as createString and updateString.
func (s *postgresStore) upsertStrings(ctx context.Context, actor principal, projectID string, items []stringUpsert) (stringBatchResult, error) {
	result := stringBatchResult{Strings: make([]translationString, 0, len(items))}
	err := s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		// Every item is created or matched on the default branch.
		if err := rejectProtectedBranch(ctx, tx, scope, defaultBranchName); err != nil {
			return err
		}
		fileIDs := map[string]*string{}
		for i, item := range items {
			saved, created, err := upsertString(ctx, tx, actor, scope, item, fileIDs)
			if err != nil {
				return errStringBatchItem{index: i, err: err}
			}
			if created {
				result.Created++
			} else {
				result.Updated++
			}
			result.Strings = append(result.Strings, saved)
		}
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType:  "project_strings_updated",
			TargetID:   scope.ID,
			TargetKind: "project",
			Payload: map[string]any{
				"projectId": scope.ID, "created": result.Created, "updated": result.Updated, "itemCount": len(items),
			},
		})
	})
	if err != nil {
		return stringBatchResult{}, err
	}
	return result, nil
}

func upsertString(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, item stringUpsert, fileIDs map[string]*string) (translationString, bool, error) {
	var fileID *string
	if item.FilePath != nil {
		cached, ok := fileIDs[*item.FilePath]
		if !ok {
			id, err := loadDefaultBranchSourceFileID(ctx, tx, actor, scope, *item.FilePath)
			if err != nil {
				return translationString{}, false, err
			}
			cached = &id
			fileIDs[*item.FilePath] = cached
		}
		fileID = cached
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))`,
		"public-api:string:"+scope.ID, item.Key); err != nil {
		return translationString{}, false, fmt.Errorf("lock string key: %w", err)
	}
	var existingID string
	err := tx.QueryRow(ctx, `SELECT id FROM project_translation_keys
		WHERE project_id = $1 AND key = $2 AND repository_source_file_id IS NOT DISTINCT FROM $3::uuid
			AND branch_name = $4
		ORDER BY id LIMIT 1`, scope.ID, item.Key, fileID, defaultBranchName).Scan(&existingID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		if item.SourceText == nil {
			return translationString{}, false, errStringSourceTextRequired
		}
		if !sourcetext.ValidText(*item.SourceText) {
			return translationString{}, false, errSourceTextInvalid
		}
		hidden := item.Hidden != nil && *item.Hidden
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, source_text,
				normalized_source_text, context, type, max_length, is_hidden, imported_source_text
			) VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $5)
			RETURNING id`,
			actor.OrganizationID, scope.ID, fileID, item.Key, *item.SourceText,
			normalizeSourceText(*item.SourceText), item.Context.Value, item.Type.Value, item.MaxLength.Value, hidden,
		).Scan(&id); err != nil {
			if isUniqueViolation(err) {
				return translationString{}, false, errStringKeyConflict
			}
			return translationString{}, false, fmt.Errorf("insert string: %w", err)
		}
		saved, err := loadString(ctx, tx, actor, scope, id)
		return saved, true, err
	case err != nil:
		return translationString{}, false, fmt.Errorf("find string: %w", err)
	}

	if _, err := lockString(ctx, tx, actor, scope, existingID); err != nil {
		return translationString{}, false, err
	}
	current, err := loadString(ctx, tx, actor, scope, existingID)
	if err != nil {
		return translationString{}, false, err
	}
	set := newSQLFilter("updated_at = now()")
	// The API trims what it receives, so surrounding spaces alone are not a change.
	textChanged := item.SourceText != nil && sourceTextChanged(current.SourceText, *item.SourceText)
	if textChanged {
		if !sourcetext.ValidText(*item.SourceText) {
			return translationString{}, false, errSourceTextInvalid
		}
		if err := rejectSourceTextEdit(ctx, tx, actor, scope, existingID); err != nil {
			return translationString{}, false, err
		}
		if err := rejectIfStringLocked(ctx, tx, actor, scope, existingID, ""); err != nil {
			return translationString{}, false, err
		}
		addSourceTextChange(set, *item.SourceText)
	}
	if item.Context.Set {
		set.add("context = ?", item.Context.Value)
	}
	if item.Type.Set {
		set.add("type = ?", item.Type.Value)
	}
	if item.MaxLength.Set {
		set.add("max_length = ?", item.MaxLength.Value)
	}
	if item.Hidden != nil {
		set.add("is_hidden = ?", *item.Hidden)
		set.add("hidden_by_sync_at = ?", nil)
	}
	if len(set.conditions) > 1 {
		args := append(set.args, actor.OrganizationID, scope.ID, existingID)
		n := len(set.args)
		if _, err := tx.Exec(ctx, fmt.Sprintf(`UPDATE project_translation_keys SET %s
			WHERE organization_id = $%d AND project_id = $%d AND id = $%d`,
			strings.Join(set.conditions, ", "), n+1, n+2, n+3), args...); err != nil {
			return translationString{}, false, fmt.Errorf("update string: %w", err)
		}
	}
	if textChanged && scope.SourceChangeNeedsReview && !item.KeepApproved {
		if err := sendApprovedTranslationsToReview(ctx, tx, actor, scope, existingID); err != nil {
			return translationString{}, false, err
		}
	}
	if textChanged && !item.KeepApproved {
		if err := markTranslationsSourceOutdated(ctx, tx, actor.OrganizationID, scope.ID, existingID); err != nil {
			return translationString{}, false, err
		}
	}
	saved, err := loadString(ctx, tx, actor, scope, existingID)
	return saved, false, err
}

// errTeamGlossaryNeedsProject is go-svc's glossary_team_project_required: a team glossary must
// stay attached to at least one native project.
var errTeamGlossaryNeedsProject = errors.New("team glossary needs another native project")

// deleteProject ports go-svc's project delete: only native projects can be deleted, and not the
// last native project a team glossary is attached to. Everything the project holds is removed
// with it.
func (s *postgresStore) deleteProject(ctx context.Context, actor principal, projectID string) error {
	return s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM projects WHERE id = $1 FOR UPDATE`, scope.ID); err != nil {
			return fmt.Errorf("lock project: %w", err)
		}
		// Locked in ID order, so concurrent deletes of projects sharing a glossary cannot deadlock
		// and the second sees the first's delete.
		rows, err := tx.Query(ctx, `SELECT g.id
			FROM glossaries g
			WHERE g.organization_id = $2 AND g.control_level = 'team'
				AND EXISTS (
					SELECT 1 FROM project_glossaries pg
					WHERE pg.glossary_id = g.id AND pg.project_id = $1 AND pg.organization_id = $2
				)
			ORDER BY g.id
			FOR UPDATE`, scope.ID, actor.OrganizationID)
		if err != nil {
			return fmt.Errorf("lock team glossaries: %w", err)
		}
		glossaryIDs, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return fmt.Errorf("lock team glossaries: %w", err)
		}
		for _, glossaryID := range glossaryIDs {
			var nativeCount int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM project_glossaries pg
				JOIN projects p ON p.id = pg.project_id
				WHERE pg.glossary_id = $1 AND p.source = 'native'`, glossaryID).Scan(&nativeCount); err != nil {
				return fmt.Errorf("count glossary projects: %w", err)
			}
			if nativeCount <= 1 {
				return errTeamGlossaryNeedsProject
			}
		}
		tag, err := tx.Exec(ctx, `DELETE FROM projects WHERE organization_id = $1 AND id = $2`, actor.OrganizationID, scope.ID)
		if err != nil {
			return fmt.Errorf("delete project: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errProjectNotFound
		}
		// Same event and payload as go-svc's project delete.
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType:  "project_deleted",
			TargetID:   scope.ID,
			TargetKind: "project",
			Payload:    map[string]any{"resourceId": scope.ID},
		})
	})
}
