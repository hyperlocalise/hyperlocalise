package main

import (
	"fmt"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// addGlossarySourceFile saves a source file with one string per text and returns its path.
func addGlossarySourceFile(t *testing.T, scope *testenv.Scope, projectID, path string, texts ...string) {
	t.Helper()
	var fileID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `insert into repository_source_files (organization_id, project_id, source_path) values ($1,$2,$3) returning id`,
		scope.OrganizationID, projectID, path).Scan(&fileID))
	for i, text := range texts {
		_, err := scope.Pool.Exec(t.Context(), `insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, position)
			values ($1,$2,$3,$4,$5,$5,$6)`, scope.OrganizationID, projectID, fileID, fmt.Sprintf("key.%d", i), text, i+1)
		require.NoError(t, err)
	}
}

func candidateTerms(body map[string]any) []string {
	terms := []string{}
	for _, row := range glossaryRows(body["candidates"]) {
		terms = append(terms, row["term"].(string))
	}
	return terms
}

func TestGlossaryTermCandidates(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shipping", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	find := base + "/term-candidates"

	empty := glossaryCall(t, api, scope, "GET", find, "", 200)
	require.Empty(t, empty["candidates"])
	require.EqualValues(t, 0, empty["scannedStrings"])

	shop := setGlossaryProjectLocale(t, scope, "Shop", "en-US")
	other := setGlossaryProjectLocale(t, scope, "Not linked", "en-US")
	mustAttachGlossary(t, scope, shop, glossaryID)
	addGlossarySourceFile(t, scope, shop, "app.json", "Open the parcel locker", "Your <b>parcel locker</b> is full", "Parcel lockers near you", "Pay the customs fee")
	addGlossarySourceFile(t, scope, shop, "mail.json", "Customs fee due", "A customs fee applies", "Pickup code", "Your pickup code", "New pickup code")
	addGlossarySourceFile(t, scope, other, "secret.json", "Hidden project", "Hidden project", "Hidden project")
	// Another branch, a hidden string and a hidden file are not read.
	_, err := scope.Pool.Exec(t.Context(), `insert into project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text, branch_name, is_hidden)
		select $1, $2, 'extra.' || n, 'Ghost entry', 'Ghost entry', case when n < 4 then 'feature' else 'main' end, n >= 4 from generate_series(1, 6) as n`, scope.OrganizationID, shop)
	require.NoError(t, err)
	addGlossarySourceFile(t, scope, shop, "hidden.json", "Ghost entry", "Ghost entry", "Ghost entry")
	_, err = scope.Pool.Exec(t.Context(), `update repository_source_files set is_hidden=true where project_id=$1 and source_path='hidden.json'`, shop)
	require.NoError(t, err)

	found := glossaryCall(t, api, scope, "GET", find, "", 200)
	require.ElementsMatch(t, []string{"parcel locker", "customs fee", "pickup code"}, candidateTerms(found))
	require.EqualValues(t, 3, found["total"])
	require.EqualValues(t, 9, found["scannedStrings"])
	require.Equal(t, false, found["truncated"])
	for _, row := range glossaryRows(found["candidates"]) {
		if row["term"] != "parcel locker" {
			continue
		}
		require.EqualValues(t, 3, row["occurrences"])
		require.EqualValues(t, 3, row["strings"])
		require.Equal(t, map[string]any{
			"before": "Your ", "match": "parcel locker", "after": " is full", "projectName": "Shop", "sourcePath": "app.json", "key": "key.1",
		}, glossaryRows(row["examples"])[1])
	}

	// One file, other limits, and what is refused.
	oneFile := glossaryCall(t, api, scope, "GET", find+"?projectId="+shop+"&sourcePath=mail.json&minOccurrences=2", "", 200)
	require.ElementsMatch(t, []string{"customs fee", "pickup code"}, candidateTerms(oneFile))
	require.NotContains(t, candidateTerms(glossaryCall(t, api, scope, "GET", find+"?maxWords=1", "", 200)), "customs fee")
	glossaryCall(t, api, scope, "GET", find+"?projectId="+other, "", 404)
	for _, query := range []string{"?minOccurrences=1", "?minOccurrences=x", "?maxWords=0", "?maxWords=7", "?sourcePath=app.json"} {
		glossaryCall(t, api, scope, "GET", find+query, "", 400)
	}

	// Accept one twice in different case, ignore another, and both stay out of the next search.
	accepted := glossaryCall(t, api, scope, "POST", find+"/accept", `{"terms":["parcel locker"," Parcel Locker ","customs fee"]}`, 200)
	require.Equal(t, map[string]any{"added": 2.0, "skipped": 0.0, "proposed": false}, accepted)
	require.Equal(t, map[string]any{"added": 0.0, "skipped": 1.0, "proposed": false}, glossaryCall(t, api, scope, "POST", find+"/accept", `{"terms":["Customs fee"]}`, 200))
	glossaryCall(t, api, scope, "POST", find+"/ignore", `{"terms":["pickup code"]}`, 200)
	require.EqualValues(t, 0, glossaryCall(t, api, scope, "POST", find+"/ignore", `{"terms":["Pickup Code"]}`, 200)["ignored"])
	after := glossaryCall(t, api, scope, "GET", find, "", 200)
	require.Empty(t, after["candidates"])
	require.EqualValues(t, 1, after["ignoredCount"])
	ignored := glossaryRows(glossaryCall(t, api, scope, "GET", find+"/ignored", "", 200)["terms"])
	require.Len(t, ignored, 1)
	require.Equal(t, "pickup code", ignored[0]["term"])
	glossaryCall(t, api, scope, "POST", find+"/restore", `{"terms":["PICKUP code"]}`, 200)
	require.Equal(t, []string{"pickup code"}, candidateTerms(glossaryCall(t, api, scope, "GET", find, "", 200)))

	for _, body := range []string{`{}`, `{"terms":[]}`, `{"terms":[" "]}`, `{"terms":["` + strings.Repeat("a", 1001) + `"]}`} {
		for _, action := range []string{"/accept", "/ignore", "/restore"} {
			glossaryCall(t, api, scope, "POST", find+action, body, 400)
		}
	}

	page := glossaryCall(t, api, scope, "GET", base+"/concepts/page", "", 200)
	require.EqualValues(t, 2, page["total"])
	var concepts, terms int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) filter (where term_id is null and event_type='created' and attributes->>'primaryTerm' in ('parcel locker','customs fee')),
		count(*) filter (where term_id is not null and event_type='created' and attributes->>'term'=attributes->>'primaryTerm' and attributes->>'cascade'='true')
		from glossary_history_events where glossary_id=$1 and actor_user_id=$2`, glossaryID, scope.UserID).Scan(&concepts, &terms))
	require.Equal(t, []int{2, 2}, []int{concepts, terms})
	var status, review string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status, review_status from glossary_terms where glossary_id=$1 and locale='en-US' and term='customs fee'`, glossaryID).Scan(&status, &review))
	require.Equal(t, []string{"preferred", "approved"}, []string{status, review})
}

