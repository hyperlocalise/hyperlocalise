package main

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func parseBackTestKeys(t *testing.T, sourcePath, source string, targets map[string]string) ([]editorCatParseBackKey, []string) {
	t.Helper()
	parsed, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, []byte(source))
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	names := make([]string, 0, len(parsed))
	for key := range parsed {
		names = append(names, key)
	}
	sort.Strings(names)
	keys := make([]editorCatParseBackKey, len(names))
	for i, name := range names {
		keys[i] = editorCatParseBackKey{id: "id-" + name, key: name, target: targets[parsed[name]]}
	}
	return keys, names
}

func TestMapParsedDocumentToKeysMapsTranslatedMarkdownByStructure(t *testing.T) {
	keys, names := parseBackTestKeys(t, "docs/guide.md", "# Getting started\n\nInstall the CLI.\n", map[string]string{"Install the CLI.": "Installez la CLI."})
	if len(names) != 2 {
		t.Fatalf("expected heading and paragraph keys, got %v", names)
	}
	edited, err := translationfileparser.NewDefaultStrategy().Parse("docs/guide.md", []byte("# Premiers pas\n\nInstallez la CLI.\n"))
	if err != nil {
		t.Fatalf("parse edited: %v", err)
	}

	result, _ := mapParsedDocumentToKeys(edited, keys, nil)

	if len(result.Unmapped) != 0 {
		t.Fatalf("unexpected unmapped edits: %+v", result.Unmapped)
	}
	if len(result.Changes) != 1 || result.Changes[0].TargetText != "Premiers pas" {
		t.Fatalf("expected only the heading to change, got %+v", result.Changes)
	}
}

func TestMapParsedDocumentToKeysMapsTranslatedHTMLByPath(t *testing.T) {
	keys, _ := parseBackTestKeys(t, "site/index.html", "<h1>Pricing</h1><p>Start free.</p>", nil)
	edited, err := translationfileparser.NewDefaultStrategy().Parse("site/index.html", []byte("<h1>Tarifs</h1><p>Commencez gratuitement.</p>"))
	if err != nil {
		t.Fatalf("parse edited: %v", err)
	}

	result, _ := mapParsedDocumentToKeys(edited, keys, nil)

	if len(result.Changes) != 2 || len(result.Unmapped) != 0 {
		t.Fatalf("expected both elements to map, got %+v", result)
	}
}

func TestMapParsedDocumentToKeysReportsWhatItCannotMap(t *testing.T) {
	keys := []editorCatParseBackKey{
		{id: "a", key: "md.p", target: "Bonjour."},
		{id: "b", key: srx.SpanKey("md.p.2", 0), source: "One.", target: "Un."},
		{id: "c", key: srx.SpanKey("md.p.2", 1), source: " Two.", target: "Deux."},
		{id: "d", key: "md.p.3", target: "Trois."},
	}
	parsed := map[string]string{
		"md.p":   "Bonjour.",
		"md.p.2": "Un.  Autre.",
		"md.h1":  "Nouveau titre",
	}

	result, _ := mapParsedDocumentToKeys(parsed, keys, nil)

	if len(result.Changes) != 0 {
		t.Fatalf("expected no changes, got %+v", result.Changes)
	}
	want := []editorCatDocumentUnmapped{
		{Key: "md.h1", Text: "Nouveau titre", Reason: editorCatParseBackUnknownKey},
		{Key: "md.p.2", Text: "Un.  Autre.", Reason: editorCatParseBackSentences},
		{Key: "md.p.3", Reason: editorCatParseBackMissing},
	}
	if !reflect.DeepEqual(result.Unmapped, want) {
		t.Fatalf("unmapped = %+v, want %+v", result.Unmapped, want)
	}
}

