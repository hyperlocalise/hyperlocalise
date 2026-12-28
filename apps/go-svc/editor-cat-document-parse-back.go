package main

import (
	"maps"
	"net/http"
	"path"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
)

// Unmapped reasons tell the editor why an edit in the whole document was not saved.
const (
	editorCatParseBackUnknownKey  = "unknown_key"
	editorCatParseBackMissing     = "missing"
	editorCatParseBackSentences   = "split_into_sentences"
	editorCatParseBackMaxDocument = 1 << 20
)

func isEditorCatParseBackPath(sourcePath string) bool {
	if translationfileparser.IsMarkdownDocumentExtension(sourcePath) {
		return true
	}
	if translationfileparser.IsPlainTextDocumentExtension(sourcePath) {
		return true
	}
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".html", ".htm":
		return true
	default:
		return false
	}
}

type editorCatDocumentChange struct {
	ExternalStringID string `json:"externalStringId"`
	Key              string `json:"key"`
	TargetText       string `json:"targetText"`
	// BaseVersion is the version of the translation the edit was compared with (0 for none), to
	// save the change with. Only set for a client that sends baseContent.
	BaseVersion *int64 `json:"baseVersion,omitempty"`
}

// editorCatDocumentConflict is a paragraph the person edited and someone else changed since the
// person opened the document. It is not in Changes.
type editorCatDocumentConflict struct {
	Key  string `json:"key"`
	Text string `json:"text"`
}

type editorCatDocumentUnmapped struct {
	Key    string `json:"key"`
	Text   string `json:"text"`
	Reason string `json:"reason"`
}

type editorCatDocumentParseBack struct {
	Changes  []editorCatDocumentChange   `json:"changes"`
	Unmapped []editorCatDocumentUnmapped `json:"unmapped"`
	// Conflicts is only set for a client that sends baseContent.
	//
	// Content is the edited document to store as the file's saved copy when that is not the
	// document as sent: with the paragraphs other people changed since it was opened, and without
	// the person's edits of strings they may not change. The download shows the copy, so it must
	// not hold text the strings refuse.
	Conflicts []editorCatDocumentConflict `json:"conflicts,omitempty"`
	Content   string                      `json:"content,omitempty"`
}

// editorCatParseBackBase is what the person started from, by parser key.
type editorCatParseBackBase struct {
	// before is the document before this edit: what differs from it is the person's own change.
	before map[string]string
	// opened is the document as it was loaded. An editor may write the same paragraph in another
	// way, so before alone would make an unchanged string look changed.
	opened map[string]string
	// keepMine saves the person's text over a paragraph someone else changed.
	keepMine bool
}

// editorCatParseBackKey is a segment of the file. target is empty when the document shows the
// source text instead: nothing is translated yet, or the translation is rejected.
type editorCatParseBackKey struct {
	id     string
	key    string
	source string
	target string
	// version is the version of the translation, or 0 when there is none.
	version int64
	// refused is set when a save of the string is refused whatever its text: it is locked,
	// approved by someone else's review, or outside the person's tasks.
	refused bool
}

