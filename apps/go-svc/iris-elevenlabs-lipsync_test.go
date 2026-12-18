package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/elevenlabs"
	"github.com/stretchr/testify/require"
)

func TestGenerateElevenLabsLipsync(t *testing.T) {
	var gotAudio bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/lipsync":
			require.NoError(t, r.ParseMultipartForm(1<<20))
			file, _, err := r.FormFile("video_file")
			require.NoError(t, err)
			body, _ := io.ReadAll(file)
			require.Equal(t, "clip", string(body))
			_, _, err = r.FormFile("audio_file")
			gotAudio = err == nil
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_1","status":"preparing"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/lipsync/ls_1":
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_1","status":"completed","duration_s":42.5,"outputs":{"synced_video":"https://cdn.example.com/signed/ls_1.mp4"}}`))
		case r.Method == http.MethodDelete && r.URL.Path == "/v1/lipsync/ls_1":
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)
	client, err := elevenlabs.NewClientWithHTTPClient(elevenlabs.Config{APIKey: "k", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	model, ok := irisModelByID("elevenlabs-lipsync")
	require.True(t, ok)
	video := irisProviderInput{Role: "video", Bytes: []byte("clip"), ContentType: "video/mp4"}
	audio := irisProviderInput{Role: "audio", Bytes: []byte("speech"), ContentType: "audio/mpeg"}

	var fetched []string
	fetch := func(_ context.Context, rawURL string) ([]byte, string, error) {
		fetched = append(fetched, rawURL)
		return []byte("synced"), "video/mp4", nil
	}

	outputs, err := generateElevenLabs(t.Context(), client, fetch, irisProviderRequest{Model: model, Inputs: []irisProviderInput{video, audio}})
	require.NoError(t, err)
	require.True(t, gotAudio)
	require.Equal(t, []string{"https://cdn.example.com/signed/ls_1.mp4"}, fetched)
	require.Equal(t, []irisProviderOutput{{Bytes: []byte("synced"), Filename: "lipsync.mp4", ContentType: "video/mp4", DurationSeconds: 42.5}}, outputs)

	_, err = generateElevenLabs(t.Context(), client, fetch, irisProviderRequest{Model: model, Inputs: []irisProviderInput{video}})
	require.NoError(t, err)
	require.False(t, gotAudio)

	_, err = generateElevenLabs(t.Context(), client, fetch, irisProviderRequest{Model: model, Inputs: []irisProviderInput{audio}})
	require.ErrorContains(t, err, "video input is required")
}
