package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcetext"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/text/unicode/norm"
)

var (
	errProjectNotFound       = fmt.Errorf("%w: project", errResourceNotFound)
	errStringNotFound        = fmt.Errorf("%w: string", errResourceNotFound)
	errTranslationNotFound   = fmt.Errorf("%w: translation", errResourceNotFound)
	errSourceFileNotFound    = errors.New("source file not found")
	errProjectNotNative      = errors.New("project strings are managed by an external TMS")
	errTooManyCustomMetadata = errors.New("string holds too many custom metadata keys")
	errStringKeyConflict     = errors.New("string key already exists")
	errLocaleNotInProject    = errors.New("locale is not a project target locale")
	errSegmentLocked         = errors.New("segment is locked")
	errSourceReviewPending   = errors.New("source text waits for review")
	errSourceTextNotEditable = errors.New("source text is not editable in this project")
	errSourceTextInvalid     = errors.New("source text holds a control character")
	errSourceTextForbidden   = errors.New("source text of strings in files is edited by admins, localization managers and developers")
	errTranslationTooLong    = errors.New("translation exceeds the string max length")
	errProtectedBranch       = errors.New("branch is protected")
)

type translationString struct {
	ID         string   `json:"id"`
	Key        string   `json:"key"`
	SourceText string   `json:"sourceText"`
	Context    *string  `json:"context"`
	Type       *string  `json:"type"`
	MaxLength  *int     `json:"maxLength"`
	Hidden     bool     `json:"hidden"`
	FilePath   *string  `json:"filePath"`
	Tags       []string `json:"tags"`
	DesignURL  *string  `json:"designUrl"`
	// CustomMetadata is the caller's own text on the string, by key.
	CustomMetadata map[string]string `json:"customMetadata"`
	CreatedAt      time.Time         `json:"createdAt"`
	UpdatedAt      time.Time         `json:"updatedAt"`
}

type translationRecord struct {
	ID               string     `json:"id"`
	StringID         string     `json:"stringId"`
	Key              string     `json:"key"`
	Locale           string     `json:"locale"`
	Text             string     `json:"text"`
	Status           string     `json:"status"`
	Provenance       string     `json:"provenance"`
	Origin           string     `json:"origin"`
	ReviewedByUserID *string    `json:"reviewedByUserId"`
	ReviewedAt       *time.Time `json:"reviewedAt"`
	CreatedAt        time.Time  `json:"createdAt"`
	UpdatedAt        time.Time  `json:"updatedAt"`
}

type localeProgress struct {
	Locale              string `json:"locale"`
	TotalStrings        int    `json:"totalStrings"`
	TranslatedStrings   int    `json:"translatedStrings"`
	ApprovedStrings     int    `json:"approvedStrings"`
	NeedsReviewStrings  int    `json:"needsReviewStrings"`
	TranslationProgress int    `json:"translationProgress"`
	ApprovalProgress    int    `json:"approvalProgress"`
}

type projectLocales struct {
	SourceLocale *string          `json:"sourceLocale"`
	Locales      []localeProgress `json:"locales"`
}

type stringFilters struct {
	Keys      []string
	KeyPrefix string
	Tags      []string
	Search    string
	FilePath  string
	// Branch keeps one version branch's strings. Empty lists every branch's.
	Branch        string
	IncludeHidden bool
	Limit         int
	Offset        int
	// Cursor starts the page after its row instead of at Offset.
	Cursor *listCursor
}

type translationFilters struct {
	Locale        string
	Status        string
	Origin        string
	Keys          []string
	UpdatedSince  *time.Time
	IncludeHidden bool
	Limit         int
	Offset        int
	// Cursor starts the page after its row instead of at Offset.
	Cursor *listCursor
}

type stringCreate struct {
	Key        string
	SourceText string
	Context    *string
	Type       *string
	MaxLength  *int
	Hidden     bool
	FilePath   *string
	// CustomMetadata is stored under `custom` in the key's metadata.
	CustomMetadata map[string]string
}

type stringPatch struct {
	SourceText   *string
	Context      optionalString
	MaxLength    optionalInt
	Hidden       *bool
	KeepApproved bool
	// CustomMetadata is a merge patch: a string sets the key, nil removes it.
	CustomMetadata map[string]*string
}

type translationWrite struct {
	Text   string
	Status string
	// Origin is the caller's own label for who wrote Text. Empty applies the rule for a person's
	// write (translationorigin.Next).
	Origin string
}

// projectScope is the accessible project a nested string or translation request targets.
type projectScope struct {
	ID            string
	Source        string
	SourceLocale  *string
	TargetLocales []string
	// SourceChangeNeedsReview is the project's setting to send approved translations back to
	// review when a string's source text changes.
	SourceChangeNeedsReview bool
	// SourceTextEditable is the project setting that lets source text be edited in the platform;
	// off, a file's next import would replace an edit, so strings in files refuse one.
	SourceTextEditable bool
	// Grant is what the person may do when they reach the project only through project access
	// grants (project-grants.go), or nil when they reach it in full.
	Grant *projectGrantScope
	// LanguageLimit is set by loadProjectScope when the person reaches the project through an
	// owning team limited to some languages: they manage the project as a whole, but read, translate
	// and approve only in those languages. It is nil when no limit applies.
	LanguageLimit *projectGrantScope
}

