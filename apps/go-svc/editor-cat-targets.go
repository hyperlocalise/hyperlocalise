package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/acceptedwords"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/straytext"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/language"
)

const (
	editorCatTargetMaxSegments = 50
	editorCatTargetMaxLocales  = 8
	editorCatTargetMaxCells    = 200
)

type editorCatTargetIdentity struct {
	ExternalStringID string `json:"externalStringId"`
	SourcePath       string `json:"sourcePath"`
}

type editorCatTargetsBody struct {
	Segments      []editorCatTargetIdentity `json:"segments"`
	TargetLocales []string                  `json:"targetLocales"`
	IncludeQa     bool                      `json:"includeQa,omitempty"`
}

type editorCatTargetRow struct {
	editorCatTargetIdentity
	Targets map[string]*editorCatTranslation `json:"targets"`
}

func (body *editorCatTargetsBody) validate() error {
	invalid := func() error { return editorCatFailure(400, "invalid_project_payload", "Invalid translation rectangle") }
	if len(body.Segments) == 0 || len(body.Segments) > editorCatTargetMaxSegments ||
		len(body.TargetLocales) == 0 || len(body.TargetLocales) > editorCatTargetMaxLocales ||
		len(body.Segments)*len(body.TargetLocales) > editorCatTargetMaxCells {
		return invalid()
	}
	seen := make(map[editorCatTargetIdentity]bool)
	for i := range body.Segments {
		segment := &body.Segments[i]
		segment.ExternalStringID = strings.TrimSpace(segment.ExternalStringID)
		segment.SourcePath = strings.TrimSpace(segment.SourcePath)
		if segment.ExternalStringID == "" || len(segment.ExternalStringID) > 128 ||
			segment.SourcePath == "" || len(segment.SourcePath) > 2048 || seen[*segment] {
			return invalid()
		}
		if !isEditorCatWholeFile(segment.SourcePath) && uuid.Validate(segment.ExternalStringID) != nil {
			return invalid()
		}
		seen[*segment] = true
	}
	locales := make(map[string]bool)
	for i, raw := range body.TargetLocales {
		locale := strings.TrimSpace(raw)
		if locale == "" || len(locale) > 32 || locales[locale] {
			return invalid()
		}
		locales[locale] = true
		body.TargetLocales[i] = locale
	}
	return nil
}

func (api *editorCatAPI) getSegmentTargets(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatTargetsBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	targets, err := api.loadSegmentTargets(r, actor, project, body)
	if err != nil {
		return nil, 0, err
	}
	filled := 0
	for _, row := range targets {
		for _, translation := range row.Targets {
			if translation != nil {
				filled++
			}
		}
	}
	noteRequest(r, "segments", len(body.Segments), "locales", len(body.TargetLocales), "targets_filled", filled)
	return map[string]any{"targets": targets}, http.StatusOK, nil
}

