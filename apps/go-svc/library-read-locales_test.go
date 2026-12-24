package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// The seeded libraries hold one French and one German text for each source text. A person limited
// to French must never see the German one.
const (
	sharedFrenchText = "Paiement"
	hiddenGermanText = "Kasse"
)

// forEachLanguageLimit runs a test for the two ways a project limits a person to French: a share
// on French, and being in an owning team that the project limits to French.
func forEachLanguageLimit(t *testing.T, workspaceRole, grantRole string, run func(t *testing.T, scope *testenv.Scope)) {
	t.Helper()
	t.Run("share", func(t *testing.T) {
		_, scope := sharedProjectAPI(t, workspaceRole, grantRole, []string{"fr-FR"})
		run(t, scope)
	})
	t.Run("owning team", func(t *testing.T) {
		_, scope := sharedProjectAPI(t, workspaceRole, "", nil)
		_, err := scope.Pool.Exec(t.Context(), `
            insert into team_memberships (team_id, user_id, role)
            select team_id, $2, 'member' from projects where id=$1`, scope.ProjectID, scope.UserID)
		require.NoError(t, err)
		setLanguageLimit(t, scope, "fr-FR")
		run(t, scope)
	})
}

// setLanguageLimit changes the languages of the limit forEachLanguageLimit made: the share's when
// there is one, and otherwise the owning team's.
func setLanguageLimit(t *testing.T, scope *testenv.Scope, locales ...string) {
	t.Helper()
	if locales == nil {
		locales = []string{}
	}
	tag, err := scope.Pool.Exec(t.Context(), `update project_access_grants set locales=$2 where project_id=$1`, scope.ProjectID, locales)
	require.NoError(t, err)
	if tag.RowsAffected() == 0 {
		tag, err = scope.Pool.Exec(t.Context(), `update projects set owning_team_locales=$2 where id=$1`, scope.ProjectID, locales)
		require.NoError(t, err)
	}
	require.EqualValues(t, 1, tag.RowsAffected())
}

func seedMemoryInTwoLanguages(t *testing.T, scope *testenv.Scope) (memoryID, frenchID, germanID string) {
	t.Helper()
	memoryID = seedLinkedMemory(t, scope, scope.ProjectID, "Product TM")
	frenchID = mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Checkout", sharedFrenchText)
	germanID = mustMemoryEntry(t, scope, memoryID, "en-US", "de-DE", "Checkout", hiddenGermanText)
	return memoryID, frenchID, germanID
}