type queryRower interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func loadProjectScope(ctx context.Context, db queryRower, actor principal, projectID string) (projectScope, error) {
	var scope projectScope
	var targetLocales, grants []byte
	var access owningTeamAccess
	targets := []any{
		&scope.ID, &scope.Source, &scope.SourceLocale, &targetLocales, &scope.SourceChangeNeedsReview,
		&scope.SourceTextEditable,
	}
	targets = append(targets, access.scanTargets()...)
	targets = append(targets, &grants)
	err := db.QueryRow(ctx, `SELECT p.id, p.source, p.source_locale, p.target_locales,
			p.approved_translations_on_source_change = 'needs_review', p.source_text_editable,
			`+owningTeamColumns(actor)+`, `+projectGrantsJSON+`
		FROM projects p
		WHERE `+accessibleProjectPredicate(actor)+` AND p.id = $3`,
		actor.OrganizationID, actor.UserID, projectID,
	).Scan(targets...)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectScope{}, errProjectNotFound
	}
	if err != nil {
		return projectScope{}, fmt.Errorf("load project scope: %w", err)
	}
	if err := json.Unmarshal(targetLocales, &scope.TargetLocales); err != nil {
		return projectScope{}, fmt.Errorf("decode project target locales: %w", err)
	}
	if scope.TargetLocales == nil {
		scope.TargetLocales = []string{}
	}
	if access.languageLimited() {
		// The team's languages plus what the person's own grants add, as loadSharedProjectScope
		// merges them (HL-1438).
		var entries []projectGrantEntry
		if err := json.Unmarshal(grants, &entries); err != nil {
			return projectScope{}, fmt.Errorf("decode project grants: %w", err)
		}
		scope.LanguageLimit = buildProjectGrantScope(actor.Role, append(entries, access.teamEntry()))
	}
	return scope, nil
}

// requireAllLanguages fails unless the person may do action in every language of a project loaded by
// loadProjectScope. A change that names no language, such as to a screenshot, needs that.
func (scope projectScope) requireAllLanguages(action projectGrantAction) error {
	if scope.LanguageLimit != nil && !scope.LanguageLimit.allowsAllLocales(action) {
		return errLocaleForbidden
	}
	return nil
}

// requireLanguage fails unless the person may do action in locale on a project loaded by
// loadProjectScope, whose owning team may be limited to some languages.
func (scope projectScope) requireLanguage(action projectGrantAction, locale string) error {
	if scope.LanguageLimit != nil && !scope.LanguageLimit.allowsLocale(action, locale) {
		return errLocaleForbidden
	}
	return nil
}

func (scope projectScope) requireNative() error {
	if scope.Source != "native" {
		return errProjectNotNative
	}
	return nil
}

// sourceTextChanged reports whether a source text change can change a translation's meaning:
// surrounding whitespace is ignored, as the web import does, since requests arrive trimmed and
// imported strings may keep their spaces.
func sourceTextChanged(stored, requested string) bool {
	return strings.TrimSpace(stored) != strings.TrimSpace(requested)
}

// normalizeSourceText matches normalizeTranslationMemorySourceText in the web app.
func normalizeSourceText(sourceText string) string {
	return strings.ToLower(strings.Join(strings.Fields(norm.NFKC.String(sourceText)), " "))
}

func (s *postgresStore) getProjectLocales(ctx context.Context, actor principal, projectID string) (projectLocales, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return projectLocales{}, err
	}
	total, err := s.countRows(ctx, `SELECT count(*)
		FROM project_translation_keys k
		WHERE k.organization_id = $1 AND k.project_id = $2 AND NOT k.is_hidden`, []any{actor.OrganizationID, scope.ID})
	if err != nil {
		return projectLocales{}, fmt.Errorf("count project strings: %w", err)
	}
	counts, err := s.countTranslationsByLocale(ctx, actor.OrganizationID, scope.ID)
	if err != nil {
		return projectLocales{}, err
	}
	readable := scope.readableLocales()
	locales := make([]localeProgress, 0, len(readable))
	for _, locale := range readable {
		item := counts[locale]
		item.Locale = locale
		item.TotalStrings = total
		item.TranslationProgress = percentage(item.TranslatedStrings, total)
		item.ApprovalProgress = percentage(item.ApprovedStrings, total)
		locales = append(locales, item)
	}
	return projectLocales{SourceLocale: scope.SourceLocale, Locales: locales}, nil
}

func (s *postgresStore) countTranslationsByLocale(ctx context.Context, organizationID, projectID string) (map[string]localeProgress, error) {
	const query = `SELECT t.target_locale,
			count(*) FILTER (WHERE t.text <> '' AND t.status <> 'rejected'),
			count(*) FILTER (WHERE t.status = 'approved'),
			count(*) FILTER (WHERE t.status = 'needs_review')
		FROM project_translations t
		WHERE t.organization_id = $1 AND t.project_id = $2 AND ` + translationOfVisibleString + `
		GROUP BY t.target_locale`
	args := []any{organizationID, projectID}
	return sharedRead(ctx, s.reads, query, args, func(ctx context.Context) (map[string]localeProgress, error) {
		rows, err := s.pool.Query(ctx, query, args...)
		if err != nil {
			return nil, fmt.Errorf("count project translations: %w", err)
		}
		defer rows.Close()
		counts := map[string]localeProgress{}
		for rows.Next() {
			var item localeProgress
			if err := rows.Scan(&item.Locale, &item.TranslatedStrings, &item.ApprovedStrings, &item.NeedsReviewStrings); err != nil {
				return nil, fmt.Errorf("scan locale progress: %w", err)
			}
			counts[item.Locale] = item
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate locale progress: %w", err)
		}
		return counts, nil
	})
}

// countRows runs a query of one count. Requests that need the same one share it.
func (s *postgresStore) countRows(ctx context.Context, query string, args []any) (int, error) {
	return sharedRead(ctx, s.reads, query, args, func(ctx context.Context) (int, error) {
		var count int
		err := s.pool.QueryRow(ctx, query, args...).Scan(&count)
		return count, err
	})
}

func percentage(count, total int) int {
	if total <= 0 {
		return 0
	}
	return min(100, count*100/total)
}

