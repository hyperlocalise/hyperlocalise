package elevenlabs

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCreateLipsyncPollsDownloadsAndDeletes(t *testing.T) {
	var polls, deletes atomic.Int32
	var server *httptest.Server
	server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/lipsync":
			require.Equal(t, "test-key", r.Header.Get("xi-api-key"))
			require.NoError(t, r.ParseMultipartForm(1<<20))
			require.Equal(t, LipsyncModel, r.FormValue("model_id"))
			video, header, err := r.FormFile("video_file")
			require.NoError(t, err)
			body, _ := io.ReadAll(video)
			require.Equal(t, "video-bytes", string(body))
			require.Equal(t, "video.mp4", header.Filename)
			audio, header, err := r.FormFile("audio_file")
			require.NoError(t, err)
			body, _ = io.ReadAll(audio)
			require.Equal(t, "audio-bytes", string(body))
			require.Equal(t, "audio.mp3", header.Filename)
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_1","status":"preparing","model_id":"eleven_lipsync_v1"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/lipsync/ls_1":
			if polls.Add(1) < 2 {
				_, _ = w.Write([]byte(`{"lipsync_id":"ls_1","status":"processing","outputs":null,"error":null}`))
				return
			}
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_1","status":"completed","duration_s":12.5,"outputs":{"synced_video":"` + server.URL + `/signed/out.mp4?sig=1"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/signed/out.mp4":
			require.Empty(t, r.Header.Get("xi-api-key"), "the signed URL must not carry the API key")
			_, _ = w.Write([]byte("synced-video"))
		case r.Method == http.MethodDelete && r.URL.Path == "/v1/lipsync/ls_1":
			deletes.Add(1)
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)

	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	synced, err := client.CreateLipsync(t.Context(), LipsyncRequest{
		Video:            []byte("video-bytes"),
		VideoContentType: "video/mp4",
		Audio:            []byte("audio-bytes"),
		AudioContentType: "audio/mpeg",
		PollInterval:     time.Millisecond,
	})
	require.NoError(t, err)
	require.Equal(t, Lipsync{ID: "ls_1", Bytes: []byte("synced-video"), ContentType: "video/mp4", DurationSeconds: 12.5}, synced)
	require.Equal(t, int32(2), polls.Load())
	require.Equal(t, int32(1), deletes.Load())
}

func TestCreateLipsyncWithoutAudioSendsVideoOnly(t *testing.T) {
	var server *httptest.Server
	server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost:
			require.NoError(t, r.ParseMultipartForm(1<<20))
			_, _, err := r.FormFile("audio_file")
			require.ErrorIs(t, err, http.ErrMissingFile)
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_2","status":"queued"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/lipsync/ls_2":
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_2","status":"completed","outputs":{"synced_video":"` + server.URL + `/out.mp4"}}`))
		case r.Method == http.MethodGet:
			_, _ = w.Write([]byte("synced"))
		case r.Method == http.MethodDelete:
			w.WriteHeader(http.StatusNoContent)
		}
	}))
	t.Cleanup(server.Close)

	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	synced, err := client.CreateLipsync(t.Context(), LipsyncRequest{Video: []byte("v"), VideoContentType: "video/mp4", PollInterval: time.Millisecond})
	require.NoError(t, err)
	require.Equal(t, []byte("synced"), synced.Bytes)
}

func TestCreateLipsyncReportsFailureAndDeletes(t *testing.T) {
	var deletes atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost:
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_3","status":"preparing"}`))
		case http.MethodGet:
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_3","status":"failed","error":{"code":"no_audio","message":"The video has no audio track.","retryable":false}}`))
		case http.MethodDelete:
			deletes.Add(1)
			w.WriteHeader(http.StatusNoContent)
		}
	}))
	t.Cleanup(server.Close)

	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	_, err = client.CreateLipsync(t.Context(), LipsyncRequest{Video: []byte("v"), PollInterval: time.Millisecond})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeValidation, typed.Code)
	require.Equal(t, "The video has no audio track.", typed.Message)
	require.Equal(t, int32(1), deletes.Load())
}