// One tenant-scoped query reads the entire rectangle, including missing translations.
// Joining keys before translations distinguishes missing targets from inaccessible keys.
func (api *editorCatAPI) loadSegmentTargets(r *http.Request, actor editorCatActor, project editorCatProject, body editorCatTargetsBody) ([]editorCatTargetRow, error) {
	ids, paths, kinds := make([]string, len(body.Segments)), make([]string, len(body.Segments)), make([]string, len(body.Segments))
	result := make([]editorCatTargetRow, len(body.Segments))
	sourceFileIDs := map[string]string{}
	for i, segment := range body.Segments {
		kind, err := api.resolvedEditorCatTargetKind(r, actor, project, segment.SourcePath, segment.ExternalStringID, sourceFileIDs)
		if err != nil {
			return nil, err
		}
		ids[i], paths[i], kinds[i] = segment.ExternalStringID, segment.SourcePath, string(kind)
		result[i] = editorCatTargetRow{editorCatTargetIdentity: segment, Targets: make(map[string]*editorCatTranslation)}
	}
	// A person here through a task is held to the task's branch of the file; everyone else reads
	// by path as before.
	scopedBranch := ""
	if actor.TaskScope != nil {
		scopedBranch = actor.Branch
	}
	var qaCells []editorCatTargetQaCell
	batch := &pgx.Batch{}
	batch.Queue(`
        with requested as (
            select * from unnest($3::text[], $4::text[], $5::text[]) with ordinality as r(id, path, kind, ordinal)
        ), cells as (
            select r.ordinal, l.locale, t.id::text, t.text, t.status::text,
                   coalesce(k.metadata->>'contentKind', 'text') as kind, null::text as stored_file_id,
                   t.updated_at::text as revision, t.version, t.origin::text as origin,
                   coalesce(t.source_outdated, false) as source_outdated,
                   k.source_text, k.max_length, coalesce(f.source_path, r.path) as file_source_path,
                   f.message_format, `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+` as placeholder_patterns
            from requested r
            join project_translation_keys k on k.id = case when r.kind='text' then r.id::uuid end
                and k.organization_id=$1 and k.project_id=$2
            left join repository_source_files f on f.id=k.repository_source_file_id
            cross join unnest($6::text[]) l(locale)
            left join project_translations t on t.translation_key_id=k.id and t.target_locale=l.locale
                and t.organization_id=$1 and t.project_id=$2
            where r.kind='text' and (r.path='*' or f.source_path=r.path)
                and ($7 = '' or f.branch_name = $7)
            union all
            select r.ordinal, l.locale, v.id::text, ''::text, v.status::text, r.kind, v.stored_file_id::text, v.updated_at::text, null::bigint, null::text, coalesce(v.source_outdated, false),
                   ''::text, null::int, r.path, null::text, '[]'::jsonb
            from requested r
            join repository_source_files f on f.organization_id=$1 and f.project_id=$2 and f.source_path=r.path
                and ($7 = '' or f.branch_name = $7)
                and (r.id=f.id::text or r.id in ('binary:'||r.path, 'image:'||r.path, 'video:'||r.path))
            cross join unnest($6::text[]) l(locale)
            left join project_image_variants v on v.organization_id=$1 and v.project_id=$2
                and v.source_path=r.path and v.target_locale=l.locale
            where r.kind not in ('text', 'video_file')
            union all
            select r.ordinal, l.locale, v.id::text, ''::text, v.status::text, r.kind, v.stored_file_id::text, v.updated_at::text, null::bigint, null::text, coalesce(v.source_outdated, false),
                   ''::text, null::int, r.path, null::text, '[]'::jsonb
            from requested r
            join repository_source_files f on f.organization_id=$1 and f.project_id=$2 and f.source_path=r.path
                and ($7 = '' or f.branch_name = $7)
                and (r.id=f.id::text or r.id in ('binary:'||r.path, 'video:'||r.path))
            cross join unnest($6::text[]) l(locale)
            left join project_video_variants v on v.organization_id=$1 and v.project_id=$2
                and v.source_path=r.path and v.target_locale=l.locale
            where r.kind='video_file'
        ) select ordinal, locale, id, text, status, kind, stored_file_id, revision, version, origin, source_outdated, source_text, max_length, file_source_path, message_format, placeholder_patterns from cells`,
		actor.OrganizationID, project.ID, ids, paths, kinds, body.TargetLocales, scopedBranch).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var ordinal int
			var locale, kind, sourceText, fileSourcePath string
			var id, text, status, storedFileID, revision, origin, messageFormat *string
			var version *int64
			var maxLength *int
			var placeholderPatterns []string
			var sourceOutdated bool
			if err := rows.Scan(
				&ordinal, &locale, &id, &text, &status, &kind, &storedFileID, &revision, &version, &origin, &sourceOutdated,
				&sourceText, &maxLength, &fileSourcePath, &messageFormat, &placeholderPatterns,
			); err != nil {
				return err
			}
			var target *editorCatTranslation
			if id != nil {
				// Revision stays the row's update time here; Version is the base for the next write.
				target = &editorCatTranslation{ExternalTranslationID: id, Revision: revision, Version: version}
				if text != nil {
					target.Text = *text
				}
				if status != nil {
					target.Status, target.IsApproved = *status, *status == "approved"
				}
				if origin != nil {
					target.Origin = *origin
				}
				target.SourceOutdated = sourceOutdated
				if kind != "text" {
					target.ContentKind = &kind
					if kind == "image_url" || kind == "video_url" {
						target.TargetAssetURL = text
					} else {
						target.ImageVariantID = id
						if storedFileID != nil {
							asset := editorCatAssetPath(actor.OrganizationSlug, project.ID, *storedFileID)
							target.TargetAssetURL, target.Text = &asset, asset
						}
					}
				} else if body.IncludeQa && strings.TrimSpace(target.Text) != "" {
					var format string
					if messageFormat != nil {
						format = *messageFormat
					}
					qaCells = append(qaCells, editorCatTargetQaCell{
						target:              target,
						locale:              locale,
						sourceText:          sourceText,
						sourcePath:          fileSourcePath,
						maxLength:           maxLength,
						messageFormat:       format,
						placeholderPatterns: placeholderPatterns,
					})
				}
			}
			result[ordinal-1].Targets[locale] = target
		}
		return rows.Err()
	})
	// Read along with the translations, before knowing whether there is one to check.
	qa := editorCatTargetQaSettings{
		accepted: map[string]acceptedwords.Resolved{},
		allowed:  straytext.ForProject(api.Pool, actor.OrganizationID, project.ID),
	}
	if body.IncludeQa {
		batch.Queue(contenteditor.QaPolicySQL, project.ID, actor.OrganizationID).QueryRow(func(row pgx.Row) error { return row.Scan(&qa.policy) })
		for _, locale := range body.TargetLocales {
			if _, err := language.Parse(locale); err == nil {
				acceptedwords.Queue(batch, actor.OrganizationID, project.ID, locale, func(words []acceptedwords.Word) {
					qa.accepted[locale] = acceptedwords.Merge(words)
				})
			}
		}
	}
	if err := api.Pool.SendBatch(r.Context(), batch).Close(); err != nil {
		return nil, err
	}
	for _, row := range result {
		if len(row.Targets) != len(body.TargetLocales) {
			return nil, editorCatFailure(404, "cat_segment_not_found", "CAT segment not found")
		}
	}
	if body.IncludeQa && len(qaCells) > 0 {
		if err := api.attachSegmentTargetQa(r.Context(), qa, body.TargetLocales, qaCells); err != nil {
			return nil, err
		}
	}
	return result, nil
}