func TestLanguageLimitReadsOnlyItsLanguagesOfAMemory(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		api := &memoryAPI{pool: scope.Pool, membership: scope.Membership("translator")}
		memoryID, frenchID, germanID := seedMemoryInTwoLanguages(t, scope)
		base := scope.OrgPath("/translation-memories/" + memoryID)
		get := func(t *testing.T, path string) *httptest.ResponseRecorder {
			t.Helper()
			return memoryRequest(api, scope, http.MethodGet, path, "")
		}

		for name, path := range map[string]string{
			"list": base + "/entries", "detail": base + "/entries/" + frenchID, "export": base + "/entries/export?reviewStatus=all&format=csv",
		} {
			t.Run(name, func(t *testing.T) {
				setLanguageLimit(t, scope, "fr-FR")
				limited := get(t, path)
				require.Equal(t, http.StatusOK, limited.Code, limited.Body.String())
				require.Contains(t, limited.Body.String(), "Checkout")
				require.Contains(t, limited.Body.String(), sharedFrenchText)
				require.NotContains(t, limited.Body.String(), hiddenGermanText)

				setLanguageLimit(t, scope)
				require.Contains(t, get(t, path).Body.String(), hiddenGermanText)
			})
		}

		setLanguageLimit(t, scope, "fr-FR")
		require.Equal(t, http.StatusNotFound, get(t, base+"/entries/"+germanID).Code)
		for _, query := range []string{"?search=" + hiddenGermanText, "?targetLocale=de-DE"} {
			rec := get(t, base+"/entries"+query)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), `"total":0`)
		}

		for _, path := range []string{base, scope.OrgPath("/translation-memories")} {
			rec := get(t, path)
			require.Contains(t, rec.Body.String(), `"localeCoverage":["en-US","fr-FR"]`)
			require.Contains(t, rec.Body.String(), `"segmentCount":1`)
		}
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where memory_id=$1`, memoryID)
		require.NoError(t, err)
		require.Contains(t, get(t, base+"/entries/review-summary").Body.String(), `"pending":1`)

		// Shares add up, and a share that no longer names a language of the memory shows none.
		setLanguageLimit(t, scope, "fr-FR", "de-DE")
		require.Contains(t, get(t, base+"/entries").Body.String(), `"total":2`)
		setLanguageLimit(t, scope, "ja-JP")
		require.Contains(t, get(t, base+"/entries").Body.String(), `"total":0`)
	})
}

func TestLanguageLimitReviewsOnlyItsLanguagesOfAMemory(t *testing.T) {
	forEachLanguageLimit(t, "reviewer", "reviewer", func(t *testing.T, scope *testenv.Scope) {
		api := &memoryAPI{pool: scope.Pool, membership: scope.Membership("reviewer")}
		memoryID, _, germanID := seedMemoryInTwoLanguages(t, scope)
		_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where memory_id=$1`, memoryID)
		require.NoError(t, err)
		path := scope.OrgPath("/translation-memories/" + memoryID + "/entries/bulk-review")

		rec := memoryRequest(api, scope, http.MethodPost, path, `{"reviewStatus":"approved","entries":[{"id":"`+germanID+`","version":1}]}`)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		rec = memoryRequest(api, scope, http.MethodPost, path, `{"reviewStatus":"approved","filters":{}}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"updated":1`)

		// Nor does an old version show the entry as it is now.
		for _, version := range []string{"1", "7"} {
			rec = memoryRequest(api, scope, http.MethodPatch, scope.OrgPath("/translation-memories/"+memoryID+"/entries/"+germanID), `{"reviewStatus":"approved","expectedVersion":`+version+`}`)
			require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
			require.NotContains(t, rec.Body.String(), hiddenGermanText)
		}

		var status string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status from memory_entries where id=$1`, germanID).Scan(&status))
		require.Equal(t, "pending", status)
	})
}

// Every way into a library adds up: one that reads every language beats any limit, and the
// languages of several limits add together.
func TestOtherAccessAddsToALanguageLimit(t *testing.T) {
	secondProject := func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID, teamID string, teamLocales []string) {
		t.Helper()
		second := "second_" + scope.ProjectID
		for _, statement := range []struct {
			sql  string
			args []any
		}{
			{`insert into projects (id, organization_id, name, team_id, owning_team_locales) values ($1,$2,'Second',$3,$4)`, []any{second, scope.OrganizationID, teamID, teamLocales}},
			{`insert into project_memories (organization_id, project_id, memory_id) values ($1,$2,$3)`, []any{scope.OrganizationID, second, memoryID}},
			{`insert into project_glossaries (organization_id, project_id, glossary_id) values ($1,$2,$3)`, []any{scope.OrganizationID, second, glossaryID}},
		} {
			_, err := scope.Pool.Exec(t.Context(), statement.sql, statement.args...)
			require.NoError(t, err)
		}
	}
	exec := func(t *testing.T, scope *testenv.Scope, sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	for name, test := range map[string]struct {
		arrange func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID string)
		// Whether the memory and the glossary then show German.
		memory, glossary bool
	}{
		"nothing else": {func(*testing.T, *testenv.Scope, string, string) {}, false, false},
		"share on German": {func(t *testing.T, scope *testenv.Scope, _, _ string) {
			exec(t, scope, `insert into project_access_grants (organization_id, project_id, user_id, role, locales)
                values ($1,$2,$3,'viewer','{de-DE}') on conflict do nothing`, scope.OrganizationID, scope.ProjectID, scope.UserID)
			exec(t, scope, `update project_access_grants set locales=array_append(locales,'de-DE') where project_id=$1 and not 'de-DE'=any(locales)`, scope.ProjectID)
		}, true, true},
		"team of a second project": {func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID string) {
			secondProject(t, scope, memoryID, glossaryID, scope.MustTeam(t, "linguists", "Linguists", "member"), []string{})
		}, true, true},
		"team of a second project limited to German": {func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID string) {
			secondProject(t, scope, memoryID, glossaryID, scope.MustTeam(t, "linguists", "Linguists", "member"), []string{"de-DE"})
		}, true, true},
		"second project of someone else": {func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID string) {
			secondProject(t, scope, memoryID, glossaryID, scope.MustTeam(t, "linguists", "Linguists", ""), []string{})
		}, false, false},
		"team of the glossary": {func(t *testing.T, scope *testenv.Scope, _, glossaryID string) {
			exec(t, scope, `update glossaries set team_id=$2 where id=$1`, glossaryID, scope.MustTeam(t, "linguists", "Linguists", "member"))
		}, false, true},
		"open to the workspace": {func(t *testing.T, scope *testenv.Scope, memoryID, glossaryID string) {
			exec(t, scope, `delete from project_memories where memory_id=$1`, memoryID)
			exec(t, scope, `update glossaries set control_level='org' where id=$1`, glossaryID)
		}, true, true},
	} {
		t.Run(name, func(t *testing.T) {
			forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
				memoryID, _, _ := seedMemoryInTwoLanguages(t, scope)
				glossary := seedGlossaryInTwoLanguages(t, scope)
				test.arrange(t, scope, memoryID, glossary.id)

				memories := &memoryAPI{pool: scope.Pool, membership: scope.Membership("translator")}
				rec := memoryRequest(memories, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memoryID+"/entries"), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), sharedFrenchText)
				require.Equal(t, test.memory, strings.Contains(rec.Body.String(), hiddenGermanText), rec.Body.String())

				glossaries := &glossaryAPI{pool: scope.Pool, membership: scope.Membership("translator")}
				rec = glossaryRequest(glossaries, scope, http.MethodGet, scope.OrgPath("/glossaries/"+glossary.id+"/concepts/page"), "")
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), sharedFrenchText)
				require.Equal(t, test.glossary, strings.Contains(rec.Body.String(), hiddenGermanText), rec.Body.String())
			})
		})
	}
}

func TestLanguageLimitExportsAndDownloadsOnlyItsLanguagesOfAMemory(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		api := &memoryAPI{
			pool: scope.Pool, membership: scope.Membership("translator"),
			interchange: &recordingMemoryInterchangePublisher{}, objects: memoryObjectRegistry(t),
		}
		memoryID, _, _ := seedMemoryInTwoLanguages(t, scope)
		base := scope.OrgPath("/translation-memories/" + memoryID)

		// The query cannot widen what the server sets.
		rec := memoryRequest(api, scope, http.MethodPost, base+"/entries/export?format=csv&readLocales=de-DE", "")
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options->'readLocales' from memory_import_attempts where memory_id=$1`, memoryID).Scan(&raw))
		require.JSONEq(t, `["fr-FR"]`, string(raw))
		require.NotContains(t, memoryRequest(api, scope, http.MethodGet, base+"/import-attempts", "").Body.String(), "readLocales")

		for _, test := range []struct {
			name, options string
			status        int
		}{
			{"every language", `{}`, http.StatusForbidden},
			{"another language", `{"readLocales":["fr-FR","de-DE"]}`, http.StatusForbidden},
			{"shared language", `{"readLocales":["fr-FR"]}`, http.StatusOK},
		} {
			t.Run(test.name, func(t *testing.T) {
				attemptID := uuid.NewString()
				_, err := scope.Pool.Exec(t.Context(), `
				insert into memory_import_attempts (
					id, organization_id, memory_id, operation, status, mode, format, options,
					result_object_location, result_object_key, result_filename
				) values ($1,$2,$3,'export','completed','export','csv',$4::jsonb,'r2-primary','exports/ready.csv','product.csv')`,
					attemptID, scope.OrganizationID, memoryID, test.options)
				require.NoError(t, err)
				rec := memoryRequest(api, scope, http.MethodGet, base+"/import-attempts/"+attemptID+"/download", "")
				require.Equal(t, test.status, rec.Code, rec.Body.String())
			})
		}
	})
}

