package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcetext"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/text/unicode/norm"
)

var hashedHTMLSegmentKey = regexp.MustCompile(`^html\.[0-9a-f]{16}(?:\.\d+)?(?:#srx\.\d+)?$`)

// editorCatSegmentLockedBy names the member who locked a string, and when.
type editorCatSegmentLockedBy struct {
	Name string `json:"name"`
	At   string `json:"at"`
}

type editorCatSegment struct {
	ExternalStringID string  `json:"externalStringId"`
	Key              string  `json:"key"`
	SourceText       string  `json:"sourceText"`
	Context          *string `json:"context"`
	Type             *string `json:"type"`
	MaxLength        *int    `json:"maxLength,omitempty"`
	// The key's free tags and design link.
	Tags      []string `json:"tags,omitempty"`
	DesignURL *string  `json:"designUrl,omitempty"`
	IsHidden  *bool    `json:"isHidden,omitempty"`
	IsLocked  *bool    `json:"isLocked,omitempty"`
	// Who locked the string. Not set for a lock without a member, such as one from an import.
	LockedBy *editorCatSegmentLockedBy `json:"lockedBy,omitempty"`
	// Set for a translator on a string that no open task of theirs covers in the queue's
	// language: they can read it, and a save to it is refused (outside_assigned_task).
	OutsideTask *bool `json:"outsideTask,omitempty"`
	// Set when the string's file is one whose source text the platform can write back.
	SourceTextEditable *bool `json:"sourceTextEditable,omitempty"`
	// Set while the string waits for its source text to be approved: a save to it is refused
	// (source_review_pending).
	SourceReviewPending *bool `json:"sourceReviewPending,omitempty"`
	// The tag behind each inline-tag placeholder in SourceText, by placeholder name. Ingest
	// records it for HTML files; bilingual exports show these tags.
	InlineTags        map[string]string `json:"inlineTags,omitempty"`
	ContentKind       *string           `json:"contentKind,omitempty"`
	SourceAssetURL    *string           `json:"sourceAssetUrl,omitempty"`
	TargetAssetURL    *string           `json:"targetAssetUrl,omitempty"`
	ImageVariantID    *string           `json:"imageVariantId,omitempty"`
	LooksLikeImageURL *bool             `json:"looksLikeImageUrl,omitempty"`
	LooksLikeVideoURL *bool             `json:"looksLikeVideoUrl,omitempty"`
	SourcePath        *string           `json:"sourcePath,omitempty"`
	// The id of the string's source file, which names the file's Harmonia sync scope.
	SourceFileID *string `json:"sourceFileId,omitempty"`
	// Set in all-files queues, where segments come from files with different settings.
	MessageFormat *string `json:"messageFormat,omitempty"`
	// Set in all-files queues alongside MessageFormat: the file's custom placeholder regexes.
	PlaceholderPatterns []string `json:"placeholderPatterns,omitempty"`
	// Set in grouped queues: identical source strings in scope, including this one.
	OccurrenceCount *int `json:"occurrenceCount,omitempty"`
	// Set on grouped rows when other copies a save would write have a character limit: the
	// strictest of those limits. MaxLength stays the limit of the row's own string.
	OtherCopiesMaxLength *int `json:"otherCopiesMaxLength,omitempty"`
	// Set on grouped rows with several occurrences. The least complete status among the
	// occurrences in the queue locale, so a row is approved only when every copy is.
	GroupStatus *string `json:"groupStatus,omitempty"`
	// TargetStatus is the string's translation in the queue language, read with the page:
	// untranslated, translated or approved. The editor uses it before the row's own translation
	// loads, such as to find the next untranslated string past the rows on screen.
	TargetStatus *string `json:"targetStatus,omitempty"`
	// Set on grouped rows with several occurrences: locales whose copies do not share one
	// translation, including partly untranslated groups.
	DivergentLocales []string `json:"divergentLocales,omitempty"`
	// Set in individual queues when other strings in scope share this one's source text (and,
	// for Office files, its formatting): how many there are, including this one. It only
	// marks a repetition; saving the row still writes this string alone.
	RepetitionCount *int `json:"repetitionCount,omitempty"`
	// Set when the key is one form of a plural message split into a key per form, such as an
	// Android <plurals> item: the CLDR category (one, few, ...) and the key the forms share
	// (Key without ".<category>"), so the editor can show the forms together.
	PluralCategory *string `json:"pluralCategory,omitempty"`
	PluralBase     *string `json:"pluralBase,omitempty"`
	// Set on the `other` form of such a plural: the forms ingest added for other target
	// languages that the queue language does not use, such as few and many for Polish in a
	// German queue. The queue leaves them out, so All languages needs them to show every
	// language's forms in the row.
	OtherLocalePluralForms []editorCatPluralFormRef `json:"otherLocalePluralForms,omitempty"`
}

// editorCatPluralFormRef is one form of a key-per-form plural, outside the queue.
type editorCatPluralFormRef struct {
	ExternalStringID string `json:"externalStringId"`
	Key              string `json:"key"`
	PluralCategory   string `json:"pluralCategory"`
}

type editorCatPagination struct {
	Offset        int  `json:"offset"`
	Limit         int  `json:"limit"`
	ReturnedCount int  `json:"returnedCount"`
	TotalCount    int  `json:"totalCount"`
	HasMore       bool `json:"hasMore"`
	// IsTotalPartial is true on a page read by its place after a string, which does not count the
	// list. TotalCount is then only the rows up to this page's end, and one more when HasMore.
	IsTotalPartial bool `json:"isTotalPartial,omitempty"`
	// WordCount is the source words of every string that matches a search or filter, on this page
	// or not. It is left out when nothing narrows the queue: file-progress has the whole file's.
	WordCount *int `json:"wordCount,omitempty"`
}

type editorCatTeamGlossary struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	TeamID string `json:"teamId"`
}

type editorCatContributorTeam struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
}

type editorCatQueueFile struct {
	SourcePath          string   `json:"sourcePath"`
	Filename            string   `json:"filename"`
	Provider            any      `json:"provider"`
	MessageFormat       string   `json:"messageFormat,omitempty"`
	PlaceholderPatterns []string `json:"placeholderPatterns,omitempty"`
	TargetLocale        string   `json:"targetLocale"`
	CanEditTranslations bool     `json:"canEditTranslations"`
	// CanApproveTranslations is false for someone who may edit but not approve.
	CanApproveTranslations bool `json:"canApproveTranslations"`
	// CanManageStrings is false for someone who may not hide, lock or limit the length of strings.
	CanManageStrings bool `json:"canManageStrings"`
	// The project's QA check policy, sent only to a person here through a task, who cannot read
	// the project's QA settings: their saves are checked against the same rules as everyone's.
	QaChecks                  map[string]qaCheckSetting  `json:"qaChecks,omitempty"`
	Truncated                 bool                       `json:"truncated"`
	TeamGlossaries            []editorCatTeamGlossary    `json:"teamGlossaries,omitempty"`
	ContributorTeams          []editorCatContributorTeam `json:"contributorTeams,omitempty"`
	ProjectTeamID             *string                    `json:"projectTeamId,omitempty"`
	CanContributeTeamGlossary bool                       `json:"canContributeTeamGlossary,omitempty"`
	TeamName                  *string                    `json:"teamName,omitempty"`
	ProjectTeamSlug           *string                    `json:"projectTeamSlug,omitempty"`
	DocumentView              *editorCatDocumentView     `json:"documentView,omitempty"`
	// FilePreview is the file and its translated copy, to look at while its strings are translated.
	// A file with a DocumentView has them there.
	FilePreview *editorCatFilePreview `json:"filePreview,omitempty"`
	// LottieSourceURL is the source animation of a Lottie file, which the editor plays with the
	// translations in it.
	LottieSourceURL *string              `json:"lottieSourceUrl,omitempty"`
	IngestState     *string              `json:"ingestState,omitempty"`
	IngestError     *string              `json:"ingestError,omitempty"`
	Segments        []editorCatSegment   `json:"segments"`
	Pagination      *editorCatPagination `json:"pagination,omitempty"`
	// Sent only when the request asks with includeTargets=true: the page's translations in the
	// queue's locale, with QA, so the editor draws a page from one request.
	Targets []editorCatTargetRow `json:"targets,omitempty"`

	// sourceFileID is the queue's one file, when loading its strings looked it up.
	sourceFileID string
	// sourceAssetURL is the newest upload of that file, when it is a text file and was kept.
	sourceAssetURL *string
}

type editorCatDocumentView struct {
	ExternalStringID string  `json:"externalStringId"`
	SourceAssetURL   *string `json:"sourceAssetUrl,omitempty"`
	TargetAssetURL   *string `json:"targetAssetUrl,omitempty"`
	ImageVariantID   *string `json:"imageVariantId,omitempty"`
}

type editorCatFilePreview struct {
	SourceAssetURL string `json:"sourceAssetUrl"`
	TargetAssetURL string `json:"targetAssetUrl"`
}

type editorCatQueueQuery struct {
	sourcePath           string
	targetLocale         string
	search               string
	queueFilter          string
	queueFilterQualifier string
	queueSort            string
	advancedFilter       *editorCatAdvancedFilter
	// commentMatches are the keys with a comment that contains the filter's CommentText. queueScope
	// reads them.
	commentMatches []pgtype.UUID
	// repetitionMatches are the keys whose source text repeats, when the filter asks about
	// Repetitions. queueScope reads them.
	repetitionMatches []pgtype.UUID
	// memoryMatches are the keys a memory match of the asked score filled. queueScope reads them.
	memoryMatches []pgtype.UUID
	// nearby are the only strings a search has to look in, when pageAfter reads them for a page.
	nearby []pgtype.UUID
	// textCollation is the PostgreSQL collation that a sort by text follows. listKeys and
	// findNextUntranslated look it up; it is empty for the other sorts.
	textCollation string
	// wholeWord leaves out a match of search inside a longer word.
	wholeWord bool
	// pattern is the search as a regular expression, when it is one. It is nil for a plain search.
	pattern *regexp.Regexp
	offset  int
	limit   int
	// afterID is the last string of the page before this one, when the reader has it. offset still
	// says where the page starts, for the lists that cannot start at a string.
	afterID     pgtype.UUID
	sourcePaths []string
	// grouped collapses identical source strings into one representative segment.
	grouped bool
	branch  string
	// includeTargets adds the page's translations to the response.
	includeTargets bool
}