const stringColumns = `
	k.id, k.key, k.source_text, k.context, k.type, k.max_length, k.is_hidden,
	f.source_path, k.tags, k.design_url, k.created_at, k.updated_at, ` + customMetadataColumn

const stringFrom = `
	FROM project_translation_keys k
	LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id`

func scanString(row rowScanner) (translationString, error) {
	var item translationString
	var customMetadata []byte
	err := row.Scan(
		&item.ID, &item.Key, &item.SourceText, &item.Context, &item.Type, &item.MaxLength, &item.Hidden,
		&item.FilePath, &item.Tags, &item.DesignURL, &item.CreatedAt, &item.UpdatedAt, &customMetadata,
	)
	item.CustomMetadata = decodeCustomMetadata(customMetadata)
	return item, err
}

func (s *postgresStore) listStrings(ctx context.Context, actor principal, projectID string, filters stringFilters) ([]translationString, int, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	where := newSQLFilter("k.organization_id = $1 AND k.project_id = $2", actor.OrganizationID, scope.ID)
	if !filters.IncludeHidden {
		where.conditions = append(where.conditions, "NOT k.is_hidden")
	}
	if filters.FilePath != "" {
		where.add("f.source_path = ?", filters.FilePath)
	}
	if filters.Branch != "" {
		if _, err := resolveScreenshotBranch(ctx, s.pool, scope, filters.Branch); err != nil {
			return nil, 0, err
		}
		where.add("k.branch_name = ?", nativejob.NormalizeBranchName(filters.Branch))
	}
	if condition, pattern, ok := stringSearchCondition(filters.Search); ok {
		where.add(condition, pattern)
	}
	if len(filters.Keys) > 0 {
		where.add("k.key = ANY(?::text[])", filters.Keys)
	}
	if filters.KeyPrefix != "" {
		where.add(`k.key LIKE ? ESCAPE '\'`, likePrefix(filters.KeyPrefix))
	}
	if len(filters.Tags) > 0 {
		where.add("k.tags @> ?::text[]", filters.Tags)
	}
	if filters.Cursor != nil {
		items, err := s.listStringsAfter(ctx, where, filters.Limit, *filters.Cursor)
		return items, filters.Cursor.Total, err
	}
	return s.listStringsWhere(ctx, where, filters.Limit, filters.Offset)
}

func (s *postgresStore) getString(ctx context.Context, actor principal, projectID, stringID string) (translationString, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return translationString{}, err
	}
	return loadString(ctx, s.pool, actor, scope, stringID)
}

func loadString(ctx context.Context, db queryRower, actor principal, scope projectScope, stringID string) (translationString, error) {
	if _, err := uuid.Parse(stringID); err != nil {
		return translationString{}, errStringNotFound
	}
	item, err := scanString(db.QueryRow(ctx, `SELECT `+stringColumns+stringFrom+`
		WHERE k.organization_id = $1 AND k.project_id = $2 AND k.id = $3`,
		actor.OrganizationID, scope.ID, stringID))
	if errors.Is(err, pgx.ErrNoRows) {
		return translationString{}, errStringNotFound
	}
	return item, err
}

// lockString takes the same key row lock as the web app and go-svc translation writers, so
// writes to one key and its translations run one at a time.
func lockString(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, stringID string) (*int, error) {
	if _, err := uuid.Parse(stringID); err != nil {
		return nil, errStringNotFound
	}
	var maxLength *int
	err := tx.QueryRow(ctx, `SELECT k.max_length
		FROM project_translation_keys k
		WHERE k.organization_id = $1 AND k.project_id = $2 AND k.id = $3
		FOR NO KEY UPDATE`,
		actor.OrganizationID, scope.ID, stringID).Scan(&maxLength)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errStringNotFound
	}
	return maxLength, err
}

// withNativeProject runs fn in a transaction scoped to an accessible native project. The
// transaction is tagged with the token's person, so its writes to synced tables name them in the
// sync change log.
func (s *postgresStore) withNativeProject(ctx context.Context, actor principal, projectID string, fn func(pgx.Tx, projectScope) error) error {
	return s.withNativeProjectLoadedBy(ctx, actor, projectID, loadProjectScope, fn)
}

// withSharedNativeProject is withNativeProject for a write a project access grant may also make:
// fn must hold the person to scope.Grant when it is set.
func (s *postgresStore) withSharedNativeProject(ctx context.Context, actor principal, projectID string, fn func(pgx.Tx, projectScope) error) error {
	return s.withNativeProjectLoadedBy(ctx, actor, projectID, loadSharedProjectScope, fn)
}

type projectScopeLoader func(context.Context, queryRower, principal, string) (projectScope, error)

func (s *postgresStore) withNativeProjectLoadedBy(ctx context.Context, actor principal, projectID string, load projectScopeLoader, fn func(pgx.Tx, projectScope) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.UserID)); err != nil {
		return fmt.Errorf("tag transaction: %w", err)
	}
	scope, err := load(ctx, tx, actor, projectID)
	if err != nil {
		return err
	}
	if err := scope.requireNative(); err != nil {
		return err
	}
	if err := fn(tx, scope); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// defaultBranchName is the branch strings created through the API land on; the API has no branch
// parameter for string writes.
const defaultBranchName = "main"