type twoLanguageGlossary struct {
	id, conceptID, germanEventID, germanTermID string
}

func seedGlossaryInTwoLanguages(t *testing.T, scope *testenv.Scope) twoLanguageGlossary {
	t.Helper()
	seeded := twoLanguageGlossary{id: seedLinkedTeamGlossary(t, scope, scope.ProjectID, "Brand terms")}
	seeded.conceptID = mustGlossaryConcept(t, scope, seeded.id, "Checkout", "", "")
	mustGlossaryTerm(t, scope, seeded.id, seeded.conceptID, "en-US", "Checkout")
	mustGlossaryTerm(t, scope, seeded.id, seeded.conceptID, "fr-FR", sharedFrenchText)
	seeded.germanTermID = mustGlossaryTerm(t, scope, seeded.id, seeded.conceptID, "de-DE", hiddenGermanText)
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set locale_coverage='["fr-FR","de-DE"]', required_locales='["fr-FR","de-DE"]' where id=$1`, seeded.id)
	require.NoError(t, err)

	rows, err := scope.Pool.Query(t.Context(), `select id::text, locale, term from glossary_terms where glossary_id=$1`, seeded.id)
	require.NoError(t, err)
	terms := []glossaryConceptTermRecord{}
	for rows.Next() {
		term := glossaryConceptTermRecord{GlossaryID: seeded.id, ConceptID: seeded.conceptID}
		require.NoError(t, rows.Scan(&term.ID, &term.Locale, &term.Term))
		terms = append(terms, term)
	}
	require.NoError(t, rows.Err())
	actor := glossaryActor{userID: scope.UserID, organizationID: scope.OrganizationID}
	for _, term := range terms {
		require.NoError(t, appendGlossaryTermHistory(t.Context(), scope.Pool, actor, term, "created", "", false))
	}
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from glossary_history_events where term_id=$1`, seeded.germanTermID).Scan(&seeded.germanEventID))
	return seeded
}

