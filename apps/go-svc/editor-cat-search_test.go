package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func editorCatSearchKeys(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, locale, search string) []string {
	t.Helper()
	query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {locale}, "search": {search}}
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	keys := make([]string, 0, len(body.ContentEditorQueue.Segments))
	for _, segment := range body.ContentEditorQueue.Segments {
		keys = append(keys, segment.Key)
	}
	return keys
}

func TestEditorCatQueueSearchNonEnglishLocales(t *testing.T) {
	cases := []struct {
		name         string
		locale       string
		sourceText   string
		sourceSearch string
		target       string
		targetSearch string
	}{
		{"vietnamese", "vi-VN", "Chào mừng bạn trở lại", "trở lại", "Cài đặt tài khoản", "tài khoản"},
		{"chinese", "zh-CN", "欢迎回来", "回来", "账户设置", "设置"},
		{"korean", "ko-KR", "다시 오신 것을 환영합니다", "환영합니다", "계정 설정", "설정"},
		{"arabic", "ar-SA", "مرحبا بعودتك", "بعودتك", "إعدادات الحساب", "الحساب"},
		{"french", "fr-FR", "Bon retour parmi nous", "retour parmi", "Paramètres du compte", "PARAMÈTRES"},
		{"spanish", "es-ES", "Bienvenido de nuevo", "de nuevo", "Configuración de la cuenta", "configuración"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			sourcePath := "lang/" + tc.locale + ".json"
			fileID := mustEditorCatSourceFile(t, scope, sourcePath)
			mustEditorCatKey(t, scope, fileID, "hero.title", tc.sourceText)
			settingsKeyID := mustEditorCatKey(t, scope, fileID, "nav.settings", "Account settings")
			mustEditorCatTranslation(t, scope, settingsKeyID, tc.locale, tc.target, "draft")
			mustEditorCatTranslation(t, scope, settingsKeyID, "de-DE", "Kontoeinstellungen", "draft")

			require.Equal(t, []string{"hero.title"}, editorCatSearchKeys(t, api, scope, sourcePath, tc.locale, tc.sourceSearch))
			require.Equal(t, []string{"nav.settings"}, editorCatSearchKeys(t, api, scope, sourcePath, tc.locale, tc.targetSearch))
			// Target text only matches in the locale the editor has open.
			require.Empty(t, editorCatSearchKeys(t, api, scope, sourcePath, "de-DE", tc.targetSearch))
		})
	}
}

func TestEditorCatQueueSearchFoldsCaseOfAccentedLetters(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/vi-VN.json")
	mustEditorCatKey(t, scope, fileID, "hero.title", "Đặt tour ngay")
	keyID := mustEditorCatKey(t, scope, fileID, "nav.last", "Last")
	mustEditorCatTranslation(t, scope, keyID, "vi-VN", "Cuối cùng", "draft")

	require.Equal(t, []string{"hero.title"}, editorCatSearchKeys(t, api, scope, "lang/vi-VN.json", "vi-VN", "đặt TOUR"))
	require.Equal(t, []string{"nav.last"}, editorCatSearchKeys(t, api, scope, "lang/vi-VN.json", "vi-VN", "CUỐI CÙNG"))
}

func TestEditorCatQueueSearchMatchesAcrossUnicodeNormalForms(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "lang/vi-VN.json")
	// "Đặt tour ngay" with each accent stored as a combining mark (NFD).
	mustEditorCatKey(t, scope, fileID, "hero.title", "Đặt tour ngay")
	keyID := mustEditorCatKey(t, scope, fileID, "nav.last", "Last")
	mustEditorCatTranslation(t, scope, keyID, "vi-VN", "Cuối cùng", "draft")

	// A precomposed (NFC) query finds decomposed source text.
	require.Equal(t, []string{"hero.title"}, editorCatSearchKeys(t, api, scope, "lang/vi-VN.json", "vi-VN", "Đặt tour"))
	// A decomposed (NFD) query finds precomposed target text.
	require.Equal(t, []string{"nav.last"}, editorCatSearchKeys(t, api, scope, "lang/vi-VN.json", "vi-VN", "Cuối cùng"))
}

// seedEditorCatCommonWord fills two files with count strings each, more than the trigram probe
// reads when count is above its limit. Every string of a.json has "common" in its source text, and
// every string of b.json has it in its French translation alone.
func seedEditorCatCommonWord(t *testing.T, scope *testenv.Scope, count int) (first, second string) {
	t.Helper()
	first = mustEditorCatSourceFile(t, scope, "a.json")
	second = mustEditorCatSourceFile(t, scope, "b.json")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, position)
        select $1, $2, f.id, f.name || '.' || lpad(i::text, 5, '0'), f.source || (i / 2), '', i
        from generate_series(0, $5::int - 1) i,
            (values ($3::uuid, 'a', 'A common text '), ($4::uuid, 'b', 'Another text ')) as f(id, name, source)`,
		scope.OrganizationID, scope.ProjectID, first, second, count)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text)
        select organization_id, project_id, id, 'fr', 'Texte très common ' || key
        from project_translation_keys where repository_source_file_id = $1`, second)
	require.NoError(t, err)
	return first, second
}