func parseEditorCatQueueQuery(values url.Values) (editorCatQueueQuery, error) {
	sourcePath, err := requireEditorCatQuery(values, "sourcePath", 2048)
	if err != nil {
		return editorCatQueueQuery{}, err
	}
	targetLocale, err := requireEditorCatQuery(values, "targetLocale", 32)
	if err != nil {
		return editorCatQueueQuery{}, err
	}
	// NFC so a query typed with combining accents matches the same letters stored precomposed.
	search := norm.NFC.String(trimEditorCat(values.Get("search")))
	// Count characters, as the editor's search box does: 256 accented, CJK or emoji characters
	// are far more than 256 bytes.
	if utf8.RuneCountInString(search) > editorCatMaxSearchLen {
		return editorCatQueueQuery{}, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	queueFilter := trimEditorCat(values.Get("queueFilter"))
	if queueFilter == "" {
		queueFilter = "all"
	}
	switch queueFilter {
	case "all", "untranslated", "needs_review", "reviewed", "has_issues", "hidden", "not_hidden", "qa_issues", "machine_translated", "origin", "translated_by", "with_comments", "source_changed", "changed_since_sync", "source_review":
	default:
		return editorCatQueueQuery{}, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	queueSort := trimEditorCat(values.Get("queueSort"))
	if queueSort == "" {
		queueSort = "file_order"
	}
	if !isValidEditorCatQueueSort(queueSort) {
		return editorCatQueueQuery{}, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	queueFilterQualifier := parseEditorCatQuickFilterQualifier(queueFilter, values.Get("queueFilterQualifier"))
	advancedFilter, err := parseEditorCatAdvancedFilter(values.Get("queueAdvanced"))
	if err != nil {
		return editorCatQueueQuery{}, err
	}
	wholeWord := false
	var pattern *regexp.Regexp
	if advancedFilter != nil && (advancedFilter.WholeWord || advancedFilter.Regex) {
		wholeWord = advancedFilter.WholeWord && search != ""
		if advancedFilter.Regex && search != "" {
			if pattern, err = compileEditorCatFindPattern(search, false); err != nil {
				return editorCatQueueQuery{}, err
			}
		}
		advancedFilter.WholeWord, advancedFilter.Regex = false, false
		advancedFilter = compactEditorCatAdvancedFilter(*advancedFilter)
	}
	if advancedFilter != nil {
		// Days of the date ranges count in the reader's zone; UTC when it is not sent.
		advancedFilter.TimeZone, _ = parseEditorCatTimeZone(values.Get("timeZone"))
	}
	offset, err := parseEditorCatIntQuery(values, "offset", 0, 0, 1_000_000)
	if err != nil {
		return editorCatQueueQuery{}, err
	}
	limit, err := parseEditorCatIntQuery(values, "limit", editorCatDefaultLimit, 1, editorCatMaxLimit)
	if err != nil {
		return editorCatQueueQuery{}, err
	}
	var sourcePaths []string
	if parsed := parseEditorCatSourcePaths(values.Get("sourcePaths")); len(parsed) > 0 {
		sourcePaths = parsed
	}
	branch := nativeproject.ResolveBranchName(values.Get("branch"))
	if len(branch) > 128 {
		return editorCatQueueQuery{}, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	return editorCatQueueQuery{
		sourcePath:           sourcePath,
		targetLocale:         targetLocale,
		search:               search,
		wholeWord:            wholeWord,
		pattern:              pattern,
		queueFilter:          queueFilter,
		queueFilterQualifier: queueFilterQualifier,
		queueSort:            queueSort,
		advancedFilter:       advancedFilter,
		offset:               offset,
		limit:                limit,
		afterID:              parseEditorCatAfterID(values.Get("afterId")),
		sourcePaths:          sourcePaths,
		grouped:              trimEditorCat(values.Get("grouped")) == "true",
		branch:               branch,
		includeTargets:       trimEditorCat(values.Get("includeTargets")) == "true",
	}, nil
}

func (api *editorCatAPI) getQueue(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	queue, err := api.loadQueue(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"contentEditorQueue": queue}, 200, nil
}

func (api *editorCatAPI) getFile(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	queue, err := api.loadQueue(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"contentEditorFile": queue}, 200, nil
}

func (api *editorCatAPI) loadQueue(r *http.Request, actor editorCatActor, project editorCatProject) (editorCatQueueFile, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return editorCatQueueFile{}, err
	}
	query, err := parseEditorCatQueueQuery(r.URL.Query())
	if err != nil {
		return editorCatQueueFile{}, err
	}
	noteRequest(r,
		"queue_kind", editorCatQueueKind(query.sourcePath),
		"target_locale", query.targetLocale,
		"queue_filter", query.queueFilter,
		"queue_filter_qualifier", query.queueFilterQualifier,
		"queue_sort", query.queueSort,
		"limit", query.limit,
		"offset", query.offset,
		"has_after", query.afterID.Valid,
		"has_search", query.search != "",
		"whole_word", query.wholeWord,
		"regex", query.pattern != nil,
		"match_any", query.advancedFilter.matchesAny(),
		"grouped", query.grouped,
	)
	var queue editorCatQueueFile
	if isEditorCatAllFiles(query.sourcePath) {
		queue, err = api.loadAllFilesQueue(r, actor, project, query)
	} else if isEditorCatOffice(query.sourcePath) {
		queue, err = api.loadOfficeQueue(r, actor, project, query)
	} else if isEditorCatPdf(query.sourcePath) {
		queue, err = api.loadPdfQueue(r, actor, project, query)
	} else if isEditorCatBinaryWholeFile(query.sourcePath) {
		queue, err = api.loadWholeFileQueue(r, actor, project, query)
	} else {
		queue, err = api.loadTextFileQueue(r, actor, project, query)
		if err == nil && isEditorCatDocument(query.sourcePath) {
			unfiltered := !editorCatQueueIsFiltered(query) && query.queueFilterQualifier == ""
			empty := len(queue.Segments) == 0 && (queue.Pagination == nil || queue.Pagination.TotalCount == 0)
			if unfiltered && empty {
				queue, err = api.loadWholeFileQueue(r, actor, project, query)
			} else {
				var view *editorCatDocumentView
				var viewErr error
				if isEditorCatHtml(query.sourcePath) {
					sourceFileID, idErr := api.sourceFileID(r, actor, project, query.sourcePath)
					if idErr != nil {
						return editorCatQueueFile{}, idErr
					}
					view, viewErr = api.generatedFileDocumentView(r, actor, project, query, sourceFileID)
				} else {
					view, viewErr = api.loadDocumentView(r, actor, project, query)
					// A document with strings is written from them, as HTML is: File view shows the
					// download, so a saved translation shows in the document. An AsciiDoc file is
					// saved as a whole, so its saved copy stays: a save has to name the copy it
					// replaces, or it could drop someone else's text.
					if viewErr == nil && view != nil && (view.TargetAssetURL == nil || !isEditorCatAsciiDoc(query.sourcePath)) {
						targetURL := editorCatGeneratedDownloadPath(actor.OrganizationSlug, project.ID, query.sourcePath, query.targetLocale, query.branch)
						view.TargetAssetURL = &targetURL
					}
				}
				if viewErr != nil {
					return editorCatQueueFile{}, viewErr
				}
				queue.DocumentView = view
			}
		} else if err == nil && queue.sourceFileID != "" {
			queue.FilePreview = textFilePreview(actor, project, query, queue.sourceAssetURL)
		}
	}
	if err != nil {
		return editorCatQueueFile{}, err
	}
	noteRequest(r, "segments", len(queue.Segments))
	if queue.Pagination != nil {
		noteRequest(r, "total", queue.Pagination.TotalCount, "has_more", queue.Pagination.HasMore)
	}
	if query.includeTargets {
		queue.Targets = api.loadQueueTargets(r, actor, project, query, queue.Segments)
	}
	return api.withQueueContext(r, actor, project, queue)
}

// loadQueueTargets reads the page's translations in the queue's locale. It returns nil when
// the page has none to read or the read fails: the editor then loads each row's translation
// on its own, as it does without includeTargets.
func (api *editorCatAPI) loadQueueTargets(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, segments []editorCatSegment) []editorCatTargetRow {
	if len(segments) == 0 || len(segments) > editorCatTargetMaxSegments || isEditorCatBinaryWholeFile(query.sourcePath) ||
		isEditorCatOffice(query.sourcePath) || isEditorCatPdf(query.sourcePath) {
		return nil
	}
	body := editorCatTargetsBody{
		Segments:      make([]editorCatTargetIdentity, 0, len(segments)),
		TargetLocales: []string{query.targetLocale},
		IncludeQa:     true,
	}
	seen := make(map[editorCatTargetIdentity]bool, len(segments))
	for _, segment := range segments {
		sourcePath := query.sourcePath
		if segment.SourcePath != nil && *segment.SourcePath != "" {
			sourcePath = *segment.SourcePath
		}
		identity := editorCatTargetIdentity{ExternalStringID: segment.ExternalStringID, SourcePath: sourcePath}
		if seen[identity] {
			continue
		}
		seen[identity] = true
		body.Segments = append(body.Segments, identity)
	}
	if err := body.validate(); err != nil {
		noteRequest(r, "inline_targets", "skipped")
		return nil
	}
	targets, err := api.loadSegmentTargets(r, actor, project, body)
	if err != nil {
		if r.Context().Err() == nil {
			slog.WarnContext(r.Context(), "editor cat: inline queue targets failed", "error", err)
		}
		noteRequest(r, "inline_targets", "failed")
		return nil
	}
	noteRequest(r, "inline_targets", len(targets))
	return targets
}

func editorCatQueueKind(sourcePath string) string {
	if isEditorCatAllFiles(sourcePath) {
		return "all_files"
	}
	if isEditorCatOffice(sourcePath) {
		return "office"
	}
	if isEditorCatPdf(sourcePath) {
		return "pdf"
	}
	if isEditorCatBinaryWholeFile(sourcePath) {
		return "whole_file"
	}
	if isEditorCatDocument(sourcePath) {
		return "document"
	}
	return "text"
}

func (api *editorCatAPI) loadTextFileQueue(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (editorCatQueueFile, error) {
	var messageFormat string
	var placeholderPatterns []string
	var storedFileID *string
	sourceFileID, err := api.readSourceFile(r, actor, project, query.sourcePath,
		`, message_format, `+segmentvalidate.EffectivePlaceholderPatternsSQL("placeholder_patterns", "project_id")+`, `+editorCatLatestStoredFileSQL,
		&messageFormat, &placeholderPatterns, &storedFileID)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	keys, size, err := api.listKeys(r, actor, project, query, &sourceFileID, false)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	keys = api.rewriteHashedHTMLQueueKeys(r, actor, project, query.sourcePath, keys)
	var sourceAssetURL, lottieSourceURL *string
	if storedFileID != nil && *storedFileID != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *storedFileID)
		sourceAssetURL = &url
	}
	if isEditorCatLottie(query.sourcePath, keys) {
		lottieSourceURL = sourceAssetURL
	}
	pagination := editorCatPagination{
		Offset:         query.offset,
		Limit:          query.limit,
		ReturnedCount:  len(keys),
		TotalCount:     size.rows,
		HasMore:        query.offset+len(keys) < size.rows,
		IsTotalPartial: size.isPartial,
		WordCount:      size.words,
	}
	return editorCatQueueFile{
		sourceFileID:           sourceFileID,
		sourceAssetURL:         sourceAssetURL,
		LottieSourceURL:        lottieSourceURL,
		SourcePath:             query.sourcePath,
		Filename:               filenameFromSourcePath(query.sourcePath),
		Provider:               nil,
		MessageFormat:          messageFormat,
		PlaceholderPatterns:    placeholderPatterns,
		TargetLocale:           query.targetLocale,
		CanEditTranslations:    actor.CanEditLocale(query.targetLocale),
		CanApproveTranslations: actor.CanEditLocale(query.targetLocale) && actor.CanApproveLocale(query.targetLocale),
		CanManageStrings:       actor.CanManageSegments(),
		Truncated:              pagination.HasMore,
		Segments:               keys,
		Pagination:             &pagination,
	}, nil
}

// editorCatLottieTextKey matches the keys the CLI gives the text layers of a Lottie animation
// (isLottieTextKey in the web app).
var editorCatLottieTextKey = regexp.MustCompile(`^(?:layers|assets\[\d+\]\.layers)\[\d+\]\.t\.d\.k\[\d+\]\.s\.t$`)

// isEditorCatLottie reports whether a file is a Lottie animation. A .json file is one when all of
// its strings are animation text.
func isEditorCatLottie(sourcePath string, segments []editorCatSegment) bool {
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".lottie":
		return true
	case ".json":
		return len(segments) > 0 && !slices.ContainsFunc(segments, func(segment editorCatSegment) bool {
			return !editorCatLottieTextKey.MatchString(segment.Key)
		})
	default:
		return false
	}
}

// editorCatLatestStoredFileSQL is the stored file of a source file's newest version, or null when
// it has none. It is read with the source file, so opening a file does not wait for it separately.
const editorCatLatestStoredFileSQL = `(
            select v.stored_file_id
            from repository_source_file_versions v
            where v.organization_id = repository_source_files.organization_id
                and v.project_id = repository_source_files.project_id
                and v.repository_source_file_id = repository_source_files.id
            order by v.created_at desc, v.id desc
            limit 1)`

// textFilePreview points File view at a string file and at the copy the web app writes from its
// translations. It is nil when the file's upload was not kept.
func textFilePreview(actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceURL *string) *editorCatFilePreview {
	if sourceURL == nil {
		return nil
	}
	return &editorCatFilePreview{
		SourceAssetURL: *sourceURL,
		TargetAssetURL: editorCatGeneratedDownloadPath(actor.OrganizationSlug, project.ID, query.sourcePath, query.targetLocale, query.branch),
	}
}

func (api *editorCatAPI) loadAllFilesQueue(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (editorCatQueueFile, error) {
	keys, size, err := api.listKeys(r, actor, project, query, nil, true)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	pagination := editorCatPagination{
		Offset:         query.offset,
		Limit:          query.limit,
		ReturnedCount:  len(keys),
		TotalCount:     size.rows,
		HasMore:        query.offset+len(keys) < size.rows,
		IsTotalPartial: size.isPartial,
		WordCount:      size.words,
	}
	return editorCatQueueFile{
		SourcePath:             "*",
		Filename:               "All Files",
		Provider:               nil,
		TargetLocale:           query.targetLocale,
		CanEditTranslations:    actor.CanEditLocale(query.targetLocale),
		CanApproveTranslations: actor.CanEditLocale(query.targetLocale) && actor.CanApproveLocale(query.targetLocale),
		CanManageStrings:       actor.CanManageSegments(),
		Truncated:              pagination.HasMore,
		Segments:               keys,
		Pagination:             &pagination,
	}, nil
}

func (api *editorCatAPI) loadWholeFileQueue(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (editorCatQueueFile, error) {
	sourceFileID, err := api.sourceFileID(r, actor, project, query.sourcePath)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	kind := editorCatSourceKind(query.sourcePath)
	contentKind := string(kind)
	variantTable := "project_image_variants"
	if kind == editorCatKindVideo {
		variantTable = "project_video_variants"
	}
	var sourceStored, targetStored, variantID, variantStatus *string
	err = api.Pool.QueryRow(r.Context(), `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&sourceStored)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return editorCatQueueFile{}, err
	}
	_ = api.Pool.QueryRow(r.Context(), `
        select id, stored_file_id, status from `+variantTable+`
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, query.sourcePath, query.targetLocale).Scan(&variantID, &targetStored, &variantStatus)
	var createdAt, updatedAt time.Time
	if err = api.Pool.QueryRow(r.Context(), `
        select created_at, updated_at from repository_source_files
        where id=$1`, sourceFileID).Scan(&createdAt, &updatedAt); err != nil {
		return editorCatQueueFile{}, err
	}
	var sourceURL, targetURL *string
	if sourceStored != nil && *sourceStored != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *sourceStored)
		sourceURL = &url
	}
	if targetStored != nil && *targetStored != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *targetStored)
		targetURL = &url
	}
	segment := editorCatSegment{
		ExternalStringID: binaryEditorCatStringID(sourceFileID, query.sourcePath),
		Key:              query.sourcePath,
		SourceText:       query.sourcePath,
		ContentKind:      &contentKind,
		SourceAssetURL:   sourceURL,
		TargetAssetURL:   targetURL,
		ImageVariantID:   variantID,
		SourceFileID:     &sourceFileID,
	}
	hasComments, hasCommentText := false, false
	if query.advancedFilter != nil && query.advancedFilter.Comments != "" {
		if err := api.Pool.QueryRow(r.Context(), `
            select exists (
                select 1 from project_translation_comments c
                where c.repository_source_file_id=$1 and c.target_locale=$2
            )`, sourceFileID, query.targetLocale).Scan(&hasComments); err != nil {
			return editorCatQueueFile{}, err
		}
	}
	if query.advancedFilter != nil && query.advancedFilter.CommentText != "" {
		if err := api.Pool.QueryRow(r.Context(), `
            select exists (
                select 1 from project_translation_comments c
                where c.repository_source_file_id=$1 and c.target_locale=$2
                  and `+editorCatNFCTextSQL("c.text")+` ilike $3 escape '\'
            )`, sourceFileID, query.targetLocale, "%"+escapeEditorCatIlike(query.advancedFilter.CommentText)+"%").Scan(&hasCommentText); err != nil {
			return editorCatQueueFile{}, err
		}
	}
	segments := []editorCatSegment{}
	status := ""
	if variantStatus != nil {
		status = *variantStatus
	}
	if editorCatWholeFileMatchesAdvanced(editorCatWholeFileSubject{
		contentKind:    contentKind,
		hasCommentText: hasCommentText,
		hasTarget:      targetStored != nil && *targetStored != "",
		status:         status,
		hasComments:    hasComments,
		createdAt:      createdAt,
		updatedAt:      updatedAt,
	}, query.advancedFilter) {
		segments = append(segments, segment)
	}
	return editorCatQueueFile{
		SourcePath:             query.sourcePath,
		Filename:               filenameFromSourcePath(query.sourcePath),
		Provider:               nil,
		TargetLocale:           query.targetLocale,
		CanEditTranslations:    actor.CanEditLocale(query.targetLocale),
		CanApproveTranslations: actor.CanEditLocale(query.targetLocale) && actor.CanApproveLocale(query.targetLocale),
		CanManageStrings:       actor.CanManageSegments(),
		Truncated:              false,
		Segments:               segments,
	}, nil
}