func TestLanguageLimitReadsOnlyItsLanguagesOfAGlossary(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		// The real cache, so what a person with every language loaded is there for the next reader.
		api := &glossaryAPI{pool: scope.Pool, membership: scope.Membership("translator"), readCache: scope.Valkey}
		seeded := seedGlossaryInTwoLanguages(t, scope)
		base := scope.OrgPath("/glossaries/" + seeded.id)
		concept := base + "/concepts/" + seeded.conceptID
		get := func(t *testing.T, path string) *httptest.ResponseRecorder {
			t.Helper()
			return glossaryRequest(api, scope, http.MethodGet, path, "")
		}

		for name, path := range map[string]string{
			"concepts": base + "/concepts", "concept page": base + "/concepts/page", "concept": concept,
			"terms": concept + "/terms", "terms page": concept + "/terms/page", "export": base + "/export?format=csv",
			"history": base + "/concepts/history", "history export": base + "/concepts/history/export",
		} {
			t.Run(name, func(t *testing.T) {
				setLanguageLimit(t, scope)
				full := get(t, path)
				require.Equal(t, http.StatusOK, full.Code, full.Body.String())
				require.Contains(t, full.Body.String(), hiddenGermanText)

				setLanguageLimit(t, scope, "fr-FR")
				limited := get(t, path)
				require.Equal(t, http.StatusOK, limited.Code, limited.Body.String())
				require.Contains(t, limited.Body.String(), "Checkout")
				require.Contains(t, limited.Body.String(), sharedFrenchText)
				require.NotContains(t, limited.Body.String(), hiddenGermanText)
			})
		}

		t.Run("search and filters", func(t *testing.T) {
			for _, path := range []string{
				base + "/concepts/page?search=" + hiddenGermanText, base + "/concepts/page?locale=de-DE",
				concept + "/terms/page?search=" + hiddenGermanText, concept + "/terms/page?locale=de-DE",
			} {
				rec := get(t, path)
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Contains(t, rec.Body.String(), `"total":0`, path)
			}
			require.Contains(t, get(t, base+"/concepts/page?search="+sharedFrenchText).Body.String(), `"total":1`)
			require.NotContains(t, get(t, base+"/concepts/history?search="+hiddenGermanText).Body.String(), "eventType")
		})

		t.Run("counts and languages", func(t *testing.T) {
			require.Contains(t, get(t, base+"/concepts/page").Body.String(), `"localeCount":2`)
			for _, path := range []string{base, scope.OrgPath("/glossaries")} {
				rec := get(t, path)
				require.Contains(t, rec.Body.String(), `"termCount":2`)
				require.Contains(t, rec.Body.String(), `"localeCoverage":["fr-FR"]`)
				require.NotContains(t, rec.Body.String(), "de-DE")
			}
		})

		t.Run("snapshot", func(t *testing.T) {
			require.Equal(t, http.StatusNotFound, get(t, concept+"/history/"+seeded.germanEventID+"/snapshot").Code)
			var frenchEventID string
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select e.id::text from glossary_history_events e join glossary_terms t on t.id=e.term_id
            where e.glossary_id=$1 and t.locale='fr-FR'`, seeded.id).Scan(&frenchEventID))
			// Make every other change older, so the snapshot holds all three terms.
			_, err := scope.Pool.Exec(t.Context(), `update glossary_history_events set occurred_at=now() - interval '1 day' where glossary_id=$1 and id<>$2`, seeded.id, frenchEventID)
			require.NoError(t, err)
			rec := get(t, concept+"/history/"+frenchEventID+"/snapshot")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), sharedFrenchText)
			require.NotContains(t, rec.Body.String(), hiddenGermanText)
		})

		t.Run("moved term", func(t *testing.T) {
			// A term moved from German to French: the change still holds the German text.
			_, err := scope.Pool.Exec(t.Context(), `
            insert into glossary_history_events (organization_id, glossary_id, concept_id, term_id, event_type, actor_kind, version, changed_fields, changes, attributes)
            select organization_id, glossary_id, concept_id, term_id, 'updated', 'user', 2, '["locale","term"]',
              '[{"field":"locale","before":"de-DE","after":"fr-FR"},{"field":"term","before":"Kasse","after":"Caisse"}]', '{"locale":"fr-FR","term":"Caisse"}'
            from glossary_history_events where id=$1`, seeded.germanEventID)
			require.NoError(t, err)
			require.NotContains(t, get(t, base+"/concepts/history").Body.String(), hiddenGermanText)
		})

		t.Run("proposals", func(t *testing.T) {
			_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set review_status='proposed' where glossary_id=$1 and locale<>'en-US'`, seeded.id)
			require.NoError(t, err)
			rec := get(t, base+"/proposals")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), `"total":1`)
			require.NotContains(t, rec.Body.String(), hiddenGermanText)
			require.Contains(t, get(t, base).Body.String(), `"proposalCount":1`)
		})
	})
}

