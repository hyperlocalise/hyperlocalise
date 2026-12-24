package main

import (
	"encoding/json"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestMemoryAttachmentPayloadResolve(t *testing.T) {
	working := &attachmentState{writable: true, masterPromotion: projectmemory.MasterPromotionNone}
	reference := &attachmentState{masterPromotion: projectmemory.MasterPromotionNone}
	masterAuto := &attachmentState{masterPromotion: projectmemory.MasterPromotionAuto}
	tests := []struct {
		name    string
		payload memoryAttachmentPayload
		current *attachmentState
		want    attachmentState
	}{
		{"new attachment is a reference", memoryAttachmentPayload{}, nil, *reference},
		{"old clients still make a working memory", memoryAttachmentPayload{Writable: boolPtr(true)}, nil, *working},
		{"writable on a master makes it working again", memoryAttachmentPayload{Writable: boolPtr(true)}, masterAuto, *working},
		{"read-only keeps a master a master", memoryAttachmentPayload{Writable: boolPtr(false)}, masterAuto, *masterAuto},
		{"master promotes automatically by default", memoryAttachmentPayload{Role: stringPtr("master")}, working, *masterAuto},
		{"master can wait for a manual promotion", memoryAttachmentPayload{Role: stringPtr("master"), AutoPromote: boolPtr(false)}, nil, attachmentState{masterPromotion: projectmemory.MasterPromotionManual}},
		{"auto promote toggles on an existing master", memoryAttachmentPayload{AutoPromote: boolPtr(false)}, masterAuto, attachmentState{masterPromotion: projectmemory.MasterPromotionManual}},
		{"auto promote does nothing on a working memory", memoryAttachmentPayload{AutoPromote: boolPtr(true)}, working, *working},
		{"reference clears master", memoryAttachmentPayload{Role: stringPtr("reference")}, masterAuto, *reference},
		{"omitted fields keep the role", memoryAttachmentPayload{}, masterAuto, *masterAuto},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, tt.payload.resolve(tt.current))
		})
	}
}

func TestMemoryAttachmentPayloadValidateRole(t *testing.T) {
	require.Error(t, memoryAttachmentPayload{ProjectID: "p", Role: stringPtr("owner")}.validate())
	require.Error(t, memoryAttachmentPayload{ProjectID: "p", Role: stringPtr("master"), Writable: boolPtr(true)}.validate())
	require.NoError(t, memoryAttachmentPayload{ProjectID: "p", Role: stringPtr("working"), Writable: boolPtr(true)}.validate())
}

func mustAttachMemoryAs(t *testing.T, scope *testenv.Scope, memoryID string, writable bool, masterPromotion string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_memories (organization_id, project_id, memory_id, priority, writable, master_promotion)
        values ($1, $2, $3, 0, $4, $5)`,
		scope.OrganizationID, scope.ProjectID, memoryID, writable, masterPromotion)
	require.NoError(t, err)
}

func mustProjectSourceLocale(t *testing.T, scope *testenv.Scope, locale string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale = $1 where id = $2`, locale, scope.ProjectID)
	require.NoError(t, err)
}

func memoryEntryCount(t *testing.T, scope *testenv.Scope, memoryID string) int {
	t.Helper()
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id = $1`, memoryID).Scan(&count))
	return count
}

func TestMarkJobDonePromotesAtTheEndOfAChain(t *testing.T) {
	f := newTaskFixture(t, "admin")
	actor := orgActor(f.scope, "admin")
	mustProjectSourceLocale(t, f.scope, "en")
	auto := f.scope.MustMemory(t, "", "Master auto")
	manual := f.scope.MustMemory(t, "", "Master manual")
	working := f.scope.MustMemory(t, "", "Working")
	mustAttachMemoryAs(t, f.scope, auto, false, projectmemory.MasterPromotionAuto)
	mustAttachMemoryAs(t, f.scope, manual, false, projectmemory.MasterPromotionManual)
	mustAttachMemoryAs(t, f.scope, working, true, projectmemory.MasterPromotionNone)
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "approved")
	// A string on another file is not the task's and stays out of the Master TM.
	mustEditorCatTranslation(t, f.scope, f.otherKey, "fr", "Au revoir", "approved")

	first := f.mustTask(t, taskSeed{})
	second := f.mustTask(t, taskSeed{after: &first})

	_, _, err := f.jobs.orgJobMarkDoneHandler(orgJobRequest(first, ""), actor)
	require.NoError(t, err)
	require.True(t, backgroundWork.Wait(t.Context()))
	require.Equal(t, 0, memoryEntryCount(t, f.scope, auto), "a task with a later step does not promote")

	_, _, err = f.jobs.orgJobMarkDoneHandler(orgJobRequest(second, ""), actor)
	require.NoError(t, err)
	require.True(t, backgroundWork.Wait(t.Context()))
	require.Equal(t, 1, memoryEntryCount(t, f.scope, auto))
	require.Equal(t, 0, memoryEntryCount(t, f.scope, manual), "a manual Master TM waits for a request")
	require.Equal(t, 0, memoryEntryCount(t, f.scope, working), "promotion never writes a Working TM")
	var target string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select target_text from memory_entries where memory_id = $1`, auto).Scan(&target))
	require.Equal(t, "Bonjour", target)
}

