package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type importReviewFixture struct {
	api       *memoryAPI
	scope     *testenv.Scope
	publisher *recordingMemoryInterchangePublisher
	memoryID  string
}

func newImportReviewFixture(t *testing.T) importReviewFixture {
	t.Helper()
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange, api.objects = publisher, memoryObjectRegistry(t)
	f := importReviewFixture{api: api, scope: scope, publisher: publisher, memoryID: scope.MustMemory(t, "", "Product TM")}
	f.exec(t, `update memories set created_by_user_id=$2 where id=$1`, f.memoryID, scope.UserID)
	return f
}

func (f importReviewFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (f importReviewFixture) attempt(t *testing.T, status, mode, options string) string {
	t.Helper()
	id := uuid.NewString()
	f.exec(t, `insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, options, source_filename,
			source_object_location, source_object_key, completed_at
		) values ($1,$2,$3,$4,'import',$5,$6,'csv',$7::jsonb,'ferry.csv','r2-primary',$8,now())`,
		id, f.scope.OrganizationID, f.memoryID, f.scope.UserID, status, mode, options, "memory-interchange/"+id)
	return id
}

// send posts to the import route and returns the status and the answer.
func (f importReviewFixture) send(t *testing.T, body string) (int, map[string]any) {
	t.Helper()
	rec := memoryRequest(f.api, f.scope, http.MethodPost, f.scope.OrgPath("/translation-memories/"+f.memoryID+"/entries/import"), body)
	var answer map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &answer), rec.Body.String())
	return rec.Code, answer
}

func (f importReviewFixture) memoryExists(t *testing.T) bool {
	t.Helper()
	var exists bool
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select exists(select 1 from memories where id=$1)`, f.memoryID).Scan(&exists))
	return exists
}

func TestMemoryImportPreviewRunsAgainWithAMapping(t *testing.T) {
	f := newImportReviewFixture(t)
	id := f.attempt(t, "preview_completed", "preview", `{"reviewStatus":"pending","conflictMode":"add","maxUnits":5,"newMemory":true}`)

	code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"preview","reviewStatus":"approved","conflictMode":"overwrite","localeMapping":{"en":"en_us","ja":null}}`)
	require.Equal(t, http.StatusAccepted, code, answer)
	options := memoryImportAttemptOptions(t, f.scope.Pool, id)
	require.Equal(t, map[string]any{
		"mode": "preview", "reviewStatus": "approved", "conflictMode": "overwrite", "maxUnits": float64(5), "newMemory": true,
		"localeMapping": map[string]any{"en": "en-US", "ja": nil},
	}, options)
	require.Len(t, f.publisher.messages, 1)

	// It is queued now, so neither a second preview nor an import can start.
	code, _ = f.send(t, `{"attemptId":"`+id+`","mode":"preview"}`)
	require.Equal(t, http.StatusConflict, code)
	code, _ = f.send(t, `{"attemptId":"`+id+`","mode":"apply"}`)
	require.Equal(t, http.StatusConflict, code)
}

func TestMemoryImportRefusesABadMapping(t *testing.T) {
	f := newImportReviewFixture(t)
	id := f.attempt(t, "preview_completed", "preview", `{}`)
	for _, mapping := range []string{`{"en":"not a locale"}`, `{"en":""}`, `{"":"en-US"}`} {
		code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"preview","localeMapping":`+mapping+`}`)
		require.Equal(t, http.StatusBadRequest, code, mapping)
		require.Equal(t, "invalid_memory_import_locale_mapping", answer["error"], mapping)
	}
	// Importing with languages nobody previewed is refused.
	code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"apply","localeMapping":{"en":null}}`)
	require.Equal(t, http.StatusBadRequest, code)
	require.Equal(t, "memory_import_preview_required", answer["error"])
	require.Empty(t, f.publisher.messages)
}