// Import files and their reports hold every language.
func TestLanguageLimitDoesNotOpenGlossaryImportFiles(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		api := &glossaryAPI{pool: scope.Pool, membership: scope.Membership("translator"), objects: memoryObjectRegistry(t)}
		seeded := seedGlossaryInTwoLanguages(t, scope)
		run := func(operation string) string {
			id := uuid.NewString()
			_, err := scope.Pool.Exec(t.Context(), `
            insert into glossary_import_runs (id, organization_id, glossary_id, operation, format, mode, status, preview,
              result_object_location, result_object_key, backup_object_location, backup_object_key)
            values ($1,$2,$3,$4,'tbx','merge','completed','{"changes":["Kasse"]}','r2-primary','result','r2-primary','backup')`,
				id, scope.OrganizationID, seeded.id, operation)
			require.NoError(t, err)
			return id
		}
		reports := scope.OrgPath("/glossaries/" + seeded.id + "/import-reports")
		importID, exportID := run("import"), run("export")
		_, err := scope.Pool.Exec(t.Context(), `insert into glossary_import_report_entries (run_id, severity, code, message) values ($1,'warning','duplicate','Kasse is already there')`, importID)
		require.NoError(t, err)

		failedID := run("import")
		_, err = scope.Pool.Exec(t.Context(), `update glossary_import_runs set status='failed', preview=null, error_code='glossary_import_failed', error_message='invalid character entity &Kasse;' where id=$1`, failedID)
		require.NoError(t, err)

		for _, path := range []string{reports + "/" + importID + "/backup", reports + "/" + exportID + "/download"} {
			rec := glossaryRequest(api, scope, http.MethodGet, path, "")
			require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), "glossary_language_forbidden")
		}
		for _, path := range []string{reports, reports + "/" + importID} {
			rec := glossaryRequest(api, scope, http.MethodGet, path, "")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.NotContains(t, rec.Body.String(), hiddenGermanText)
			require.Contains(t, rec.Body.String(), `"backupReady":false`)
		}
		failed := glossaryRequest(api, scope, http.MethodGet, reports+"/"+failedID, "")
		require.NotContains(t, failed.Body.String(), hiddenGermanText)
		require.Contains(t, failed.Body.String(), "glossary_import_failed")

		setLanguageLimit(t, scope)
		for _, path := range []string{reports, reports + "/" + importID, reports + "/" + failedID} {
			require.Contains(t, glossaryRequest(api, scope, http.MethodGet, path, "").Body.String(), hiddenGermanText)
		}
	})
}