func TestCreateLipsyncDownloadsThroughCallerAndRefusesHTTP(t *testing.T) {
	signed := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost:
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_4","status":"preparing"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/lipsync/ls_4":
			_, _ = w.Write([]byte(`{"lipsync_id":"ls_4","status":"completed","duration_s":3,"outputs":{"synced_video":"` + signed + `"}}`))
		case r.Method == http.MethodDelete:
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(server.Close)
	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)

	var downloaded string
	signed = "https://cdn.example.com/out.mp4?sig=1"
	synced, err := client.CreateLipsync(t.Context(), LipsyncRequest{
		Video:        []byte("v"),
		PollInterval: time.Millisecond,
		Download: func(_ context.Context, signedURL string) ([]byte, error) {
			downloaded = signedURL
			return []byte("from-caller"), nil
		},
	})
	require.NoError(t, err)
	require.Equal(t, signed, downloaded)
	require.Equal(t, []byte("from-caller"), synced.Bytes)
	require.InDelta(t, 3.0, synced.DurationSeconds, 0)

	signed = "http://cdn.example.com/out.mp4"
	_, err = client.CreateLipsync(t.Context(), LipsyncRequest{
		Video:        []byte("v"),
		PollInterval: time.Millisecond,
		Download: func(context.Context, string) ([]byte, error) {
			t.Fatal("an http synced video URL must not be downloaded")
			return nil, nil
		},
	})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeInvalidResponse, typed.Code)
}

func TestCreateLipsyncRequiresVideo(t *testing.T) {
	client, err := NewClient(Config{APIKey: "test-key"})
	require.NoError(t, err)
	_, err = client.CreateLipsync(t.Context(), LipsyncRequest{})
	require.ErrorContains(t, err, "video is required")
}

func TestParseLipsyncFailure(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want LipsyncFailure
	}{
		{"guide shape", `{"code":"source_download_failed","message":"404","retryable":true}`, LipsyncFailure{Code: "source_download_failed", Message: "404", Retryable: true}},
		{"reference shape", `{"message_type":"error","error":"bad media"}`, LipsyncFailure{Message: "bad media"}},
		{"plain string", `"broken"`, LipsyncFailure{Message: "broken"}},
		{"unknown code", `{"code":"gpu_on_fire","message":"x"}`, LipsyncFailure{Code: "internal_error", Message: "x"}},
		{"null", `null`, LipsyncFailure{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, parseLipsyncFailure(json.RawMessage(tc.raw)))
		})
	}
}

func TestLipsyncFailureErrorCodes(t *testing.T) {
	require.Equal(t, ErrorCodeUpstreamUnavailable, lipsyncFailureError(json.RawMessage(`{"code":"internal_error","retryable":true}`), lipsyncPath).Code)
	require.Equal(t, ErrorCodeUpstream, lipsyncFailureError(json.RawMessage(`{"code":"internal_error","retryable":false}`), lipsyncPath).Code)
	require.Equal(t, ErrorCodeValidation, lipsyncFailureError(json.RawMessage(`{"code":"source_too_long"}`), lipsyncPath).Code)
	require.Equal(t, "ElevenLabs could not lipsync the video", lipsyncFailureError(nil, lipsyncPath).Message)
}

func TestCreateLipsyncKeepsACanceledJobThatCanBeContinued(t *testing.T) {
	for _, test := range []struct {
		name      string
		continued bool
		deletes   int32
	}{
		{"can be continued", true, 0},
		{"cannot be continued", false, 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			var deletes atomic.Int32
			ctx, cancel := context.WithCancel(t.Context())
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.Method {
				case http.MethodPost:
					_, _ = w.Write([]byte(`{"lipsync_id":"ls_5","status":"preparing"}`))
				case http.MethodGet:
					_, _ = w.Write([]byte(`{"lipsync_id":"ls_5","status":"processing"}`))
					cancel()
				case http.MethodDelete:
					deletes.Add(1)
				}
			}))
			t.Cleanup(server.Close)
			client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
			require.NoError(t, err)
			req := LipsyncRequest{Video: []byte("v"), PollInterval: time.Millisecond}
			var started string
			if test.continued {
				req.Started = func(id string) { started = id }
			}
			_, err = client.CreateLipsync(ctx, req)
			require.ErrorIs(t, err, context.Canceled)
			require.Equal(t, test.deletes, deletes.Load())
			if test.continued {
				require.Equal(t, "ls_5", started)
			}
		})
	}
}