// parseBackDocument maps an edited Markdown or HTML target back onto the file's segments.
// It parses with the ingest parser, so a paragraph keeps its key while its structure holds.
// It returns the changed segments and the edits it could not map; the client saves the
// changes as drafts through the normal translation path.
func (api *editorCatAPI) parseBackDocument(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath   string `json:"sourcePath"`
		TargetLocale string `json:"targetLocale"`
		Content      string `json:"content"`
		// BaseContent is the document before this edit and OpenedContent the document as it was
		// loaded. Without BaseContent, all text that differs from the strings is a change.
		BaseContent   *string `json:"baseContent"`
		OpenedContent *string `json:"openedContent"`
		KeepMine      bool    `json:"keepMine"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	tooLarge := len(body.Content) > editorCatParseBackMaxDocument ||
		(body.BaseContent != nil && len(*body.BaseContent) > editorCatParseBackMaxDocument) ||
		(body.OpenedContent != nil && len(*body.OpenedContent) > editorCatParseBackMaxDocument)
	if sourcePath == "" || targetLocale == "" || tooLarge {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !isEditorCatParseBackPath(sourcePath) {
		return nil, 0, editorCatFailure(400, "unsupported_document_format", "Only Markdown, MDX, and HTML files map back to segments")
	}
	sourceFileID, err := api.sourceFileID(r, actor, project, sourcePath)
	if err != nil {
		return nil, 0, err
	}
	importOptions, err := api.loadEditorCatImportOptions(r.Context(), actor.OrganizationID, project.ID, sourceFileID)
	if err != nil {
		return nil, 0, err
	}
	parse := func(content string) (map[string]string, error) {
		values, _, err := translationfileparser.NewDefaultStrategy().ParseSourceWithImportOptions(sourcePath, []byte(content), project.SourceLocale, importOptions)
		if err != nil {
			return nil, editorCatFailure(422, "document_parse_failed", "The edited document could not be parsed")
		}
		return values, nil
	}
	parsed, err := parse(body.Content)
	if err != nil {
		return nil, 0, err
	}
	var base *editorCatParseBackBase
	if body.BaseContent != nil {
		base = &editorCatParseBackBase{keepMine: body.KeepMine}
		if base.before, err = parse(*body.BaseContent); err != nil {
			return nil, 0, err
		}
		if body.OpenedContent != nil {
			if base.opened, err = parse(*body.OpenedContent); err != nil {
				return nil, 0, err
			}
		}
	}
	keys, err := api.parseBackKeys(r, actor, project, sourceFileID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	sources := parseBackSourceText(keys)
	normalizeParseBackMarkdown(sourcePath, body.Content, parsed, sources)
	if base != nil {
		normalizeParseBackMarkdown(sourcePath, *body.BaseContent, base.before, sources)
		if body.OpenedContent != nil {
			normalizeParseBackMarkdown(sourcePath, *body.OpenedContent, base.opened, sources)
		}
	}
	result, restored := mapParsedDocumentToKeys(parsed, keys, base)
	if len(restored) > 0 {
		result.Content = string(writeParseBackDocument(sourcePath, []byte(body.Content), restored, importOptions))
	}
	noteRequest(r, "changes", len(result.Changes), "unmapped", len(result.Unmapped), "conflicts", len(result.Conflicts))
	return result, http.StatusOK, nil
}

// normalizeParseBackMarkdown gives values, read from the Markdown document content, the form that
// translations are stored in. A link that leads elsewhere than the source's has a placeholder that
// only this document knows, so it is written out.
func normalizeParseBackMarkdown(sourcePath, content string, values, sources map[string]string) {
	if !translationfileparser.IsMarkdownDocumentExtension(sourcePath) {
		return
	}
	mdx := strings.EqualFold(path.Ext(sourcePath), ".mdx")
	literals := translationfileparser.MarkdownPlaceholderLiterals([]byte(content), mdx)
	for key, text := range values {
		values[key] = translationfileparser.NormalizeMarkdownTranslation(sources[key], text, literals)
	}
}

// writeParseBackDocument puts values in the edited document, and leaves its other text as it is.
func writeParseBackDocument(sourcePath string, document []byte, values map[string]string, options translationfileparser.ImportOptions) []byte {
	switch {
	case isEditorCatHtml(sourcePath):
		out, _ := translationfileparser.MarshalHTMLWithOptions(document, values, options.HTML)
		return out
	case translationfileparser.IsPlainTextDocumentExtension(sourcePath):
		return translationfileparser.MarshalPlainText(document, values)
	default:
		mdx := strings.EqualFold(path.Ext(sourcePath), ".mdx")
		return translationfileparser.MarshalMarkdown(document, values, mdx)
	}
}

// parseBackKeys reads the segments as the download of the file writes them
// (loadEditorCatReadyTranslationValues): the editor opens that document, so text compares equal
// until someone edits it. Markdown can show a saved copy of the whole file instead. Its text
// that differs from the segments counts as changed on purpose: the copy is shown until the
// segments cover the file, so saving only the edited paragraph would leave the edit unseen.
func (api *editorCatAPI) parseBackKeys(r *http.Request, actor editorCatActor, project editorCatProject, sourceFileID, targetLocale string) ([]editorCatParseBackKey, error) {
	rows, err := api.Pool.Query(r.Context(), `
        select k.id::text, k.key, k.source_text,
            case when t.status::text is distinct from 'rejected' then coalesce(t.text, '') else '' end,
            coalesce(t.version, 0),
            exists (select 1 from project_cat_segment_locks l
                where l.organization_id=$1 and l.project_id=$2 and l.target_locale=$4 and l.external_string_id=k.id::text)
            or (t.status::text is not distinct from 'approved' and not $5)
            or `+sourcereview.AwaitsSQL("k")+`
        from project_translation_keys k
        left join project_translations t on t.translation_key_id=k.id and t.target_locale=$4
            and t.organization_id=$1 and t.project_id=$2
        where k.organization_id=$1 and k.project_id=$2 and k.repository_source_file_id=$3
            and k.hidden_by_sync_at is null`,
		actor.OrganizationID, project.ID, sourceFileID, targetLocale, actor.CanApproveLocale(targetLocale))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var keys []editorCatParseBackKey
	for rows.Next() {
		var key editorCatParseBackKey
		if err := rows.Scan(&key.id, &key.key, &key.source, &key.target, &key.version, &key.refused); err != nil {
			return nil, err
		}
		if strings.TrimSpace(key.target) == "" {
			key.target = ""
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()
	if !actor.WritesOnlyThroughTasks() {
		return keys, nil
	}
	ids := make([]string, len(keys))
	for i := range keys {
		ids[i] = keys[i].id
	}
	allowed, err := contenteditor.TranslatorTaskKeyIDs(r.Context(), api.Pool, actor, project.ID, targetLocale, ids)
	if err != nil {
		return nil, err
	}
	for i := range keys {
		keys[i].refused = keys[i].refused || !allowed[contenteditor.CanonicalID(keys[i].id)]
	}
	return keys, nil
}

// parseBackSourceText is the source text for each parser key.
func parseBackSourceText(keys []editorCatParseBackKey) map[string]string {
	sources := make(map[string]string, len(keys))
	for _, key := range keys {
		sources[key.key] = key.source
	}
	return segmentedit.ExpandValues(sources, parseBackSourceSpans(keys))
}

// parseBackSourceSpans is the source text of the sentences of split paragraphs.
func parseBackSourceSpans(keys []editorCatParseBackKey) map[string]string {
	spans := map[string]string{}
	for _, key := range keys {
		if _, _, ok := srx.SplitSpanKey(key.key); ok {
			spans[key.key] = key.source
		}
	}
	return spans
}

// parseBackShownText is the text the document shows for each parser key: the translation once
// all of the key's segment has one, and the source text until then.
func parseBackShownText(keys []editorCatParseBackKey) map[string]string {
	sources := parseBackSourceText(keys)
	targets := make(map[string]string, len(keys))
	for _, key := range keys {
		if key.target != "" {
			targets[key.key] = key.target
		}
	}
	shown := maps.Clone(sources)
	for key, text := range segmentedit.ExpandValues(targets, parseBackSourceSpans(keys)) {
		// A translation can be stored as plain Markdown, and the document is read with placeholders.
		shown[key] = translationfileparser.NormalizeMarkdownTranslation(sources[key], text, nil)
	}
	return shown
}

// mapParsedDocumentToKeys diffs parsed document text against what the document showed.
// SRX splits a paragraph into sentence keys by the source text, and a translation does not
// split the same way, so an edited split paragraph is reported instead of guessed at. A segment
// that joins paragraphs takes an edit of any of them.
//
// With base, a translated paragraph the person did not edit is left alone, whatever its text: it
// can only be older than the string. One they edited is a conflict when the string is no longer
// the text they started from. A paragraph without a translation still counts as changed when it
// differs from its source, so a saved copy fills in its strings.
//
// restored holds the text to put back in the document: the current text of the paragraphs where
// it is behind the strings, and the text of the ones the person edited and may not change. Those
// stay in Changes, so the save says why each is refused.
func mapParsedDocumentToKeys(parsed map[string]string, keys []editorCatParseBackKey, base *editorCatParseBackBase) (result editorCatDocumentParseBack, restored map[string]string) {
	restored = map[string]string{}
	result = editorCatDocumentParseBack{Changes: []editorCatDocumentChange{}, Unmapped: []editorCatDocumentUnmapped{}}
	shown := parseBackShownText(keys)
	// The segment that holds each parser key. A split paragraph has several, so none is named.
	owners := make(map[string]*editorCatParseBackKey, len(keys))
	refused := map[string]bool{}
	for i := range keys {
		if fileKey, _, ok := srx.SplitSpanKey(keys[i].key); ok {
			owners[fileKey] = nil
			refused[fileKey] = refused[fileKey] || keys[i].refused
			continue
		}
		members, ok := segmentedit.SplitJoinKey(keys[i].key)
		if !ok {
			members = []string{keys[i].key}
		}
		for _, fileKey := range members {
			owners[fileKey] = &keys[i]
			refused[fileKey] = keys[i].refused
		}
	}

	edited := map[*editorCatParseBackKey]bool{}
	for _, fileKey := range slices.Sorted(maps.Keys(parsed)) {
		text := parsed[fileKey]
		owner, ok := owners[fileKey]
		isEdited, isNewer := true, false
		if base != nil {
			before, inBefore := base.before[fileKey]
			opened, inOpened := base.opened[fileKey]
			isEdited = !inBefore || normalizeParseBackSpace(text) != normalizeParseBackSpace(before)
			isNewer = ok && owner != nil && owner.target != "" && text != shown[fileKey] &&
				(!isEdited || (!base.keepMine &&
					(!inBefore || before != shown[fileKey]) && (!inOpened || opened != shown[fileKey])))
		}
		if isEdited && refused[fileKey] && normalizeParseBackSpace(text) != normalizeParseBackSpace(shown[fileKey]) {
			restored[fileKey] = shown[fileKey]
			// A document translated as a whole can hold text its strings do not have.
			if base != nil && owner != nil && owner.target == "" && base.before[fileKey] != "" {
				restored[fileKey] = base.before[fileKey]
			}
		}
		switch {
		case isNewer:
			restored[fileKey] = shown[fileKey]
			if isEdited && strings.TrimSpace(text) != "" {
				result.Conflicts = append(result.Conflicts, editorCatDocumentConflict{Key: fileKey, Text: text})
			}
		case !isEdited && (!ok || owner == nil):
			// Reported when the person made the edit.
		case !ok:
			result.Unmapped = append(result.Unmapped, editorCatDocumentUnmapped{Key: fileKey, Text: text, Reason: editorCatParseBackUnknownKey})
		case owner == nil:
			if normalizeParseBackSpace(text) != normalizeParseBackSpace(shown[fileKey]) {
				result.Unmapped = append(result.Unmapped, editorCatDocumentUnmapped{Key: fileKey, Text: text, Reason: editorCatParseBackSentences})
			}
		case strings.TrimSpace(text) != "" && text != shown[fileKey]:
			shown[fileKey] = text
			edited[owner] = true
		}
	}
	for i := range keys {
		if !edited[&keys[i]] {
			continue
		}
		text := shown[keys[i].key]
		if members, ok := segmentedit.SplitJoinKey(keys[i].key); ok {
			parts := make([]string, len(members))
			for index, fileKey := range members {
				parts[index] = shown[fileKey]
			}
			text = segmentedit.JoinText(parts)
		}
		change := editorCatDocumentChange{ExternalStringID: keys[i].id, Key: keys[i].key, TargetText: text}
		if base != nil {
			change.BaseVersion = &keys[i].version
		}
		result.Changes = append(result.Changes, change)
	}
	slices.SortFunc(result.Changes, func(a, b editorCatDocumentChange) int { return strings.Compare(a.Key, b.Key) })

	for _, fileKey := range slices.Sorted(maps.Keys(owners)) {
		if _, ok := parsed[fileKey]; !ok {
			if base != nil {
				if _, inBefore := base.before[fileKey]; !inBefore {
					continue
				}
			}
			result.Unmapped = append(result.Unmapped, editorCatDocumentUnmapped{Key: fileKey, Reason: editorCatParseBackMissing})
		}
	}
	return result, restored
}

func normalizeParseBackSpace(value string) string {
	return strings.Join(strings.Fields(value), " ")
}
