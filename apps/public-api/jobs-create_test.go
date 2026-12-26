package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/stretchr/testify/require"
)

type fakeJobCreateStore struct {
	createErr         error
	createInput       jobCreate
	createIdempotency *jobIdempotency
	createReplayed    bool
}

func (s *fakeJobCreateStore) createJob(_ context.Context, _ principal, input jobCreate, idempotency *jobIdempotency) (createdJobResult, bool, error) {
	s.createInput, s.createIdempotency = input, idempotency
	status := "queued"
	if input.Type == "keys" {
		status = "waiting_for_review"
	}
	return createdJobResult{ID: "job_1", Type: input.Type, Status: status}, s.createReplayed, s.createErr
}

// newJSONRequest is an authenticated JSON request for the fake auth.
func newJSONRequest(method, target, body string) *http.Request {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	r.Header.Set("X-Api-Key", "hl_test")
	r.Header.Set("Content-Type", "application/json")
	return r
}

func serve(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// The platform hashes with JSON.stringify; these digests come from the same objects in Node.
func TestJobCreateRequestHashMatchesPlatform(t *testing.T) {
	due := time.Date(2026, 12, 1, 19, 0, 0, 0, time.FixedZone("AEST", 10*60*60))
	cases := []struct {
		name  string
		input jobCreate
		want  string
	}{
		{"keys", jobCreate{
			Type: "keys", ProjectID: "proj_1", Title: "Launch <A&B>", DueAt: &due, OwnerEmail: "PM@Example.com",
			Keys: &keysJobInput{
				SourceLocale: "en", TargetLocales: []string{"pt-br", "de", "de"},
				Metadata: map[string]string{"b": "2", "a": "1"}, Keys: []string{"b.body", "a.title"},
			},
		}, "222b4107916e187462f6831ff1d0ec706166cc1b0f6486bdbd3983cb146b4047"},
		{"string", jobCreate{
			Type: "string", ProjectID: "proj_1",
			String: &stringJobInput{
				SourceText: "Hello", SourceLocale: "en", TargetLocales: []string{"fr"},
				Metadata: map[string]string{}, Context: strPtr(""), MaxLength: intPtr(40),
			},
		}, "48c0d0f4b9d457a0599ccf1292389d06034a76cbf2c45144dd65824bd16bf8cb"},
		{"file", jobCreate{
			Type: "file", ProjectID: "proj_1",
			File: &fileJobInput{
				SourceFileID: "file_1", FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr", "de"}, Branch: strPtr("release/1"),
			},
		}, "da19f3eb5bbbcc61d67a05867d2cdb154c4f2dfd2013b6ccb4b84c718423c0c1"},
		{"file task", jobCreate{
			Type: "file", ProjectID: "proj_1",
			File: &fileJobInput{
				SourceFileID: "file_1", FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr", "de"}, Branch: strPtr("release/1"),
				Step: strPtr("proofread"), After: strPtr("job_1"),
			},
		}, "c2c25d6925d2bc09e1ff2251ed107374f5b08a1fed874499c787a4753de662c6"},
		{"file task with a different reviewer", jobCreate{
			Type: "file", ProjectID: "proj_1",
			File: &fileJobInput{
				SourceFileID: "file_1", FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr", "de"}, Branch: strPtr("release/1"),
				Step: strPtr("proofread"), After: strPtr("job_1"), DifferentReviewer: strPtr("all_earlier"),
			},
		}, "09c5bfce742a9c0c2fcb4ec39dbc175c6f45a288cbf9c00499309a6cf408c3c3"},
		{"file task with assignees", jobCreate{
			Type: "file", ProjectID: "proj_1",
			Assignees: []jobAssignee{
				{Email: strPtr("Ana@Example.com"), Roles: []string{"translator", "reviewer"}},
				{TeamID: strPtr("8f14e45f-ceea-467a-9a36-dedd4bea2543")},
			},
			Assignment: &jobAssignmentRule{Mode: "auto", Strategy: strPtr("first"), ClaimWithinHours: intPtr(24)},
			File: &fileJobInput{
				SourceFileID: "file_1", FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr", "de"}, Branch: strPtr("release/1"), Step: strPtr("proofread"),
			},
		}, "c70d373f476dafb5002ed9edf09b49fc9b69cf8a6d13a1caf2588fa812059da2"},
	}
	for _, tc := range cases {
		got, err := tc.input.requestHash()
		require.NoError(t, err, tc.name)
		require.Equal(t, tc.want, got, tc.name)
	}
}

func TestJobCreateRoutes(t *testing.T) {
	t.Run("creates a key job", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs",
			`{"type":"keys","projectId":" proj%201 ","title":" Launch ","keysInput":{"sourceLocale":"en","targetLocales":[" fr "],"tags":["release"]}}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.JSONEq(t, `{"job":{"id":"job_1","type":"keys","status":"waiting_for_review"}}`, w.Body.String())
		require.Equal(t, "proj 1", store.createInput.ProjectID)
		require.Equal(t, "Launch", store.createInput.Title)
		require.Equal(t, []string{"fr"}, store.createInput.Keys.TargetLocales)
		require.Nil(t, store.createIdempotency)
	})

	t.Run("trims a file task branch", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs",
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"branch":" /feature-checkout/ ","step":"proofread"}}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "feature-checkout", *store.createInput.File.Branch)
	})

	t.Run("trims a key job branch", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs",
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"],"branch":" /feature-checkout/ "}}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "feature-checkout", *store.createInput.Keys.Branch)
	})

	t.Run("passes the idempotency key and replays", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.createReplayed = true
		body := `{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`
		h := newHandler(authFunc(func(context.Context, string) (principal, error) {
			return resourcePrincipal(jobWriteScopes...), nil
		}), store)
		r := newJSONRequest(http.MethodPost, "/v1/jobs", body)
		r.Header.Set("Idempotency-Key", "req-42")
		w := serve(h, r)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "true", w.Header().Get("Idempotent-Replayed"))
		require.Equal(t, "req-42", store.createIdempotency.Key)
		require.Len(t, store.createIdempotency.RequestHash, 64)
	})

	t.Run("rejects invalid bodies", func(t *testing.T) {
		for _, body := range []string{
			`{"type":"other","projectId":"p"}`,
			`{"type":"string","projectId":"p"}`,
			`{"type":"string","projectId":"p","stringInput":{"sourceText":" ","sourceLocale":"en","targetLocales":["fr"]}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"exe","sourceLocale":"en","targetLocales":["fr"]}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"branch":"a//b"}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"],"branch":"a//b"}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"unknown"}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"after":"job_1"}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"proofread","after":" "}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"proofread","differentReviewer":"previous"}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"proofread","after":"job_1","differentReviewer":"always"}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"]}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"],"tags":["b"]}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"stringIds":["nope"]}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"],"overwriteUnapproved":true}}`,
			`{"type":"keys","projectId":"p","title":"  ","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`,
			`{"type":"keys","projectId":"p","dueAt":"tomorrow","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`,
			`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"]},"keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`,
		} {
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/jobs", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
			require.Contains(t, w.Body.String(), `"error":"invalid_job_payload"`, body)
		}
	})

	t.Run("names the target language limit", func(t *testing.T) {
		locales := make([]string, maxJobTargetLocales+1)
		for i := range locales {
			locales[i] = fmt.Sprintf(`"x-%d"`, i)
		}
		list := strings.Join(locales, ",")
		for _, body := range []string{
			`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":[` + list + `]}}`,
			`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":[` + list + `]}}`,
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":[` + list + `],"keys":["a"]}}`,
		} {
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/jobs", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
			require.JSONEq(t, `{"error":"invalid_job_payload","message":"A job can have at most 40 target languages (got 41)"}`, w.Body.String())
		}
	})

	t.Run("refuses unknown fields, naming them", func(t *testing.T) {
		for body, field := range map[string]string{
			`{"type":"keys","projectId":"p","market":"DE","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`: "market",
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"],"notes":"x"}}`:   "notes",
		} {
			store := &fakeResourceStore{}
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
			require.JSONEq(t, `{"error":"invalid_body","message":"`+field+` is not a field this request accepts","details":{"field":"`+field+`","reason":"unknown_field"}}`, w.Body.String())
			require.Empty(t, store.createInput.ProjectID, "nothing is created")
		}
	})

	t.Run("rejects oversized metadata, context, and maxLength", func(t *testing.T) {
		entries := make([]string, 51)
		for i := range entries {
			entries[i] = fmt.Sprintf(`"%d":"v"`, i)
		}
		for _, body := range []string{
			fmt.Sprintf(`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"metadata":{%s}}}`, strings.Join(entries, ",")),
			fmt.Sprintf(`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"metadata":{"%s":"v"}}}`, strings.Repeat("k", 101)),
			fmt.Sprintf(`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"metadata":{"k":"%s"}}}`, strings.Repeat("v", 1001)),
			fmt.Sprintf(`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"context":"%s"}}`, strings.Repeat("c", 20_001)),
			`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"maxLength":0}}`,
			`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"maxLength":100001}}`,
			fmt.Sprintf(`{"type":"file","projectId":"p","fileInput":{"sourceFileId":"f","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"metadata":{"%s":"ok"}}}`, strings.Repeat("k", 101)),
		} {
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/jobs", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
			require.Contains(t, w.Body.String(), `"error":"invalid_job_payload"`, body)
		}
	})

	t.Run("accepts metadata at the entry limit", func(t *testing.T) {
		entries := make([]string, 50)
		for i := range entries {
			entries[i] = fmt.Sprintf(`"%d":"v"`, i)
		}
		body := fmt.Sprintf(`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"],"metadata":{%s},"maxLength":1,"context":"%s"}}`, strings.Join(entries, ","), strings.Repeat("c", 20_000))
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"job":{"id":"job_1","type":"string","status":"queued"}}`))
		})
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", body))
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
	})

	t.Run("rejects a bad idempotency key", func(t *testing.T) {
		h := newHandler(authFunc(func(context.Context, string) (principal, error) {
			return resourcePrincipal(jobWriteScopes...), nil
		}), &fakeResourceStore{})
		r := newJSONRequest(http.MethodPost, "/v1/jobs",
			`{"type":"string","projectId":"p","stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"]}}`)
		r.Header.Set("Idempotency-Key", "has space")
		w := serve(h, r)
		require.Equal(t, http.StatusBadRequest, w.Code)
		require.Contains(t, w.Body.String(), `"error":"invalid_idempotency_key"`)
	})

	t.Run("needs jobs:write", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodPost, "/v1/jobs",
			`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`)
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errProjectNotFound, http.StatusNotFound, "project_not_found"},
		{errProjectNotNative, http.StatusConflict, "project_not_native"},
		{&nativeproject.Error{Code: nativeproject.ArchivedCode}, http.StatusConflict, "project_archived"},
		{nativejob.LocaleError{Code: "job_target_locale_not_in_project", Message: "nope"}, http.StatusBadRequest, "job_target_locale_not_in_project"},
		{jobFormatMismatchError{Expected: "yaml"}, http.StatusBadRequest, "source_file_format_mismatch"},
		{nativejob.BudgetError{Message: "slow down"}, http.StatusTooManyRequests, "organization_job_budget_exceeded"},
		{errJobSourceFileNotFound, http.StatusNotFound, "source_file_not_found"},
		{errJobSourceFileUnsupported, http.StatusBadRequest, "unsupported_source_file_format"},
		{errJobOwnerNotFound, http.StatusBadRequest, "owner_not_found"},
		{errIdempotencyKeyReused, http.StatusUnprocessableEntity, "idempotency_key_reused"},
		{errKeyJobNoStrings, http.StatusBadRequest, "no_strings_matched"},
		{errKeyJobTooManyStrings, http.StatusBadRequest, "too_many_strings"},
		{errKeyJobMixedBranches, http.StatusBadRequest, "mixed_branches"},
		{keyJobUnknownKeysError{Keys: []string{"a"}}, http.StatusBadRequest, "unknown_keys"},
		{nativejob.StringsInActiveTaskError{JobIDs: []string{"job_a"}}, http.StatusConflict, "strings_in_active_task"},
	} {
		t.Run("maps "+tc.code, func(t *testing.T) {
			store := &fakeResourceStore{}
			store.createErr = tc.err
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs",
				`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["a"]}}`)
			require.Equal(t, tc.status, w.Code)
			require.Contains(t, w.Body.String(), `"error":"`+tc.code+`"`)
		})
	}
}

func TestJobCreateDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "locales/en.json")
	home := f.createString(t, "locales/en.json", "home.title", "Home", nil)
	f.createString(t, "", "loose", "Loose", nil)
	f.exec(t, `UPDATE project_translation_keys SET tags = '{release}' WHERE id = $1`, home.ID)

	jobRow := func(t *testing.T, jobID string) (kind, status string, payload map[string]any, owner *string) {
		var raw []byte
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT kind::text, status::text, input_payload, owner_user_id::text FROM jobs WHERE id = $1`, jobID).
			Scan(&kind, &status, &raw, &owner))
		require.NoError(t, json.Unmarshal(raw, &payload))
		return kind, status, payload, owner
	}

	t.Run("refuses an archived project, but still answers a repeated request", func(t *testing.T) {
		input := jobCreate{Type: "keys", ProjectID: f.project, Keys: &keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"fr"}, Keys: []string{"home.title"},
		}}
		repeated := &jobIdempotency{Key: "before-archive", RequestHash: "hash"}
		first, _, err := f.store.createJob(ctx, f.actor, input, repeated)
		require.NoError(t, err)
		f.exec(t, `UPDATE jobs SET status = 'succeeded' WHERE id = $1`, first.ID)

		f.exec(t, `UPDATE projects SET is_active = false WHERE id = $1`, f.project)
		t.Cleanup(func() {
			_, _ = f.pool.Exec(context.Background(), `UPDATE projects SET is_active = true WHERE id = $1`, f.project)
		})
		_, _, err = f.store.createJob(ctx, f.actor, input, nil)
		code, ok := nativeproject.AsError(err)
		require.True(t, ok, err)
		require.Equal(t, nativeproject.ArchivedCode, code)
		again, replayed, err := f.store.createJob(ctx, f.actor, input, repeated)
		require.NoError(t, err)
		require.True(t, replayed)
		require.Equal(t, first.ID, again.ID)
	})

	t.Run("key job with its strings", func(t *testing.T) {
		email := f.actor.UserID
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, f.actor.UserID).Scan(&email))
		created, replayed, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "keys", ProjectID: f.project, Title: "Review FR", OwnerEmail: email,
			Keys: &keysJobInput{
				SourceLocale: "EN", TargetLocales: []string{"FR"}, Tags: []string{"release"},
				Metadata: map[string]string{"workflowTaskStep": "edit", "ticket": "WX-1"},
			},
		}, nil)
		require.NoError(t, err)
		require.False(t, replayed)
		require.Equal(t, "waiting_for_review", created.Status)
		kind, status, payload, owner := jobRow(t, created.ID)
		require.Equal(t, "proofread", kind)
		require.Equal(t, "waiting_for_review", status)
		require.Equal(t, f.actor.UserID, *owner)
		require.Equal(t, "en", payload["sourceLocale"])
		require.Equal(t, []any{"fr"}, payload["targetLocales"])
		require.Equal(t, map[string]any{"ticket": "WX-1", "title": "Review FR"}, payload["metadata"])

		var keyIDs []string
		rows, err := f.pool.Query(ctx, `SELECT translation_key_id::text FROM translation_job_keys WHERE job_id = $1`, created.ID)
		require.NoError(t, err)
		for rows.Next() {
			var id string
			require.NoError(t, rows.Scan(&id))
			keyIDs = append(keyIDs, id)
		}
		require.Equal(t, []string{home.ID}, keyIDs)

		var changeType, toStatus string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT type, to_status::text FROM job_change_events WHERE job_id = $1`, created.ID).
			Scan(&changeType, &toStatus))
		require.Equal(t, "job.created", changeType)
		require.Equal(t, "waiting_for_review", toStatus)
		events := f.activities(t, "job_created")
		require.Equal(t, map[string]any{"jobId": created.ID, "kind": "proofread", "projectId": f.project, "status": "waiting_for_review", "taskStep": "proofread"},
			events[len(events)-1].Payload)

		_, _, err = f.store.createJob(ctx, f.actor, jobCreate{
			Type: "keys", ProjectID: f.project,
			Keys: &keysJobInput{SourceLocale: "en", TargetLocales: []string{"fr"}, Tags: []string{"missing"}},
		}, nil)
		require.ErrorIs(t, err, errKeyJobNoStrings)

		// A string in no file, and a key that does not exist, are both unknown: nothing is created.
		var before int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM jobs WHERE project_id = $1`, f.project).Scan(&before))
		_, _, err = f.store.createJob(ctx, f.actor, jobCreate{
			Type: "keys", ProjectID: f.project,
			Keys: &keysJobInput{SourceLocale: "en", TargetLocales: []string{"de"}, Keys: []string{"home.title", "loose", "nope", "loose"}},
		}, nil)
		require.Equal(t, keyJobUnknownKeysError{Keys: []string{"loose", "nope"}}, err)
		var after int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM jobs WHERE project_id = $1`, f.project).Scan(&after))
		require.Equal(t, before, after)
	})

	t.Run("key job holds strings of one branch", func(t *testing.T) {
		title := f.createString(t, "locales/en.json", "checkout.title", "Checkout", nil)
		cta := f.createString(t, "locales/en.json", "checkout.cta", "Pay now", nil)
		f.exec(t, `UPDATE project_translation_keys SET branch_name = 'feature-checkout' WHERE id = $1`, cta.ID)
		jobKeys := func(t *testing.T, jobID string) []string {
			rows, err := f.pool.Query(ctx, `SELECT translation_key_id::text FROM translation_job_keys WHERE job_id = $1`, jobID)
			require.NoError(t, err)
			defer rows.Close()
			var ids []string
			for rows.Next() {
				var id string
				require.NoError(t, rows.Scan(&id))
				ids = append(ids, id)
			}
			require.NoError(t, rows.Err())
			return ids
		}
		keysJob := func(in keysJobInput) (createdJobResult, error) {
			created, _, err := f.store.createJob(ctx, f.actor, jobCreate{Type: "keys", ProjectID: f.project, Keys: &in}, nil)
			return created, err
		}

		// Keys match on the default branch when none is asked for.
		_, err := keysJob(keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"de"},
			Keys: []string{"checkout.title", "checkout.cta"},
		})
		require.Equal(t, keyJobUnknownKeysError{Keys: []string{"checkout.cta"}}, err)
		onMain, err := keysJob(keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"de"},
			Keys: []string{"checkout.title"},
		})
		require.NoError(t, err)
		require.Equal(t, []string{title.ID}, jobKeys(t, onMain.ID))
		_, _, payload, _ := jobRow(t, onMain.ID)
		require.NotContains(t, payload, "branch")

		branch := "feature-checkout"
		onBranch, err := keysJob(keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"de"},
			Keys: []string{"checkout.cta"}, Branch: &branch,
		})
		require.NoError(t, err)
		require.Equal(t, []string{cta.ID}, jobKeys(t, onBranch.ID))
		_, _, payload, _ = jobRow(t, onBranch.ID)
		require.Equal(t, branch, payload["branch"])

		_, err = keysJob(keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"fr"},
			StringIDs: []string{title.ID, cta.ID},
		})
		require.ErrorIs(t, err, errKeyJobMixedBranches)

		// Picked strings name their own branch, which the job records for the editor.
		picked, err := keysJob(keysJobInput{
			SourceLocale: "en", TargetLocales: []string{"fr"},
			StringIDs: []string{cta.ID},
		})
		require.NoError(t, err)
		require.Equal(t, []string{cta.ID}, jobKeys(t, picked.ID))
		_, _, payload, _ = jobRow(t, picked.ID)
		require.Equal(t, branch, payload["branch"])
	})

	t.Run("string job is recorded as queued", func(t *testing.T) {
		created, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "string", ProjectID: f.project,
			String: &stringJobInput{SourceText: "Hello", SourceLocale: "en", TargetLocales: []string{"de"}, MaxLength: intPtr(20)},
		}, nil)
		require.NoError(t, err)
		kind, status, payload, _ := jobRow(t, created.ID)
		require.Equal(t, "translation", kind)
		require.Equal(t, "queued", status)
		require.Equal(t, "Hello", payload["sourceText"])
		require.EqualValues(t, 20, payload["maxLength"])
		var detailType string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT type FROM translation_job_details WHERE job_id = $1`, created.ID).Scan(&detailType))
		require.Equal(t, "string", detailType)
	})

	t.Run("file job binds the source file version", func(t *testing.T) {
		fileID := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, $4, 'source', 'repository_file', 'vercel_blob', $1, 'https://blob.test/' || $1,
				'en.json', 'application/json', 2, 'abc', '{"sourcePath":"./locales//en.json","uploadSurface":"public_api"}'::jsonb)`,
			fileID, f.actor.OrganizationID, f.project, f.actor.UserID)

		_, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: fileID, FileFormat: "yaml", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		var mismatch jobFormatMismatchError
		require.ErrorAs(t, err, &mismatch)
		require.Equal(t, "json", mismatch.Expected)

		created, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		require.NoError(t, err)
		var versionPath string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT v.source_path FROM translation_job_details d
			JOIN repository_source_file_versions v ON v.id = d.source_file_version_id WHERE d.job_id = $1`, created.ID).Scan(&versionPath))
		require.Equal(t, "locales/en.json", versionPath)

		// The second job reuses the version the first one made.
		again, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"de"}},
		}, nil)
		require.NoError(t, err)
		var versions int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(DISTINCT source_file_version_id) FROM translation_job_details
			WHERE job_id = ANY($1)`, []string{created.ID, again.ID}).Scan(&versions))
		require.Equal(t, 1, versions)

		_, _, err = f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: "file_missing", FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		require.ErrorIs(t, err, errJobSourceFileNotFound)
	})

	t.Run("file job binds the named branch version", func(t *testing.T) {
		fileID := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, $4, 'source', 'repository_file', 'vercel_blob', $1, 'https://blob.test/' || $1,
				'en.json', 'application/json', 2, 'abc', '{"sourcePath":"locales/en.json","uploadSurface":"public_api"}'::jsonb)`,
			fileID, f.actor.OrganizationID, f.project, f.actor.UserID)

		created, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{
				SourceFileID: fileID, FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr"}, Branch: strPtr("feature-checkout"),
			},
		}, nil)
		require.NoError(t, err)
		kind, status, payload, _ := jobRow(t, created.ID)
		require.Equal(t, "translation", kind)
		require.Equal(t, "queued", status)
		require.Equal(t, "feature-checkout", payload["branch"])

		var branch string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT sf.branch_name FROM translation_job_details d
			JOIN repository_source_file_versions v ON v.id = d.source_file_version_id
			JOIN repository_source_files sf ON sf.id = v.repository_source_file_id
			WHERE d.job_id = $1`, created.ID).Scan(&branch))
		require.Equal(t, "feature-checkout", branch)

		again, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{
				SourceFileID: fileID, FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"de"}, Branch: strPtr("feature-checkout"),
			},
		}, nil)
		require.NoError(t, err)
		var versions int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(DISTINCT source_file_version_id) FROM translation_job_details
			WHERE job_id = ANY($1)`, []string{created.ID, again.ID}).Scan(&versions))
		require.Equal(t, 1, versions)

		mainJob, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{
				SourceFileID: fileID, FileFormat: "json", SourceLocale: "en",
				TargetLocales: []string{"fr"}, Branch: strPtr("main"),
			},
		}, nil)
		require.NoError(t, err)
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT sf.branch_name FROM translation_job_details d
			JOIN repository_source_file_versions v ON v.id = d.source_file_version_id
			JOIN repository_source_files sf ON sf.id = v.repository_source_file_id
			WHERE d.job_id = $1`, mainJob.ID).Scan(&branch))
		require.Equal(t, "main", branch)
	})

	t.Run("file task for a person, and one that comes after it", func(t *testing.T) {
		fileID := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, $4, 'source', 'repository_file', 'vercel_blob', $1, 'https://blob.test/' || $1,
				'guide.json', 'application/json', 2, 'abc', '{"sourcePath":"docs/guide.json"}'::jsonb)`,
			fileID, f.actor.OrganizationID, f.project, f.actor.UserID)
		task := func(step string, after *string, title string) jobCreate {
			return jobCreate{
				Type: "file", ProjectID: f.project, Title: title,
				File: &fileJobInput{
					SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"},
					Metadata: map[string]string{"ticket": "WX-2"}, Step: &step, After: after,
				},
			}
		}
		afterOf := func(jobID string) *string {
			var after *string
			require.NoError(t, f.pool.QueryRow(ctx, `SELECT after_job_id FROM jobs WHERE id = $1`, jobID).Scan(&after))
			return after
		}

		postEdit, _, err := f.store.createJob(ctx, f.actor, task("post_edit", nil, ""), nil)
		require.NoError(t, err)
		require.Equal(t, "waiting_for_review", postEdit.Status)
		kind, status, payload, _ := jobRow(t, postEdit.ID)
		require.Equal(t, "proofread", kind)
		require.Equal(t, "waiting_for_review", status)
		require.Equal(t, map[string]any{"ticket": "WX-2", "workflowTaskStep": "edit", "title": "Post-edit: guide.json"}, payload["metadata"])
		require.NotContains(t, payload, "step")
		require.Nil(t, afterOf(postEdit.ID))
		// The activity log names the step, so a post-edit task is not mistaken for a proofread.
		var postEditActivity map[string]any
		for _, event := range f.activities(t, "job_created") {
			if event.TargetID == postEdit.ID {
				postEditActivity = event.Payload
			}
		}
		require.Equal(t, "edit", postEditActivity["taskStep"])

		proofread, _, err := f.store.createJob(ctx, f.actor, task("proofread", &postEdit.ID, "Revise FR"), nil)
		require.NoError(t, err)
		require.Equal(t, "queued", proofread.Status)
		kind, status, payload, _ = jobRow(t, proofread.ID)
		require.Equal(t, "proofread", kind)
		require.Equal(t, "queued", status)
		require.Equal(t, map[string]any{"ticket": "WX-2", "workflowTaskStep": "proofread", "title": "Revise FR"}, payload["metadata"])
		require.Equal(t, postEdit.ID, *afterOf(proofread.ID))

		// A waiting task cannot be completed; reads return its step and what it comes after.
		_, err = f.store.completeJob(ctx, f.actor, proofread.ID)
		require.ErrorIs(t, err, errJobActionUnavailable)
		read, err := f.store.getJob(ctx, f.actor, proofread.ID)
		require.NoError(t, err)
		require.Equal(t, "proofread", *read.Step)
		require.Equal(t, postEdit.ID, *read.After)
		read, err = f.store.getJob(ctx, f.actor, postEdit.ID)
		require.NoError(t, err)
		require.Equal(t, "post_edit", *read.Step)
		require.Nil(t, read.After)

		// One string, one person, per step and language: a second proofread of the file in French
		// is refused while the first is unfinished, naming it. Another language is not.
		_, _, err = f.store.createJob(ctx, f.actor, task("proofread", nil, ""), nil)
		var clash nativejob.StringsInActiveTaskError
		require.ErrorAs(t, err, &clash)
		require.Equal(t, []string{proofread.ID}, clash.JobIDs)
		german := task("proofread", nil, "")
		german.File.TargetLocales = []string{"de"}
		_, _, err = f.store.createJob(ctx, f.actor, german, nil)
		require.NoError(t, err)
		// A task that comes after the unfinished one works the same strings on purpose.
		finalRead, _, err := f.store.createJob(ctx, f.actor, task("proofread", &proofread.ID, "Final read"), nil)
		require.NoError(t, err)
		require.Equal(t, "queued", finalRead.Status)
		f.exec(t, `UPDATE jobs SET status = 'cancelled' WHERE id = ANY($1)`, []string{proofread.ID, finalRead.ID})

		// After the earlier task is done, a new task that comes after it opens at once.
		_, err = f.store.completeJob(ctx, f.actor, postEdit.ID)
		require.NoError(t, err)
		late, _, err := f.store.createJob(ctx, f.actor, task("proofread", &postEdit.ID, ""), nil)
		require.NoError(t, err)
		require.Equal(t, "waiting_for_review", late.Status)

		for _, missing := range []string{"job_missing", "job_" + uuid.NewString()} {
			_, _, err = f.store.createJob(ctx, f.actor, task("proofread", &missing, ""), nil)
			require.ErrorIs(t, err, errAfterJobNotFound)
		}

		// A file job without a step is still AI work, with no step on its read.
		ai, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		require.NoError(t, err)
		require.Equal(t, "queued", ai.Status)
		read, err = f.store.getJob(ctx, f.actor, ai.ID)
		require.NoError(t, err)
		require.Nil(t, read.Step)
	})

	t.Run("locales must belong to the project", func(t *testing.T) {
		for _, tc := range []struct {
			source, target, code string
		}{
			{"fr", "de", "job_source_locale_not_in_project"},
			{"en", "ja", "job_target_locale_not_in_project"},
			{"en", "x_y", "invalid_job_target_locale"},
		} {
			_, _, err := f.store.createJob(ctx, f.actor, jobCreate{
				Type: "string", ProjectID: f.project,
				String: &stringJobInput{SourceText: "Hi", SourceLocale: tc.source, TargetLocales: []string{tc.target}},
			}, nil)
			var localeErr nativejob.LocaleError
			require.ErrorAs(t, err, &localeErr, tc.code)
			require.Equal(t, tc.code, localeErr.Code)
		}
	})

	t.Run("idempotency replays and refuses a different body", func(t *testing.T) {
		input := jobCreate{
			Type: "string", ProjectID: f.project,
			String: &stringJobInput{SourceText: "Once", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}
		hash, err := input.requestHash()
		require.NoError(t, err)
		key := &jobIdempotency{Key: "req-" + uuid.NewString(), RequestHash: hash}
		first, replayed, err := f.store.createJob(ctx, f.actor, input, key)
		require.NoError(t, err)
		require.False(t, replayed)
		second, replayed, err := f.store.createJob(ctx, f.actor, input, key)
		require.NoError(t, err)
		require.True(t, replayed)
		require.Equal(t, first, second)

		_, _, err = f.store.createJob(ctx, f.actor, input, &jobIdempotency{Key: key.Key, RequestHash: "other"})
		require.ErrorIs(t, err, errIdempotencyKeyReused)
	})

	t.Run("a file task given to a team and a person", func(t *testing.T) {
		fileID := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, $4, 'source', 'repository_file', 'vercel_blob', $1, 'https://blob.test/' || $1,
				'team.json', 'application/json', 2, 'abc', '{"sourcePath":"docs/team.json"}'::jsonb)`,
			fileID, f.actor.OrganizationID, f.project, f.actor.UserID)
		var teamID string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO teams (organization_id, name, slug) VALUES ($1, 'Reviewers', $2) RETURNING id`,
			f.actor.OrganizationID, "reviewers-"+fileID[5:13]).Scan(&teamID))
		email := f.ownerEmail(t)
		step := "proofread"
		task := jobCreate{
			Type: "file", ProjectID: f.project,
			Assignees: []jobAssignee{
				{TeamID: &teamID, Roles: []string{"reviewer"}},
				{Email: strPtr(strings.ToUpper(email))},
			},
			Assignment: &jobAssignmentRule{Mode: "claim", ClaimWithinHours: intPtr(12)},
			File:       &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}, Step: &step},
		}
		created, _, err := f.store.createJob(ctx, f.actor, task, nil)
		require.NoError(t, err)
		read, err := f.store.getJob(ctx, f.actor, created.ID)
		require.NoError(t, err)
		require.False(t, read.Claimed)
		require.Equal(t, &jobAssignmentRule{Mode: "claim", ClaimWithinHours: intPtr(12)}, read.Assignment)
		require.Equal(t, []jobAssignee{{TeamID: &teamID, Roles: []string{"reviewer"}}, {Email: &email}}, read.Assignees)
		var activity map[string]any
		for _, event := range f.activities(t, "job_created") {
			if event.TargetID == created.ID {
				activity = event.Payload
			}
		}
		require.Equal(t, map[string]any{"mode": "claim", "people": float64(1), "teams": float64(1), "roles": []any{"reviewer"}}, activity["assignment"])

		withOwner := task
		withOwner.OwnerEmail = email
		_, _, err = f.store.createJob(ctx, f.actor, withOwner, nil)
		require.ErrorAs(t, err, &jobAssigneesError{})
		aiJob := task
		aiJob.File = &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}}
		_, _, err = f.store.createJob(ctx, f.actor, aiJob, nil)
		require.ErrorAs(t, err, &jobAssigneesError{})
		otherTeam := task
		otherTeam.Assignees = []jobAssignee{{TeamID: strPtr(uuid.NewString())}}
		_, _, err = f.store.createJob(ctx, f.actor, otherTeam, nil)
		require.ErrorAs(t, err, &taskAudienceError{})
	})

	t.Run("owner must be a workspace member", func(t *testing.T) {
		_, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "string", ProjectID: f.project, OwnerEmail: "nobody@example.com",
			String: &stringJobInput{SourceText: "Hi", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		require.ErrorIs(t, err, errJobOwnerNotFound)
	})

	t.Run("the open job budget stops AI jobs, not key jobs", func(t *testing.T) {
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload)
			SELECT 'job_budget_' || g, $1, $2, 'translation', 'queued', '{}'::jsonb FROM generate_series(1, 50) g`,
			f.actor.OrganizationID, f.project)
		_, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "string", ProjectID: f.project,
			String: &stringJobInput{SourceText: "Hi", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		var budget nativejob.BudgetError
		require.ErrorAs(t, err, &budget)
		_, _, err = f.store.createJob(ctx, f.actor, jobCreate{
			Type: "keys", ProjectID: f.project,
			// German: the key job above still holds the string in French.
			Keys: &keysJobInput{SourceLocale: "en", TargetLocales: []string{"de"}, StringIDs: []string{home.ID}},
		}, nil)
		require.NoError(t, err)
	})
}

func TestJobBudgetLeavesOutTasksForPeople(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	// Fifty open jobs of one shape, made two hours ago so the hourly limit stays out of the way.
	fill := func(t *testing.T, kind, status, assignee, metadata string, mirrored bool) {
		f.exec(t, `DELETE FROM jobs WHERE organization_id = $1`, f.actor.OrganizationID)
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, assignee_type, input_payload, created_at)
			SELECT 'job_fill_' || gen_random_uuid(), $1, $2, $3::job_kind, $4::job_status, NULLIF($5, '')::job_assignee_type,
				jsonb_build_object('metadata', $6::jsonb), now() - interval '2 hours'
			FROM generate_series(1, 50)`,
			f.actor.OrganizationID, f.project, kind, status, assignee, metadata)
		if mirrored {
			f.exec(t, `INSERT INTO external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status)
				SELECT id, organization_id, 'crowdin', id, 'todo' FROM jobs WHERE organization_id = $1`, f.actor.OrganizationID)
		}
	}
	aiJob := func() error {
		_, _, err := f.store.createJob(ctx, f.actor, jobCreate{
			Type: "string", ProjectID: f.project,
			String: &stringJobInput{SourceText: "Hi", SourceLocale: "en", TargetLocales: []string{"fr"}},
		}, nil)
		return err
	}

	for _, tc := range []struct {
		name                             string
		kind, status, assignee, metadata string
		mirrored, counts                 bool
	}{
		{name: "an open proofread task", kind: "proofread", status: "waiting_for_review", metadata: `{}`},
		{name: "an open post-edit task with an owner", kind: "proofread", status: "waiting_for_review", assignee: "user", metadata: `{"workflowTaskStep":"edit"}`},
		{name: "a task waiting for an earlier job", kind: "proofread", status: "queued", metadata: `{}`},
		{name: "a translate task a person holds", kind: "translation", status: "waiting_for_review", metadata: `{"workflowTaskStep":"translate"}`},
		{name: "a proofread job given to an agent", kind: "proofread", status: "waiting_for_review", assignee: "agent", metadata: `{}`, counts: true},
		{name: "a proofread job mirrored from a provider", kind: "proofread", status: "waiting_for_review", metadata: `{}`, mirrored: true, counts: true},
		{name: "a queued AI job carrying the translate step", kind: "translation", status: "queued", metadata: `{"workflowTaskStep":"translate"}`, counts: true},
		{name: "a translation job waiting for review without the step", kind: "translation", status: "waiting_for_review", metadata: `{}`, counts: true},
		{name: "an AI review waiting for review", kind: "review", status: "waiting_for_review", metadata: `{}`, counts: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fill(t, tc.kind, tc.status, tc.assignee, tc.metadata, tc.mirrored)
			err := aiJob()
			if tc.counts {
				var budget nativejob.BudgetError
				require.ErrorAs(t, err, &budget)
				return
			}
			require.NoError(t, err)
		})
	}

	t.Run("a file task is created while 50 AI jobs are open, within the hourly limit", func(t *testing.T) {
		fill(t, "translation", "queued", "", `{}`, false)
		fileID := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, created_by_user_id, role, source_kind,
				storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata)
			VALUES ($1, $2, $3, $4, 'source', 'repository_file', 'vercel_blob', $1, 'https://blob.test/' || $1,
				'guide.json', 'application/json', 2, 'abc', '{"sourcePath":"docs/limit.json"}'::jsonb)`,
			fileID, f.actor.OrganizationID, f.project, f.actor.UserID)
		step := "proofread"
		task := jobCreate{
			Type: "file", ProjectID: f.project,
			File: &fileJobInput{SourceFileID: fileID, FileFormat: "json", SourceLocale: "en", TargetLocales: []string{"fr"}, Step: &step},
		}
		_, _, err := f.store.createJob(ctx, f.actor, task, nil)
		require.NoError(t, err)

		f.exec(t, `UPDATE jobs SET created_at = now() WHERE organization_id = $1`, f.actor.OrganizationID)
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload)
			SELECT 'job_rate_' || g, $1, $2, 'proofread', 'cancelled', '{}'::jsonb FROM generate_series(1, 69) g`,
			f.actor.OrganizationID, f.project)
		_, _, err = f.store.createJob(ctx, f.actor, task, nil)
		var budget nativejob.BudgetError
		require.ErrorAs(t, err, &budget)
		require.Contains(t, budget.Error(), "rate limit")
	})
}