type editorCatTargetQaCell struct {
	target              *editorCatTranslation
	locale              string
	sourceText          string
	sourcePath          string
	maxLength           *int
	messageFormat       string
	placeholderPatterns []string
}

// editorCatTargetQaSettings is what the project's QA checks and spell check go by.
type editorCatTargetQaSettings struct {
	policy   []byte
	accepted map[string]acceptedwords.Resolved // By locale.
	allowed  *straytext.Project
}

// attachSegmentTargetQa runs deterministic format/QA checks and a single deduplicated spellcheck
// pass per locale for every non-empty text target in the batch.
func (api *editorCatAPI) attachSegmentTargetQa(
	ctx context.Context,
	settings editorCatTargetQaSettings,
	targetLocales []string,
	cells []editorCatTargetQaCell,
) error {
	policy := settings.policy
	cellsByLocale := make(map[string][]editorCatTargetQaCell, len(targetLocales))
	for _, cell := range cells {
		cellsByLocale[cell.locale] = append(cellsByLocale[cell.locale], cell)
	}

	checker := api.spellChecker
	if checker == nil {
		checker = NoopSpellChecker{}
	}

	for _, locale := range targetLocales {
		localeCells := cellsByLocale[locale]
		if len(localeCells) == 0 {
			continue
		}

		modes := editorCatQaModes(policy, locale)
		var skippedModes []string
		var cellWords [][]spellcheck.Word
		var issueByWord map[spellcheck.Word]SpellingIssue

		_, parseErr := language.Parse(locale)
		if editorCatSpellingEnabled(policy, locale) && parseErr == nil {
			acceptedWords := settings.accepted[locale]
			accepted := spellcheck.NewAcceptedWordsWithCase(acceptedWords.Words, acceptedWords.CaseSensitive)
			cellWords = make([][]spellcheck.Word, len(localeCells))
			seenBatchWords := make(map[spellcheck.Word]struct{})
			batchWords := make([]spellcheck.Word, 0)
			for i, cell := range localeCells {
				words := dropOverlongWords(uniqueWords(spellcheck.WordsToCheck(cell.target.Text, cell.sourceText, accepted)))
				cellWords[i] = words
				for _, word := range words {
					if _, ok := seenBatchWords[word]; ok {
						continue
					}
					seenBatchWords[word] = struct{}{}
					batchWords = append(batchWords, word)
				}
			}
			if len(batchWords) > 0 {
				issues, spellErr := checker.Check(ctx, locale, batchWords)
				switch {
				case errors.Is(spellErr, context.Canceled), errors.Is(spellErr, context.DeadlineExceeded):
					return spellErr
				case errors.Is(spellErr, ErrSpellCheckUnavailable), errors.Is(spellErr, spellcheck.ErrUnsupportedLocale):
					skippedModes = []string{QA_MODE_SPELLING}
				case spellErr != nil:
					slog.WarnContext(ctx, "spellcheck: skipping spelling checks for target batch after unexpected provider error", "error", spellErr)
					skippedModes = []string{QA_MODE_SPELLING}
				default:
					issueByWord = make(map[spellcheck.Word]SpellingIssue, len(issues))
					for _, issue := range issues {
						issueByWord[issue.Word] = issue
					}
				}
			}
		}

		customChecks := qapolicy.CustomChecks(policy, locale)
		for i, cell := range localeCells {
			limit := 0
			if cell.maxLength != nil && *cell.maxLength > 0 {
				limit = *cell.maxLength
			}
			allowed, err := settings.allowed.For(ctx, locale, cell.sourceText, cell.target.Text)
			if err != nil {
				return err
			}
			checks := segmentvalidate.ValidateSegment(segmentvalidate.Request{
				SourceText:          cell.sourceText,
				TargetText:          cell.target.Text,
				SourcePath:          cell.sourcePath,
				MaxLength:           limit,
				TargetLocale:        locale,
				MessageFormat:       segmentvalidate.ParseMessageFormat(cell.messageFormat),
				PlaceholderPatterns: cell.placeholderPatterns,
				AllowedTerms:        allowed.Terms,
				Instructions:        allowed.Instructions,
				Modes:               modes,
				CustomChecks:        customChecks,
			})
			if len(issueByWord) > 0 && len(cellWords) > i {
				var cellIssues []SpellingIssue
				for _, word := range cellWords[i] {
					if issue, ok := issueByWord[word]; ok {
						cellIssues = append(cellIssues, issue)
					}
				}
				if len(cellIssues) > 0 {
					checks = append(checks, spellingWarningChecks(cellIssues)...)
				}
			}
			cell.target.QaChecks = checks
			if len(skippedModes) > 0 {
				cell.target.QaSkippedModes = skippedModes
			}
		}
	}

	return nil
}

// Documents without ingested keys queue on the source-file UUID. Resolve that
// UUID against the file table so batch targets match getSegmentTarget.
func (api *editorCatAPI) resolvedEditorCatTargetKind(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, id string, sourceFileIDs map[string]string) (editorCatFileKind, error) {
	kind := editorCatTargetKind(sourcePath, id)
	if kind != editorCatKindText || !isEditorCatSegmentedFile(sourcePath) {
		return kind, nil
	}
	sourceFileID, cached := sourceFileIDs[sourcePath]
	if !cached {
		lookedUp, err := api.sourceFileID(r, actor, project, sourcePath)
		if err != nil {
			if catErr, ok := errors.AsType[*editorCatError](err); ok && catErr.Code == "source_file_not_found" {
				sourceFileIDs[sourcePath] = ""
				return kind, nil
			}
			return kind, err
		}
		sourceFileIDs[sourcePath] = lookedUp
		sourceFileID = lookedUp
	}
	if sourceFileID != "" && id == sourceFileID {
		return editorCatSourceKind(sourcePath), nil
	}
	return kind, nil
}