func TestLanguageLimitFindsOnlyItsLanguagesInIris(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		api := &irisGenerationAPI{pool: scope.Pool}
		irisScope := irisOrgScope{OrganizationID: scope.OrganizationID, UserID: scope.UserID, Role: "translator"}
		seedMemoryInTwoLanguages(t, scope)
		seeded := seedGlossaryInTwoLanguages(t, scope)
		mustSetPronunciation(t, scope, seeded.germanTermID, "KAH-suh")

		for _, test := range []struct {
			target, text string
			share        []string
			found        bool
		}{
			{"fr-FR", sharedFrenchText, []string{"fr-FR"}, true},
			{"de-DE", hiddenGermanText, []string{"fr-FR"}, false},
			{"de-DE", hiddenGermanText, nil, true},
		} {
			setLanguageLimit(t, scope, test.share...)
			matches, err := api.memoryMatches(t.Context(), irisScope, "en-US", test.target, []string{"Checkout"})
			require.NoError(t, err)
			hits, err := api.glossaryHits(t.Context(), irisScope, "en-US", test.target, []string{"Checkout"})
			require.NoError(t, err)
			require.Len(t, hits, 1)
			reverse, err := api.glossaryHits(t.Context(), irisScope, test.target, "en-US", []string{test.text})
			require.NoError(t, err)
			keyterms, err := api.glossaryKeyterms(t.Context(), irisScope, test.target)
			require.NoError(t, err)
			if !test.found {
				require.Empty(t, matches)
				require.Nil(t, hits[0].Translation)
				require.Empty(t, reverse)
				require.Empty(t, keyterms)
				continue
			}
			require.Len(t, matches, 1)
			require.Equal(t, test.text, matches[0].Target)
			require.Equal(t, &test.text, hits[0].Translation)
			require.Len(t, reverse, 1)
			require.Equal(t, []string{test.text}, keyterms)
		}

		spoken, err := api.glossaryPronunciations(t.Context(), irisScope, "de-DE", hiddenGermanText)
		require.NoError(t, err)
		require.Len(t, spoken, 1)
		setLanguageLimit(t, scope, "fr-FR")
		spoken, err = api.glossaryPronunciations(t.Context(), irisScope, "de-DE", hiddenGermanText)
		require.NoError(t, err)
		require.Empty(t, spoken)
	})
}