func TestMapParsedDocumentToKeysSkipsUnchangedSplitParagraphs(t *testing.T) {
	keys := []editorCatParseBackKey{
		{id: "b", key: srx.SpanKey("md.p", 1), source: " Two.", target: "Deux."},
		{id: "a", key: srx.SpanKey("md.p", 0), source: "One.", target: "Un."},
	}

	result, _ := mapParsedDocumentToKeys(map[string]string{"md.p": "Un.\nDeux."}, keys, nil)

	if len(result.Changes) != 0 || len(result.Unmapped) != 0 {
		t.Fatalf("expected an unchanged paragraph, got %+v", result)
	}
}

func TestMapParsedDocumentToKeysIgnoresUntouchedUntranslatedParagraphs(t *testing.T) {
	source := "# Getting started\n\nInstall the CLI.\n\nRun the setup.\n"
	keys, _ := parseBackTestKeys(t, "docs/guide.md", source, nil)
	parsedSource, err := translationfileparser.NewDefaultStrategy().Parse("docs/guide.md", []byte(source))
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	for i := range keys {
		keys[i].source = parsedSource[keys[i].key]
	}
	edited, err := translationfileparser.NewDefaultStrategy().Parse("docs/guide.md", []byte("# Premiers pas\n\nInstall the CLI.\n\nRun the setup.\n"))
	if err != nil {
		t.Fatalf("parse edited: %v", err)
	}

	result, _ := mapParsedDocumentToKeys(edited, keys, nil)

	if len(result.Unmapped) != 0 {
		t.Fatalf("unexpected unmapped edits: %+v", result.Unmapped)
	}
	if len(result.Changes) != 1 || result.Changes[0].TargetText != "Premiers pas" {
		t.Fatalf("expected only the edited heading to change, got %+v", result.Changes)
	}
}

// A colleague changed the heading while this person had the document open.
func TestMapParsedDocumentToKeysKeepsWhatOthersChanged(t *testing.T) {
	keys := []editorCatParseBackKey{
		{id: "a", key: "md.h1", source: "Welcome", target: "Bienvenue !", version: 7},
		{id: "b", key: "md.p", source: "Read this.", target: "Lisez ceci.", version: 3},
		{id: "c", key: "md.p.2", source: "Bye."},
	}
	opened := map[string]string{"md.h1": "Bienvenue", "md.p": "Lisez ceci.", "md.p.2": "Bye."}
	version := func(value int64) *int64 { return &value }
	edit := func(changes map[string]string) map[string]string {
		edited := maps.Clone(opened)
		maps.Copy(edited, changes)
		return edited
	}

	for name, test := range map[string]struct {
		edited    map[string]string
		base      editorCatParseBackBase
		changes   []editorCatDocumentChange
		conflicts []editorCatDocumentConflict
		newer     map[string]string
	}{
		"saves only the edited paragraph": {
			edited:  edit(map[string]string{"md.p": "Lisez bien ceci."}),
			base:    editorCatParseBackBase{before: opened, opened: opened},
			changes: []editorCatDocumentChange{{ExternalStringID: "b", Key: "md.p", TargetText: "Lisez bien ceci.", BaseVersion: version(3)}},
			newer:   map[string]string{"md.h1": "Bienvenue !"},
		},
		"refuses a paragraph both changed": {
			edited:    edit(map[string]string{"md.h1": "Salut", "md.p": "Lisez bien ceci."}),
			base:      editorCatParseBackBase{before: opened, opened: opened},
			changes:   []editorCatDocumentChange{{ExternalStringID: "b", Key: "md.p", TargetText: "Lisez bien ceci.", BaseVersion: version(3)}},
			conflicts: []editorCatDocumentConflict{{Key: "md.h1", Text: "Salut"}},
			newer:     map[string]string{"md.h1": "Bienvenue !"},
		},
		"saves it when the person keeps theirs": {
			edited:  edit(map[string]string{"md.h1": "Salut"}),
			base:    editorCatParseBackBase{before: opened, opened: opened, keepMine: true},
			changes: []editorCatDocumentChange{{ExternalStringID: "a", Key: "md.h1", TargetText: "Salut", BaseVersion: version(7)}},
			newer:   map[string]string{},
		},
		"does not refuse the same text": {
			edited:  edit(map[string]string{"md.h1": "Bienvenue !"}),
			base:    editorCatParseBackBase{before: opened, opened: opened},
			changes: []editorCatDocumentChange{},
			newer:   map[string]string{},
		},
		"does not take the editor's own spelling for a colleague's change": {
			edited:  edit(map[string]string{"md.h1": "Bienvenue !", "md.p": "Lisez _bien_ ceci."}),
			base:    editorCatParseBackBase{before: edit(map[string]string{"md.h1": "Bienvenue !", "md.p": "Lisez  ceci."}), opened: opened},
			changes: []editorCatDocumentChange{{ExternalStringID: "b", Key: "md.p", TargetText: "Lisez _bien_ ceci.", BaseVersion: version(3)}},
			newer:   map[string]string{},
		},
		"translates a paragraph that had no translation": {
			edited:  edit(map[string]string{"md.h1": "Bienvenue !", "md.p.2": "Au revoir."}),
			base:    editorCatParseBackBase{before: opened, opened: opened},
			changes: []editorCatDocumentChange{{ExternalStringID: "c", Key: "md.p.2", TargetText: "Au revoir.", BaseVersion: version(0)}},
			newer:   map[string]string{},
		},
	} {
		t.Run(name, func(t *testing.T) {
			result, restored := mapParsedDocumentToKeys(test.edited, keys, &test.base)
			require.Equal(t, test.changes, result.Changes)
			require.Equal(t, test.conflicts, result.Conflicts)
			require.Equal(t, test.newer, restored)
			require.Empty(t, result.Unmapped)
		})
	}

	// Without a base, as an older client sends it, all text that differs is a change.
	result, _ := mapParsedDocumentToKeys(edit(map[string]string{"md.p": "Lisez bien ceci."}), keys, nil)
	require.Len(t, result.Changes, 2)
	require.Nil(t, result.Changes[0].BaseVersion)
}