// rejectProtectedBranch fails when the branch is protected. Protected branches change only through
// merge, as in the Content Editor and go-svc. A project without branch rows has nothing protected.
func rejectProtectedBranch(ctx context.Context, tx pgx.Tx, scope projectScope, branch string) error {
	var protected bool
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT is_protected FROM project_branches
		WHERE project_id = $1 AND name = $2 AND status = 'active'), false)`,
		scope.ID, branch).Scan(&protected); err != nil {
		return fmt.Errorf("check branch protection: %w", err)
	}
	if protected {
		return errProtectedBranch
	}
	return nil
}

// rejectProtectedStrings fails when any of the strings is on a protected branch.
func rejectProtectedStrings(ctx context.Context, tx pgx.Tx, scope projectScope, keyIDs []string) error {
	if len(keyIDs) == 0 {
		return nil
	}
	var protected bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM project_translation_keys k
		JOIN project_branches b ON b.project_id = k.project_id AND b.name = k.branch_name
			AND b.status = 'active' AND b.is_protected
		WHERE k.project_id = $1 AND k.id = ANY($2::uuid[]))`,
		scope.ID, keyIDs).Scan(&protected); err != nil {
		return fmt.Errorf("check branch protection: %w", err)
	}
	if protected {
		return errProtectedBranch
	}
	return nil
}

// loadDefaultBranchSourceFileID resolves a file path to its default-branch copy. Each version
// branch holds its own row for the same path, so a path alone is ambiguous.
func loadDefaultBranchSourceFileID(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, filePath string) (string, error) {
	return loadBranchSourceFileID(ctx, tx, actor, scope, filePath, defaultBranchName)
}

// loadBranchSourceFileID resolves a file path to the named branch's copy.
func loadBranchSourceFileID(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, filePath, branch string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT f.id FROM repository_source_files f
		WHERE f.organization_id = $1 AND f.project_id = $2 AND f.source_path = $3 AND f.branch_name = $4`,
		actor.OrganizationID, scope.ID, filePath, branch).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errSourceFileNotFound
	}
	if err != nil {
		return "", fmt.Errorf("load source file: %w", err)
	}
	return id, nil
}

func (s *postgresStore) createString(ctx context.Context, actor principal, projectID string, input stringCreate) (translationString, error) {
	var created translationString
	err := s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if err := rejectProtectedBranch(ctx, tx, scope, defaultBranchName); err != nil {
			return err
		}
		var fileID *string
		if input.FilePath != nil {
			id, err := loadDefaultBranchSourceFileID(ctx, tx, actor, scope, *input.FilePath)
			if err != nil {
				return err
			}
			fileID = &id
		}
		// The unique index treats a missing file as distinct, so serialize creates per key.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))`,
			"public-api:string:"+scope.ID, input.Key); err != nil {
			return fmt.Errorf("lock string key: %w", err)
		}
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (
				SELECT 1 FROM project_translation_keys
				WHERE project_id = $1 AND key = $2 AND repository_source_file_id IS NOT DISTINCT FROM $3::uuid
					AND branch_name = $4
			)`, scope.ID, input.Key, fileID, defaultBranchName).Scan(&exists); err != nil {
			return fmt.Errorf("check string key: %w", err)
		}
		if exists {
			return errStringKeyConflict
		}
		metadata := map[string]any{}
		if len(input.CustomMetadata) > 0 {
			metadata["custom"] = input.CustomMetadata
		}
		encodedMetadata, err := json.Marshal(metadata)
		if err != nil {
			return fmt.Errorf("encode string metadata: %w", err)
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, source_text,
				normalized_source_text, context, type, max_length, is_hidden, imported_source_text, metadata
			) VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $5, $11::jsonb)
			RETURNING id`,
			actor.OrganizationID, scope.ID, fileID, input.Key, input.SourceText,
			normalizeSourceText(input.SourceText), input.Context, input.Type, input.MaxLength, input.Hidden,
			string(encodedMetadata),
		).Scan(&id); err != nil {
			if isUniqueViolation(err) {
				return errStringKeyConflict
			}
			return fmt.Errorf("insert string: %w", err)
		}
		created, err = loadString(ctx, tx, actor, scope, id)
		return err
	})
	return created, err
}

func (s *postgresStore) updateString(ctx context.Context, actor principal, projectID, stringID string, patch stringPatch) (translationString, error) {
	var updated translationString
	err := s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if _, err := lockString(ctx, tx, actor, scope, stringID); err != nil {
			return err
		}
		if err := rejectProtectedStrings(ctx, tx, scope, []string{stringID}); err != nil {
			return err
		}
		sourceChanged := false
		if patch.SourceText != nil {
			var current string
			if err := tx.QueryRow(ctx, `SELECT source_text FROM project_translation_keys
				WHERE organization_id = $1 AND project_id = $2 AND id = $3`,
				actor.OrganizationID, scope.ID, stringID).Scan(&current); err != nil {
				return fmt.Errorf("load source text: %w", err)
			}
			sourceChanged = sourceTextChanged(current, *patch.SourceText)
			if sourceChanged {
				// Checked only on a change: a string from a document holds markers, and sending
				// its text back unchanged is fine.
				if !sourcetext.ValidText(*patch.SourceText) {
					return errSourceTextInvalid
				}
				if err := rejectSourceTextEdit(ctx, tx, actor, scope, stringID); err != nil {
					return err
				}
				if err := rejectIfStringLocked(ctx, tx, actor, scope, stringID, ""); err != nil {
					return err
				}
			}
		}
		set := newSQLFilter("updated_at = now()")
		// The API trims what it receives, so surrounding spaces alone are not written over a
		// file's text: that would read as an edit made here.
		if sourceChanged {
			addSourceTextChange(set, *patch.SourceText)
		}
		if patch.Context.Set {
			set.add("context = ?", patch.Context.Value)
		}
		if patch.MaxLength.Set {
			set.add("max_length = ?", patch.MaxLength.Value)
		}
		if patch.Hidden != nil {
			set.add("is_hidden = ?", *patch.Hidden)
			set.add("hidden_by_sync_at = ?", nil)
		}
		if patch.CustomMetadata != nil {
			var stored []byte
			if err := tx.QueryRow(ctx, `SELECT `+customMetadataColumn+` FROM project_translation_keys k
				WHERE k.organization_id = $1 AND k.project_id = $2 AND k.id = $3`,
				actor.OrganizationID, scope.ID, stringID).Scan(&stored); err != nil {
				return fmt.Errorf("load custom metadata: %w", err)
			}
			merged, err := mergeCustomMetadata(decodeCustomMetadata(stored), patch.CustomMetadata)
			if err != nil {
				return err
			}
			clause, value, err := customMetadataSet(merged, fmt.Sprintf("$%d", len(set.args)+1))
			if err != nil {
				return err
			}
			if value != "" {
				set.args = append(set.args, value)
			}
			set.conditions = append(set.conditions, clause)
		}
		args := append(set.args, actor.OrganizationID, scope.ID, stringID)
		n := len(set.args)
		if _, err := tx.Exec(ctx, fmt.Sprintf(`UPDATE project_translation_keys SET %s
			WHERE organization_id = $%d AND project_id = $%d AND id = $%d`,
			strings.Join(set.conditions, ", "), n+1, n+2, n+3), args...); err != nil {
			return fmt.Errorf("update string: %w", err)
		}
		if sourceChanged && scope.SourceChangeNeedsReview && !patch.KeepApproved {
			if err := sendApprovedTranslationsToReview(ctx, tx, actor, scope, stringID); err != nil {
				return err
			}
		}
		if sourceChanged && !patch.KeepApproved {
			if err := markTranslationsSourceOutdated(ctx, tx, actor.OrganizationID, scope.ID, stringID); err != nil {
				return err
			}
		}
		var err error
		updated, err = loadString(ctx, tx, actor, scope, stringID)
		return err
	})
	return updated, err
}