func editorCatSearchQueue(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) (keys []string, total int) {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	keys = []string{}
	for _, segment := range body.ContentEditorQueue.Segments {
		keys = append(keys, segment.Key)
	}
	return keys, body.ContentEditorQueue.Pagination.TotalCount
}

// A word in more strings than the trigram probe reads is searched in another way, which must find
// the same strings in the same order.
func TestEditorCatQueueSearchFindsEveryStringWithACommonWord(t *testing.T) {
	const count = editorCatSearchProbeLimit + 50
	api, scope := editorCatTestAPI(t, "admin")
	first, _ := seedEditorCatCommonWord(t, scope, count)
	// Text stored with combining accents is compared in the same form as the search.
	decomposed := mustEditorCatKey(t, scope, first, "z.accent", "Common cafe\u0301")
	otherBranch := mustEditorCatSourceFileOnBranch(t, scope, "a.json", "feature")
	mustEditorCatBranchKey(t, scope, otherBranch, "feature", "feature.only", "A common text")

	for _, tc := range []struct {
		name, query string
		keys        []string
		total       int
	}{
		{"first page", "sourcePath=*&targetLocale=fr&search=COMMON&limit=2", []string{"a.00000", "a.00001"}, 2*count + 1},
		{"across the two files", fmt.Sprintf("sourcePath=*&targetLocale=fr&search=common&limit=3&offset=%d", count-1), []string{fmt.Sprintf("a.%05d", count-1), "z.accent", "b.00000"}, 2*count + 1},
		{"past the end", "sourcePath=*&targetLocale=fr&search=common&limit=2&offset=900000", []string{}, 2*count + 1},
		{"translations of another language do not count", "sourcePath=*&targetLocale=de&search=common&limit=1", []string{"a.00000"}, count + 1},
		{"one file", "sourcePath=b.json&targetLocale=fr&search=common&limit=1", []string{"b.00000"}, count},
		{"sorted", "sourcePath=*&targetLocale=fr&search=common&limit=2&queueSort=key_desc", []string{"z.accent", fmt.Sprintf("b.%05d", count-1)}, 2*count + 1},
		{"untranslated", "sourcePath=*&targetLocale=fr&search=common&limit=1&queueFilter=untranslated", []string{"a.00000"}, count + 1},
		{"grouped", "sourcePath=*&targetLocale=fr&search=common&limit=2&grouped=true", []string{"a.00000", "a.00002"}, count + 1},
		{"grouped past the end", "sourcePath=*&targetLocale=fr&search=common&limit=2&grouped=true&offset=900000", []string{}, count + 1},
		{"two letters", "sourcePath=*&targetLocale=fr&search=CO&limit=1&offset=" + fmt.Sprint(count), []string{"z.accent"}, 2*count + 1},
		{"one accented string among many", "sourcePath=*&targetLocale=fr&search=" + url.QueryEscape("é"), []string{"z.accent"}, 1},
		{"other branch", "sourcePath=*&targetLocale=fr&search=common&branch=feature", []string{"feature.only"}, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			keys, total := editorCatSearchQueue(t, api, scope, tc.query)
			require.Equal(t, tc.keys, keys)
			require.Equal(t, tc.total, total)
		})
	}

	t.Run("next untranslated", func(t *testing.T) {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue/next-untranslated?sourcePath=*&targetLocale=fr&search=common&offset="+fmt.Sprint(count)), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), decomposed)
	})
}

// PostgreSQL knows nothing yet about a project that was just imported. The list must not depend on
// that knowledge: a plan that compares every copy of a text with every other copy times out here.
func TestEditorCatQueueGroupsManyCopiesRightAfterAnImport(t *testing.T) {
	const copies, others = 6000, 300
	api, scope := editorCatTestAPI(t, "admin")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, position)
        select $1, $2, $3, 'k' || i, case when i < $4::int then 'Save changes' else 'Text ' || i end, '', i
        from generate_series(0, $4::int + $5::int - 1) i`,
		scope.OrganizationID, scope.ProjectID, fileID, copies, others)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
        select organization_id, project_id, id, locale, case when locale = 'de' and position = 7 then 'Sichern' else 'Speichern' end, 'approved'
        from project_translation_keys, unnest(array['fr', 'de', 'es']) locale
        where project_id = $1 and position < $2 and not (locale = 'es' and position = 9)`, scope.ProjectID, copies)
	require.NoError(t, err)

	read := func(query string) editorCatQueueFile {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=*&targetLocale=fr&limit=100"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.ContentEditorQueue
	}

	for _, query := range []string{"&grouped=true", "&grouped=true&search=e"} {
		grouped := read(query)
		require.Equal(t, others+1, grouped.Pagination.TotalCount)
		require.Len(t, grouped.Segments, 100)
		row := grouped.Segments[0]
		require.Equal(t, copies, *row.OccurrenceCount)
		require.Equal(t, "reviewed", *row.GroupStatus)
		require.Equal(t, []string{"de", "es"}, row.DivergentLocales, "German has two texts, Spanish misses one")
		require.Equal(t, 1, *grouped.Segments[1].OccurrenceCount)
	}
	require.Equal(t, copies, *read("").Segments[0].RepetitionCount)
}
