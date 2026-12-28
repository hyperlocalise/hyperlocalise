package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// glossaryCall sends a request, checks its status and decodes a JSON object response.
func glossaryCall(t *testing.T, api *glossaryAPI, scope *testenv.Scope, method, path, body string, status int) map[string]any {
	t.Helper()
	rec := glossaryRequest(api, scope, method, path, body)
	require.Equal(t, status, rec.Code, rec.Body.String())
	var out map[string]any
	if rec.Body.Len() > 0 {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	}
	return out
}

func glossaryRows(value any) []map[string]any {
	out := []map[string]any{}
	for _, row := range value.([]any) {
		out = append(out, row.(map[string]any))
	}
	return out
}

func jsonText(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	return string(raw)
}

func setGlossaryRole(t *testing.T, api *glossaryAPI, scope *testenv.Scope, role string) {
	t.Helper()
	scope.SetRole(t, role)
	api.membership = scope.Membership(role)
}

// addGlossaryTestMember inserts another person in the organization.
func addGlossaryTestMember(t *testing.T, scope *testenv.Scope, role string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `insert into users (id, workos_user_id, email) values ($1, $2, $2 || '@example.com')`, id, "user_"+id)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `insert into organization_memberships (organization_id, user_id, workos_membership_id, role) values ($1, $2, $4, $3)`, scope.OrganizationID, id, role, "om_"+id)
	require.NoError(t, err)
	return id
}

func setGlossaryProjectLocale(t *testing.T, scope *testenv.Scope, name, locale string) string {
	t.Helper()
	id := scope.MustProject(t, "project_"+uuid.NewString()[:8], name)
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale=$2, name=$3 where id=$1`, id, locale, name)
	require.NoError(t, err)
	return id
}

func TestGlossaryProposalApproveAndReject(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shipping", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Shipping label"}`, 201)["concept"].(map[string]any)

	// A member who cannot edit the glossary proposes: one more language for a concept, and a new concept.
	setGlossaryRole(t, api, scope, "member")
	require.Equal(t, http.StatusForbidden, glossaryRequest(api, scope, "POST", base+"/concepts", `{"primaryTerm":"Nope"}`).Code)
	added := glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"shipping label","locale":"fr_FR","translation":"Étiquette","reason":"Used on every parcel"}`, 201)["proposal"].(map[string]any)
	require.Equal(t, concept["id"], added["conceptId"])
	require.Equal(t, "fr-FR", added["locale"])
	fresh := glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"Parcel","locale":"fr-FR","translation":"Colis","source":"content_editor"}`, 201)["proposal"].(map[string]any)
	glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"Parcel","locale":"fr-FR","translation":"colis"}`, 409)
	glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"Parcel","locale":"en-US","translation":"Box"}`, 400)

	queue := glossaryCall(t, api, scope, "GET", base+"/proposals", "", 200)
	require.EqualValues(t, 2, queue["total"], "a new concept is one row")
	rows := glossaryRows(queue["proposals"])
	require.Equal(t, "new_concept", rows[0]["kind"])
	require.Equal(t, "content_editor", rows[0]["source"])
	require.Equal(t, "add_term", rows[1]["kind"])
	require.Equal(t, "Used on every parcel", rows[1]["reason"])
	require.Equal(t, scope.UserID, rows[1]["proposedBy"].(map[string]any)["userId"])
	require.EqualValues(t, 1, glossaryCall(t, api, scope, "GET", base+"/proposals?source=contributor", "", 200)["total"])

	reviewBody := `{"termIds":["` + added["termId"].(string) + `","` + fresh["termId"].(string) + `"],"decision":"approve"}`
	glossaryCall(t, api, scope, "POST", base+"/proposals/review", reviewBody, 403)

	setGlossaryRole(t, api, scope, "admin")
	reviewed := glossaryCall(t, api, scope, "POST", base+"/proposals/review", reviewBody, 200)
	require.Len(t, reviewed["reviewedTermIds"], 2)
	require.EqualValues(t, 0, reviewed["proposalCount"])
	glossaryCall(t, api, scope, "POST", base+"/proposals/review", reviewBody, 409)
	page := glossaryCall(t, api, scope, "GET", base+"/concepts/page?reviewStatus=approved", "", 200)
	require.EqualValues(t, 2, page["total"], "the new concept is approved with its term")
	parcel := glossaryCall(t, api, scope, "GET", base+"/concepts/"+fresh["conceptId"].(string), "", 200)["concept"].(map[string]any)
	for _, term := range glossaryRows(parcel["terms"]) {
		require.Equal(t, "approved", term["reviewStatus"], term["term"])
	}

	// Rejecting a new concept's only translation rejects the concept, and it can be proposed again.
	again := `{"sourceTerm":"Crate","locale":"de-DE","translation":"Kiste"}`
	crate := glossaryCall(t, api, scope, "POST", base+"/proposals", again, 201)["proposal"].(map[string]any)
	glossaryCall(t, api, scope, "POST", base+"/proposals/review", `{"termIds":["`+crate["termId"].(string)+`"],"decision":"reject","reasonCode":"wrong_meaning","note":"A crate is open"}`, 200)
	glossaryCall(t, api, scope, "GET", base+"/concepts/"+crate["conceptId"].(string), "", 404)
	var status, reason string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status, review_reason from glossary_terms where id=$1 and archived_at is not null and reviewed_by_user_id=$2`, crate["termId"], scope.UserID).Scan(&status, &reason))
	require.Equal(t, "rejected", status)
	require.Equal(t, "Wrong meaning: A crate is open", reason)
	require.EqualValues(t, 0, glossaryCall(t, api, scope, "GET", base+"/proposals", "", 200)["total"])
	glossaryCall(t, api, scope, "POST", base+"/proposals", again, 201)

	// A rejected language of a live concept can be added again.
	spanish := glossaryCall(t, api, scope, "POST", base+"/proposals", `{"conceptId":"`+concept["id"].(string)+`","locale":"es-ES","translation":"Etiqueta"}`, 201)["proposal"].(map[string]any)
	glossaryCall(t, api, scope, "POST", base+"/proposals/review", `{"termIds":["`+spanish["termId"].(string)+`"],"decision":"reject"}`, 200)
	glossaryCall(t, api, scope, "GET", base+"/concepts/"+concept["id"].(string), "", 200)
	glossaryCall(t, api, scope, "POST", base+"/concepts/"+concept["id"].(string)+"/terms", `{"locale":"es-ES","term":"Etiqueta"}`, 201)

	glossaryCall(t, api, scope, "PATCH", base, `{"allowProposals":false}`, 200)
	setGlossaryRole(t, api, scope, "member")
	require.Contains(t, jsonText(t, glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"Box","locale":"fr-FR","translation":"Boîte"}`, 403)), "glossary_proposals_disabled")
}