func (s *postgresStore) deleteString(ctx context.Context, actor principal, projectID, stringID string) error {
	return s.withNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if _, err := lockString(ctx, tx, actor, scope, stringID); err != nil {
			return err
		}
		if err := rejectProtectedStrings(ctx, tx, scope, []string{stringID}); err != nil {
			return err
		}
		if err := rejectIfStringLocked(ctx, tx, actor, scope, stringID, ""); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `DELETE FROM project_translation_keys
			WHERE organization_id = $1 AND project_id = $2 AND id = $3`,
			actor.OrganizationID, scope.ID, stringID)
		if err != nil {
			return fmt.Errorf("delete string: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errStringNotFound
		}
		return nil
	})
}

const translationColumns = `
	t.id, t.translation_key_id, k.key, t.target_locale, t.text, t.status::text,
	t.provenance::text, t.origin::text, t.reviewed_by_user_id, t.reviewed_at, t.created_at, t.updated_at`

const translationFrom = `
	FROM project_translations t
	JOIN project_translation_keys k ON k.id = t.translation_key_id`

// translationOfVisibleString is the condition that t's string is not hidden, for counts. Few strings
// are hidden, so leaving those out is less work than looking up the string of every translation.
const translationOfVisibleString = `NOT EXISTS (
	SELECT 1 FROM project_translation_keys k
	WHERE k.id = t.translation_key_id AND k.organization_id = $1 AND k.project_id = $2 AND k.is_hidden)`

func scanTranslation(row rowScanner) (translationRecord, error) {
	var item translationRecord
	err := row.Scan(
		&item.ID, &item.StringID, &item.Key, &item.Locale, &item.Text, &item.Status,
		&item.Provenance, &item.Origin, &item.ReviewedByUserID, &item.ReviewedAt, &item.CreatedAt, &item.UpdatedAt,
	)
	return item, err
}

func (s *postgresStore) listTranslations(ctx context.Context, actor principal, projectID string, filters translationFilters) ([]translationRecord, int, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	where := newSQLFilter("t.organization_id = $1 AND t.project_id = $2", actor.OrganizationID, scope.ID)
	if filters.Locale != "" {
		where.add("t.target_locale = ?", filters.Locale)
	}
	if !scope.readsAllLocales() {
		// Shared for some languages only: the others are not theirs to read.
		where.add("t.target_locale = ANY(?::text[])", scope.readableLocales())
	}
	if filters.Origin != "" {
		where.add("t.origin::text = ?", filters.Origin)
	}
	if filters.Status != "" {
		where.add("t.status = ?::project_translation_status", filters.Status)
	}
	if filters.UpdatedSince != nil {
		where.add("t.updated_at >= ?", *filters.UpdatedSince)
	}
	countSQL := `SELECT count(*) FROM project_translations t WHERE ` + where.sql()
	if !filters.IncludeHidden {
		countSQL += " AND " + translationOfVisibleString
		where.conditions = append(where.conditions, "NOT k.is_hidden")
	}
	if len(filters.Keys) > 0 {
		where.add("k.key = ANY(?::text[])", filters.Keys)
		countSQL = `SELECT count(*) ` + translationFrom + ` WHERE k.project_id = $2 AND ` + where.sql()
	}
	var total int
	var page listPage
	if cursor := filters.Cursor; cursor != nil {
		total, page = cursor.Total, listPage{limit: filters.Limit, direction: " ASC"}
		key, id, locale := where.arg(cursor.After[0]), where.arg(cursor.After[1]), where.arg(cursor.After[2])
		// The first condition finds the place in the index; the second leaves out the languages of
		// its string that the page before held.
		where.conditions = append(where.conditions,
			fmt.Sprintf("(k.key, k.id) >= (%s, %s::uuid)", key, id),
			fmt.Sprintf("(k.key, k.id, t.target_locale) > (%s, %s::uuid, %s)", key, id, locale))
	} else {
		if total, err = s.countRows(ctx, countSQL, where.args); err != nil {
			return nil, 0, fmt.Errorf("count translations: %w", err)
		}
		if filters.Offset >= total {
			return []translationRecord{}, total, nil
		}
		page = pageFromNearerEnd(total, filters.Limit, filters.Offset)
	}
	const order = ` ORDER BY key %[1]s, translation_key_id %[1]s, target_locale %[1]s`
	// The project's keys are read in order from an index.
	matches := `SELECT t.id, k.key, k.id AS translation_key_id, t.target_locale` + translationFrom + ` WHERE k.project_id = $2 AND ` + where.sql()
	if total < s.largeList() {
		// OFFSET 0 keeps the planner from reading all the project's keys to find a few translations.
		matches = `SELECT * FROM (` + matches + ` OFFSET 0) matches`
	}
	pageSQL := where.page(page.limit, page.offset)
	// Only the page's own rows are read whole.
	rows, err := s.pool.Query(ctx, `SELECT `+translationColumns+`
		FROM (`+matches+fmt.Sprintf(order, page.direction)+pageSQL+`) page
		JOIN project_translations t ON t.id = page.id
		JOIN project_translation_keys k ON k.id = t.translation_key_id
		ORDER BY k.key`+page.direction+`, k.id`+page.direction+`, t.target_locale`+page.direction, where.args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list translations: %w", err)
	}
	items, err := collectRows(rows, scanTranslation)
	return inListOrder(page, items), total, err
}