func TestMemoryImportAppliesOnlyThePreviewThatWasReviewed(t *testing.T) {
	f := newImportReviewFixture(t)
	id := f.attempt(t, "preview_completed", "preview", `{"reviewStatus":"approved","localeMapping":{"ja":null}}`)
	path := f.scope.OrgPath("/translation-memories/" + f.memoryID + "/import-attempts/" + id)
	completedAt := func() string {
		var detail struct {
			Attempt struct {
				CompletedAt string `json:"completedAt"`
			} `json:"memoryImportAttempt"`
		}
		require.NoError(t, json.Unmarshal(memoryRequest(f.api, f.scope, http.MethodGet, path, "").Body.Bytes(), &detail))
		return detail.Attempt.CompletedAt
	}
	reviewed := completedAt()
	// Another tab ran the preview again.
	f.exec(t, `update memory_import_attempts set completed_at=completed_at + interval '1 second' where id=$1`, id)

	code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"apply","previewedAt":"`+reviewed+`"}`)
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "memory_import_preview_changed", answer["error"])

	code, answer = f.send(t, `{"attemptId":"`+id+`","mode":"apply","previewedAt":"`+completedAt()+`"}`)
	require.Equal(t, http.StatusAccepted, code, answer)
	options := memoryImportAttemptOptions(t, f.scope.Pool, id)
	require.Equal(t, "approved", options["reviewStatus"])
	require.Equal(t, map[string]any{"ja": nil}, options["localeMapping"])
}

func TestCancelMemoryImportDeletesTheMemoryMadeForIt(t *testing.T) {
	for _, status := range []string{"upload_pending", "preview_completed", "queued", "failed"} {
		t.Run(status, func(t *testing.T) {
			f := newImportReviewFixture(t)
			f.attempt(t, "failed", "preview", `{}`)
			id := f.attempt(t, status, "preview", `{"newMemory":true}`)
			code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"cancel"}`)
			require.Equal(t, http.StatusOK, code, answer)
			require.Equal(t, true, answer["memoryDeleted"])
			require.False(t, f.memoryExists(t))
		})
	}
}

