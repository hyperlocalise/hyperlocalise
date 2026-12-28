package main

import (
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func languageScope(scope *testenv.Scope, projectID, locale string) *pb.Scope {
	return &pb.Scope{
		OrganizationId: scope.OrganizationID, ProjectId: projectID, Locale: locale,
		Kind: pb.ScopeKind_SCOPE_KIND_LANGUAGE_RESOURCES,
	}
}

// languageLogAfter lists what was logged after a change, as "kind topic-or-project entity".
func languageLogAfter(t *testing.T, scope *testenv.Scope, after int64) []string {
	t.Helper()
	rows, err := scope.Pool.Query(t.Context(), `select entity_kind || ' ' || coalesce(topic, project_id) || ' ' || coalesce(entity_id::text, reset_family)
        from sync_changes where organization_id = $1 and seq > $2 and (entity_kind in ('glossary_concept', 'dictionary') or reset_family = 'language') order by seq`,
		scope.OrganizationID, after)
	require.NoError(t, err)
	defer rows.Close()
	var out []string
	for rows.Next() {
		var line string
		require.NoError(t, rows.Scan(&line))
		out = append(out, line)
	}
	require.NoError(t, rows.Err())
	return out
}

func languageSnapshot(t *testing.T, store harmoniaservice.LanguageStore, scope *pb.Scope) (*pb.LanguageResources, map[string]*pb.GlossaryConcept) {
	t.Helper()
	var resources *pb.LanguageResources
	concepts := map[string]*pb.GlossaryConcept{}
	_, err := store.Snapshot(t.Context(), scope, 1, func(page []*pb.Record) error {
		for _, record := range page {
			if row := record.GetLanguageResources(); row != nil {
				resources = row
			} else {
				concepts[record.GetGlossaryConcept().GetId()] = record.GetGlossaryConcept()
			}
		}
		return nil
	})
	require.NoError(t, err)
	require.NotNil(t, resources)
	return resources, concepts
}

func TestHarmoniaLanguageResourcesAuthorization(t *testing.T) {
	authorize := func(f taskFixture, role, projectID, locale string) error {
		seeded := role
		if role == vendorRole {
			seeded = "reviewer"
		}
		files := harmoniaservice.Authorizer{Pool: f.scope.Pool, Membership: f.scope.Membership(seeded)}
		return harmoniaservice.LanguageAuthorizer{Files: files}.Authorize(t.Context(), f.identity(), languageScope(f.scope, projectID, locale))
	}
	admin := newTaskFixture(t, "admin")
	require.NoError(t, authorize(admin, "admin", admin.scope.ProjectID, "fr"))

	translator := newTaskFixture(t, "translator")
	require.Error(t, authorize(translator, "translator", translator.scope.ProjectID, "fr"))
	translator.mustGrant(t, "translator", []string{"fr"})
	require.NoError(t, authorize(translator, "translator", translator.scope.ProjectID, "fr"))
	require.ErrorIs(t, authorize(translator, "translator", translator.scope.ProjectID, "de"), harmoniagateway.ErrPermissionDenied)
	require.ErrorIs(t, authorize(admin, "admin", translator.scope.ProjectID, "fr"), harmoniagateway.ErrNotFound)

	vendor := newTaskFixture(t, vendorRole)
	vendor.mustTask(t, taskSeed{step: "edit"})
	require.ErrorIs(t, authorize(vendor, vendorRole, vendor.scope.ProjectID, "fr"), harmoniagateway.ErrPermissionDenied)
}

func TestHarmoniaGlossaryEditsSync(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shop", "en-US")
	projectID := setGlossaryProjectLocale(t, scope, "Shop", "en-US")
	store := harmoniaservice.LanguageStore{Pool: scope.Pool}
	french := languageScope(scope, projectID, "fr-FR")
	base, topic := scope.OrgPath("/glossaries/"+glossaryID), "glossary:"+glossaryID

	mark := lastSyncSeq(t, scope.Pool)
	glossaryCall(t, api, scope, "POST", base+"/projects", `{"projectId":"`+projectID+`"}`, 200)
	require.Equal(t, []string{"reset " + projectID + " language"}, languageLogAfter(t, scope, mark))
	topics, err := store.Topics(t.Context(), french)
	require.NoError(t, err)
	require.Equal(t, []string{topic}, topics)

	mark = lastSyncSeq(t, scope.Pool)
	conceptID := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"cart"}`, 201)["concept"].(map[string]any)["id"].(string)
	changed := "glossary_concept " + topic + " " + conceptID
	require.Contains(t, languageLogAfter(t, scope, mark), changed)

	mark = lastSyncSeq(t, scope.Pool)
	term := glossaryCall(t, api, scope, "POST", base+"/concepts/"+conceptID+"/terms", `{"locale":"fr-FR","term":"panier"}`, 201)["term"].(map[string]any)
	require.Equal(t, []string{changed}, languageLogAfter(t, scope, mark))
	resources, concepts := languageSnapshot(t, store, french)
	require.Equal(t, "en-US", resources.GetSourceLocale())
	require.False(t, resources.GetGlossaryTooLarge())
	require.Equal(t, "cart", concepts[conceptID].GetSources()[0].GetTerm())
	require.Equal(t, "panier", concepts[conceptID].GetTargets()[0].GetTerm())
	_, german := languageSnapshot(t, store, languageScope(scope, projectID, "de-DE"))
	require.Empty(t, german[conceptID].GetTargets(), "another language's terms are not sent")

	mark = lastSyncSeq(t, scope.Pool)
	termPath := base + "/concepts/" + conceptID + "/terms/" + term["id"].(string)
	require.Less(t, glossaryRequest(api, scope, "DELETE", termPath, "").Code, 300)
	require.Equal(t, []string{changed}, languageLogAfter(t, scope, mark))
	edit := []harmoniafeed.Change{{Kind: harmoniafeed.KindGlossaryConcept, EntityID: conceptID}}
	changes, err := store.Changes(t.Context(), french, append(edit, edit...))
	require.NoError(t, err)
	require.Len(t, changes, 1, "each concept is sent once")
	require.Empty(t, changes[0].GetUpsert().GetGlossaryConcept().GetTargets())

	mark = lastSyncSeq(t, scope.Pool)
	require.Less(t, glossaryRequest(api, scope, "DELETE", base+"/concepts/"+conceptID, "").Code, 300)
	require.Contains(t, languageLogAfter(t, scope, mark), changed)
	changes, err = store.Changes(t.Context(), french, edit)
	require.NoError(t, err)
	require.Equal(t, conceptID, changes[0].GetTombstone().GetId())

	mark = lastSyncSeq(t, scope.Pool)
	require.Less(t, glossaryRequest(api, scope, "DELETE", base, "").Code, 300)
	require.Equal(t, []string{"reset " + topic + " language"}, languageLogAfter(t, scope, mark))
}

func TestHarmoniaAcceptedTermCandidatesSync(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shop", "en-US")
	accept := func(terms string) {
		glossaryCall(t, api, scope, "POST", scope.OrgPath("/glossaries/"+glossaryID+"/term-candidates/accept"), `{"terms":[`+terms+`]}`, 200)
	}

	mark := lastSyncSeq(t, scope.Pool)
	accept(`"parcel locker","customs fee"`)
	rows, err := scope.Pool.Query(t.Context(), `select 'glossary_concept glossary:' || glossary_id || ' ' || id from glossary_concepts where glossary_id = $1`, glossaryID)
	require.NoError(t, err)
	want, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Len(t, want, 2)
	require.ElementsMatch(t, want, languageLogAfter(t, scope, mark))

	mark = lastSyncSeq(t, scope.Pool)
	accept(`"customs fee"`)
	require.Empty(t, languageLogAfter(t, scope, mark), "a skipped term changes nothing")
}

func TestHarmoniaGlossaryTooLargeToSync(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	glossaryID := scope.MustGlossary(t, "", "Everything", "en-US")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en-US' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	scope.MustAttachGlossaryToProject(t, scope.ProjectID, glossaryID, 0)
	_, err = scope.Pool.Exec(t.Context(), `with concepts as (
            insert into glossary_concepts (glossary_id, primary_term) select $1, 'term ' || n from generate_series(1, 5001) n returning id, primary_term
        ) insert into glossary_terms (glossary_id, concept_id, locale, term, source_term, target_term)
        select $1, id, 'en-US', primary_term, primary_term, primary_term from concepts`, glossaryID)
	require.NoError(t, err)
	store := harmoniaservice.LanguageStore{Pool: scope.Pool}
	french := languageScope(scope, scope.ProjectID, "fr-FR")
	resources, concepts := languageSnapshot(t, store, french)
	require.True(t, resources.GetGlossaryTooLarge())
	require.Empty(t, concepts)
	changes, err := store.Changes(t.Context(), french, []harmoniafeed.Change{{Kind: harmoniafeed.KindGlossaryConcept, EntityID: uuid.NewString()}})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.True(t, changes[0].GetUpsert().GetLanguageResources().GetGlossaryTooLarge())

	// Without one concept they fit again, which clients have to hear about.
	var gone string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `with gone as (
            delete from glossary_terms where id = (select id from glossary_terms where glossary_id=$1 limit 1) returning concept_id
        ) select concept_id::text from gone`, glossaryID).Scan(&gone))
	changes, err = store.Changes(t.Context(), french, []harmoniafeed.Change{{Kind: harmoniafeed.KindGlossaryConcept, EntityID: gone}})
	require.NoError(t, err)
	require.Len(t, changes, 2)
	require.Equal(t, gone, changes[0].GetTombstone().GetId())
	require.NotNil(t, changes[1].GetUpsert().GetLanguageResources())
	require.False(t, changes[1].GetUpsert().GetLanguageResources().GetGlossaryTooLarge())
}

func TestHarmoniaDictionaryEditsSync(t *testing.T) {
	api, scope := dictionaryTestAPI(t, "admin")
	projectID := scope.MustProject(t, "project_"+uuid.NewString()[:8], "Shop")
	dictionaryID := scope.MustDictionary(t, "", "Brands")
	store := harmoniaservice.LanguageStore{Pool: scope.Pool}
	english := languageScope(scope, projectID, "en")
	call := func(method, path, body string) {
		t.Helper()
		rec := dictionaryRequest(api, scope, method, scope.OrgPath(path), body)
		require.Less(t, rec.Code, http.StatusMultipleChoices, rec.Body.String())
	}
	changed := []string{"dictionary dictionary:" + dictionaryID + " " + dictionaryID}

	mark := lastSyncSeq(t, scope.Pool)
	call("POST", "/dictionaries/"+dictionaryID+"/projects", `{"projectId":"`+projectID+`"}`)
	require.Equal(t, []string{"reset " + projectID + " language"}, languageLogAfter(t, scope, mark))

	mark = lastSyncSeq(t, scope.Pool)
	call("POST", "/dictionaries/"+dictionaryID+"/words", `{"locale":"en","word":"Acme"}`)
	require.Equal(t, changed, languageLogAfter(t, scope, mark))
	changes, err := store.Changes(t.Context(), english, []harmoniafeed.Change{{Kind: harmoniafeed.KindDictionary, EntityID: dictionaryID}})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Contains(t, changes[0].GetUpsert().GetLanguageResources().GetAcceptedWords(), "Acme")

	mark = lastSyncSeq(t, scope.Pool)
	call("DELETE", "/dictionaries/"+dictionaryID, "")
	require.Equal(t, changed, languageLogAfter(t, scope, mark))
	resources, _ := languageSnapshot(t, store, english)
	require.Empty(t, resources.GetAcceptedWords())
}