func TestLanguageLimitReadsOnlyItsLanguagesInTheEditorPanels(t *testing.T) {
	forEachLanguageLimit(t, "translator", "translator", func(t *testing.T, scope *testenv.Scope) {
		api := &editorCatAPI{editorCatCore: editorCatCore{Pool: scope.Pool}, membership: scope.Membership("translator")}
		_, frenchID, germanID := seedMemoryInTwoLanguages(t, scope)
		seedGlossaryInTwoLanguages(t, scope)
		segment := func(id string) *httptest.ResponseRecorder {
			return editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/tm-segments/"+id), "")
		}
		search := func(path, source, query string) *httptest.ResponseRecorder {
			body, err := json.Marshal(map[string]string{"sourceLocale": source, "targetLocale": "fr-FR", "query": query})
			if path == "concordance" {
				body, err = json.Marshal(map[string]string{"sourceLocale": source, "targetLocale": "fr-FR", "sourceText": query})
			}
			require.NoError(t, err)
			return editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/"+path), string(body))
		}

		rec := segment(frenchID)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), sharedFrenchText)
		require.NotContains(t, rec.Body.String(), hiddenGermanText)
		require.Equal(t, http.StatusNotFound, segment(germanID).Code)

		for path, query := range map[string]string{"concordance-search": "Kass", "concordance": "Zur Kasse"} {
			rec = search(path, "en-US", "Checkout")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), sharedFrenchText)
			// Naming German as the source language does not open it.
			rec = search(path, "de-DE", query)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.NotContains(t, rec.Body.String(), sharedFrenchText)
			require.NotContains(t, rec.Body.String(), `"`+hiddenGermanText+`"`)
		}

		setLanguageLimit(t, scope)
		require.Contains(t, segment(frenchID).Body.String(), hiddenGermanText)
	})
}

// The editor opens what the memory and glossary pages open: shares on two projects add up there too.
func TestEditorPanelsFollowOtherWaysIntoALibrary(t *testing.T) {
	forEachLanguageLimit(t, "translator", "translator", func(t *testing.T, scope *testenv.Scope) {
		api := &editorCatAPI{editorCatCore: editorCatCore{Pool: scope.Pool}, membership: scope.Membership("translator")}
		memoryID, frenchID, _ := seedMemoryInTwoLanguages(t, scope)
		glossary := seedGlossaryInTwoLanguages(t, scope)
		path := func(suffix string) string { return editorCatPathFor(scope, "/files/detail/cat/"+suffix) }
		segmentPath, searchPath, concordancePath := path("tm-segments/"+frenchID), path("concordance-search"), path("concordance")
		requireGerman := func(want bool) {
			t.Helper()
			for _, call := range []struct{ method, path, body, found string }{
				{http.MethodGet, segmentPath, "", hiddenGermanText},
				{http.MethodPost, searchPath, `{"sourceLocale":"de-DE","targetLocale":"fr-FR","query":"Kass"}`, sharedFrenchText},
				{http.MethodPost, concordancePath, `{"sourceLocale":"de-DE","targetLocale":"fr-FR","sourceText":"Zur Kasse"}`, sharedFrenchText},
			} {
				rec := editorCatRequestScope(api, scope, call.method, call.path, call.body)
				require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
				require.Equal(t, want, strings.Contains(rec.Body.String(), call.found), rec.Body.String())
			}
		}
		requireGerman(false)

		first := scope.ProjectID
		second := scope.MustProject(t, "project_"+uuid.NewString(), "Second")
		scope.ProjectID = first
		mustSetProjectTeam(t, scope, second, scope.MustTeam(t, "others", "Others", ""))
		for _, statement := range []string{
			`insert into project_memories (organization_id, project_id, memory_id) values ($1,$2,$3)`,
			`insert into project_glossaries (organization_id, project_id, glossary_id) values ($1,$2,$3)`,
			`insert into project_access_grants (organization_id, project_id, user_id, role, locales) values ($1,$2,$3,'viewer','{de-DE}')`,
		} {
			id := map[bool]string{true: memoryID, false: glossary.id}[strings.Contains(statement, "project_memories")]
			if strings.Contains(statement, "project_access_grants") {
				id = scope.UserID
			}
			_, err := scope.Pool.Exec(t.Context(), statement, scope.OrganizationID, second, id)
			require.NoError(t, err)
		}
		requireGerman(true)
	})
}