func TestGlossaryProposalNotifiesProposer(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shipping", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	proposer := addGlossaryTestMember(t, scope, "member")
	proposal := glossaryCall(t, api, scope, "POST", base+"/proposals", `{"sourceTerm":"Parcel","locale":"fr-FR","translation":"Colis"}`, 201)["proposal"].(map[string]any)
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set created_by_user_id=$2 where id=$1`, proposal["termId"], proposer)
	require.NoError(t, err)
	glossaryCall(t, api, scope, "POST", base+"/proposals/review", `{"termIds":["`+proposal["termId"].(string)+`"],"decision":"reject","reasonCode":"already_in_glossary","note":"See Shipment"}`, 200)

	notifications := &notificationsAPI{pool: scope.Pool}
	rows, err := scope.Pool.Query(t.Context(), `select id::text from issue_notifications where recipient_user_id=$1`, proposer)
	require.NoError(t, err)
	var ids []string
	for rows.Next() {
		var id string
		require.NoError(t, rows.Scan(&id))
		ids = append(ids, id)
	}
	rows.Close()
	require.Len(t, ids, 1)
	loaded, err := notifications.loadOwnedNotification(t.Context(), notificationsActor{userID: proposer, organizationID: scope.OrganizationID, role: "member"}, ids[0])
	require.NoError(t, err)
	require.Equal(t, "glossary_proposal_rejected", loaded["type"])
	require.Equal(t, "", loaded["projectId"], "clients read projectId as text")
	payload := jsonText(t, loaded["payload"])
	require.Contains(t, payload, "already_in_glossary")
	require.Contains(t, payload, "See Shipment")
	require.Contains(t, payload, `"issueTitle":"Colis"`)
}

func TestGlossaryContributorTermsAreProposed(t *testing.T) {
	api, scope := glossaryTestAPI(t, "translator")
	glossaryID := scope.MustGlossary(t, "", "Team terms", "en-US")
	teamID := scope.MustTeam(t, "team-"+uuid.NewString()[:8], "Team", "member")
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set control_level='team', team_id=$2 where id=$1`, glossaryID, teamID)
	require.NoError(t, err)
	base := scope.OrgPath("/glossaries/" + glossaryID)
	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Parcel","terms":[{"locale":"fr-FR","term":"Colis"}]}`, 201)["concept"].(map[string]any)
	require.Equal(t, "proposed", concept["reviewStatus"])
	for _, term := range glossaryRows(concept["terms"]) {
		require.Equal(t, "proposed", term["reviewStatus"])
	}
	glossaryCall(t, api, scope, "PATCH", base+"/concepts/"+concept["id"].(string), `{"preserveOmittedTerms":true,"terms":[{"locale":"de-DE","term":"Paket"}]}`, 200)
	require.EqualValues(t, 2, glossaryCall(t, api, scope, "GET", base+"/proposals", "", 200)["total"])

	// A file cannot approve its own terms, and a concept can say it came from the Content Editor.
	csv := "conceptId,primaryTerm,locale,term,reviewStatus\nc1,Invoice,en-US,Invoice,approved\nc1,Invoice,fr-FR,Facture,approved\n"
	body := jsonText(t, map[string]any{"format": "csv", "content": csv, "sourceFilename": "terms.csv"})
	glossaryCall(t, api, scope, "POST", base+"/concepts/import", body, 201)
	glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Refund","proposalSource":"content_editor","terms":[{"locale":"fr-FR","term":"Remboursement"}]}`, 201)
	glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Refund 2","proposalSource":"nowhere"}`, 400)
	sources := map[any]any{}
	for _, proposal := range glossaryRows(glossaryCall(t, api, scope, "GET", base+"/proposals", "", 200)["proposals"]) {
		sources[proposal["term"]] = proposal["source"]
	}
	require.Equal(t, "contributor", sources["Facture"])
	require.Equal(t, "content_editor", sources["Remboursement"])
	var conceptStatus string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status from glossary_concepts where glossary_id=$1 and primary_term='Invoice'`, glossaryID).Scan(&conceptStatus))
	require.Equal(t, "proposed", conceptStatus)
	events := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?category=import", "", 200)["events"])
	require.Len(t, events, 1)
	require.Equal(t, "terms.csv", events[0]["attributes"].(map[string]any)["filename"])
}

func TestGlossarySettings(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Settings", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Cart","terms":[{"locale":"fr-FR","term":"Panier","status":"preferred"}]}`, 201)
	glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Tax","terms":[{"locale":"fr-FR","term":"Taxe","status":"draft"}]}`, 201)
	before := glossaryCall(t, api, scope, "GET", base, "", 200)
	require.EqualValues(t, 0, before["missingRequiredLocaleCount"])

	saved := glossaryCall(t, api, scope, "PATCH", base, `{"defaultIncludeWordForms":false,"defaultCaseSensitive":true,"requiredLocales":["fr_FR","fr-FR"]}`, 200)
	require.EqualValues(t, 1, saved["missingRequiredLocaleCount"])
	require.JSONEq(t, `["fr-FR"]`, jsonText(t, saved["glossary"].(map[string]any)["requiredLocales"]))
	require.Equal(t, scope.UserID, saved["glossary"].(map[string]any)["updatedByUserId"])

	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"iPhone","terms":[{"locale":"en-US","term":"iPhone"},{"locale":"fr-FR","term":"iPhone","caseSensitive":false,"includeWordForms":true}]}`, 201)["concept"].(map[string]any)
	for _, term := range glossaryRows(concept["terms"]) {
		own := term["locale"] == "fr-FR"
		require.Equal(t, own, term["includeWordForms"])
		require.Equal(t, !own, term["caseSensitive"])
	}
	glossaryCall(t, api, scope, "PATCH", base, `{"requiredLocales":[""]}`, 400)
	feed := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?category=settings", "", 200)["events"])
	require.Len(t, feed, 1)
	require.Equal(t, "settings_changed", feed[0]["eventType"])
}

func TestGlossaryHistoryRestoreAndSnapshot(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "History", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Cart","definition":"First","terms":[{"locale":"fr-FR","term":"Panier","status":"preferred"}]}`, 201)["concept"].(map[string]any)
	conceptPath := base + "/concepts/" + concept["id"].(string)
	var frenchID string
	for _, term := range glossaryRows(concept["terms"]) {
		if term["locale"] == "fr-FR" {
			frenchID = term["id"].(string)
		}
	}
	require.Len(t, concept["terms"], 2)
	glossaryCall(t, api, scope, "PATCH", conceptPath, `{"definition":"Second"}`, 200)
	glossaryCall(t, api, scope, "PATCH", conceptPath+"/terms/"+frenchID, `{"term":"Chariot","status":"admitted"}`, 200)
	glossaryCall(t, api, scope, "DELETE", conceptPath+"/terms/"+frenchID, "", 204)

	history := func(query string) []map[string]any {
		return glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?conceptId="+concept["id"].(string)+query, "", 200)["events"])
	}
	events := history("")
	require.Equal(t, "deleted", events[0]["eventType"])
	require.Equal(t, "Chariot", events[0]["term"])
	require.Equal(t, true, events[0]["restorable"])
	require.Equal(t, "status", events[1]["category"])
	require.Equal(t, false, events[1]["restorable"], "the term is gone")
	require.Equal(t, "concept", events[2]["category"])
	require.Len(t, history("&locale=fr-FR"), 3)
	require.Len(t, history("&category=concept,delete"), 3)
	require.Len(t, glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?topLevel=true", "", 200)["events"]), 4)

	// The concept right after it was created.
	first := events[len(events)-1]
	snapshot := glossaryCall(t, api, scope, "GET", conceptPath+"/history/"+first["id"].(string)+"/snapshot", "", 200)
	require.Equal(t, "First", snapshot["concept"].(map[string]any)["definition"])
	terms := glossaryRows(snapshot["terms"])
	require.Len(t, terms, 2)
	require.Equal(t, "Panier", terms[1]["term"])
	require.Equal(t, "preferred", terms[1]["status"])

	restore := func(id any, status int) map[string]any {
		return glossaryCall(t, api, scope, "POST", conceptPath+"/history/"+id.(string)+"/restore", "", status)
	}
	restored := glossaryRows(restore(events[0]["id"], 200)["concept"].(map[string]any)["terms"])
	require.Len(t, restored, 2)
	require.Equal(t, frenchID, restored[1]["id"])
	require.Equal(t, "Chariot", restored[1]["term"])
	restore(events[0]["id"], 409)
	restored = glossaryRows(restore(events[1]["id"], 200)["concept"].(map[string]any)["terms"])
	require.Equal(t, "Panier", restored[1]["term"])
	require.Equal(t, "preferred", restored[1]["status"])
	require.Equal(t, "First", restore(events[2]["id"], 200)["concept"].(map[string]any)["definition"])
	require.Contains(t, jsonText(t, restore(events[2]["id"], 409)), "glossary_history_nothing_to_restore")
	restore(first["id"], 409)
	latest := history("")[0]
	require.Equal(t, "updated", latest["eventType"])
	require.Equal(t, events[2]["id"], latest["attributes"].(map[string]any)["restoredFromEventId"])

	actors := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history/actors", "", 200)["actors"])
	require.Len(t, actors, 1)
	require.Empty(t, glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?to=2020-01-01T00:00:00Z", "", 200)["events"]))
	require.NotEmpty(t, glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?from=2020-01-01T00:00:00Z&actorUserId="+scope.UserID, "", 200)["events"]))
	glossaryCall(t, api, scope, "GET", base+"/concepts/history?category=nope", "", 400)

	export := glossaryRequest(api, scope, "GET", base+"/concepts/history/export?category=delete", "")
	require.Equal(t, 200, export.Code, export.Body.String())
	require.Contains(t, export.Header().Get("Content-Type"), "text/csv")
	require.Contains(t, export.Body.String(), "Chariot")
	require.NotContains(t, export.Body.String(), "Second")

	// Deleting a concept is one row in the feed.
	glossaryCall(t, api, scope, "DELETE", conceptPath, "", 204)
	feed := glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?topLevel=true&limit=1", "", 200)["events"])
	require.Equal(t, "deleted", feed[0]["eventType"])
	require.Nil(t, feed[0]["termId"])
	require.Equal(t, "Cart", feed[0]["primaryTerm"])
	require.Equal(t, false, feed[0]["restorable"])
}

func TestGlossaryRestoreVersion(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Versions", "en-US")
	base := scope.OrgPath("/glossaries/" + glossaryID)
	concept := glossaryCall(t, api, scope, "POST", base+"/concepts", `{"primaryTerm":"Cart","definition":"First","terms":[{"locale":"fr-FR","term":"Panier","status":"preferred"}]}`, 201)["concept"].(map[string]any)
	conceptPath := base + "/concepts/" + concept["id"].(string)
	var frenchID string
	for _, term := range glossaryRows(concept["terms"]) {
		if term["locale"] == "fr-FR" {
			frenchID = term["id"].(string)
		}
	}
	glossaryCall(t, api, scope, "PATCH", conceptPath, `{"definition":"Second"}`, 200)
	glossaryCall(t, api, scope, "PATCH", conceptPath, `{"definition":"Third"}`, 200)
	glossaryCall(t, api, scope, "PATCH", conceptPath+"/terms/"+frenchID, `{"term":"Chariot"}`, 200)

	history := func() []map[string]any {
		return glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history?conceptId="+concept["id"].(string), "", 200)["events"])
	}
	restore := func(event map[string]any, status int) map[string]any {
		return glossaryCall(t, api, scope, "POST", conceptPath+"/history/"+event["id"].(string)+"/restore-version", "", status)
	}
	events := history()
	renamed, third, second := events[0], events[1], events[2]
	require.Equal(t, false, renamed["versionRestorable"], "the term has this text now")
	require.Equal(t, false, third["versionRestorable"])
	require.Equal(t, true, second["versionRestorable"])
	require.Contains(t, jsonText(t, restore(third, 409)), "glossary_history_nothing_to_restore")

	// The row's own definition comes back, not the one before it, and the term is left alone.
	restored := restore(second, 200)["concept"].(map[string]any)
	require.Equal(t, "Second", restored["definition"])
	require.Contains(t, jsonText(t, restored), "Chariot")

	var added map[string]any
	for _, event := range history() {
		if event["eventType"] == "created" && event["termId"] == frenchID {
			added = event
		}
	}
	require.Equal(t, true, added["versionRestorable"])
	require.Contains(t, jsonText(t, restore(added, 200)), "Panier")

	glossaryCall(t, api, scope, "DELETE", conceptPath+"/terms/"+frenchID, "", 204)
	deleted := history()[0]
	require.Equal(t, []any{true, false}, []any{deleted["restorable"], deleted["versionRestorable"]}, "a deleted term comes back with its old values")
	restore(deleted, 409)
	restore(added, 409)
	for _, event := range history() {
		if event["termId"] == frenchID {
			require.Equal(t, false, event["versionRestorable"], "the term is gone")
		}
	}

	// The feed of a whole glossary has no way back.
	for _, event := range glossaryRows(glossaryCall(t, api, scope, "GET", base+"/concepts/history", "", 200)["events"]) {
		require.Equal(t, false, event["versionRestorable"])
	}
}

func TestGlossarySaveProjectsBatch(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	brand := scope.MustGlossary(t, "", "Brand", "en-US")
	legal := scope.MustGlossary(t, "", "Legal", "en-US")
	one, two := setGlossaryProjectLocale(t, scope, "One", "en-US"), setGlossaryProjectLocale(t, scope, "Two", "en-US")
	french := setGlossaryProjectLocale(t, scope, "French", "fr-FR")
	path := func(id string) string { return scope.OrgPath("/glossaries/" + id + "/projects") }

	glossaryCall(t, api, scope, "POST", path(brand), `{"projectId":"`+one+`"}`, 200)
	saved := glossaryRows(glossaryCall(t, api, scope, "PUT", path(legal), `{"attach":["`+one+`","`+two+`"]}`, 200)["projects"])
	require.Len(t, saved, 2)
	order := func(rows []map[string]any, projectID string) []string {
		names := []string{}
		for _, row := range rows {
			if row["projectId"] == projectID {
				for _, item := range glossaryRows(row["glossaries"]) {
					names = append(names, item["name"].(string))
				}
			}
		}
		return names
	}
	require.Equal(t, []string{"Brand", "Legal"}, order(saved, one), "a new glossary goes last")

	saved = glossaryRows(glossaryCall(t, api, scope, "PUT", path(legal), `{"detach":["`+two+`"],"orders":[{"projectId":"`+one+`","glossaryIds":["`+legal+`","`+brand+`"]}]}`, 200)["projects"])
	require.Len(t, saved, 1)
	require.Equal(t, []string{"Legal", "Brand"}, order(saved, one))

	// A stale order or one bad project saves nothing.
	require.Contains(t, jsonText(t, glossaryCall(t, api, scope, "PUT", path(legal), `{"attach":["`+two+`"],"orders":[{"projectId":"`+one+`","glossaryIds":["`+legal+`"]}]}`, 409)), "glossary_order_stale")
	glossaryCall(t, api, scope, "PUT", path(legal), `{"attach":["`+two+`","`+french+`"]}`, 400)
	glossaryCall(t, api, scope, "PUT", path(legal), `{"attach":["`+two+`"],"detach":["`+two+`"]}`, 400)
	require.Len(t, glossaryCall(t, api, scope, "GET", path(legal), "", 200)["projects"], 1)

	feed := glossaryRows(glossaryCall(t, api, scope, "GET", scope.OrgPath("/glossaries/"+legal+"/concepts/history?category=projects"), "", 200)["events"])
	require.Len(t, feed, 2)
	require.Contains(t, jsonText(t, feed[0]["attributes"]), `"reordered":[{"projectId":"`+one+`","projectName":"One"}]`)
}

func TestGlossaryListFiltersAndSort(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	alpha := scope.MustGlossary(t, "", "Alpha", "en-US")
	beta := scope.MustGlossary(t, "", "Beta", "de-DE")
	gamma := scope.MustGlossary(t, "", "Gamma", "en-US")
	project := setGlossaryProjectLocale(t, scope, "One", "en-US")
	glossaryCall(t, api, scope, "POST", scope.OrgPath("/glossaries/"+gamma+"/projects"), `{"projectId":"`+project+`"}`, 200)
	_, err := scope.Pool.Exec(t.Context(), `update glossaries set locale_coverage='["fr-FR"]' where id=$1`, beta)
	require.NoError(t, err)
	// Editing a term marks the glossary updated.
	glossaryCall(t, api, scope, "POST", scope.OrgPath("/glossaries/"+alpha+"/concepts"), `{"primaryTerm":"Cart"}`, 201)

	list := func(query string) (map[string]any, []string) {
		out := glossaryCall(t, api, scope, "GET", scope.OrgPath("/glossaries?"+query), "", 200)
		names := []string{}
		for _, row := range glossaryRows(out["glossaries"]) {
			names = append(names, row["name"].(string))
		}
		return out, names
	}
	out, names := list("sort=updated_desc")
	require.Equal(t, []string{"Alpha", "Gamma", "Beta"}, names)
	require.Equal(t, scope.UserID, glossaryRows(out["glossaries"])[0]["updatedByUserId"])
	require.NotEmpty(t, glossaryRows(out["glossaries"])[0]["updatedByName"])
	_, names = list("sort=name_desc")
	require.Equal(t, []string{"Gamma", "Beta", "Alpha"}, names)
	out, names = list("locale=fr-FR")
	require.Equal(t, []string{"Beta"}, names)
	require.EqualValues(t, 1, out["total"])
	require.EqualValues(t, 3, out["unfilteredTotal"])
	_, names = list("projectId=" + project + "&source=native")
	require.Equal(t, []string{"Gamma"}, names)
	scope.MustGlossary(t, "", "Save 50% now", "en-US")
	scope.MustGlossary(t, "", "Save 50 now", "en-US")
	_, names = list("search=50%25")
	require.Equal(t, []string{"Save 50% now"}, names)
	_, names = list("search=l_ha")
	require.Empty(t, names)
	glossaryCall(t, api, scope, "GET", scope.OrgPath("/glossaries?sort=random"), "", 400)
}