func (s *postgresStore) listStringTranslations(ctx context.Context, actor principal, projectID, stringID string) ([]translationRecord, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, err
	}
	if _, err := loadString(ctx, s.pool, actor, scope, stringID); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+translationColumns+translationFrom+`
		WHERE t.organization_id = $1 AND t.project_id = $2 AND t.translation_key_id = $3
			AND ($4::boolean OR t.target_locale = ANY($5::text[]))
		ORDER BY t.target_locale ASC`, actor.OrganizationID, scope.ID, stringID,
		scope.readsAllLocales(), scope.readableLocales())
	if err != nil {
		return nil, fmt.Errorf("list string translations: %w", err)
	}
	return collectRows(rows, scanTranslation)
}

func (s *postgresStore) getStringTranslation(ctx context.Context, actor principal, projectID, stringID, locale string) (translationRecord, error) {
	scope, err := loadSharedProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return translationRecord{}, err
	}
	if !scope.allows(projectGrantRead, locale) {
		return translationRecord{}, errLocaleForbidden
	}
	if _, err := loadString(ctx, s.pool, actor, scope, stringID); err != nil {
		return translationRecord{}, err
	}
	item, err := scanTranslation(s.pool.QueryRow(ctx, `SELECT `+translationColumns+translationFrom+`
		WHERE t.organization_id = $1 AND t.project_id = $2 AND t.translation_key_id = $3 AND t.target_locale = $4`,
		actor.OrganizationID, scope.ID, stringID, locale))
	if errors.Is(err, pgx.ErrNoRows) {
		return translationRecord{}, errTranslationNotFound
	}
	return item, err
}

// translationSnapshot is a project_translations row as it was before a write.
type translationSnapshot struct {
	id, text, status, provenance, origin string
	sourceJobID                          *string
	updatedAt                            time.Time
}

// originAfter is the origin input leaves on the translation: the caller's label, else the rule
// for a person's write over before.
func (input translationWrite) originAfter(before *translationSnapshot) string {
	if input.Origin != "" {
		return input.Origin
	}
	var previous *translationorigin.Previous
	if before != nil {
		previous = &translationorigin.Previous{Origin: before.origin, Text: before.text}
	}
	return translationorigin.Next(previous, translationorigin.WriterPerson, input.Text)
}