func TestCancelMemoryImportKeepsAMemoryInUse(t *testing.T) {
	for name, use := range map[string]func(t *testing.T, f importReviewFixture){
		"it has an entry": func(t *testing.T, f importReviewFixture) {
			f.exec(t, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance) values ($1,'en-US','fr-FR','Save','Save','Enregistrer',100,'manual')`, f.memoryID)
		},
		"a project uses it": func(t *testing.T, f importReviewFixture) {
			projectID := f.scope.MustProject(t, "", "Ferry app")
			f.exec(t, `insert into project_memories (organization_id, project_id, memory_id) values ($1,$2,$3)`, f.scope.OrganizationID, projectID, f.memoryID)
		},
		"another import is waiting": func(t *testing.T, f importReviewFixture) { f.attempt(t, "preview_completed", "preview", `{}`) },
		"someone else made it": func(t *testing.T, f importReviewFixture) {
			f.exec(t, `update memories set created_by_user_id=null where id=$1`, f.memoryID)
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := newImportReviewFixture(t)
			id := f.attempt(t, "preview_completed", "preview", `{"newMemory":true}`)
			use(t, f)
			code, answer := f.send(t, `{"attemptId":"`+id+`","mode":"cancel"}`)
			require.Equal(t, http.StatusOK, code, answer)
			require.Equal(t, false, answer["memoryDeleted"])
			require.True(t, f.memoryExists(t))
		})
	}

	t.Run("the import was not for a new memory", func(t *testing.T) {
		f := newImportReviewFixture(t)
		code, answer := f.send(t, `{"attemptId":"`+f.attempt(t, "preview_completed", "preview", `{}`)+`","mode":"cancel"}`)
		require.Equal(t, http.StatusOK, code, answer)
		require.True(t, f.memoryExists(t))
	})

	t.Run("the import is already writing", func(t *testing.T) {
		f := newImportReviewFixture(t)
		for _, status := range []string{"queued", "running", "completed"} {
			code, answer := f.send(t, `{"attemptId":"`+f.attempt(t, status, "apply", `{"newMemory":true}`)+`","mode":"cancel"}`)
			require.Equal(t, http.StatusConflict, code, status)
			require.Equal(t, "memory_import_not_cancellable", answer["error"])
		}
		require.True(t, f.memoryExists(t))
	})
}

func TestMemoryImportUploadRemembersANewMemory(t *testing.T) {
	f := newImportReviewFixture(t)
	rec := memoryRequest(f.api, f.scope, http.MethodPost, f.scope.OrgPath("/translation-memories/"+f.memoryID+"/entries/import/uploads"),
		`{"format":"csv","sourceFilename":"ferry.csv","byteSize":4,"newMemory":true}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var upload struct {
		AttemptID string `json:"attemptId"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &upload))
	var key string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select source_object_key from memory_import_attempts where id=$1`, upload.AttemptID).Scan(&key))
	_, _, err := f.api.objects.Put(t.Context(), objectstore.PutInput{Key: key, Body: strings.NewReader("en,f"), Size: 4, ContentType: "text/csv"})
	require.NoError(t, err)

	code, answer := f.send(t, `{"attemptId":"`+upload.AttemptID+`","mode":"preview"}`)
	require.Equal(t, http.StatusAccepted, code, answer)
	require.Equal(t, true, memoryImportAttemptOptions(t, f.scope.Pool, upload.AttemptID)["newMemory"])
}

func TestMemoryImportReportDownload(t *testing.T) {
	f := newImportReviewFixture(t)
	id := f.attempt(t, "preview_completed", "preview", `{}`)
	path := f.scope.OrgPath("/translation-memories/" + f.memoryID + "/import-attempts/" + id)
	rec := memoryRequest(f.api, f.scope, http.MethodGet, path+"/download", "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	f.exec(t, `update memory_import_attempts set counts='{"reportReady":true,"sampleChanges":[{"targetLocale":"fr-FR"}]}'::jsonb where id=$1`, id)
	rec = memoryRequest(f.api, f.scope, http.MethodGet, path+"/download", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory-interchange/reports/"+f.memoryID+"/"+id+".csv")
	require.Contains(t, rec.Body.String(), `"filename":"ferry-changes.csv"`)

	// A run without skipped units has no list of them.
	rec = memoryRequest(f.api, f.scope, http.MethodGet, path+"/download?report=skipped", "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	f.exec(t, `update memory_import_attempts set counts=counts || '{"skippedReportReady":true}'::jsonb where id=$1`, id)
	rec = memoryRequest(f.api, f.scope, http.MethodGet, path+"/download?report=skipped", "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory-interchange/reports/"+f.memoryID+"/"+id+"-skipped.csv")
	require.Contains(t, rec.Body.String(), `"filename":"ferry-skipped.csv"`)

	// Older apps offer a download on every run with a result, so an import never has one.
	detail := memoryRequest(f.api, f.scope, http.MethodGet, path, "").Body.String()
	require.Contains(t, detail, `"resultReady":false`)
	require.Contains(t, detail, "sampleChanges")
	list := memoryRequest(f.api, f.scope, http.MethodGet, f.scope.OrgPath("/translation-memories/"+f.memoryID+"/import-attempts"), "").Body.String()
	require.NotContains(t, list, "sampleChanges")
}

func TestLanguageLimitHidesOtherLanguagesOfAnImport(t *testing.T) {
	forEachLanguageLimit(t, "translator", "viewer", func(t *testing.T, scope *testenv.Scope) {
		api := &memoryAPI{pool: scope.Pool, membership: scope.Membership("translator"), objects: memoryObjectRegistry(t)}
		memoryID, _, _ := seedMemoryInTwoLanguages(t, scope)
		id := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
			insert into memory_import_attempts (id, organization_id, memory_id, operation, status, mode, format, source_object_location, source_object_key, counts)
			values ($1,$2,$3,'import','completed','apply','csv','r2-primary','k',$4::jsonb)`, id, scope.OrganizationID, memoryID,
			`{"reportReady":true,"sampleChanges":[{"targetLocale":"fr-FR","targetText":"Bonjour"},{"targetLocale":"de-DE","targetText":"Hallo"}],"samples":[{"targetLocale":"de-DE","targetText":"Hallo"}]}`)
		require.NoError(t, err)
		path := scope.OrgPath("/translation-memories/" + memoryID + "/import-attempts/" + id)
		detail := memoryRequest(api, scope, http.MethodGet, path, "").Body.String()
		require.Contains(t, detail, "Bonjour")
		require.NotContains(t, detail, "Hallo")
		require.Equal(t, http.StatusForbidden, memoryRequest(api, scope, http.MethodGet, path+"/download", "").Code)
	})
}
