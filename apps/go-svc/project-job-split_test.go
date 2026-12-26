package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/stretchr/testify/require"
)

func TestCutByWords(t *testing.T) {
	for _, tc := range []struct {
		name       string
		words      []int
		parts, max int
		ends       []int
	}{
		{"even strings", []int{5, 5, 5, 5}, 2, 100, []int{2, 4}},
		{"by words, not strings", []int{50, 10, 10, 10, 10, 10}, 2, 100, []int{1, 6}},
		{"a long last string", []int{1, 1, 1, 100}, 2, 100, []int{3, 4}},
		{"a long first string leaves the rest even", []int{100, 10, 10, 10, 10}, 3, 100, []int{1, 3, 5}},
		{"fewer strings than people", []int{3, 4}, 5, 100, []int{1, 2}},
		{"no words at all", []int{0, 0, 0, 0}, 2, 100, []int{2, 4}},
		{"words only at the start", []int{9, 0, 0, 0}, 3, 100, []int{1, 3, 4}},
		{"no part over the limit", []int{0, 0, 0, 0, 0, 9}, 2, 3, []int{3, 6}},
		{"full to the limit", []int{9, 1, 1, 1}, 2, 2, []int{2, 4}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.ends, cutByWords(tc.words, tc.parts, tc.max))
		})
	}
}

func FuzzCutByWords(f *testing.F) {
	f.Add([]byte{5, 0, 200, 3, 3}, uint8(3), uint8(2))
	f.Fuzz(func(t *testing.T, raw []byte, parts, limit uint8) {
		if len(raw) == 0 || parts == 0 || limit == 0 || len(raw) > int(parts)*int(limit) {
			t.Skip()
		}
		words := make([]int, len(raw))
		for i, value := range raw {
			words[i] = int(value)
		}
		ends := cutByWords(words, int(parts), int(limit))
		require.Len(t, ends, min(int(parts), len(words)))
		start := 0
		for _, end := range ends {
			require.Greater(t, end, start)
			require.LessOrEqual(t, end-start, int(limit))
			start = end
		}
		require.Equal(t, len(words), start)
	})
}