// The saved copy gets the colleague's paragraph and keeps everything else as the person wrote it.
func TestParseBackCopyTakesNewerParagraphs(t *testing.T) {
	const sourcePath = "docs/guide.md"
	edited := []byte("# Bienvenue\n\nLisez bien ceci.\n\nUn paragraphe de plus.\n")
	parsed, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, edited)
	require.NoError(t, err)
	newer := map[string]string{}
	for key, text := range parsed {
		if text == "Bienvenue" {
			newer[key] = "Bonjour"
		}
	}
	require.Len(t, newer, 1)
	require.Equal(t, "# Bonjour\n\nLisez bien ceci.\n\nUn paragraphe de plus.\n",
		string(translationfileparser.MarshalMarkdown(edited, newer, false)))
}

func TestIsEditorCatParseBackPathAcceptsDocumentAliases(t *testing.T) {
	for _, sourcePath := range []string{"docs/guide.md", "docs/guide.MDX", "docs/notes.markdown", "docs/notes.mkd", "site/index.html", "site/legacy.HTM"} {
		if !isEditorCatParseBackPath(sourcePath) {
			t.Errorf("expected %s to map back to segments", sourcePath)
		}
	}
	for _, sourcePath := range []string{"docs/guide.adoc", "slides/deck.pptx", "locales/en.json"} {
		if isEditorCatParseBackPath(sourcePath) {
			t.Errorf("expected %s not to map back to segments", sourcePath)
		}
	}
}

func TestIsEditorCatMarkdownMatchesMarkdownAndMDX(t *testing.T) {
	for path, want := range map[string]bool{
		"docs/guide.md":    true,
		"docs/GUIDE.MDX":   true,
		"docs/a.markdown":  true,
		"docs/a.mkd":       true,
		"docs/page.html":   false,
		"docs/notes.txt":   false,
		"docs/readme.adoc": false,
	} {
		if got := isEditorCatMarkdown(path); got != want {
			t.Errorf("isEditorCatMarkdown(%q) = %v, want %v", path, got, want)
		}
	}
}

