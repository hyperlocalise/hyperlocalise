package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProjectFileUploadBodyLimitConstants(t *testing.T) {
	uploadLimit := int64(projectFileUploadBodyLimit)
	defaultLimit := int64(projectBodyLimit)
	require.True(t, uploadLimit > defaultLimit)
	require.Equal(t, int64(25<<20), int64(projectFileUploadMaxBytes))
}

// aboveDefaultProjectBodyLimit is larger than projectBodyLimit (256 KiB) and below projectFileUploadBodyLimit.
const aboveDefaultProjectBodyLimit = projectBodyLimit + (64 << 10)

func TestProjectFileUploadBodyLimitAcceptsMediumJSON(t *testing.T) {
	rec := httptest.NewRecorder()
	payload := `{"sourcePath":"app.json","contentBase64":"` + strings.Repeat("YQ", aboveDefaultProjectBodyLimit/2) + `"}`
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(payload))
	req.Body = http.MaxBytesReader(rec, req.Body, projectFileUploadBodyLimit)

	var body map[string]any
	err := decodeProjectBody(req, &body)
	require.NoError(t, err)
}

func TestProjectDefaultBodyLimitRejectsMediumJSON(t *testing.T) {
	rec := httptest.NewRecorder()
	payload := `{"sourcePath":"app.json","contentBase64":"` + strings.Repeat("YQ", aboveDefaultProjectBodyLimit/2) + `"}`
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(payload))
	req.Body = http.MaxBytesReader(rec, req.Body, projectBodyLimit)

	var body map[string]any
	err := decodeProjectBody(req, &body)
	require.Error(t, err)
	var failure *projectError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, http.StatusRequestEntityTooLarge, failure.status)
	require.Equal(t, "payload_too_large", failure.code)
}
