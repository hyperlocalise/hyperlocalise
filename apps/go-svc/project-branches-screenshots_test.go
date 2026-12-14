package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

type branchScreenshotFixture struct {
	t     *testing.T
	scope *testenv.Scope
	api   *projectAPI
}

func newBranchScreenshotFixture(t *testing.T) branchScreenshotFixture {
	t.Helper()
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	f := branchScreenshotFixture{t: t, scope: scope, api: &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}}
	list := f.request(http.MethodGet, "/branches", nil)
	require.Equal(t, http.StatusOK, list.Code, list.Body.String())
	return f
}

func (f branchScreenshotFixture) request(method, path string, body any) *httptest.ResponseRecorder {
	f.t.Helper()
	return projectMutationRequest(f.api, f.scope, method, f.scope.OrgPath("/projects/"+f.scope.ProjectID+path), body)
}

func (f branchScreenshotFixture) exec(sql string, args ...any) {
	f.t.Helper()
	_, err := f.scope.Pool.Exec(f.t.Context(), sql, args...)
	require.NoError(f.t, err)
}

func (f branchScreenshotFixture) scalar(sql string, dest any, args ...any) {
	f.t.Helper()
	require.NoError(f.t, f.scope.Pool.QueryRow(f.t.Context(), sql, args...).Scan(dest))
}

// key adds a string in lang/en.json on main.
func (f branchScreenshotFixture) mainKey(key, text string) {
	f.t.Helper()
	f.exec(`
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')
		on conflict do nothing`, f.scope.OrganizationID, f.scope.ProjectID)
	f.exec(`
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		)
		select $1, $2, id, $3, 'main', $4, lower($4)
		from repository_source_files where project_id = $2 and branch_name = 'main' and source_path = 'lang/en.json'`,
		f.scope.OrganizationID, f.scope.ProjectID, key, text)
}

func (f branchScreenshotFixture) keyID(branch, key string) string {
	f.t.Helper()
	var id string
	f.scalar(`select id::text from project_translation_keys where project_id = $1 and branch_name = $2 and key = $3`,
		&id, f.scope.ProjectID, branch, key)
	return id
}

// screenshot adds a ready screenshot on the branch ("" is main) and returns its id and stored file id.
func (f branchScreenshotFixture) screenshot(branch, name string) (string, string) {
	f.t.Helper()
	id := uuid.NewString()
	storedFileID := "file_" + uuid.NewString()
	objectKey := "visual-context/" + id + "/shot.png"
	f.exec(`
		insert into stored_files (
			id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url,
			filename, content_type, byte_size, sha256
		) values ($1, $2, $3, 'reference', 'editor_upload', 'local', $4, $4, 'shot.png', 'image/png', 10, 'sha')`,
		storedFileID, f.scope.OrganizationID, f.scope.ProjectID, objectKey)
	var branchID *string
	if branch != "" {
		var value string
		f.scalar(`select id::text from project_branches where project_id = $1 and name = $2 and status = 'active'`,
			&value, f.scope.ProjectID, branch)
		branchID = &value
	}
	f.exec(`
		insert into project_visual_context_screenshots (
			id, organization_id, project_id, stored_file_id, name, filename, content_type,
			object_location, object_key, status, branch_id, width, height
		) values ($1, $2, $3, $4, $5, 'shot.png', 'image/png', 'local', $6, 'ready', $7, 100, 50)`,
		id, f.scope.OrganizationID, f.scope.ProjectID, storedFileID, name, objectKey, branchID)
	return id, storedFileID
}

func (f branchScreenshotFixture) bind(screenshotID, keyID string, left float64) {
	f.t.Helper()
	f.exec(`
		insert into project_visual_context_bindings (
			organization_id, project_id, screenshot_id, translation_key_id,
			marker_left, marker_top, marker_width, marker_height, source
		) values ($1, $2, $3, $4, $5, 1, 5, 5, 'manual')`,
		f.scope.OrganizationID, f.scope.ProjectID, screenshotID, keyID, left)
}

type branchScreenshotBinding struct {
	key     string
	left    float64
	missing bool
}

func (f branchScreenshotFixture) bindings(screenshotID string) []branchScreenshotBinding {
	f.t.Helper()
	rows, err := f.scope.Pool.Query(f.t.Context(), `
		select k.branch_name || ':' || k.key, b.marker_left, b.missing_from_image
		from project_visual_context_bindings b
		join project_translation_keys k on k.id = b.translation_key_id
		where b.screenshot_id = $1
		order by k.key`, screenshotID)
	require.NoError(f.t, err)
	defer rows.Close()
	out := []branchScreenshotBinding{}
	for rows.Next() {
		var binding branchScreenshotBinding
		require.NoError(f.t, rows.Scan(&binding.key, &binding.left, &binding.missing))
		out = append(out, binding)
	}
	require.NoError(f.t, rows.Err())
	return out
}

func (f branchScreenshotFixture) exists(table, idColumn, id string) bool {
	f.t.Helper()
	var found bool
	f.scalar(`select exists (select 1 from `+table+` where `+idColumn+` = $1)`, &found, id)
	return found
}