func (s *postgresStore) putTranslation(ctx context.Context, actor principal, projectID, stringID, locale string, input translationWrite) (translationRecord, error) {
	var saved translationRecord
	err := s.withSharedNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if !slices.Contains(scope.TargetLocales, locale) {
			return errLocaleNotInProject
		}
		if !scope.allows(projectGrantEdit, locale) {
			return errLocaleForbidden
		}
		maxLength, err := lockString(ctx, tx, actor, scope, stringID)
		if err != nil {
			return err
		}
		if err := requireOwnTask(ctx, tx, actor, scope, stringID, locale); err != nil {
			return err
		}
		if err := rejectProtectedStrings(ctx, tx, scope, []string{stringID}); err != nil {
			return err
		}
		if maxLength != nil && *maxLength > 0 && segmentvalidate.TranslationLength(input.Text, segmentvalidate.MessageFormatAuto) > *maxLength {
			return errTranslationTooLong
		}
		if err := rejectIfStringLocked(ctx, tx, actor, scope, stringID, locale); err != nil {
			return err
		}
		waiting, err := sourcereview.Awaiting(ctx, tx, scope.ID, []string{stringID})
		if err != nil {
			return err
		}
		if len(waiting) > 0 {
			return errSourceReviewPending
		}
		var before *translationSnapshot
		var snapshot translationSnapshot
		err = tx.QueryRow(ctx, `SELECT id, text, status::text, provenance::text, origin::text, source_job_id, updated_at
			FROM project_translations
			WHERE organization_id = $1 AND translation_key_id = $2 AND target_locale = $3
			FOR UPDATE`, actor.OrganizationID, stringID, locale,
		).Scan(&snapshot.id, &snapshot.text, &snapshot.status, &snapshot.provenance, &snapshot.origin, &snapshot.sourceJobID, &snapshot.updatedAt)
		switch {
		case err == nil:
			before = &snapshot
		case !errors.Is(err, pgx.ErrNoRows):
			return fmt.Errorf("lock translation: %w", err)
		}
		if translationWriteUnchanged(before, input) {
			saved, err = scanTranslation(tx.QueryRow(ctx, `SELECT `+translationColumns+translationFrom+` WHERE t.id = $1`, before.id))
			return err
		}
		// Editing an approved translation, or moving it out of approved, is a review decision.
		reviewsApproved := before != nil && before.status == "approved" && (before.text != input.Text || input.Status != "approved")
		if reviewsApproved && !contains(actor.Permissions, "translations:approve") {
			return errApprovalForbidden
		}
		// A grant that does not let them approve in this language refuses approving here too.
		if (reviewsApproved || input.Status == "approved" || input.Status == "rejected") && !scope.allows(projectGrantApprove, locale) {
			return errApprovalForbidden
		}
		failures, err := mustFixFailures(ctx, tx, actor.OrganizationID, scope.ID,
			[]mustFixRow{{keyID: stringID, locale: locale, text: input.Text}})
		if err != nil {
			return err
		}
		if len(failures) > 0 {
			return errQAMustFixFailed
		}
		reviewedBy, reviewedAt := reviewerForTranslationStatus(input.Status, actor.UserID, time.Now().UTC())
		var translationID string
		if err := tx.QueryRow(ctx, `INSERT INTO project_translations (
				organization_id, project_id, translation_key_id, target_locale, text, status, provenance,
				reviewed_by_user_id, reviewed_at, origin
			) VALUES ($1, $2, $3, $4, $5, $6::text::project_translation_status, 'manual', $7::uuid, $8::timestamptz,
				$9::text::project_translation_origin)
			ON CONFLICT (translation_key_id, target_locale) DO UPDATE SET
				text = excluded.text,
				status = excluded.status,
				provenance = excluded.provenance,
				origin = excluded.origin,
				reviewed_by_user_id = excluded.reviewed_by_user_id,
				reviewed_at = excluded.reviewed_at,
				updated_at = now()
			RETURNING id`,
			actor.OrganizationID, scope.ID, stringID, locale, input.Text, input.Status, reviewedBy, reviewedAt,
			input.originAfter(before),
		).Scan(&translationID); err != nil {
			return fmt.Errorf("save translation: %w", err)
		}
		if err := recordTranslationRevision(ctx, tx, actor, translationID, before, input); err != nil {
			return err
		}
		if input.Status == "approved" {
			// An approval writes the text into the project's writable memories; a memory failure
			// never fails the write.
			projectmemory.WriteApprovedTranslationsBestEffort(ctx, tx, actor.OrganizationID, scope.ID, []string{translationID})
		}
		saved, err = scanTranslation(tx.QueryRow(ctx, `SELECT `+translationColumns+translationFrom+` WHERE t.id = $1`, translationID))
		return err
	})
	return saved, err
}