func TestMemoryRolesAndManualPromotion(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	mustProjectSourceLocale(t, scope, "en-US")
	memoryID := scope.MustMemory(t, "", "Brand master")
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "en.json"), "greeting", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	mustEditorCatTranslation(t, scope, keyID, "de", "Hallo", "needs_review")
	attach := scope.OrgPath("/translation-memories/" + memoryID + "/projects")

	rec := memoryRequest(api, scope, "POST", attach, `{"projectId":"`+projectID+`","role":"master"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"role":"master"`)
	require.Contains(t, rec.Body.String(), `"autoPromote":true`)
	require.Contains(t, rec.Body.String(), `"writable":false`)

	rec = memoryRequest(api, scope, "POST", attach, `{"projectId":"`+projectID+`","role":"master","writable":true}`)
	require.Equal(t, 400, rec.Code, rec.Body.String())

	list := memoryRequest(api, scope, "GET", scope.OrgPath("/projects/"+projectID+"/translation-memories"), "")
	require.Equal(t, 200, list.Code, list.Body.String())
	var body struct {
		Attachments []projectMemoryAttachment `json:"attachments"`
	}
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &body))
	require.Len(t, body.Attachments, 1)
	require.Equal(t, projectmemory.RoleMaster, body.Attachments[0].Role)
	require.NotNil(t, body.Attachments[0].PendingPromotionCount)
	require.Equal(t, 1, *body.Attachments[0].PendingPromotionCount, "only approved translations wait")

	// The source locale defaults to the project's.
	rec = memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+memoryID+"/entries/promote-from-project"), `{"projectId":"`+projectID+`"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"promoted":1`)

	list = memoryRequest(api, scope, "GET", scope.OrgPath("/projects/"+projectID+"/translation-memories"), "")
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &body))
	require.Equal(t, 0, *body.Attachments[0].PendingPromotionCount)

	// A request that leaves the role out keeps it.
	rec = memoryRequest(api, scope, "POST", attach, `{"projectId":"`+projectID+`","priority":3}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"role":"master"`)
	require.Contains(t, rec.Body.String(), `"priority":3`)

	// An old client's writable switch turns the Master TM back into a Working TM.
	rec = memoryRequest(api, scope, "POST", attach, `{"projectId":"`+projectID+`","writable":true}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"role":"working"`)
}

func TestPendingPromotionCountMatchesSharedUnits(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	mustProjectSourceLocale(t, scope, "en-US")
	memoryID := scope.MustMemory(t, "", "Brand master")
	mustAttachMemoryAs(t, scope, memoryID, false, projectmemory.MasterPromotionManual)
	// The same string in two files is one memory unit with one external key.
	for _, file := range []string{"a.json", "b.json"} {
		keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, file), "greeting", "Hello")
		mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	}

	pending := func() int {
		t.Helper()
		count, err := projectmemory.PendingPromotionCount(t.Context(), scope.Pool, scope.OrganizationID, projectID, memoryID)
		require.NoError(t, err)
		return count
	}
	require.Equal(t, 2, pending())

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+memoryID+"/entries/promote-from-project"), `{"projectId":"`+projectID+`"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Equal(t, 1, memoryEntryCount(t, scope, memoryID))
	require.Equal(t, 0, pending(), "both translations are in the shared unit")
}

func TestPendingPromotionCountNormalizesLikePromotion(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	mustProjectSourceLocale(t, scope, "en_US")
	memoryID := scope.MustMemory(t, "", "Brand master")
	mustAttachMemoryAs(t, scope, memoryID, false, projectmemory.MasterPromotionManual)
	// Two files hold one unit: the sources differ only in whitespace and NFKC forms.
	older := mustEditorCatTranslation(t, scope,
		mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "cta", " Sign\u00a0in\tnow "), "fr", "Connexion", "approved")
	newer := mustEditorCatTranslation(t, scope,
		mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "b.json"), "cta", "Sign in \u3000now"), "fr", "Se connecter", "approved")
	_, err := scope.Pool.Exec(t.Context(), `update project_translations set updated_at = now() - interval '1 hour' where id = $1`, older)
	require.NoError(t, err)
	// Whitespace-only text is never promoted, so it never waits.
	mustEditorCatTranslation(t, scope,
		mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "c.json"), "blank", "Blank"), "fr", "\u3000\n", "approved")

	pending := func() int {
		t.Helper()
		count, err := projectmemory.PendingPromotionCount(t.Context(), scope.Pool, scope.OrganizationID, projectID, memoryID)
		require.NoError(t, err)
		return count
	}
	require.Equal(t, 2, pending())

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+memoryID+"/entries/promote-from-project"), `{"projectId":"`+projectID+`"}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Equal(t, 1, memoryEntryCount(t, scope, memoryID))
	var target string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select target_text from memory_entries where memory_id = $1`, memoryID).Scan(&target))
	require.Equal(t, "Se connecter", target, "the most recently changed translation wins the unit")
	require.Equal(t, 0, pending(), "the count matches the unit promotion wrote")

	_, err = scope.Pool.Exec(t.Context(), `update project_translations set text = 'Se connecter maintenant', updated_at = now() where id = $1`, newer)
	require.NoError(t, err)
	require.Equal(t, 2, pending(), "a changed winner puts the whole unit back in the count")
}