func TestProjectBranchMergeMovesScreenshotsAndReplacesSameName(t *testing.T) {
	f := newBranchScreenshotFixture(t)
	f.mainKey("greeting", "Hello")
	f.mainKey("farewell", "Bye")
	home, homeFile := f.screenshot("", "Home")
	f.bind(home, f.keyID("main", "greeting"), 10)
	f.bind(home, f.keyID("main", "farewell"), 20)
	untouched, _ := f.screenshot("", "About")

	created := f.request(http.MethodPost, "/branches", map[string]any{"name": "feature", "baseBranchName": "main"})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	f.exec(`
		insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		values ($1, $2, 'banner', 'feature', 'New', 'new')`, f.scope.OrganizationID, f.scope.ProjectID)

	branchHome, branchHomeFile := f.screenshot("feature", "Home")
	f.bind(branchHome, f.keyID("feature", "greeting"), 40)
	settings, _ := f.screenshot("feature", "Settings")
	f.bind(settings, f.keyID("feature", "farewell"), 30)
	f.bind(settings, f.keyID("feature", "banner"), 50)
	var branchHomeKey string
	f.scalar(`select object_key from project_visual_context_screenshots where id = $1`, &branchHomeKey, branchHome)

	merged := f.request(http.MethodPost, "/branches/feature/merge", map[string]any{"strategy": "use_branch"})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())

	// Same name: main's row stays, takes the branch image, and keeps its other bindings flagged.
	require.False(t, f.exists("project_visual_context_screenshots", "id", branchHome))
	var homeKey, homeStoredFile string
	var homeBranch *string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
		select object_key, stored_file_id, branch_id::text from project_visual_context_screenshots where id = $1`, home).
		Scan(&homeKey, &homeStoredFile, &homeBranch))
	require.Equal(t, branchHomeKey, homeKey)
	require.Equal(t, branchHomeFile, homeStoredFile)
	require.Nil(t, homeBranch)
	require.False(t, f.exists("stored_files", "id", homeFile), "the replaced image's stored file is removed")
	require.Equal(t, []branchScreenshotBinding{
		{key: "main:farewell", left: 20, missing: true},
		{key: "main:greeting", left: 40, missing: false},
	}, f.bindings(home))

	// Other branch screenshots move to main with their bindings on main's strings.
	var settingsBranch *string
	f.scalar(`select branch_id::text from project_visual_context_screenshots where id = $1`, &settingsBranch, settings)
	require.Nil(t, settingsBranch)
	require.Equal(t, []branchScreenshotBinding{
		{key: "main:banner", left: 50},
		{key: "main:farewell", left: 30},
	}, f.bindings(settings))
	require.True(t, f.exists("project_visual_context_screenshots", "id", untouched))
}

func TestProjectBranchMergeIntoBranchKeepsScreenshotsOnTarget(t *testing.T) {
	f := newBranchScreenshotFixture(t)
	f.mainKey("greeting", "Hello")
	for _, name := range []string{"release", "hotfix"} {
		created := f.request(http.MethodPost, "/branches", map[string]any{"name": name, "baseBranchName": "main"})
		require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	}
	shot, _ := f.screenshot("hotfix", "Checkout")
	f.bind(shot, f.keyID("hotfix", "greeting"), 10)

	merged := f.request(http.MethodPost, "/branches/hotfix/merge", map[string]any{"strategy": "use_branch", "targetName": "release"})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())
	var branchName string
	f.scalar(`
		select b.name from project_visual_context_screenshots s
		join project_branches b on b.id = s.branch_id where s.id = $1`, &branchName, shot)
	require.Equal(t, "release", branchName)
	require.Equal(t, []branchScreenshotBinding{{key: "release:greeting", left: 10}}, f.bindings(shot))
}

func TestProjectBranchDeleteRemovesItsScreenshots(t *testing.T) {
	f := newBranchScreenshotFixture(t)
	f.mainKey("greeting", "Hello")
	mainShot, mainFile := f.screenshot("", "Home")
	f.bind(mainShot, f.keyID("main", "greeting"), 10)
	created := f.request(http.MethodPost, "/branches", map[string]any{"name": "scratch", "baseBranchName": "main"})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	branchShot, branchFile := f.screenshot("scratch", "Home")
	f.bind(branchShot, f.keyID("scratch", "greeting"), 10)

	deleted := f.request(http.MethodDelete, "/branches/scratch", nil)
	require.Equal(t, http.StatusNoContent, deleted.Code, deleted.Body.String())

	require.False(t, f.exists("project_visual_context_screenshots", "id", branchShot))
	require.False(t, f.exists("stored_files", "id", branchFile))
	require.True(t, f.exists("project_visual_context_screenshots", "id", mainShot))
	require.True(t, f.exists("stored_files", "id", mainFile))
	require.Equal(t, []branchScreenshotBinding{{key: "main:greeting", left: 10}}, f.bindings(mainShot))
}