func TestJobCreateFilePretranslationAndTranslateStep(t *testing.T) {
	t.Run("accepts step translate as a person task", func(t *testing.T) {
		store := &fakeResourceStore{}
		h := newHandler(authFunc(func(context.Context, string) (principal, error) {
			return resourcePrincipal("jobs:write"), nil
		}), store)
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs",
			`{"type":"file","projectId":"proj_1","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"step":"translate"}}`))
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.NotNil(t, store.createInput.File)
		require.Equal(t, "translate", *store.createInput.File.Step)
	})

	t.Run("forwards fileInput.pretranslation override to platform for AI file jobs", func(t *testing.T) {
		var forwardedBody string
		platform := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var payload map[string]any
			require.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
			raw, _ := json.Marshal(payload)
			forwardedBody = string(raw)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"job":{"id":"job_ai","type":"file","status":"queued"}}`))
		}))
		defer platform.Close()

		h := newHandlerWithOutbound(
			authFunc(func(context.Context, string) (principal, error) {
				return resourcePrincipal("jobs:write"), nil
			}),
			&fakeResourceStore{},
			nil,
			withPlatform(&platformClient{baseURL: platform.URL, http: platform.Client()}),
		)
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs",
			`{"type":"file","projectId":"proj_1","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"pretranslation":{"memoryThreshold":85,"confirmExactMatches":true,"lockExactMatches":true,"aiFill":false}}}`))
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Contains(t, forwardedBody, `"memoryThreshold":85`)
		require.Contains(t, forwardedBody, `"lockExactMatches":true`)
		require.Contains(t, forwardedBody, `"aiFill":false`)
	})

	t.Run("checks an AI job's custom fields, then sets them on the job the platform made", func(t *testing.T) {
		const body = `{"type":"string","projectId":"p","customFields":{"po":"PO-7"},"stringInput":{"sourceText":"Hi","sourceLocale":"en","targetLocales":["fr"]}}`
		calls := 0
		store := &fakeResourceStore{}
		h := platformHandler(t, resourcePrincipal(jobWriteScopes...), store, func(w http.ResponseWriter, r *http.Request) {
			calls++
			var payload map[string]any
			require.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
			require.NotContains(t, payload, "customFields", "the platform refuses fields it does not know")
			require.Equal(t, "string", payload["type"])
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"job":{"id":"job_ai","type":"string","status":"queued"}}`))
		})
		w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", body))
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.JSONEq(t, `{"job":{"id":"job_ai","type":"string","status":"queued"}}`, w.Body.String())
		require.Equal(t, "job_ai", store.valuesJobID)
		require.JSONEq(t, `"PO-7"`, string(store.jobValues["po"]))

		store.extrasErr = customfield.ValidationError{Field: "customFields.po", Message: "bad"}
		w = serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", body))
		require.Equal(t, http.StatusBadRequest, w.Code)
		require.Contains(t, w.Body.String(), "customFields.po")
		require.Equal(t, 1, calls, "a refused value makes no job")
	})

	t.Run("rejects invalid fileInput.pretranslation values", func(t *testing.T) {
		h := newHandler(authFunc(func(context.Context, string) (principal, error) {
			return resourcePrincipal("jobs:write"), nil
		}), &fakeResourceStore{})
		for _, body := range []string{
			`{"type":"file","projectId":"proj_1","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"pretranslation":{"memoryThreshold":49}}}`,
			`{"type":"file","projectId":"proj_1","fileInput":{"sourceFileId":"file_1","fileFormat":"json","sourceLocale":"en","targetLocales":["fr"],"pretranslation":{"confirmExactMatches":false,"lockExactMatches":true}}}`,
		} {
			w := serve(h, newJSONRequest(http.MethodPost, "/v1/jobs", body))
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})
}

func TestJobCreateUnknownKeysBody(t *testing.T) {
	store := &fakeResourceStore{}
	store.createErr = keyJobUnknownKeysError{Keys: []string{"home.titel"}}
	w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPost, "/v1/jobs",
		`{"type":"keys","projectId":"p","keysInput":{"sourceLocale":"en","targetLocales":["fr"],"keys":["home.titel"]}}`)
	require.Equal(t, http.StatusBadRequest, w.Code)
	require.JSONEq(t, `{"error":"unknown_keys","message":"Some keys are not visible strings in the project's files on this branch","details":{"keys":["home.titel"]}}`, w.Body.String())
}

func TestUnknownKeys(t *testing.T) {
	id := func(key string) string { return key }
	require.Nil(t, unknownKeys([]string{"a", "b"}, []string{"b", "a", "a"}, id))
	require.Equal(t, []string{"c", "d"}, unknownKeys([]string{"a", "c", "d", "c"}, []string{"a"}, id))
	asked := make([]string, maxListedUnknownKeys+5)
	for i := range asked {
		asked[i] = fmt.Sprintf("k%d", i)
	}
	require.Len(t, unknownKeys(asked, nil, id), maxListedUnknownKeys)
}