// recordTranslationRevision mirrors go-svc's recordEditorCatRevision: the first change to a
// translation with no history also keeps its earlier state as a baseline, so it can be undone.
func recordTranslationRevision(ctx context.Context, tx pgx.Tx, actor principal, translationID string, before *translationSnapshot, input translationWrite) error {
	if translationWriteUnchanged(before, input) {
		return nil
	}
	if before != nil {
		if _, err := tx.Exec(ctx, `INSERT INTO project_translation_revisions (
				organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
				provenance, origin, source_job_id, actor_kind, created_at
			)
			SELECT t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, $3::text,
				$4::text::project_translation_status, $5::text::project_translation_provenance,
				$8::text::project_translation_origin, $6::text,
				CASE $5::text WHEN 'agent' THEN 'agent' WHEN 'manual' THEN 'user' ELSE 'system' END,
				$7::timestamptz
			FROM project_translations t
			WHERE t.id = $1 AND t.organization_id = $2
				AND NOT EXISTS (SELECT 1 FROM project_translation_revisions r WHERE r.translation_id = $1)`,
			translationID, actor.OrganizationID, before.text, before.status, before.provenance, before.sourceJobID, before.updatedAt, before.origin,
		); err != nil {
			return fmt.Errorf("record baseline revision: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, actor_user_id, created_at
		)
		SELECT t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
			t.provenance, t.origin, t.source_job_id, 'api_key', $3::uuid, clock_timestamp()
		FROM project_translations t
		WHERE t.id = $1 AND t.organization_id = $2`,
		translationID, actor.OrganizationID, actor.UserID,
	); err != nil {
		return fmt.Errorf("record revision: %w", err)
	}
	return nil
}

// sqlFilter collects AND conditions (or SET assignments) with positional arguments. Each `?`
// in a condition becomes the placeholder for its value.
type sqlFilter struct {
	conditions []string
	args       []any
}

func newSQLFilter(base string, args ...any) *sqlFilter {
	return &sqlFilter{conditions: []string{base}, args: args}
}

func (f *sqlFilter) add(condition string, value any) {
	f.args = append(f.args, value)
	f.conditions = append(f.conditions, strings.ReplaceAll(condition, "?", fmt.Sprintf("$%d", len(f.args))))
}

// arg adds an argument and returns its placeholder.
func (f *sqlFilter) arg(value any) string {
	f.args = append(f.args, value)
	return fmt.Sprintf("$%d", len(f.args))
}

func (f *sqlFilter) clone() *sqlFilter {
	return &sqlFilter{conditions: slices.Clone(f.conditions), args: slices.Clone(f.args)}
}

func (f *sqlFilter) sql() string { return strings.Join(f.conditions, " AND ") }

// page appends limit and offset arguments and returns the matching clause.
func (f *sqlFilter) page(limit, offset int) string {
	f.args = append(f.args, limit, offset)
	return fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(f.args)-1, len(f.args))
}

// rejectSourceTextEdit refuses a source text change to a string in a file unless the project lets
// source text be edited in the platform, the file is one the platform can write edited text back
// into (`sourcetext`), and the key's owner may edit it in the content editor too. Otherwise the
// file's next import would replace the edit, or it could never leave the platform. Strings
// outside any file stay editable; nothing else writes them.
func rejectSourceTextEdit(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, stringID string) error {
	var inFile, editable bool
	if err := tx.QueryRow(ctx, `SELECT k.repository_source_file_id IS NOT NULL, `+sourcetext.KeyEditableSQL("k")+`
		FROM project_translation_keys k
		WHERE k.organization_id = $1 AND k.project_id = $2 AND k.id = $3`,
		actor.OrganizationID, scope.ID, stringID).Scan(&inFile, &editable); err != nil {
		return fmt.Errorf("check source text editable: %w", err)
	}
	if !inFile {
		return nil
	}
	if !scope.SourceTextEditable || !editable {
		return errSourceTextNotEditable
	}
	switch actor.Role {
	case "admin", "localization_manager", "developer":
		return nil
	default:
		return errSourceTextForbidden
	}
}

// addSourceTextChange sets a string's new source text. For a string in a file, the text before
// its first edit is the base the next import compares with, so it is recorded if no import has.
func addSourceTextChange(set *sqlFilter, sourceText string) {
	set.add("source_text = ?", sourceText)
	set.add("normalized_source_text = ?", normalizeSourceText(sourceText))
	set.conditions = append(set.conditions, `imported_source_text = CASE WHEN repository_source_file_id IS NULL
		THEN imported_source_text ELSE coalesce(imported_source_text, source_text) END`)
}

func rejectIfStringLocked(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, stringID, locale string) error {
	query := `SELECT EXISTS (
		SELECT 1 FROM project_cat_segment_locks
		WHERE organization_id = $1 AND project_id = $2 AND external_string_id = $3::uuid::text`
	args := []any{actor.OrganizationID, scope.ID, stringID}
	if locale != "" {
		query += ` AND target_locale = $4`
		args = append(args, locale)
	}
	query += `)`
	var locked bool
	if err := tx.QueryRow(ctx, query, args...).Scan(&locked); err != nil {
		return fmt.Errorf("check segment lock: %w", err)
	}
	if locked {
		return errSegmentLocked
	}
	return nil
}

// markTranslationsSourceOutdated flags a string's translations after its source text changed, so
// reviewers can find them and approved-only exports leave them out until they are re-confirmed.
// A database trigger clears the flag when a translation's text changes or it is approved again.
func markTranslationsSourceOutdated(ctx context.Context, tx pgx.Tx, organizationID, projectID, stringID string) error {
	if _, err := tx.Exec(ctx, `UPDATE project_translations SET source_outdated = true
		WHERE organization_id = $1 AND project_id = $2 AND translation_key_id = $3
			AND NOT source_outdated AND text <> ''`,
		organizationID, projectID, stringID); err != nil {
		return fmt.Errorf("mark translations outdated: %w", err)
	}
	return nil
}

// sendApprovedTranslationsToReview moves a string's approved translations to needs_review after
// its source text changed, keeping their text, and records a revision for each. The caller
// holds the key's row lock, as every translation writer does.
func sendApprovedTranslationsToReview(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, stringID string) error {
	_, err := moveTranslations(ctx, tx,
		`t.organization_id = $1 AND t.project_id = $2 AND t.translation_key_id = $3 AND t.status = 'approved'`,
		// Flagged outdated in the same write, so each translation changes once.
		`status = 'needs_review', reviewed_by_user_id = NULL, reviewed_at = NULL, source_outdated = true`,
		actor.OrganizationID, scope.ID, stringID, actor.UserID)
	if err != nil {
		return fmt.Errorf("send translations to review: %w", err)
	}
	return nil
}

// moveTranslations applies set to the translations of project_translations t that match, keeping
// their text, and records a revision for each: a baseline of the earlier state for a translation
// without history, then the new state. The last of args is the acting user's id, which set may
// use as $len(args); match uses the others.
func moveTranslations(ctx context.Context, tx pgx.Tx, match, set string, args ...any) (int64, error) {
	actorParam := fmt.Sprintf("$%d::uuid", len(args))
	if _, err := tx.Exec(ctx, `INSERT INTO project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, created_at
		)
		SELECT t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
			t.provenance, t.origin, t.source_job_id,
			CASE t.provenance WHEN 'agent' THEN 'agent' WHEN 'manual' THEN 'user' ELSE 'system' END,
			t.updated_at
		FROM project_translations t
		WHERE `+match+`
			AND NOT EXISTS (SELECT 1 FROM project_translation_revisions r WHERE r.translation_id = t.id)`,
		args[:len(args)-1]...,
	); err != nil {
		return 0, fmt.Errorf("record baseline revisions: %w", err)
	}
	tag, err := tx.Exec(ctx, `WITH moved AS (
			UPDATE project_translations t
			SET `+set+`, updated_at = now()
			WHERE `+match+`
			RETURNING t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text,
				t.status, t.provenance, t.origin, t.source_job_id
		)
		INSERT INTO project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, actor_user_id, created_at
		)
		SELECT organization_id, project_id, id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, 'api_key', `+actorParam+`, clock_timestamp()
		FROM moved`,
		args...,
	)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func reviewerForTranslationStatus(status, userID string, now time.Time) (*string, *time.Time) {
	if status == "approved" || status == "rejected" {
		return &userID, &now
	}
	return nil, nil
}

func translationWriteUnchanged(before *translationSnapshot, input translationWrite) bool {
	return before != nil && before.text == input.Text && before.status == input.Status &&
		(input.Origin == "" || input.Origin == before.origin)
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func collectRows[T any](rows pgx.Rows, scan func(rowScanner) (T, error)) ([]T, error) {
	defer rows.Close()
	items := make([]T, 0)
	for rows.Next() {
		item, err := scan(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate rows: %w", err)
	}
	return items, nil
}