func TestNativeJobSplit(t *testing.T) {
	type fixture struct {
		taskFixture
		api    *projectAPI
		people []string
	}
	setUp := func(t *testing.T) fixture {
		f := newTaskFixture(t, "admin")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set source_locale = 'en', target_locales = '["fr"]'::jsonb where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		ana, ben := f.mustOtherMember(t), f.mustOtherMember(t)
		_, err = f.scope.Pool.Exec(t.Context(), `update organization_memberships set role = 'admin' where user_id = any($1::uuid[])`, []string{ana, ben})
		require.NoError(t, err)
		return fixture{f, &projectAPI{pool: f.scope.Pool, membership: f.scope.Membership("admin"), autumn: allowingAutumn(t)}, []string{ana, ben}}
	}
	// longFile has six strings: one of 50 words, then five of 10.
	longFile := func(t *testing.T, f fixture) (sourcePath string, ids []string) {
		sourcePath = "locales/long.json"
		_, first := f.mustFile(t, sourcePath, "s0", strings.Repeat("word ", 50))
		ids = []string{first}
		var fileID string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select repository_source_file_id::text from project_translation_keys where id = $1`, first).Scan(&fileID))
		for i := 1; i < 6; i++ {
			ids = append(ids, mustEditorCatKey(t, f.scope, fileID, fmt.Sprintf("s%d", i), strings.Repeat("word ", 10)))
		}
		for i, id := range ids {
			_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_keys set position = $2 where id = $1`, id, i)
			require.NoError(t, err)
		}
		return sourcePath, ids
	}
	split := func(t *testing.T, f fixture, body string) ([]createdPart, int, error) {
		t.Helper()
		body = strings.Replace(body, "{", fmt.Sprintf(`{"splitByWords":true,"assigneeUserIds":["%s","%s"],"targetLocales":["fr"],`, f.people[0], f.people[1]), 1)
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		req.SetPathValue("projectId", f.scope.ProjectID)
		answer, status, err := f.api.nativeJobCreate(req, orgActor(f.scope, "admin"))
		if err != nil {
			return nil, 0, err
		}
		require.Equal(t, http.StatusCreated, status)
		result := answer.(map[string]any)
		return result["jobs"].([]createdPart), result["skippedStringCount"].(int), nil
	}
	count := func(t *testing.T, f fixture) (n int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from jobs where project_id = $1`, f.scope.ProjectID).Scan(&n))
		return n
	}

	t.Run("cuts one file into parts with as many words, each a task with its own review", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t)
		file, ids := longFile(t, f)
		jobs, skipped, err := split(t, f, `{"title":"Handbook","reviewStep":true,"fileIds":["`+file+`"]}`)
		require.NoError(t, err)
		require.Zero(t, skipped)
		require.Len(t, jobs, 4)
		require.Equal(t, []any{"Handbook (1/2)", 1, 50}, []any{jobs[0].Title, jobs[0].StringCount, jobs[0].WordCount})
		require.Equal(t, []any{"Handbook (2/2)", 5, 50}, []any{jobs[2].Title, jobs[2].StringCount, jobs[2].WordCount})
		for part, want := range [][]string{ids[:1], ids[1:]} {
			task, review := jobs[part*2].ID, jobs[part*2+1].ID
			require.ElementsMatch(t, want, jobStringIDs(t, f.taskFixture, task))
			require.ElementsMatch(t, want, jobStringIDs(t, f.taskFixture, review))
			require.Equal(t, &f.people[part], jobOwner(t, f.scope, task))
			var step, status, after, reviewStatus string
			var otherPerson bool
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                select t.input_payload->'metadata'->>'workflowTaskStep', t.status::text, r.after_job_id, r.status::text, r.exclude_after_job_owner
                from jobs t, jobs r where t.id = $1 and r.id = $2`, task, review).Scan(&step, &status, &after, &reviewStatus, &otherPerson))
			require.True(t, otherPerson, "whoever translates a part never reviews it")
			require.Equal(t, []string{"translate", "waiting_for_review", task, "queued"}, []string{step, status, after, reviewStatus})
		}
	})

	t.Run("shares only what is left to do, without what an open task already has", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t)
		file, ids := longFile(t, f)
		mustEditorCatTranslation(t, f.scope, ids[0], "fr", "Fait", "approved")
		held := "job_" + uuid.NewString()
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload)
            values ($1, $2, $3, 'translation', 'waiting_for_review',
                '{"targetLocales":["fr"],"metadata":{"workflowTaskStep":"translate"}}')`, held, f.scope.OrganizationID, f.scope.ProjectID)
		require.NoError(t, err)
		_, err = f.scope.Pool.Exec(t.Context(), `insert into translation_job_keys (job_id, translation_key_id) values ($1, $2::uuid)`, held, ids[1])
		require.NoError(t, err)

		jobs, skipped, err := split(t, f, `{"title":"Rest","scope":"untranslated","fileIds":["`+file+`"]}`)
		require.NoError(t, err)
		require.Equal(t, 1, skipped)
		require.Len(t, jobs, 2)
		require.ElementsMatch(t, ids[2:4], jobStringIDs(t, f.taskFixture, jobs[0].ID))
		require.ElementsMatch(t, ids[4:], jobStringIDs(t, f.taskFixture, jobs[1].ID))
		require.Equal(t, 3, count(t, f), "the trial task is undone")

		// Asked for every string, a clash refuses all of it.
		_, _, err = split(t, f, `{"title":"All","fileIds":["`+file+`"]}`)
		requireWorkflowFailure(t, err, http.StatusConflict, nativejob.StringsInActiveTaskCode)
		require.Equal(t, 3, count(t, f))
	})

	t.Run("cuts across files, in the order of the editor", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t)
		jobs, _, err := split(t, f, `{"kind":"proofread","fileIds":["`+f.otherPath+`","`+f.path+`"]}`)
		require.NoError(t, err)
		require.Len(t, jobs, 2)
		require.Equal(t, []string{f.keyID}, jobStringIDs(t, f.taskFixture, jobs[0].ID))
		require.Equal(t, []string{f.otherKey}, jobStringIDs(t, f.taskFixture, jobs[1].ID))
		require.True(t, strings.HasSuffix(jobs[0].Title, " (1/2)"))
	})

	t.Run("refuses a file with no strings, a vendor and unusable people, and makes nothing", func(t *testing.T) {
		captureJobActions(t, nil)
		f := setUp(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden = true where id = $1`, f.otherKey)
		require.NoError(t, err)
		_, _, err = split(t, f, `{"fileIds":["`+f.path+`","`+f.otherPath+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "file_has_no_strings")

		file, _ := longFile(t, f)
		mustVendorTeam(t, f.scope, f.people[1])
		_, _, err = split(t, f, `{"fileIds":["`+file+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "vendor_owner_not_allowed")
		_, _, err = split(t, f, `{"assignToAgent":true,"fileIds":["`+file+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_job_assignees")
		_, _, err = split(t, f, `{"reviewStep":true,"reviewerUserId":"`+f.people[0]+`","fileIds":["`+file+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_job_assignees")
		f.people[1] = f.people[0]
		_, _, err = split(t, f, `{"fileIds":["`+file+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_job_assignees")
		require.Zero(t, count(t, f))
	})
}