func (api *editorCatAPI) loadDocumentView(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (*editorCatDocumentView, error) {
	sourceFileID, err := api.sourceFileID(r, actor, project, query.sourcePath)
	if err != nil {
		return nil, err
	}
	var sourceStored, targetStored, variantID *string
	err = api.Pool.QueryRow(r.Context(), `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&sourceStored)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	_ = api.Pool.QueryRow(r.Context(), `
        select id, stored_file_id from project_image_variants
        where organization_id=$1 and project_id=$2 and source_path=$3 and target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, query.sourcePath, query.targetLocale).Scan(&variantID, &targetStored)
	var sourceURL, targetURL *string
	if sourceStored != nil && *sourceStored != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *sourceStored)
		sourceURL = &url
	}
	if targetStored != nil && *targetStored != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *targetStored)
		targetURL = &url
	}
	return &editorCatDocumentView{
		ExternalStringID: binaryEditorCatStringID(sourceFileID, query.sourcePath),
		SourceAssetURL:   sourceURL,
		TargetAssetURL:   targetURL,
		ImageVariantID:   variantID,
	}, nil
}

// loadOfficeQueue serves segmented Office files as text segments with a File view
// on the generated download. Files without keys keep the whole-file queue.
func (api *editorCatAPI) loadOfficeQueue(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (editorCatQueueFile, error) {
	sourceFileID, err := api.sourceFileID(r, actor, project, query.sourcePath)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	keyed, err := api.sourceFileHasKeys(r, actor, project, sourceFileID)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	if !keyed {
		return api.loadWholeFileQueue(r, actor, project, query)
	}
	queue, err := api.loadTextFileQueue(r, actor, project, query)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	view, err := api.generatedFileDocumentView(r, actor, project, query, sourceFileID)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	queue.DocumentView = view
	return queue, nil
}

// loadPdfQueue serves PDF block keys as text segments with a File view on the
// generated download. PDFs without keys keep the plain text queue.
func (api *editorCatAPI) loadPdfQueue(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (editorCatQueueFile, error) {
	sourceFileID, err := api.sourceFileID(r, actor, project, query.sourcePath)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	queue, err := api.loadTextFileQueue(r, actor, project, query)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	keyed, err := api.sourceFileHasKeys(r, actor, project, sourceFileID)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	if !keyed {
		return queue, nil
	}
	view, err := api.generatedFileDocumentView(r, actor, project, query, sourceFileID)
	if err != nil {
		return editorCatQueueFile{}, err
	}
	queue.DocumentView = view
	return queue, nil
}

func (api *editorCatAPI) sourceFileHasKeys(r *http.Request, actor editorCatActor, project editorCatProject, sourceFileID string) (bool, error) {
	var keyed bool
	err := api.Pool.QueryRow(r.Context(), `
        select exists(select 1 from project_translation_keys
        where organization_id=$1 and project_id=$2 and repository_source_file_id=$3)`,
		actor.OrganizationID, project.ID, sourceFileID).Scan(&keyed)
	return keyed, err
}

// generatedFileDocumentView points File view at the latest source upload and
// the translations download the web app generates from segment translations.
func (api *editorCatAPI) generatedFileDocumentView(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID string) (*editorCatDocumentView, error) {
	var sourceStored *string
	err := api.Pool.QueryRow(r.Context(), `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&sourceStored)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	var sourceURL *string
	if sourceStored != nil && *sourceStored != "" {
		url := editorCatAssetPath(actor.OrganizationSlug, project.ID, *sourceStored)
		sourceURL = &url
	}
	targetURL := editorCatGeneratedDownloadPath(actor.OrganizationSlug, project.ID, query.sourcePath, query.targetLocale, query.branch)
	return &editorCatDocumentView{
		ExternalStringID: binaryEditorCatStringID(sourceFileID, query.sourcePath),
		SourceAssetURL:   sourceURL,
		TargetAssetURL:   &targetURL,
	}, nil
}

// editorCatGeneratedDownloadPath matches projectOfficeTranslationDownloadPath in the web app.
// editorCatGeneratedDownloadPath is the web route that writes the file in a language. A
// version branch other than the default goes in the query, or the route would write the
// default branch's file. A preview shows text in review whatever the project's delivery requirement.
func editorCatGeneratedDownloadPath(organizationSlug, projectID, sourcePath, targetLocale, branch string) string {
	path := "/api/orgs/" + url.PathEscape(organizationSlug) + "/projects/" + url.PathEscape(projectID) +
		"/files/translations/download?sourcePath=" + url.QueryEscape(sourcePath) + "&locale=" + url.QueryEscape(targetLocale)
	if branch = nativeproject.ResolveBranchName(branch); branch != nativeproject.DefaultBranchName {
		path += "&branch=" + url.QueryEscape(branch)
	}
	return path + "&preview=true"
}

func (api *editorCatAPI) sourceFileID(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath string) (string, error) {
	return api.readSourceFile(r, actor, project, sourcePath, "")
}

// readSourceFile returns the ID of a source file, and reads more of its columns into dest.
func (api *editorCatAPI) readSourceFile(r *http.Request, actor editorCatActor, project editorCatProject, sourcePath, columns string, dest ...any) (string, error) {
	branch := nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	var id string
	err := api.Pool.QueryRow(r.Context(), `
        select id`+columns+` from repository_source_files
        where organization_id=$1 and project_id=$2 and source_path=$3 and branch_name=$4
        limit 1`, actor.OrganizationID, project.ID, sourcePath, branch).Scan(append([]any{&id}, dest...)...)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", editorCatFailure(400, "source_file_not_found", "Source file not found for the given path")
	}
	servicelog.Identify(r.Context(), "source_file_id", id)
	return id, err
}

// editorCatIlikeReplacer is reused across escapeEditorCatIlike calls to avoid
// rebuilding the replacer trie and allocating heap memory on every ILIKE escape.
var editorCatIlikeReplacer = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// editorCatTrigramSearchMinRunes is the shortest search that has trigrams to look up.
const editorCatTrigramSearchMinRunes = 3

// editorCatKeySearchTextSQL is the key text that idx_project_translation_keys_search_trgm indexes
// in NFC: key, source text and context joined by a unit separator. The web editor uses the same text.
const editorCatKeySearchTextSQL = `(s.key || chr(31) || s.source_text || chr(31) || coalesce(s.context, ''))`

// editorCatSearchProbeLimit is how many matches a search reads through the trigram indexes before
// it reads the queue's strings instead. The indexes only find candidates, and checking each one
// normalizes its text, which costs more than a plain read once a large share of a project matches.
const editorCatSearchProbeLimit = 2000

// editorCatNFCTextSQL is textExpr in NFC, the same value as normalize(textExpr, NFC). normalize
// rebuilds every text it is given, so text that is already NFC is left as it is: ASCII, told by
// its length, and then whatever the cheaper check says is composed. Trigram indexes hold the plain
// normalize expression and do not match this one.
func editorCatNFCTextSQL(textExpr string) string {
	return `(case when octet_length(` + textExpr + `) = char_length(` + textExpr + `) then ` + textExpr +
		` when ` + textExpr + ` is nfc normalized then ` + textExpr +
		` else normalize(` + textExpr + `, NFC) end)`
}

// searchEditorCatKeys returns the keys whose key, source text, context or translation in the
// queue's language contains the query's search. The queue filters them further.
//
// A search that finds little is answered by the trigram indexes. One that finds at least
// editorCatSearchProbeLimit strings, or is too short to have trigrams, reads the strings of the
// queue's branch or file.
//
// The matches are read first, and not by a subquery of the queue's own statement, so that
// PostgreSQL plans that statement knowing how many there are. It cannot estimate a search well, and
// could repeat the whole search for every file, or for every string right after an import.
//
// A search for whole words also reads the texts it found, and editorCatContainsWord decides. A
// regular expression is matched by searchEditorCatKeysByPattern.
func searchEditorCatKeys(ctx context.Context, tx pgx.Tx, organizationID, projectID string, query editorCatQueueQuery, sourceFileID *string) ([]pgtype.UUID, error) {
	if query.pattern != nil {
		return searchEditorCatKeysByPattern(ctx, tx, organizationID, projectID, query, sourceFileID, editorCatPatternSearchTimeout)
	}
	// The unit separator joins the parts of the key text, so a match never spans two of them.
	search := strings.ReplaceAll(query.search, "\x1f", "")
	pattern := "%" + escapeEditorCatIlike(search) + "%"
	keyText, translationText, allText := "", "", ""
	var word *regexp.Regexp
	if query.wholeWord {
		keyText, translationText = `, `+editorCatKeySearchTextSQL, `, t.text`
		allText = `, ` + editorCatKeySearchTextSQL + ` || chr(31) || coalesce(t.text, '')`
		var err error
		if word, err = regexp.Compile(`(?i)` + regexp.QuoteMeta(search)); err != nil {
			return nil, err
		}
	}
	if utf8.RuneCountInString(query.search) >= editorCatTrigramSearchMinRunes {
		// The expressions must match the trigram indexes exactly.
		limit := strconv.Itoa(editorCatSearchProbeLimit)
		rows, err := tx.Query(ctx, `
        (select s.id`+keyText+` from project_translation_keys s
        where s.project_id=$2 and s.organization_id=$1
          and normalize(`+editorCatKeySearchTextSQL+`, NFC) ilike $3 escape '\'
        limit `+limit+`)
        union all
        (select t.translation_key_id`+translationText+` from project_translations t
        where t.project_id=$2 and t.organization_id=$1
          and t.target_locale=$4 and normalize(t.text, NFC) ilike $3 escape '\'
        limit `+limit+`)`, organizationID, projectID, pattern, query.targetLocale)
		if err != nil {
			return nil, err
		}
		matches, read, err := collectEditorCatSearchMatches(rows, word)
		if err != nil {
			return nil, err
		}
		// With fewer rows than the limit, neither side was cut short.
		if read < editorCatSearchProbeLimit {
			return matches, nil
		}
	}
	scope, args := editorCatSearchedStringsSQL(query, sourceFileID, []any{organizationID, projectID, pattern, query.targetLocale})
	rows, err := tx.Query(ctx, `
        select s.id`+allText+`
        from project_translation_keys s
        left join project_translations t on t.translation_key_id=s.id and t.project_id=$2 and t.organization_id=$1
          and t.target_locale=$4
        where s.project_id=$2 and s.organization_id=$1 and `+scope+`
          and (`+editorCatNFCTextSQL(editorCatKeySearchTextSQL)+` ilike $3 escape '\'
            or `+editorCatNFCTextSQL("t.text")+` ilike $3 escape '\')`, args...)
	if err != nil {
		return nil, err
	}
	matches, _, err := collectEditorCatSearchMatches(rows, word)
	return matches, err
}

// editorCatSearchedStringsSQL holds a search that reads the queue's strings, aliased s, to its file
// or branch, and to the strings near a page when it has them. It adds what it needs to args.
func editorCatSearchedStringsSQL(query editorCatQueueQuery, sourceFileID *string, args []any) (string, []any) {
	scope := `s.branch_name=$`
	if sourceFileID != nil {
		scope = `s.repository_source_file_id=$`
		args = append(args, *sourceFileID)
	} else {
		args = append(args, query.branch)
	}
	scope += strconv.Itoa(len(args))
	if query.nearby != nil {
		args = append(args, query.nearby)
		scope += ` and s.id=any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	return scope, args
}

// collectEditorCatSearchMatches returns the ids of a search's rows and how many rows there were.
// With a word, a row also has the text it matched, and is kept when the word is whole in it.
func collectEditorCatSearchMatches(rows pgx.Rows, word *regexp.Regexp) ([]pgtype.UUID, int, error) {
	if word == nil {
		matches, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
		return matches, len(matches), err
	}
	matches, read := []pgtype.UUID{}, 0
	var id pgtype.UUID
	var text string
	_, err := pgx.ForEachRow(rows, []any{&id, &text}, func() error {
		read++
		if editorCatContainsWord(norm.NFC.String(text), word) {
			matches = append(matches, id)
		}
		return nil
	})
	return matches, read, err
}

// editorCatContainsWord reports whether text has a match of word that is not part of a longer word,
// by the rule that find and replace has for whole words.
func editorCatContainsWord(text string, word *regexp.Regexp) bool {
	for from := 0; from < len(text); {
		match := word.FindStringIndex(text[from:])
		if match == nil {
			return false
		}
		start, end := from+match[0], from+match[1]
		if editorCatIsWholeWord(text, start, end) {
			return true
		}
		// The next match can start inside this one.
		_, size := utf8.DecodeRuneInString(text[start:])
		from = start + size
	}
	return false
}

func escapeEditorCatIlike(value string) string {
	return editorCatIlikeReplacer.Replace(value)
}

// editorCatQueueScope is the SQL a queue reads its keys with, before sorting and paging. The
// key table is aliased k; join adds the source file as f when the queue spans files.
type editorCatQueueScope struct {
	join string
	// where and args select the queue's keys: its file scope, search and filters.
	where string
	args  []any
	// filterJoin adds what the filters in where read. It goes after join, and never adds or removes a
	// key.
	filterJoin string
	// scopeWhere and scopeArgs select the file scope alone, without search or filters.
	scopeWhere string
	scopeArgs  []any
}

// editorCatQueueShowsHidden reports whether the queue asks for hidden strings, through the
// Hidden preset or the Visibility filter.
func editorCatQueueShowsHidden(query editorCatQueueQuery) bool {
	if query.queueFilter == "hidden" {
		return true
	}
	return query.advancedFilter != nil && query.advancedFilter.Visibility == "hidden"
}

// editorCatQueueLeavesOutHiddenFiles reports whether a queue over every file leaves out the files a
// manager hid. A task's strings and hidden strings were asked for by name, so they stay. So do the
// files a queue names, which its caller checks first. GroupOccurrenceIDs leaves out the same files.
func editorCatQueueLeavesOutHiddenFiles(query editorCatQueueQuery) bool {
	isTask := query.advancedFilter != nil && query.advancedFilter.JobID != ""
	return !isTask && !editorCatQueueShowsHidden(query)
}

// queueScope runs the queue's search, if it has one, and returns the SQL its keys are read with in
// the same transaction.
func (api *editorCatAPI) queueScope(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string, includeSourcePath bool) (editorCatQueueScope, error) {
	var searchMatches []pgtype.UUID
	var err error
	if query.search != "" {
		if searchMatches, err = searchEditorCatKeys(ctx, tx, actor.OrganizationID, project.ID, query, sourceFileID); err != nil {
			return editorCatQueueScope{}, err
		}
	}
	if filter := query.advancedFilter; filter != nil && filter.CommentText != "" {
		if query.commentMatches, err = searchEditorCatComments(ctx, tx, actor.OrganizationID, project.ID, query.targetLocale, filter.CommentText); err != nil {
			return editorCatQueueScope{}, err
		}
	}
	if filter := query.advancedFilter; filter != nil && filter.Repetitions != "" {
		files := editorCatQueueFilesSQL(actor, project, query, sourceFileID, includeSourcePath)
		if query.repetitionMatches, err = searchEditorCatRepetitions(ctx, tx, files, query.targetLocale); err != nil {
			return editorCatQueueScope{}, err
		}
	}
	if query.advancedFilter.asksForMemoryMatch() {
		files := editorCatQueueFilesSQL(actor, project, query, sourceFileID, includeSourcePath)
		if query.memoryMatches, err = searchEditorCatMemoryMatches(ctx, tx, files, query); err != nil {
			return editorCatQueueScope{}, err
		}
	}
	return editorCatQueueScopeSQL(actor, project, query, sourceFileID, includeSourcePath, searchMatches), nil
}

// editorCatQueueFiles selects every string in the queue's files, without its search or filters.
type editorCatQueueFiles struct {
	join  string
	where string
	args  []any
}

// ownStringsSQL leaves out the plural forms ingest added for other locales, such as few for Polish:
// they are not targetLocale's strings.
func (files editorCatQueueFiles) ownStringsSQL(targetLocale string) (string, []any) {
	args := append(slices.Clone(files.args), targetLocale)
	return files.where + ` and ` + pluralFormAppliesSQL("k", "$"+strconv.Itoa(len(args))+"::text"), args
}

func editorCatQueueFilesSQL(actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string, includeSourcePath bool) editorCatQueueFiles {
	args := []any{actor.OrganizationID, project.ID}
	where := `k.organization_id=$1 and k.project_id=$2 and ` + editorCatExcludeCalloutFenceSQL("k")
	if sourceFileID == nil {
		args = append(args, query.branch)
		where += ` and k.branch_name=$` + strconv.Itoa(len(args))
	}
	if sourceFileID != nil {
		args = append(args, *sourceFileID)
		where += ` and k.repository_source_file_id=$` + strconv.Itoa(len(args))
	}
	// A queue of hidden strings or strings that match another filter leaves the others out of hidden
	// files, as it does without the Hidden filter.
	showsOtherStrings := query.advancedFilter.matchesAny() && query.advancedFilter.JobID == ""
	if includeSourcePath {
		where += ` and k.repository_source_file_id is not null`
		if len(query.sourcePaths) > 0 {
			args = append(args, query.sourcePaths)
			where += ` and f.source_path = any($` + strconv.Itoa(len(args)) + `::text[])`
		} else if editorCatQueueLeavesOutHiddenFiles(query) {
			where += ` and not f.is_hidden`
		} else if showsOtherStrings {
			where += ` and (not f.is_hidden or k.is_hidden)`
		}
	}
	// Strings the file no longer has, after a new version or a re-read with other import
	// settings, are hidden by sync and keep their translations in case they come back. They are
	// not in the file, so the queue, its count and merged rows leave them out unless hidden
	// strings are asked for. Strings someone hid by hand stay in the queue.
	if !editorCatQueueShowsHidden(query) {
		where += ` and k.hidden_by_sync_at is null`
	} else if showsOtherStrings {
		where += ` and (k.hidden_by_sync_at is null or k.is_hidden)`
	}
	join := ""
	if includeSourcePath {
		join = ` inner join repository_source_files f on f.id = k.repository_source_file_id`
	}
	return editorCatQueueFiles{join: join, where: where, args: args}
}

// editorCatQueueScopeSQL builds the queue's SQL. searchMatches are the keys its search found, and
// are read only when the query has one.
func editorCatQueueScopeSQL(actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string, includeSourcePath bool, searchMatches []pgtype.UUID) editorCatQueueScope {
	// Occurrences are counted across the whole file scope, independent of search and filter,
	// because a grouped save writes every occurrence in that scope.
	files := editorCatQueueFilesSQL(actor, project, query, sourceFileID, includeSourcePath)
	where, args := files.ownStringsSQL(query.targetLocale)
	if query.search != "" {
		args = append(args, searchMatches)
		where += ` and k.id = any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	// pgx rejects unused arguments. The filters bind targetLocale again only when their SQL
	// references it. The count query has no ORDER BY, so a sort that needs the locale must not add
	// that argument to the count.
	filterJoin := ``
	if query.advancedFilter.matchesAny() && editorCatQueueNeedsLocale(query) {
		// The filters bind the locale first.
		filterJoin = editorCatMatchAnyJoinSQL(1, 2, len(args)+1)
	}
	where, args = appendEditorCatQueueFilterSQL(where, args, query, 1, 2)
	return editorCatQueueScope{join: files.join, filterJoin: filterJoin, where: where, args: args, scopeWhere: files.where, scopeArgs: files.args}
}

func isValidEditorCatQueueSort(sort string) bool {
	switch sort {
	case "file_order",
		"file_order_desc",
		"untranslated_first",
		"key_asc",
		"key_desc",
		"source_length_asc",
		"source_length_desc",
		"source_text_asc",
		"source_text_desc",
		"target_text_asc",
		"target_text_desc",
		"target_length_asc",
		"target_length_desc",
		"inline_tags_desc",
		"inline_tags_asc",
		"updated_desc",
		"updated_asc",
		"created_desc",
		"created_asc",
		"qa_issues_desc":
		return true
	default:
		return false
	}
}

// editorCatInlineTagCountSQL is the number of tags in a string's source text.
const editorCatInlineTagCountSQL = `regexp_count(k.source_text, '` + editorCatInlineTagPattern + `')`

// editorCatQueueOrder is how a queue's keys are sorted.
type editorCatQueueOrder struct {
	// join adds the string's translation in the queue's language as st, for the sorts that read it.
	// It goes after the queue scope's own join, and never adds or removes a key.
	join  string
	terms []editorCatQueueOrderTerm
}

type editorCatQueueOrderTerm struct {
	value     string
	direction string
}

// by is the ORDER BY clause.
func (order editorCatQueueOrder) by() string {
	parts := make([]string, len(order.terms))
	for i, term := range order.terms {
		parts[i] = strings.TrimSpace(term.value + ` ` + term.direction)
	}
	return strings.Join(parts, `, `)
}

// columns selects what the queue is sorted by, for a query around this one to sort by byColumns.
func (order editorCatQueueOrder) columns() string {
	parts := make([]string, len(order.terms))
	for i, term := range order.terms {
		parts[i] = term.value + ` as order_` + strconv.Itoa(i+1)
	}
	return strings.Join(parts, `, `)
}

func (order editorCatQueueOrder) byColumns() string {
	parts := make([]string, len(order.terms))
	for i, term := range order.terms {
		parts[i] = strings.TrimSpace(`order_` + strconv.Itoa(i+1) + ` ` + term.direction)
	}
	return strings.Join(parts, `, `)
}

// editorCatQueueOrderSQL returns the order for listKeys, appending targetLocale to args only when the
// sort references it (pgx rejects unused arguments).
//
// A sort by translation needs the translation of every key in the queue. It is joined, because a
// subquery would look each one up on its own: in a project of 1,000,000 strings that took 5 times as
// long.
func editorCatQueueOrderSQL(query editorCatQueueQuery, includeSourcePath bool, args *[]any) editorCatQueueOrder {
	type term = editorCatQueueOrderTerm
	// Keys read in the file's order; keys whose format reports none (null sorts last) by key.
	fileOrder := []term{{`k.position`, ``}, {`k.key`, ``}, {`k.id`, ``}}
	if includeSourcePath {
		fileOrder = append([]term{{`f.source_path`, ``}}, fileOrder...)
	}
	// Strings that sort the same keep the file's order.
	keysOnly := func(value, direction string) editorCatQueueOrder {
		return editorCatQueueOrder{terms: append([]term{{value, direction}}, fileOrder...)}
	}
	withTranslation := func(value, direction string) editorCatQueueOrder {
		*args = append(*args, query.targetLocale)
		order := keysOnly(value, direction)
		order.join = `
            left join project_translations st on st.translation_key_id=k.id and st.organization_id=$1 and st.project_id=$2 and st.target_locale=$` + strconv.Itoa(len(*args))
		return order
	}
	// A string with no translation gives null, which the sorts by it put last in both directions:
	// they are for looking at translations.
	const targetText = `(case when trim(st.text) != '' then st.text end)`
	// greatest leaves out the null of a string with no translation.
	const updatedAt = `greatest(k.updated_at, st.updated_at)`
	switch query.queueSort {
	case "file_order_desc":
		reversed := []term{{`k.position`, `desc nulls first`}, {`k.key`, `desc`}, {`k.id`, `desc`}}
		if includeSourcePath {
			reversed = append([]term{{`f.source_path`, `desc`}}, reversed...)
		}
		return editorCatQueueOrder{terms: reversed}
	case "untranslated_first":
		return withTranslation(`case
            when k.is_hidden then 3
            when coalesce(trim(st.text), '') = '' then 0
            when st.status != 'approved' then 1
            else 2 end`, ``)
	case "key_asc":
		return editorCatQueueOrder{terms: []term{{`lower(k.key)`, `asc`}, {`k.key`, `asc`}, {`k.id`, `asc`}}}
	case "key_desc":
		return editorCatQueueOrder{terms: []term{{`lower(k.key)`, `desc`}, {`k.key`, `desc`}, {`k.id`, `desc`}}}
	case "source_length_asc":
		return keysOnly(`char_length(k.source_text)`, `asc`)
	case "source_length_desc":
		return keysOnly(`char_length(k.source_text)`, `desc`)
	case "source_text_asc":
		return keysOnly(editorCatAlphabeticalSQL(`k.source_text`, query.textCollation), `asc`)
	case "source_text_desc":
		return keysOnly(editorCatAlphabeticalSQL(`k.source_text`, query.textCollation), `desc`)
	case "target_text_asc":
		return withTranslation(editorCatAlphabeticalSQL(targetText, query.textCollation), `asc nulls last`)
	case "target_text_desc":
		return withTranslation(editorCatAlphabeticalSQL(targetText, query.textCollation), `desc nulls last`)
	case "target_length_asc":
		return withTranslation(`char_length(`+targetText+`)`, `asc nulls last`)
	case "target_length_desc":
		return withTranslation(`char_length(`+targetText+`)`, `desc nulls last`)
	case "inline_tags_desc":
		return keysOnly(editorCatInlineTagCountSQL, `desc`)
	case "inline_tags_asc":
		return keysOnly(editorCatInlineTagCountSQL, `asc`)
	case "updated_desc":
		return withTranslation(updatedAt, `desc`)
	case "updated_asc":
		return withTranslation(updatedAt, `asc`)
	case "created_desc":
		return keysOnly(`k.created_at`, `desc`)
	case "created_asc":
		return keysOnly(`k.created_at`, `asc`)
	case "qa_issues_desc":
		*args = append(*args, query.targetLocale)
		return keysOnly(`(select count(*) from translation_qa_findings q where q.translation_key_id=k.id and q.organization_id=$1 and q.project_id=$2 and q.target_locale=$`+strconv.Itoa(len(*args))+` and q.status='open' and q.run_id=(select r.id from translation_qa_runs r where r.organization_id=$1 and r.project_id=$2 and r.status='succeeded' and not (r.summary ? 'scope') order by r.completed_at desc nulls last, r.created_at desc limit 1))`, `desc`)
	default:
		return editorCatQueueOrder{terms: fileOrder}
	}
}

// editorCatGroupedMatchSQL ranks the queue's keys within each group of identical strings. The
// key ranked first is the row a grouped queue shows for the group. A reader sorts the groups with
// order.byColumns, without reading the keys again. words is the group's
// stored word count, or null when it has none or countsWords is false.
func editorCatGroupedMatchSQL(scope editorCatQueueScope, order editorCatQueueOrder, localeN int, countsWords bool) string {
	identity := editorCatGroupIdentitySQL("k")
	words := `null::int`
	if countsWords {
		words = `max(k.source_word_count) over (partition by ` + identity + `)`
	}
	// Prefer an unlocked occurrence so a grouped row stays editable when siblings are.
	lockedRank := `exists(select 1 from project_cat_segment_locks l where l.organization_id=$1 and l.project_id=$2 and l.target_locale=$` + strconv.Itoa(localeN) + ` and l.external_string_id=k.id::text)`
	return `
            select k.id, k.is_hidden, ` + identity + ` as group_identity,
                row_number() over (partition by ` + identity + ` order by ` + lockedRank + `, ` + order.by() + `) as group_rank,
                ` + order.columns() + `, ` + words + ` as words
            from project_translation_keys k` + scope.join + scope.filterJoin + order.join + `
            where ` + scope.where
}

const editorCatQueueReadSettingsSQL = `select set_config('jit', 'off', true), set_config('plan_cache_mode', 'force_custom_plan', true)`

// beginQueueRead starts the transaction a queue's rows are read in, with two of PostgreSQL's
// settings changed. They are local to the transaction, because a pooler may hand the connection to
// someone else.
//
// Just-in-time compilation starts when a plan looks expensive, which one over a large project does
// before it has run, and then takes longer than the read itself. And a search passes its matches as
// an array of a few or of 100,000 keys, so each statement is planned for its own arguments.
func (api *editorCatAPI) beginQueueRead(ctx context.Context) (pgx.Tx, error) {
	batch := &pgx.Batch{}
	batch.BeginTx(pgx.TxOptions{})
	batch.Queue(editorCatQueueReadSettingsSQL)
	results := api.Pool.SendBatch(ctx, batch)
	tx := results.Tx()
	if err := results.Close(); err != nil {
		if tx != nil {
			_ = tx.Rollback(ctx)
		}
		return nil, err
	}
	return tx, nil
}

// countEditorCatQueueKeys counts the queue's rows: its strings, or its groups when it is grouped.
func countEditorCatQueueKeys(ctx context.Context, tx pgx.Tx, query editorCatQueueQuery, scope editorCatQueueScope) (int, error) {
	var total int
	err := tx.QueryRow(ctx, countEditorCatQueueKeysSQL(query, scope), scope.args...).Scan(&total)
	return total, err
}

func countEditorCatQueueKeysSQL(query editorCatQueueQuery, scope editorCatQueueScope) string {
	countExpr := `count(*)`
	if query.grouped {
		countExpr = `count(distinct ` + editorCatGroupIdentitySQL("k") + `)`
	}
	return `select ` + countExpr + ` from project_translation_keys k` + scope.join + scope.filterJoin + ` where ` + scope.where
}

// editorCatQueueSize is how much a queue holds over all of its pages.
type editorCatQueueSize struct {
	// rows is its strings, or its groups when it is grouped.
	rows int
	// words is the source words of those rows. Nil when no search or filter narrows the queue, or
	// when isPartial.
	words *int
	// isPartial is true when rows is counted only up to the page, and one more when others follow it.
	isPartial bool
}

func editorCatQueueIsFiltered(query editorCatQueueQuery) bool {
	return query.search != "" || (query.queueFilter != "" && query.queueFilter != "all") || query.advancedFilter != nil
}

// countEditorCatQueueWords counts the source words of the queue's rows. A group of identical
// strings is one row, so its words count once. Strings have no stored count right after an import
// or an edit, so the text of those is read and counted here.
func countEditorCatQueueWords(ctx context.Context, tx pgx.Tx, query editorCatQueueQuery, scope editorCatQueueScope) (int, error) {
	columns, groupBy := `k.source_word_count as words, k.source_text as source_text`, ``
	if query.grouped {
		columns = `max(k.source_word_count) as words, min(k.source_text) as source_text`
		groupBy = ` group by ` + editorCatGroupIdentitySQL("k")
	}
	rows, err := tx.Query(ctx, `
        select case when words is null then source_text end, count(*), coalesce(sum(words), 0)
        from (
            select `+columns+`
            from project_translation_keys k`+scope.join+scope.filterJoin+`
            where `+scope.where+groupBy+`
        ) matched
        group by 1`, scope.args...)
	if err != nil {
		return 0, err
	}
	total := 0
	var uncountedText *string
	var count, words int
	_, err = pgx.ForEachRow(rows, []any{&uncountedText, &count, &words}, func() error {
		total += words
		if uncountedText != nil {
			total += count * countNativeSourceWords(*uncountedText)
		}
		return nil
	})
	return total, err
}

// editorCatDeepOffset is the offset from which a page in file order is found by sorting the whole
// queue instead of reading the rows before it.
const editorCatDeepOffset = 10_000

func (api *editorCatAPI) listKeys(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string, includeSourcePath bool) ([]editorCatSegment, editorCatQueueSize, error) {
	tx, err := api.beginQueueRead(r.Context())
	if err != nil {
		return nil, editorCatQueueSize{}, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var scope editorCatQueueScope
	var pageAfter []pgtype.UUID
	startsAfterString := false
	if editorCatQueueReadsAfter(query) {
		if pageAfter, scope, startsAfterString, err = api.pageAfter(r.Context(), tx, actor, project, query, sourceFileID, includeSourcePath); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	if !startsAfterString {
		if scope, err = api.queueScope(r.Context(), tx, actor, project, query, sourceFileID, includeSourcePath); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	if query.textCollation, err = editorCatQueueTextCollation(r.Context(), tx, project, query); err != nil {
		return nil, editorCatQueueSize{}, err
	}
	join, where, countArgs, scopeWhere, scopeArgs := scope.join, scope.where, scope.args, scope.scopeWhere, scope.scopeArgs
	listArgs := append([]any(nil), countArgs...)
	order := editorCatQueueOrderSQL(query, includeSourcePath, &listArgs)
	lockLocaleN := 0
	if query.grouped {
		listArgs = append(listArgs, query.targetLocale)
		lockLocaleN = len(listArgs)
	}
	listArgs = append(listArgs, query.limit, query.offset)
	// The source text control is offered where the route would accept it: a lock in any language
	// refuses a source edit.
	selectCols := `k.id, k.key, k.source_text, k.context, k.type, k.max_length, k.metadata, k.is_hidden, (` +
		sourcetext.KeyEditableSQL("k") + ` and not exists (select 1 from project_cat_segment_locks sl
            where sl.organization_id = k.organization_id and sl.project_id = k.project_id
                and sl.external_string_id = k.id::text)), k.tags, k.design_url, k.inline_tags, k.plural_category, k.repository_source_file_id::text, ` + sourcereview.AwaitsSQL("k")
	if includeSourcePath {
		selectCols += `, f.source_path, f.message_format, ` + segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")
	}
	// The rows of all pages, their stored words, and how many rows have no stored count.
	const sizeCols = `(select total from page limit 1), (select words from page limit 1), (select uncounted from page limit 1)`
	const noSizeCols = `0, 0, 0`
	limitN := strconv.Itoa(len(listArgs) - 1)
	offsetN := strconv.Itoa(len(listArgs))
	// The page and the queue's length come from one read of the queue: a search or a filter is
	// the costly part of both. Only the page's rows then load their columns. They are looked up by
	// an array, not a join, which PostgreSQL may turn into a read of the table for every row while
	// its statistics are out of date, as they are right after a large import.
	listSQL := `
        with page as materialized (
            select k.id, count(*) over () as total,
                coalesce(sum(k.source_word_count) over (), 0) as words,
                count(*) filter (where k.source_word_count is null) over () as uncounted
            from project_translation_keys k` + join + scope.filterJoin + order.join + `
            where ` + where + `
            order by ` + order.by() + `
            limit $` + limitN + ` offset $` + offsetN + `
        )
        select ` + selectCols + `, ` + sizeCols + `
        from project_translation_keys k` + join + order.join + `
        where k.id = any(array(select id from page))
        order by ` + order.by()
	// A queue in file order with no search or filter stops reading at the end of its page, so its
	// length is counted on its own. A filter may match only in the last files, and would be checked
	// against all translations again for each file on the way there. A page far from the start would
	// load the columns of every row before it, so it is found like a sorted one.
	isFiltered := editorCatQueueIsFiltered(query)
	countsApart := query.queueSort == "file_order" && !isFiltered && !query.grouped && !startsAfterString
	readsInOrder := countsApart && query.offset < editorCatDeepOffset
	if readsInOrder && !includeSourcePath {
		listSQL = `
        select ` + selectCols + `, ` + noSizeCols + `
        from project_translation_keys k
        where ` + where + `
        order by ` + order.by() + `
        limit $` + limitN + ` offset $` + offsetN
	}
	if readsInOrder && includeSourcePath {
		// The files come first in path order (the offset 0 keeps that subquery apart), and each
		// file's keys are read in file order through its index, so a page stops once it has its
		// rows instead of sorting every key on the branch.
		listSQL = `
        select ` + selectCols + `, ` + noSizeCols + `
        from (
            select f.id, f.source_path, f.message_format, f.placeholder_patterns, f.is_hidden
            from repository_source_files f
            where f.organization_id=$1 and f.project_id=$2
            order by f.source_path
            offset 0
        ) f
        cross join lateral (
            select k.*
            from project_translation_keys k
            where k.repository_source_file_id = f.id and ` + where + `
            order by k.position, k.key, k.id
        ) k
        order by ` + order.by() + `
        limit $` + limitN + ` offset $` + offsetN
	}
	if query.grouped {
		listSQL = `
        with matched as (` + editorCatGroupedMatchSQL(scope, order, lockLocaleN, isFiltered) + `
        ), page as materialized (
            select id, count(*) over () as total,
                coalesce(sum(words) over (), 0) as words,
                count(*) filter (where words is null) over () as uncounted
            from matched
            where group_rank = 1
            order by ` + order.byColumns() + `
            limit $` + limitN + ` offset $` + offsetN + `
        )
        select ` + selectCols + `, ` + sizeCols + `
        from project_translation_keys k` + join + order.join + `
        where k.id = any(array(select id from page))
        order by ` + order.by()
	}
	if startsAfterString {
		listArgs = []any{pageAfter}
		listSQL = `
        select ` + selectCols + `, ` + noSizeCols + `
        from project_translation_keys k` + join + `
        where k.id = any($1::uuid[])
        order by ` + order.by()
	}
	// Counting every string of a large project is most of the work of opening it, so people who open
	// it together share the count.
	sharesCount := countsApart && includeSourcePath
	var waitForCount func() (int, error)
	if sharesCount {
		key := fmt.Sprintf("%q %q", countEditorCatQueueKeysSQL(query, scope), countArgs)
		waitForCount = api.queueCounts.start(r.Context(), key, func(ctx context.Context) (int, error) {
			// Without a transaction of its own, a batch runs as one, so the settings hold for the count.
			var count int
			batch := &pgx.Batch{}
			batch.Queue(editorCatQueueReadSettingsSQL)
			batch.Queue(countEditorCatQueueKeysSQL(query, scope), countArgs...).QueryRow(func(row pgx.Row) error { return row.Scan(&count) })
			err := api.Pool.SendBatch(ctx, batch).Close()
			return count, err
		})
	}
	segments := make([]editorCatSegment, 0)
	var total, words, uncounted, countedApart int
	readRow := func(rows pgx.Rows) error {
		var segment editorCatSegment
		var context, keyType *string
		var maxLength *int
		var metadata []byte
		var hidden, sourceTextEditable, sourceReviewPending bool
		var sourcePath, messageFormat *string
		var placeholderPatterns []string
		dest := []any{&segment.ExternalStringID, &segment.Key, &segment.SourceText, &context, &keyType, &maxLength, &metadata, &hidden, &sourceTextEditable, &segment.Tags, &segment.DesignURL, &segment.InlineTags, &segment.PluralCategory, &segment.SourceFileID, &sourceReviewPending}
		if includeSourcePath {
			dest = append(dest, &sourcePath, &messageFormat, &placeholderPatterns)
		}
		dest = append(dest, &total, &words, &uncounted)
		if err := rows.Scan(dest...); err != nil {
			return err
		}
		segment.Context = context
		segment.Type = keyType
		segment.PluralBase = editorCatPluralBase(segment.Key, segment.PluralCategory)
		if maxLength != nil && *maxLength > 0 {
			segment.MaxLength = maxLength
		}
		if hidden {
			value := true
			segment.IsHidden = &value
		}
		if sourceTextEditable {
			segment.SourceTextEditable = &sourceTextEditable
		}
		if sourceReviewPending {
			segment.SourceReviewPending = &sourceReviewPending
		}
		contentKind := editorCatMetadataContentKind(metadata)
		if contentKind != "" {
			segment.ContentKind = &contentKind
			segment.SourceAssetURL = &segment.SourceText
		}
		if looksLikeEditorCatImageURL(segment.SourceText) || contentKind == "image_url" {
			value := looksLikeEditorCatImageURL(segment.SourceText) || contentKind == "image_url"
			segment.LooksLikeImageURL = &value
		}
		if looksLikeEditorCatVideoURL(segment.SourceText) || contentKind == "video_url" {
			value := looksLikeEditorCatVideoURL(segment.SourceText) || contentKind == "video_url"
			segment.LooksLikeVideoURL = &value
		}
		if includeSourcePath && sourcePath != nil {
			segment.SourcePath = sourcePath
			segment.MessageFormat = messageFormat
			segment.PlaceholderPatterns = placeholderPatterns
		}
		segments = append(segments, segment)
		return nil
	}
	batch := &pgx.Batch{}
	batch.Queue(listSQL, listArgs...).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			if err := readRow(rows); err != nil {
				return err
			}
		}
		return rows.Err()
	})
	if countsApart && !sharesCount {
		batch.Queue(countEditorCatQueueKeysSQL(query, scope), countArgs...).QueryRow(func(row pgx.Row) error { return row.Scan(&countedApart) })
	}
	if err := tx.SendBatch(r.Context(), batch).Close(); err != nil {
		return nil, editorCatQueueSize{}, err
	}
	hasRowAfterPage := startsAfterString && len(segments) > query.limit
	if hasRowAfterPage {
		segments = segments[:query.limit]
	}
	// A page past the end has no row to carry the length.
	isPastEnd := len(segments) == 0 && query.offset > 0
	if startsAfterString {
		total = query.offset + len(segments)
		if hasRowAfterPage {
			total++
		}
	} else if countsApart {
		total = countedApart
	} else if isPastEnd {
		if total, err = countEditorCatQueueKeys(r.Context(), tx, query, scope); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	size := editorCatQueueSize{isPartial: startsAfterString}
	if isFiltered && !startsAfterString {
		if isPastEnd || uncounted > 0 {
			if words, err = countEditorCatQueueWords(r.Context(), tx, query, scope); err != nil {
				return nil, editorCatQueueSize{}, err
			}
		}
		size.words = &words
	}
	copiesWhere, copiesArgs := scopeWhere, scopeArgs
	if !query.grouped {
		// Counted as the Repetitions filter does. A grouped save also writes the plural forms of
		// other locales, so a grouped queue reads those too.
		copiesWhere, copiesArgs = editorCatQueueFiles{where: scopeWhere, args: scopeArgs}.ownStringsSQL(query.targetLocale)
	}
	// The page's other reads need only its rows, so they go together. A grouped queue takes the
	// status of its rows from their copies, and reads the rest after them.
	copies := map[string][]editorCatCopy{}
	pageReads := &pgx.Batch{}
	if query.grouped {
		queueEditorCatCopies(pageReads, segments, sourceFileID == nil, join, copiesWhere, copiesArgs, copies)
	} else {
		queueRepetitionCounts(pageReads, segments, sourceFileID == nil, join, copiesWhere, copiesArgs)
		queueTargetStatuses(pageReads, segments, actor.OrganizationID, project.ID, query.targetLocale)
		queueOtherLocalePluralForms(pageReads, segments, actor.OrganizationID, project.ID, query.targetLocale)
	}
	if err := tx.SendBatch(r.Context(), pageReads).Close(); err != nil {
		return nil, editorCatQueueSize{}, err
	}
	if query.grouped {
		for i, segment := range segments {
			occurrences := len(copies[segment.ExternalStringID])
			segments[i].OccurrenceCount = &occurrences
		}
		if err := attachGroupSummaries(r.Context(), tx, actor.OrganizationID, project.ID, segments, copies, query.targetLocale); err != nil {
			return nil, editorCatQueueSize{}, err
		}
		if err := attachGroupSourceReview(r.Context(), tx, project.ID, segments, copies); err != nil {
			return nil, editorCatQueueSize{}, err
		}
		groupReads := &pgx.Batch{}
		queueTargetStatuses(groupReads, segments, actor.OrganizationID, project.ID, query.targetLocale)
		queueOtherLocalePluralForms(groupReads, segments, actor.OrganizationID, project.ID, query.targetLocale)
		if err := tx.SendBatch(r.Context(), groupReads).Close(); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	// The reads below use the pool, so this one gives its connection back first.
	if err := tx.Commit(r.Context()); err != nil {
		return nil, editorCatQueueSize{}, err
	}
	if query.grouped {
		if err := api.attachGroupLimits(r, actor, project.ID, segments, copies, query.targetLocale); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	if sharesCount {
		if total, err = waitForCount(); err != nil {
			return nil, editorCatQueueSize{}, err
		}
	}
	size.rows = total
	return segments, size, nil
}

// queueOtherLocalePluralForms lists, on each key-per-form plural's `other` form, the
// sibling forms only other target languages use. Every source plural has `other`, and
// ingest never adds it, so it is the one form every language's queue has.
func queueOtherLocalePluralForms(batch *pgx.Batch, segments []editorCatSegment, organizationID, projectID, targetLocale string) {
	byID := map[string]int{}
	ids := make([]string, 0)
	for i, segment := range segments {
		if segment.PluralBase == nil || segment.PluralCategory == nil || *segment.PluralCategory != "other" {
			continue
		}
		byID[strings.ToLower(segment.ExternalStringID)] = i
		ids = append(ids, segment.ExternalStringID)
	}
	if len(ids) == 0 {
		return
	}
	batch.Queue(`
        select o.id::text, k.id::text, k.key, k.plural_category
        from project_translation_keys o
        join project_translation_keys k
            on k.organization_id = o.organization_id and k.project_id = o.project_id
            and k.branch_name = o.branch_name
            and k.repository_source_file_id is not distinct from o.repository_source_file_id
            and k.plural_target_only and k.hidden_by_sync_at is null
            and k.key = left(o.key, length(o.key) - length('other')) || k.plural_category
            and not plural_category_used(k.plural_category, $3)
        where o.organization_id = $1 and o.project_id = $2
            and o.id = any($4::text[]::uuid[])
        order by o.id, k.key`,
		organizationID, projectID, targetLocale, ids).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var otherID string
			var form editorCatPluralFormRef
			if err := rows.Scan(&otherID, &form.ExternalStringID, &form.Key, &form.PluralCategory); err != nil {
				return err
			}
			if i, ok := byID[strings.ToLower(otherID)]; ok {
				segments[i].OtherLocalePluralForms = append(segments[i].OtherLocalePluralForms, form)
			}
		}
		return rows.Err()
	})
}

// editorCatCopy is one string in the queue's file scope with the same source as a row's.
type editorCatCopy struct {
	id        string
	maxLength int
}

// editorCatCopiesSQL selects, as k, every string in the queue's file scope that a grouped queue would
// put in the group of one of the page's rows, the rows' own strings included. It returns the FROM and
// WHERE clauses and their arguments, the last of which is the page's IDs.
//
// In all files, the hash finds the strings through idx_project_translation_keys_identity, whose
// expression is this one, and the text itself decides. One file is read through its own index: the
// hash would first find the copies in every other file.
//
// The page's sources are passed as arrays. A join could be planned to go through the scope once for
// every row while the table's statistics are out of date, as they are right after a large import.
func editorCatCopiesSQL(ids []string, allFiles bool, join, scopeWhere string, scopeArgs []any) (string, []any) {
	args := append(append([]any(nil), scopeArgs...), ids)
	identity := editorCatGroupIdentitySQL("k")
	pageIdentities := func(column string) string {
		return `
            select ` + column + `
            from project_translation_keys k
            where k.organization_id=$1 and k.project_id=$2 and k.id = any($` + strconv.Itoa(len(args)) + `::text[]::uuid[])
        `
	}
	byHash := ""
	if allFiles {
		byHash = ` and md5(` + identity + `) = any(array(` + pageIdentities("md5("+identity+")") + `))`
	}
	return `
        from project_translation_keys k` + join + `
        where ` + scopeWhere + byHash + ` and ` + identity + ` = any(array(` + pageIdentities(identity) + `))`, args
}

func editorCatSegmentIDs(segments []editorCatSegment) []string {
	ids := make([]string, len(segments))
	for i, segment := range segments {
		ids[i] = segment.ExternalStringID
	}
	return ids
}

// queueEditorCatCopies reads into copies, by row ID, the strings of each grouped row's group.
func queueEditorCatCopies(batch *pgx.Batch, segments []editorCatSegment, allFiles bool, join, scopeWhere string, scopeArgs []any, copies map[string][]editorCatCopy) {
	if len(segments) == 0 {
		return
	}
	ids := editorCatSegmentIDs(segments)
	from, args := editorCatCopiesSQL(ids, allFiles, join, scopeWhere, scopeArgs)
	batch.Queue(`
        select k.id::text, coalesce(k.max_length, 0), `+editorCatGroupIdentitySQL("k")+from, args...).Query(func(rows pgx.Rows) error {
		groups := map[string][]editorCatCopy{}
		identities := map[string]string{}
		for rows.Next() {
			var item editorCatCopy
			var groupIdentity string
			if err := rows.Scan(&item.id, &item.maxLength, &groupIdentity); err != nil {
				return err
			}
			groups[groupIdentity] = append(groups[groupIdentity], item)
			identities[item.id] = groupIdentity
		}
		for _, id := range ids {
			if groupIdentity, ok := identities[id]; ok {
				copies[id] = groups[groupIdentity]
			}
		}
		return rows.Err()
	})
}

// queueRepetitionCounts marks the rows of an individual queue page that repeat elsewhere in the
// queue's file scope, counted the way a grouped queue would group them. A string such as "Save" can
// have many thousands of copies, so they are counted in the database.
func queueRepetitionCounts(batch *pgx.Batch, segments []editorCatSegment, allFiles bool, join, scopeWhere string, scopeArgs []any) {
	if len(segments) == 0 {
		return
	}
	ids := editorCatSegmentIDs(segments)
	from, args := editorCatCopiesSQL(ids, allFiles, join, scopeWhere, scopeArgs)
	batch.Queue(`
        select array_agg(k.id::text) filter (where k.id = any($`+strconv.Itoa(len(args))+`::text[]::uuid[])), count(*)::int`+from+`
        group by `+editorCatGroupIdentitySQL("k")+`
        having count(*) > 1`, args...).Query(func(rows pgx.Rows) error {
		counts := map[string]int{}
		var rowIDs []string
		var count int
		if _, err := pgx.ForEachRow(rows, []any{&rowIDs, &count}, func() error {
			for _, id := range rowIDs {
				counts[id] = count
			}
			return nil
		}); err != nil {
			return err
		}
		for i, id := range ids {
			if count, repeats := counts[id]; repeats {
				segments[i].RepetitionCount = &count
			}
		}
		return nil
	})
}

// queueTargetStatuses reads, for the rows on one queue page, whether each has a translation in
// the queue language and whether it is approved. Grouped rows that stand for several strings
// carry groupStatus instead.
func queueTargetStatuses(batch *pgx.Batch, segments []editorCatSegment, organizationID, projectID, targetLocale string) {
	byID := map[string]int{}
	ids := make([]string, 0, len(segments))
	for i, segment := range segments {
		if segment.GroupStatus != nil {
			continue
		}
		byID[strings.ToLower(segment.ExternalStringID)] = i
		ids = append(ids, segment.ExternalStringID)
	}
	if len(ids) == 0 {
		return
	}
	batch.Queue(`
        select translation_key_id::text, trim(text) != '', status = 'approved'
        from project_translations
        where organization_id = $1 and project_id = $2 and target_locale = $3
            and translation_key_id = any($4::text[]::uuid[])`,
		organizationID, projectID, targetLocale, ids).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var id string
			var translated, approved bool
			if err := rows.Scan(&id, &translated, &approved); err != nil {
				return err
			}
			if i, ok := byID[strings.ToLower(id)]; ok {
				status := editorCatTargetStatus(translated, approved)
				segments[i].TargetStatus = &status
			}
		}
		for _, i := range byID {
			if segments[i].TargetStatus == nil {
				status := editorCatTargetStatus(false, false)
				segments[i].TargetStatus = &status
			}
		}
		return rows.Err()
	})
}

// editorCatTargetStatus names a string's translation state for targetStatus. An approved blank
// translation still counts as approved, as the editor shows it.
func editorCatTargetStatus(translated, approved bool) string {
	switch {
	case approved:
		return "approved"
	case translated:
		return "translated"
	default:
		return "untranslated"
	}
}

// attachGroupSummaries reads translation agreement for the grouped rows on one queue page.
func attachGroupSummaries(ctx context.Context, tx pgx.Tx, organizationID, projectID string, segments []editorCatSegment, copies map[string][]editorCatCopy, targetLocale string) error {
	rowOf := map[string]int{}
	var ids []string
	for i, segment := range segments {
		if segment.OccurrenceCount != nil && *segment.OccurrenceCount > 1 {
			for _, item := range copies[segment.ExternalStringID] {
				rowOf[item.id] = i
				ids = append(ids, item.id)
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `
        select t.translation_key_id::text, t.target_locale, t.text, t.status = 'approved'
        from project_translations t
        where t.organization_id = $1 and t.project_id = $2
            and t.translation_key_id = any($3::uuid[]) and trim(t.text) != ''`, organizationID, projectID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	type summary struct {
		translated, approved int
		text                 string
		textsDiffer          bool
	}
	summaries := map[int]map[string]*summary{}
	for rows.Next() {
		var keyID, locale, text string
		var approved bool
		if err := rows.Scan(&keyID, &locale, &text, &approved); err != nil {
			return err
		}
		row := rowOf[keyID]
		if summaries[row] == nil {
			summaries[row] = map[string]*summary{}
		}
		s := summaries[row][locale]
		if s == nil {
			s = &summary{text: text}
			summaries[row][locale] = s
		}
		s.translated++
		if approved {
			s.approved++
		}
		s.textsDiffer = s.textsDiffer || s.text != text
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i, segment := range segments {
		if segment.OccurrenceCount == nil || *segment.OccurrenceCount <= 1 {
			continue
		}
		occurrences := *segment.OccurrenceCount
		for _, locale := range slices.Sorted(maps.Keys(summaries[i])) {
			if s := summaries[i][locale]; s.textsDiffer || s.translated < occurrences {
				segments[i].DivergentLocales = append(segments[i].DivergentLocales, locale)
			}
		}
		status := "pending"
		if s := summaries[i][targetLocale]; s != nil {
			status = editorCatGroupStatus(s.translated, s.approved, occurrences)
		}
		segments[i].GroupStatus = &status
	}
	return nil
}

// attachGroupSourceReview marks a grouped row as waiting for its source text to be approved when any
// of its copies waits, not only the one it shows: a string added to a group that was approved before.
func attachGroupSourceReview(ctx context.Context, tx pgx.Tx, projectID string, segments []editorCatSegment, copies map[string][]editorCatCopy) error {
	var ids []string
	for _, segment := range segments {
		for _, item := range copies[segment.ExternalStringID] {
			if item.id != segment.ExternalStringID {
				ids = append(ids, item.id)
			}
		}
	}
	waiting, err := sourcereview.Awaiting(ctx, tx, projectID, ids)
	if err != nil {
		return err
	}
	pending := true
	for i, segment := range segments {
		for _, item := range copies[segment.ExternalStringID] {
			if waiting[canonicalEditorCatID(item.id)] {
				segments[i].SourceReviewPending = &pending
				break
			}
		}
	}
	return nil
}

// attachGroupLimits reads the strictest character limit among the other copies each grouped row
// on one queue page saves to. A save checks every copy, so the editor has to check the
// strictest limit before it. Copies the save leaves out do not count: locked ones, and for a
// translator the ones outside their open tasks.
func (api *editorCatAPI) attachGroupLimits(r *http.Request, actor editorCatActor, projectID string, segments []editorCatSegment, copies map[string][]editorCatCopy, targetLocale string) error {
	limitedIDs := []string{}
	for _, segment := range segments {
		for _, item := range copies[segment.ExternalStringID] {
			if item.maxLength > 0 && item.id != segment.ExternalStringID {
				limitedIDs = append(limitedIDs, item.id)
			}
		}
	}
	if len(limitedIDs) == 0 {
		return nil
	}
	rows, err := api.Pool.Query(r.Context(), `
        select external_string_id from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id = any($4::text[])`,
		actor.OrganizationID, projectID, targetLocale, limitedIDs)
	if err != nil {
		return err
	}
	lockedIDs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	locked := make(map[string]bool, len(lockedIDs))
	for _, id := range lockedIDs {
		locked[id] = true
	}
	heldToTasks := actor.WritesOnlyThroughTasks()
	var allowed map[string]bool
	if heldToTasks {
		if allowed, err = translatorTaskKeyIDs(r.Context(), api.Pool, actor, projectID, targetLocale, limitedIDs); err != nil {
			return err
		}
	}
	for i, segment := range segments {
		for _, item := range copies[segment.ExternalStringID] {
			if item.maxLength <= 0 || item.id == segment.ExternalStringID || locked[item.id] ||
				(heldToTasks && !allowed[canonicalEditorCatID(item.id)]) {
				continue
			}
			if current := segments[i].OtherCopiesMaxLength; current == nil || item.maxLength < *current {
				segments[i].OtherCopiesMaxLength = &item.maxLength
			}
		}
	}
	return nil
}

func editorCatGroupStatus(translated, approved, occurrences int) string {
	switch {
	case translated < occurrences:
		return "pending"
	case approved < occurrences:
		return "needs_review"
	default:
		return "reviewed"
	}
}

func editorCatMetadataContentKind(raw []byte) string {
	if len(raw) == 0 {
		return ""
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return ""
	}
	kind, _ := payload["contentKind"].(string)
	if kind == "image_url" || kind == "video_url" {
		return kind
	}
	return ""
}

func (api *editorCatAPI) withQueueContext(r *http.Request, actor editorCatActor, project editorCatProject, queue editorCatQueueFile) (editorCatQueueFile, error) {
	if queue.sourceFileID == "" && !isEditorCatAllFiles(queue.SourcePath) {
		sourceFileID, err := api.sourceFileID(r, actor, project, queue.SourcePath)
		if err != nil {
			return editorCatQueueFile{}, err
		}
		queue.sourceFileID = sourceFileID
	}
	if err := api.attachOutsideTask(r, actor, project, &queue); err != nil {
		return editorCatQueueFile{}, err
	}
	batch := &pgx.Batch{}
	queueSourceIngest(batch, actor, project, &queue)
	queueLocks(batch, actor, project, &queue)
	// Teams and their glossaries are not for someone who is here through a task.
	var policy []byte
	if actor.TaskScope != nil {
		batch.Queue(contenteditor.QaPolicySQL, project.ID, actor.OrganizationID).QueryRow(func(row pgx.Row) error { return row.Scan(&policy) })
	} else {
		queueTeamGlossaries(batch, project.ID, &queue.TeamGlossaries)
		queueContributorTeams(batch, actor, &queue.ContributorTeams)
	}
	if err := api.Pool.SendBatch(r.Context(), batch).Close(); err != nil {
		return editorCatQueueFile{}, err
	}
	if actor.TaskScope != nil {
		queue.QaChecks = qaChecksFromPolicy(policy)
		// Guideline checks read the project's guidelines, which stay closed to them.
		if guideline, ok := queue.QaChecks["guideline"]; ok {
			guideline.Enabled = false
			queue.QaChecks["guideline"] = guideline
		}
		return queue, nil
	}
	queue.CanContributeTeamGlossary = actor.CanManageGlossaries() || actor.Role == "translator"
	queue.ProjectTeamID = project.TeamID
	queue.TeamName = project.TeamName
	queue.ProjectTeamSlug = project.TeamSlug
	return queue, nil
}

func queueSourceIngest(batch *pgx.Batch, actor editorCatActor, project editorCatProject, queue *editorCatQueueFile) {
	if queue.sourceFileID == "" {
		return
	}
	batch.Queue(`
        select v.ingest_state, v.ingest_error
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, queue.sourceFileID).QueryRow(func(row pgx.Row) error {
		var state string
		var ingestError *string
		err := row.Scan(&state, &ingestError)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		queue.IngestState = &state
		queue.IngestError = ingestError
		return nil
	})
}

func queueLocks(batch *pgx.Batch, actor editorCatActor, project editorCatProject, queue *editorCatQueueFile) {
	if len(queue.Segments) == 0 {
		return
	}
	ids := make([]string, 0, len(queue.Segments))
	for _, segment := range queue.Segments {
		ids = append(ids, segment.ExternalStringID)
	}
	batch.Queue(`
        select l.external_string_id, l.updated_at, u.first_name, u.last_name, u.email
        from project_cat_segment_locks l
        left join users u on u.id = l.locked_by_user_id
        where l.organization_id=$1 and l.project_id=$2 and l.target_locale=$3 and l.external_string_id = any($4::text[])`,
		actor.OrganizationID, project.ID, queue.TargetLocale, ids).Query(func(rows pgx.Rows) error {
		locked := map[string]*editorCatSegmentLockedBy{}
		for rows.Next() {
			var id string
			var lockedAt time.Time
			var firstName, lastName, email *string
			if err := rows.Scan(&id, &lockedAt, &firstName, &lastName, &email); err != nil {
				return err
			}
			locked[id] = nil
			if email != nil {
				locked[id] = &editorCatSegmentLockedBy{
					Name: activityLogPersonName(firstName, lastName, email),
					At:   lockedAt.UTC().Format(time.RFC3339),
				}
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(locked) == 0 {
			return nil
		}
		for i, segment := range queue.Segments {
			if lockedBy, ok := locked[segment.ExternalStringID]; ok {
				value := true
				queue.Segments[i].IsLocked = &value
				queue.Segments[i].LockedBy = lockedBy
			}
		}
		return nil
	})
}

func queueTeamGlossaries(batch *pgx.Batch, projectID string, glossaries *[]editorCatTeamGlossary) {
	batch.Queue(`
        select g.id, g.name, g.team_id
        from project_glossaries pg
        join glossaries g on g.id = pg.glossary_id
        join projects p on p.id = pg.project_id
        where pg.project_id=$1 and g.status='active' and g.source='native' and g.control_level='team'
          and g.source_locale = p.source_locale and g.team_id is not null
        order by pg.priority, g.name`, projectID).Query(func(rows pgx.Rows) error {
		var err error
		*glossaries, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (editorCatTeamGlossary, error) {
			var item editorCatTeamGlossary
			err := row.Scan(&item.ID, &item.Name, &item.TeamID)
			return item, err
		})
		return err
	})
}

func queueContributorTeams(batch *pgx.Batch, actor editorCatActor, teams *[]editorCatContributorTeam) {
	sql := `
        select t.id, t.name, t.slug
        from teams t
        where t.organization_id=$1 and t.slug <> 'default'`
	args := []any{actor.OrganizationID}
	if !actor.CanManageGlossaries() {
		sql = `
            select t.id, t.name, t.slug
            from team_memberships m
            join teams t on t.id = m.team_id
            where m.user_id=$2 and t.organization_id=$1 and t.slug <> 'default'`
		args = append(args, actor.UserID)
	}
	sql += ` order by t.name`
	batch.Queue(sql, args...).Query(func(rows pgx.Rows) error {
		var err error
		*teams, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (editorCatContributorTeam, error) {
			var item editorCatContributorTeam
			err := row.Scan(&item.ID, &item.Name, &item.Slug)
			return item, err
		})
		return err
	})
}

func rewriteHashedHTMLSegmentKeys(content []byte, segments []editorCatSegment) {
	if len(content) == 0 || len(segments) == 0 {
		return
	}
	mapping := translationfileparser.LegacyHTMLKeyToPathKey(content)
	if len(mapping) == 0 {
		return
	}
	for i := range segments {
		if pathKey, ok := mapping[segments[i].Key]; ok {
			segments[i].Key = pathKey
		}
	}
}

func hasHashedHTMLSegmentKey(segments []editorCatSegment) bool {
	for _, segment := range segments {
		if hashedHTMLSegmentKey.MatchString(segment.Key) {
			return true
		}
	}
	return false
}

func (api *editorCatAPI) rewriteHashedHTMLQueueKeys(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath string,
	segments []editorCatSegment,
) []editorCatSegment {
	if api == nil || api.Pool == nil || !hasHashedHTMLSegmentKey(segments) {
		return segments
	}
	lower := strings.ToLower(sourcePath)
	if !strings.HasSuffix(lower, ".html") && !strings.HasSuffix(lower, ".htm") {
		return segments
	}
	content := api.loadLatestHTMLSourceBytes(r, actor, project, sourcePath)
	rewriteHashedHTMLSegmentKeys(content, segments)
	return segments
}

func (api *editorCatAPI) loadLatestHTMLSourceBytes(
	r *http.Request,
	actor editorCatActor,
	project editorCatProject,
	sourcePath string,
) []byte {
	sourceFileID, sourceErr := api.sourceFileID(r, actor, project, sourcePath)
	if sourceErr != nil {
		return nil
	}
	record := storedFileRecord{OrganizationID: actor.OrganizationID}
	err := api.Pool.QueryRow(r.Context(), `
        select f.id, f.storage_provider, f.storage_key
        from repository_source_file_versions v
        join stored_files f on f.id = v.stored_file_id
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&record.ID, &record.StorageProvider, &record.StorageKey)
	if err != nil {
		return nil
	}
	return api.readStoredFileForQueue(r.Context(), record)
}

// editorCatStoredFileReadTimeout bounds the optional source read a queue request makes.
const editorCatStoredFileReadTimeout = 5 * time.Second

// readStoredFileForQueue reads a source file from the store its row names. The queue still
// answers without the file's bytes, so a missing or slow file gives nil, not an error.
func (api *editorCatAPI) readStoredFileForQueue(ctx context.Context, record storedFileRecord) []byte {
	ctx, cancel := context.WithTimeout(ctx, editorCatStoredFileReadTimeout)
	defer cancel()
	body, _, err := api.storedFiles().Open(ctx, record)
	if err != nil {
		return nil
	}
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(io.LimitReader(body, editorCatBodyLimit))
	if err != nil || len(content) == 0 {
		return nil
	}
	return content
}

// editorCatPluralBase is the key a plural form's siblings share: the key without its
// ".<category>" suffix. Nil when the key is not a plural form or does not end that way.
func editorCatPluralBase(key string, category *string) *string {
	if category == nil || *category == "" {
		return nil
	}
	base, ok := strings.CutSuffix(key, "."+*category)
	if !ok || base == "" {
		return nil
	}
	return &base
}
