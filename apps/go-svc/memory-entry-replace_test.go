package main

import (
	"encoding/json"
	"maps"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// memoryReplaceTest is one memory to find and replace in.
type memoryReplaceTest struct {
	t     *testing.T
	api   *memoryAPI
	scope *testenv.Scope
	id    string
}

func newMemoryReplaceTest(t *testing.T, role string) memoryReplaceTest {
	t.Helper()
	api, scope := memoryTestAPI(t, role)
	return memoryReplaceTest{t: t, api: api, scope: scope, id: scope.MustMemory(t, "", "Product TM")}
}

func (r memoryReplaceTest) add(targetLocale, sourceText, targetText string) {
	r.t.Helper()
	mustMemoryEntry(r.t, r.scope, r.id, "en-US", targetLocale, sourceText, targetText)
}

func (r memoryReplaceTest) exec(sql string, args ...any) {
	r.t.Helper()
	_, err := r.scope.Pool.Exec(r.t.Context(), sql, args...)
	require.NoError(r.t, err)
}

// texts returns one column of a memory's entries.
func (r memoryReplaceTest) texts(memoryID, column string) []string {
	r.t.Helper()
	rows, err := r.scope.Pool.Query(r.t.Context(), `select `+column+` from memory_entries where memory_id=$1 order by 1`, memoryID)
	require.NoError(r.t, err)
	texts, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(r.t, err)
	return texts
}

func (r memoryReplaceTest) request(path, body string) (int, string) {
	rec := memoryRequest(r.api, r.scope, "POST", r.scope.OrgPath("/translation-memories/"+r.id+"/entries/replace"+path), body)
	return rec.Code, rec.Body.String()
}

func (r memoryReplaceTest) preview(body map[string]any) memoryEntryReplacePreview {
	r.t.Helper()
	raw, err := json.Marshal(body)
	require.NoError(r.t, err)
	code, text := r.request("/preview", string(raw))
	require.Equal(r.t, 200, code, text)
	var response struct {
		ReplacePreview memoryEntryReplacePreview `json:"replacePreview"`
	}
	require.NoError(r.t, json.Unmarshal([]byte(text), &response))
	return response.ReplacePreview
}

func (r memoryReplaceTest) replace(body map[string]any, more map[string]any) memoryEntryReplaceResult {
	r.t.Helper()
	body = maps.Clone(body)
	maps.Copy(body, more)
	raw, err := json.Marshal(body)
	require.NoError(r.t, err)
	code, text := r.request("", string(raw))
	require.Equal(r.t, 200, code, text)
	var response struct {
		Replace memoryEntryReplaceResult `json:"replace"`
	}
	require.NoError(r.t, json.Unmarshal([]byte(text), &response))
	return response.Replace
}

func TestMemoryEntryReplaceTarget(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "Open Acme", "Ouvrir Acme")
	memory.add("fr-FR", "Acme and Acme", "Acme et ACME")
	memory.add("fr-FR", "Acmeist", "Acmeiste")
	memory.add("fr-FR", "Just Acme", "Acme")
	memory.add("de-DE", "Open Acme", "Acme öffnen")
	other := memory.scope.MustMemory(t, "", "Other TM")
	mustMemoryEntry(t, memory.scope, other, "en-US", "fr-FR", "Open Acme", "Ouvrir Acme")

	find := map[string]any{"find": "acme", "replace": "$1 Nova", "field": "target", "wholeWord": true, "filters": map[string]string{"targetLocale": "fr-FR"}}
	preview := memory.preview(find)
	require.Equal(t, 3, preview.Matching)
	require.False(t, preview.Truncated)
	replaced := map[string]string{}
	for _, sample := range preview.Samples {
		replaced[sample.TargetText] = sample.ReplacedText
	}
	require.Equal(t, map[string]string{"Ouvrir Acme": "Ouvrir $1 Nova", "Acme et ACME": "$1 Nova et $1 Nova", "Acme": "$1 Nova"}, replaced)
	require.Contains(t, memory.texts(memory.id, "target_text"), "Ouvrir Acme", "a preview writes nothing")

	result := memory.replace(find, map[string]any{"asOf": preview.AsOf})
	require.Equal(t, memoryEntryReplaceResult{Updated: 3}, result)
	require.ElementsMatch(t, []string{"$1 Nova", "$1 Nova et $1 Nova", "Acme öffnen", "Acmeiste", "Ouvrir $1 Nova"}, memory.texts(memory.id, "target_text"))
	require.Equal(t, []string{"Ouvrir Acme"}, memory.texts(other, "target_text"))

	var events int
	require.NoError(t, memory.scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entry_events v join memory_entries e on e.id=v.memory_entry_id
		where v.memory_id=$1 and v.event_type='updated' and v.version=2 and e.version=2 and v.changed_fields='["targetText","reviewStatus"]' and v.attributes->>'reviewStatus'='pending' and e.review_status='pending' and v.actor_user_id=e.modified_by_user_id`, memory.id).Scan(&events))
	require.Equal(t, 3, events, "each change is in its entry's history")
}

// A request sent again, or a text that holds its own replacement, changes no entry twice, and
// neither does an entry changed after the preview get a replace nobody saw.
func TestMemoryEntryReplaceChangesNothingTwice(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	for _, text := range []string{"app 1", "app 2", "app 3", "app 4", "app 5"} {
		memory.add("fr-FR", text, text)
	}
	find := map[string]any{"find": "app", "replace": "app app", "field": "target"}
	preview := memory.preview(find)
	require.Equal(t, 5, preview.Matching)
	memory.exec(`update memory_entries set target_text='app 5, edited', updated_at=clock_timestamp() where memory_id=$1 and target_text='app 5'`, memory.id)

	updated, cursor := 0, ""
	for range 4 {
		body := map[string]any{"asOf": preview.AsOf, "limit": 2}
		if cursor != "" {
			body["cursor"] = cursor
		}
		result := memory.replace(find, body)
		updated += result.Updated
		if result.NextCursor == nil {
			break
		}
		cursor = *result.NextCursor
	}
	require.Equal(t, 4, updated)
	require.Zero(t, memory.replace(find, map[string]any{"asOf": preview.AsOf}).Updated, "sent again")
	require.Equal(t, []string{"app 5, edited", "app app 1", "app app 2", "app app 3", "app app 4"}, memory.texts(memory.id, "target_text"))
}

func TestMemoryEntryReplaceSource(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "Log in", "Se connecter")
	memory.add("fr-FR", "Sign in", "Se connecter")
	memory.add("de-DE", "Log in", "Anmelden")
	memory.add("fr-FR", "Log in now", "Se connecter maintenant")
	memory.add("fr-FR", "LOG IN now", "SE CONNECTER maintenant")
	memory.add("fr-FR", "log in", "connexion")

	find := map[string]any{"find": "log in", "replace": "Sign in", "field": "source"}
	preview := memory.preview(find)
	require.Equal(t, 5, preview.Matching)
	result := memory.replace(find, map[string]any{"asOf": preview.AsOf})
	require.Equal(t, 2, result.Updated, "German, and one of the two that become the same")
	require.Equal(t, 3, result.Skipped)
	require.Contains(t, memory.texts(memory.id, "normalized_source_text"), "Sign in now", "matches find the new text")
}

func TestMemoryEntryReplaceSkipsEmptyAndLong(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "Beta", "bêta")
	memory.add("fr-FR", "Beta version", "version be\u0302ta")
	memory.add("fr-FR", "Long", "bêta"+strings.Repeat("x", 99_996))

	find := map[string]any{"find": "bêta", "replace": "", "field": "target"}
	preview := memory.preview(find)
	require.Equal(t, 2, preview.Matching, "an accent typed as its own character matches")
	require.Equal(t, 1, preview.Skipped)
	find["replace"] = "version bêta"
	preview = memory.preview(find)
	require.Equal(t, 2, preview.Matching)
	require.Equal(t, 1, preview.Skipped)
	require.Equal(t, memoryEntryReplaceResult{Updated: 2, Skipped: 1}, memory.replace(find, map[string]any{"asOf": preview.AsOf}))
}

func TestMemoryEntryReplaceRefusals(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "50% off", "50 % de réduction")
	require.Zero(t, memory.preview(map[string]any{"find": "%_", "replace": "", "field": "target"}).Matching, "no wildcards")
	for name, body := range map[string]string{
		"no find":        `{"find":"","replace":"a","field":"target"}`,
		"no field":       `{"find":"a","replace":"a"}`,
		"unknown field":  `{"find":"a","replace":"a","field":"all"}`,
		"unknown filter": `{"find":"a","replace":"b","field":"target","filters":{"status":"x"}}`,
		"long find":      `{"find":"` + strings.Repeat("a", 257) + `","replace":"b","field":"target"}`,
	} {
		code, text := memory.request("/preview", body)
		require.Equal(t, 400, code, name+text)
	}
	for name, body := range map[string]string{
		"no preview": `{"find":"a","replace":"b","field":"target"}`,
		"bad cursor": `{"find":"a","replace":"b","field":"target","asOf":"2026-12-24T00:00:00Z","cursor":"1"}`,
		"big limit":  `{"find":"a","replace":"b","field":"target","asOf":"2026-12-24T00:00:00Z","limit":5000}`,
	} {
		code, text := memory.request("", body)
		require.Equal(t, 400, code, name+text)
	}

	memory.exec(`update memories set status='archived' where id=$1`, memory.id)
	code, text := memory.request("/preview", `{"find":"a","replace":"b","field":"target"}`)
	require.Equal(t, 403, code, text)
	require.Contains(t, text, "memory_action_archived")

	reviewer := newMemoryReplaceTest(t, "reviewer")
	reviewer.add("fr-FR", "Hello", "Bonjour")
	for _, path := range []string{"/preview", ""} {
		code, text = reviewer.request(path, `{"find":"o","replace":"b","field":"target","asOf":"2030-12-24T00:00:00Z"}`)
		require.Equal(t, 403, code, text)
	}
	require.Equal(t, []string{"Bonjour"}, reviewer.texts(reviewer.id, "target_text"))
}

func TestMemoryEntryReplaceBoth(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "Open Acme", "Ouvrir Acme")
	memory.add("fr-FR", "Acme", "Notre produit")
	memory.add("fr-FR", "Our product", "Acme, notre produit")
	memory.add("fr-FR", "Hi {name}", "Bonjour")
	// Its new source text is taken, so neither of its texts changes.
	memory.add("fr-FR", "Start Acme", "Lancer Acme")
	memory.add("fr-FR", "Start Nova", "Démarrer")
	memory.exec(`update memory_entries set review_status='pending' where memory_id=$1 and source_text='Acme'`, memory.id)

	find := map[string]any{"find": "Acme", "replace": "Nova", "field": "both"}
	preview := memory.preview(find)
	require.Equal(t, 4, preview.Matching)
	for _, sample := range preview.Samples {
		switch sample.SourceText {
		case "Open Acme":
			require.Equal(t, []string{"Open Nova", "Ouvrir Nova", "Ouvrir Nova"}, []string{*sample.ReplacedSource, *sample.ReplacedTarget, sample.ReplacedText})
		case "Acme":
			require.Nil(t, sample.ReplacedTarget)
			require.Equal(t, "Nova", sample.ReplacedText)
		}
	}
	require.Equal(t, memoryEntryReplaceResult{Updated: 3, Skipped: 1}, memory.replace(find, map[string]any{"asOf": preview.AsOf}))
	require.ElementsMatch(t, []string{
		"Open Nova=Ouvrir Nova pending", "Nova=Notre produit pending", "Our product=Nova, notre produit pending",
		"Hi {name}=Bonjour approved", "Start Acme=Lancer Acme approved", "Start Nova=Démarrer approved",
	}, memory.texts(memory.id, "source_text || '=' || target_text || ' ' || review_status"))

	rows, err := memory.scope.Pool.Query(t.Context(), `select changed_fields::text from memory_entry_events where memory_id=$1 and event_type='updated' order by 1`, memory.id)
	require.NoError(t, err)
	fields, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.ElementsMatch(t, []string{`["sourceText"]`, `["sourceText", "targetText", "reviewStatus"]`, `["targetText", "reviewStatus"]`}, fields)
}

func TestMemoryEntryReplaceKeepsPlaceholders(t *testing.T) {
	memory := newMemoryReplaceTest(t, "admin")
	memory.add("fr-FR", "Your name, {name}", "Votre name, {name}")
	memory.add("fr-FR", "The name", "Le name")
	memory.add("fr-FR", "Name tag", `<a title="name">Name</a>`)
	find := map[string]any{"find": "name", "replace": "nom", "field": "target"}
	preview := memory.preview(find)
	require.Equal(t, []int{1, 2, 2}, []int{preview.Matching, preview.Skipped, preview.SkippedMarkup})
	require.Equal(t, memoryEntryReplaceResult{Updated: 1, Skipped: 2}, memory.replace(find, map[string]any{"asOf": preview.AsOf}))
	require.ElementsMatch(t, []string{"Votre name, {name}", "Le nom", `<a title="name">Name</a>`}, memory.texts(memory.id, "target_text"))
}