func TestGlossaryTermCandidatesByRole(t *testing.T) {
	api, scope := glossaryTestAPI(t, "translator")
	teamID := scope.MustTeam(t, "linguists", "Linguists", "member")
	glossaryID := scope.MustTeamGlossary(t, "", "Team terms", "en-US", teamID)
	orgGlossaryID := scope.MustGlossary(t, "", "Company terms", "en-US")
	find := scope.OrgPath("/glossaries/" + glossaryID + "/term-candidates")
	project := setGlossaryProjectLocale(t, scope, "Shop", "en-US")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`, project, teamID)
	require.NoError(t, err)
	mustAttachGlossary(t, scope, project, glossaryID)
	addGlossarySourceFile(t, scope, project, "app.json", "Pickup code", "Your pickup code", "A pickup code")

	// A translator's terms wait for review, and are not offered again meanwhile or once rejected.
	require.Equal(t, []string{"pickup code"}, candidateTerms(glossaryCall(t, api, scope, "GET", find, "", 200)))
	require.Equal(t, map[string]any{"added": 1.0, "skipped": 0.0, "proposed": true}, glossaryCall(t, api, scope, "POST", find+"/accept", `{"terms":["pickup code"]}`, 200))
	require.Empty(t, candidateTerms(glossaryCall(t, api, scope, "GET", find, "", 200)))
	proposals := glossaryRows(glossaryCall(t, api, scope, "GET", scope.OrgPath("/glossaries/"+glossaryID+"/proposals"), "", 200)["proposals"])
	require.Len(t, proposals, 1)
	require.Equal(t, "pickup code", proposals[0]["term"])
	setGlossaryRole(t, api, scope, "admin")
	glossaryCall(t, api, scope, "POST", scope.OrgPath("/glossaries/"+glossaryID+"/proposals/review"), `{"termIds":["`+proposals[0]["termId"].(string)+`"],"decision":"reject"}`, 200)
	require.Empty(t, candidateTerms(glossaryCall(t, api, scope, "GET", find, "", 200)))
	glossaryCall(t, api, scope, "PATCH", scope.OrgPath("/glossaries/"+glossaryID), `{"allowProposals":false}`, 200)

	setGlossaryRole(t, api, scope, "translator")
	require.Contains(t, jsonText(t, glossaryCall(t, api, scope, "POST", find+"/accept", `{"terms":["parcel"]}`, 403)), "glossary_proposals_disabled")
	companyFind := scope.OrgPath("/glossaries/" + orgGlossaryID + "/term-candidates")
	for _, request := range [][2]string{{"GET", ""}, {"POST", "/accept"}, {"POST", "/ignore"}, {"POST", "/restore"}, {"GET", "/ignored"}} {
		glossaryCall(t, api, scope, request[0], companyFind+request[1], `{"terms":["parcel"]}`, 403)
	}
}
