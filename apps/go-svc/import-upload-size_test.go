package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// recordingSigner keeps the uploads it was asked to sign.
type recordingSigner struct {
	*memory.Store
	uploads *[]objectstore.Upload
}

func (s recordingSigner) PresignUpload(_ context.Context, input objectstore.Upload, ttl time.Duration) (objectstore.SignedRequest, error) {
	*s.uploads = append(*s.uploads, input)
	return objectstore.SignedRequest{URL: "https://objects.test/" + input.Key, Method: http.MethodPut, ExpiresAt: time.Now().Add(ttl)}, nil
}

func (s recordingSigner) PresignDownload(context.Context, string, time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{}, errors.New("unexpected download")
}

type importUploadCase struct {
	name     string
	byteSize string
	status   int
	code     string
	signed   int64
}

func importUploadCases(maxBytes int64, prefix string) []importUploadCase {
	tooLarge := prefix + "_import_upload_too_large"
	return []importUploadCase{
		{name: "one byte", byteSize: `,"byteSize":1`, signed: 1},
		{name: "at the limit", byteSize: fmt.Sprintf(`,"byteSize":%d`, maxBytes), signed: maxBytes},
		{name: "over the limit", byteSize: fmt.Sprintf(`,"byteSize":%d`, maxBytes+1), status: 413, code: tooLarge},
		{name: "zero", byteSize: `,"byteSize":0`, status: 413, code: tooLarge},
		{name: "negative", byteSize: `,"byteSize":-1`, status: 413, code: tooLarge},
		{name: "null", byteSize: `,"byteSize":null`, status: 400, code: "invalid_" + prefix + "_payload"},
		{name: "missing", status: 400, code: prefix + "_import_byte_size_required"},
	}
}

// runImportUpload starts one upload against a scripted pool, which allows a single insert when
// the upload should be signed and no database call when it should be refused.
func runImportUpload(t *testing.T, tc importUploadCase, start func(*scriptPool, *objectstore.Registry, *http.Request) (int, error)) ([]objectstore.Upload, error) {
	t.Helper()
	var uploads []objectstore.Upload
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{
		"primary": recordingSigner{Store: memory.New(), uploads: &uploads},
	})
	require.NoError(t, err)
	pool := &scriptPool{}
	if tc.status == 0 {
		pool.steps = []dbStep{{op: opExec, tag: pgconn.NewCommandTag("INSERT 0 1")}}
	}
	body := `{"format":"csv","sourceFilename":"a.csv"` + tc.byteSize + `}`
	status, err := start(pool, registry, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)))
	require.NoError(t, pool.failed)
	if err == nil {
		require.Equal(t, http.StatusCreated, status)
	}
	return uploads, err
}

func TestGlossaryImportUploadLimitsSize(t *testing.T) {
	for _, tc := range importUploadCases(glossaryInterchangeMaxBytes, "glossary") {
		t.Run(tc.name, func(t *testing.T) {
			uploads, err := runImportUpload(t, tc, func(pool *scriptPool, registry *objectstore.Registry, r *http.Request) (int, error) {
				api := &glossaryAPI{pool: pool, objects: registry}
				_, status, err := api.createGlossaryImportUploadHandler(r, glossaryActor{userID: "user_1", organizationID: "org_1", role: "admin"}, glossaryRecord{ID: "glossary_1", Source: "native"})
				return status, err
			})
			if tc.status != 0 {
				var failure *glossaryError
				require.ErrorAs(t, err, &failure)
				require.Equal(t, tc.status, failure.status)
				require.Equal(t, tc.code, failure.code)
				require.Empty(t, uploads)
				return
			}
			require.NoError(t, err)
			require.Len(t, uploads, 1)
			require.Equal(t, tc.signed, uploads[0].ContentLength)
		})
	}
}

func TestMemoryImportUploadLimitsSize(t *testing.T) {
	actor := memoryActor{userID: "user_1", organizationID: "org_1", role: "admin"}
	record := memoryRecord{ID: "memory_1", Source: "native", Status: "active"}
	run := func(t *testing.T, tc importUploadCase, handler func(*memoryAPI, *http.Request, memoryActor, memoryRecord) (any, int, error)) {
		t.Helper()
		uploads, err := runImportUpload(t, tc, func(pool *scriptPool, registry *objectstore.Registry, r *http.Request) (int, error) {
			_, status, err := handler(&memoryAPI{pool: pool, objects: registry}, r, actor, record)
			return status, err
		})
		if tc.status != 0 {
			var failure *memoryError
			require.ErrorAs(t, err, &failure)
			require.Equal(t, tc.status, failure.status)
			require.Equal(t, tc.code, failure.code)
			require.Empty(t, uploads)
			return
		}
		require.NoError(t, err)
		require.Len(t, uploads, 1)
		require.Equal(t, tc.signed, uploads[0].ContentLength)
	}

	for _, tc := range importUploadCases(MEMORY_INTERCHANGE_MAX_BYTES, "memory") {
		t.Run("workspace "+tc.name, func(t *testing.T) {
			run(t, tc, (*memoryAPI).createMemoryImportUploadHandler)
		})
		t.Run("public API "+tc.name, func(t *testing.T) {
			if tc.name == "missing" {
				// Older public API clients do not send byteSize.
				tc.status, tc.code = 0, ""
			}
			run(t, tc, (*memoryAPI).createPublicMemoryImportUploadHandler)
		})
	}
}