func editorCatParseBack(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, content string) editorCatDocumentParseBack {
	t.Helper()
	body, err := json.Marshal(map[string]string{"sourcePath": sourcePath, "targetLocale": "fr", "content": content})
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/document/parse-back"), string(body))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var result editorCatDocumentParseBack
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	return result
}

// editorCatDownloadedDocument is the document the whole-document editor opens.
func editorCatDownloadedDocument(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath string) string {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatTranslationDownloadPath(scope, sourcePath, "fr"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	return rec.Body.String()
}

// The editor opens the file's download, and sends it back whole after an edit: only what the
// person changed may come back as a change.
func TestEditorCatParseBackDocument(t *testing.T) {
	const sourcePath = "pages/home.html"
	html := []byte(`<html><body><h1>Pricing</h1><p>Start free.</p></body></html>`)

	t.Run("returns the segments an edit changed", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		heading := mustEditorCatKey(t, scope, fileID, "html.body.h1", "Pricing")
		paragraph := mustEditorCatKey(t, scope, fileID, "html.body.p", "Start free.")
		mustEditorCatTranslation(t, scope, heading, "fr", "Tarifs", "approved")

		editorCatGiveTask(t, scope, "fr")
		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Equal(t, editorCatDocumentParseBack{Changes: []editorCatDocumentChange{}, Unmapped: []editorCatDocumentUnmapped{}},
			editorCatParseBack(t, api, scope, sourcePath, document), "nothing was edited")

		edited := strings.Replace(document, "Start free.", "Commencez gratuitement.", 1)
		require.Equal(t, editorCatDocumentParseBack{
			Changes:  []editorCatDocumentChange{{ExternalStringID: paragraph, Key: "html.body.p", TargetText: "Commencez gratuitement."}},
			Unmapped: []editorCatDocumentUnmapped{},
		}, editorCatParseBack(t, api, scope, sourcePath, edited))
	})

	t.Run("leaves a rejected translation alone", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		heading := mustEditorCatKey(t, scope, fileID, "html.body.h1", "Pricing")
		mustEditorCatKey(t, scope, fileID, "html.body.p", "Start free.")
		mustEditorCatTranslation(t, scope, heading, "fr", "Tarif", "rejected")

		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Contains(t, document, "Pricing")
		require.Empty(t, editorCatParseBack(t, api, scope, sourcePath, document).Changes)
	})

	t.Run("does not report a string an upload dropped", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		mustEditorCatKey(t, scope, fileID, "html.body.h1", "Pricing")
		mustEditorCatKey(t, scope, fileID, "html.body.p", "Start free.")
		dropped := mustEditorCatKey(t, scope, fileID, "html.body.p.2", "Old offer.")
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true, hidden_by_sync_at = now() where id = $1`, dropped)
		require.NoError(t, err)

		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Empty(t, editorCatParseBack(t, api, scope, sourcePath, document).Unmapped)
	})

	t.Run("maps an edit of a joined paragraph to its segment", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		key := segmentedit.JoinKey([]string{"html.body.h1", "html.body.p"})
		joined := mustEditorCatKey(t, scope, fileID, key, segmentedit.JoinText([]string{"Pricing", "Start free."}))
		mustEditorCatTranslation(t, scope, joined, "fr", segmentedit.JoinText([]string{"Tarifs", "Essai gratuit."}), "needs_review")

		editorCatGiveTask(t, scope, "fr")
		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Contains(t, document, "Essai gratuit.")
		require.Equal(t, editorCatDocumentParseBack{Changes: []editorCatDocumentChange{}, Unmapped: []editorCatDocumentUnmapped{}},
			editorCatParseBack(t, api, scope, sourcePath, document))

		require.Equal(t, editorCatDocumentParseBack{
			Changes: []editorCatDocumentChange{{
				ExternalStringID: joined, Key: key, TargetText: segmentedit.JoinText([]string{"Tarifs", "Commencez gratuitement."}),
			}},
			Unmapped: []editorCatDocumentUnmapped{},
		}, editorCatParseBack(t, api, scope, sourcePath, strings.Replace(document, "Essai gratuit.", "Commencez gratuitement.", 1)))
	})

	t.Run("does not report an untouched paragraph split into sentences", func(t *testing.T) {
		for name, targets := range map[string][2]string{
			"a language without spaces": {"無料で開始。", "いつでも解約。"},
			"one sentence untranslated": {"Commencez gratuitement.", ""},
		} {
			api, scope := editorCatTestAPI(t, "translator")
			fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, []byte(`<html><body><p>Start free. Cancel anytime.</p></body></html>`))
			for index, source := range []string{"Start free.", " Cancel anytime."} {
				id := mustEditorCatKey(t, scope, fileID, srx.SpanKey("html.body.p", index), source)
				if targets[index] != "" {
					mustEditorCatTranslation(t, scope, id, "fr", targets[index], "needs_review")
				}
			}

			document := editorCatDownloadedDocument(t, api, scope, sourcePath)
			require.Empty(t, editorCatParseBack(t, api, scope, sourcePath, document).Unmapped, name)

			edited := strings.Replace(document, "</p>", " Oui.</p>", 1)
			result := editorCatParseBack(t, api, scope, sourcePath, edited)
			require.Empty(t, result.Changes, name)
			require.Len(t, result.Unmapped, 1, name)
			require.Equal(t, editorCatParseBackSentences, result.Unmapped[0].Reason, name)
		}
	})

	t.Run("reads the document with the file's import settings", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, []byte(`<html><body><p>Start free.</p><footer>Legal</footer></body></html>`))
		mustEditorCatKey(t, scope, fileID, "html.body.p", "Start free.")
		_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set import_settings = '{"html":{"excludedElements":["footer"]}}' where id = $1`, fileID)
		require.NoError(t, err)

		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Contains(t, document, "Legal")
		require.Empty(t, editorCatParseBack(t, api, scope, sourcePath, document).Unmapped)
	})

	t.Run("keeps the link addresses a translation has of its own", func(t *testing.T) {
		const sourcePath = "docs/guide.md"
		source := []byte("Read the [guide](/en/tides) first.\n\nSee the [map](/map) too.\n")
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, source, "text/markdown")
		entries, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, source)
		require.NoError(t, err)
		ids := map[string]string{}
		for key, text := range entries {
			id := mustEditorCatKey(t, scope, fileID, key, text)
			if strings.Contains(text, "guide") {
				ids["guide"] = id
				mustEditorCatTranslation(t, scope, id, "fr", "Lisez le [guide](/fr/marees).", "draft")
			} else {
				ids["map"] = id
				mustEditorCatTranslation(t, scope, id, "fr", "Voir la [carte](/map).", "draft")
			}
		}
		editorCatGiveTask(t, scope, "fr")

		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		require.Equal(t, "Lisez le [guide](/fr/marees).\n\nVoir la [carte](/map).\n", document)
		require.Empty(t, editorCatParseBack(t, api, scope, sourcePath, document).Changes, "nothing was edited")

		edited := strings.NewReplacer("Lisez le", "Lisez d'abord le", "(/map)", "(/fr/carte)").Replace(document)
		result := editorCatParseBack(t, api, scope, sourcePath, edited)
		require.Empty(t, result.Unmapped)
		saved := map[string]string{}
		for _, change := range result.Changes {
			saved[change.ExternalStringID] = change.TargetText
		}
		require.Equal(t, map[string]string{
			ids["guide"]: "Lisez d'abord le [guide](/fr/marees).",
			ids["map"]:   "Voir la [carte](/fr/carte).",
		}, saved)
	})

	t.Run("saves the rest of a saved copy with an edit, so the download shows the edit", func(t *testing.T) {
		const sourcePath = "docs/guide.md"
		source := []byte("# Welcome\n\nRead the guide first.\n")
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, source, "text/markdown")
		entries, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, source)
		require.NoError(t, err)
		for key, text := range entries {
			mustEditorCatKey(t, scope, fileID, key, text)
		}
		mustEditorCatSavedTarget(t, api, scope, fileID, sourcePath, "fr", []byte("# Bienvenue\n\nLisez le guide.\n"), time.Now().Add(-time.Hour))

		document := editorCatDownloadedDocument(t, api, scope, sourcePath)
		edited := strings.Replace(document, "Lisez le guide.", "Lisez d'abord le guide.", 1)
		require.NotEqual(t, document, edited)
		result := editorCatParseBack(t, api, scope, sourcePath, edited)
		require.Empty(t, result.Unmapped)
		for _, change := range result.Changes {
			mustEditorCatTranslation(t, scope, change.ExternalStringID, "fr", change.TargetText, "draft")
		}
		require.Equal(t, edited, editorCatDownloadedDocument(t, api, scope, sourcePath))
	})

	t.Run("keeps a paragraph a colleague changed after the document was opened", func(t *testing.T) {
		const sourcePath = "docs/guide.md"
		source := []byte("# Welcome\n\nRead the guide first.\n")
		api, scope := editorCatTestAPI(t, "translator")
		fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, source, "text/markdown")
		entries, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, source)
		require.NoError(t, err)
		ids := map[string]string{}
		for key, text := range entries {
			ids[text] = mustEditorCatKey(t, scope, fileID, key, text)
		}
		mustEditorCatTranslation(t, scope, ids["Welcome"], "fr", "Bienvenue", "draft")
		mustEditorCatTranslation(t, scope, ids["Read the guide first."], "fr", "Lisez le guide.", "draft")
		editorCatGiveTask(t, scope, "fr")
		opened := editorCatDownloadedDocument(t, api, scope, sourcePath)

		_, err = scope.Pool.Exec(t.Context(), `update project_translations set text='Bonjour' where translation_key_id=$1`, ids["Welcome"])
		require.NoError(t, err)

		post := func(edited string, keepMine bool) editorCatDocumentParseBack {
			body, err := json.Marshal(map[string]any{
				"sourcePath": sourcePath, "targetLocale": "fr", "content": edited,
				"baseContent": opened, "openedContent": opened, "keepMine": keepMine,
			})
			require.NoError(t, err)
			rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/document/parse-back"), string(body))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var result editorCatDocumentParseBack
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
			return result
		}

		result := post(strings.Replace(opened, "Lisez le guide.", "Lisez d'abord le guide.", 1), false)
		require.Len(t, result.Changes, 1)
		require.Equal(t, "Lisez d'abord le guide.", result.Changes[0].TargetText)
		require.NotNil(t, result.Changes[0].BaseVersion)
		require.Empty(t, result.Conflicts)
		require.Equal(t, "# Bonjour\n\nLisez d'abord le guide.\n", result.Content)

		both := strings.Replace(opened, "Bienvenue", "Salut", 1)
		result = post(both, false)
		require.Empty(t, result.Changes)
		require.Len(t, result.Conflicts, 1)
		require.Equal(t, "Salut", result.Conflicts[0].Text)
		require.Equal(t, "Salut", post(both, true).Changes[0].TargetText)
	})

	t.Run("puts a colleague's text back in an HTML page", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "admin")
		fileID := mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		mustEditorCatTranslation(t, scope, mustEditorCatKey(t, scope, fileID, "html.body.h1", "Pricing"), "fr", "Tarifs", "draft")
		mustEditorCatKey(t, scope, fileID, "html.body.p", "Start free.")

		// The page was opened before the heading was translated.
		opened := string(html)
		body, err := json.Marshal(map[string]any{
			"sourcePath": sourcePath, "targetLocale": "fr", "content": strings.Replace(opened, "Pricing", "Prix", 1),
			"baseContent": opened, "openedContent": opened,
		})
		require.NoError(t, err)
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/document/parse-back"), string(body))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var result editorCatDocumentParseBack
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
		require.Equal(t, []editorCatDocumentConflict{{Key: "html.body.h1", Text: "Prix"}}, result.Conflicts)
		require.Equal(t, strings.Replace(opened, "Pricing", "Tarifs", 1), result.Content)
	})

	// The client stores Content as the file's saved copy, and the download shows that copy.
	t.Run("leaves out edits of strings the person may not change", func(t *testing.T) {
		documents := map[string]struct{ contentType, source string }{
			"docs/guide.md":   {"text/markdown", "# Welcome\n\nRead the guide first.\n"},
			"docs/guide.txt":  {"text/plain", "Welcome\n\nRead the guide first.\n"},
			"docs/guide.html": {"text/html", "<html><body><h1>Welcome</h1><p>Read the guide first.</p></body></html>"},
		}
		for sourcePath, document := range documents {
			for _, refusal := range []string{"locked", "locked without a translation", "approved", "outside task", "none"} {
				t.Run(sourcePath+" "+refusal, func(t *testing.T) {
					role := "translator"
					if refusal == "none" {
						role = "admin"
					}
					api, scope := editorCatTestAPI(t, role)
					fileID := mustEditorCatStoredSource(t, api, scope, sourcePath, []byte(document.source), document.contentType)
					entries, err := translationfileparser.NewDefaultStrategy().Parse(sourcePath, []byte(document.source))
					require.NoError(t, err)
					ids := map[string]string{}
					for key, text := range entries {
						ids[text] = mustEditorCatKey(t, scope, fileID, key, text)
					}
					editorCatGiveTask(t, scope, "fr")
					heading := "Bienvenue"
					status := "draft"
					switch refusal {
					case "locked without a translation":
						heading = "Welcome"
					case "approved", "none":
						status = "approved"
					}
					if heading != "Welcome" {
						mustEditorCatTranslation(t, scope, ids["Welcome"], "fr", heading, status)
					}
					switch refusal {
					case "locked", "locked without a translation":
						_, err = scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id) values($1,$2,'fr',$3)`,
							scope.OrganizationID, scope.ProjectID, ids["Welcome"])
					case "outside task":
						_, err = scope.Pool.Exec(t.Context(), `delete from translation_job_keys where translation_key_id=$1`, ids["Welcome"])
					}
					require.NoError(t, err)

					opened := strings.Replace(document.source, "Welcome", heading, 1)
					edited := strings.Replace(opened, heading, "Salut", 1)
					edited = strings.Replace(edited, "Read the guide first.", "Lisez le guide.", 1)
					body, err := json.Marshal(map[string]any{
						"sourcePath": sourcePath, "targetLocale": "fr", "content": edited,
						"baseContent": opened, "openedContent": opened,
					})
					require.NoError(t, err)
					rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/document/parse-back"), string(body))
					require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
					var result editorCatDocumentParseBack
					require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
					require.Len(t, result.Changes, 2, "the save says why an edit is refused")
					if refusal == "none" {
						require.Empty(t, result.Content)
						return
					}
					require.Equal(t, strings.Replace(edited, "Salut", heading, 1), result.Content)
				})
			}
		}
	})

	t.Run("refuses what it cannot map", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		mustEditorCatHTMLSource(t, api, scope, sourcePath, html)
		post := func(body string) *httptest.ResponseRecorder {
			return editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/document/parse-back"), body)
		}
		requireEditorCatError(t, post(`{"sourcePath":"pages/home.html","content":"x"}`), http.StatusBadRequest, "invalid_project_payload")
		requireEditorCatError(t, post(`{"sourcePath":"locales/en.json","targetLocale":"fr","content":"{}"}`), http.StatusBadRequest, "unsupported_document_format")
		requireEditorCatError(t, post(`{"sourcePath":"pages/missing.html","targetLocale":"fr","content":"<p>x</p>"}`), http.StatusBadRequest, "source_file_not_found")

		member, memberScope := editorCatTestAPI(t, "member")
		requireEditorCatError(t, editorCatRequestScope(member, memberScope, http.MethodPost,
			editorCatPathFor(memberScope, "/files/detail/cat/document/parse-back"),
			`{"sourcePath":"pages/home.html","targetLocale":"fr","content":"x"}`), http.StatusForbidden, "forbidden")
	})
}
