package elevenlabs

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func stemArchive(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	writer := zip.NewWriter(&buf)
	for name, body := range files {
		w, err := writer.Create(name)
		require.NoError(t, err)
		_, err = w.Write([]byte(body))
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())
	return buf.Bytes()
}

func TestSeparateStemsUploadsMediaAndUnzipsStems(t *testing.T) {
	archive := stemArchive(t, map[string]string{
		"stems/vocals.mp3":       "voice",
		"stems/instrumental.mp3": "music",
		"__MACOSX/._vocals.mp3":  "junk",
		"stems/readme.txt":       "ignored",
	})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "test-key", r.Header.Get("xi-api-key"))
		require.Equal(t, http.MethodPost, r.Method)
		require.Equal(t, "/v1/music/stem-separation", r.URL.Path)
		require.Equal(t, "mp3_44100_128", r.URL.Query().Get("output_format"))
		require.NoError(t, r.ParseMultipartForm(1<<20))
		require.Equal(t, "two_stems_v1", r.FormValue("stem_variation_id"))
		file, _, err := r.FormFile("file")
		require.NoError(t, err)
		body, _ := io.ReadAll(file)
		require.Equal(t, "mix-bytes", string(body))
		w.Header().Set("Content-Type", "application/zip")
		_, _ = w.Write(archive)
	}))
	t.Cleanup(server.Close)

	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	stems, err := client.SeparateStems(t.Context(), StemSeparationRequest{Media: []byte("mix-bytes"), ContentType: "audio/mpeg"})
	require.NoError(t, err)
	require.Equal(t, []Stem{
		{Name: "instrumental", Audio: Audio{Bytes: []byte("music"), ContentType: "audio/mpeg"}},
		{Name: "vocals", Audio: Audio{Bytes: []byte("voice"), ContentType: "audio/mpeg"}},
	}, stems)
}

func TestSeparateStemsSendsSixStemVariation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseMultipartForm(1<<20))
		require.Equal(t, "six_stems_v1", r.FormValue("stem_variation_id"))
		_, _ = w.Write(stemArchive(t, map[string]string{"drums.wav": "drums"}))
	}))
	t.Cleanup(server.Close)

	client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	stems, err := client.SeparateStems(t.Context(), StemSeparationRequest{Media: []byte("mix"), Variation: StemVariationSix})
	require.NoError(t, err)
	require.Equal(t, []Stem{{Name: "drums", Audio: Audio{Bytes: []byte("drums"), ContentType: "audio/wav"}}}, stems)
}

func TestSeparateStemsRejectsBadInputAndResponses(t *testing.T) {
	client, err := NewClient(Config{APIKey: "test-key"})
	require.NoError(t, err)
	_, err = client.SeparateStems(t.Context(), StemSeparationRequest{})
	require.ErrorContains(t, err, "media is required")
	_, err = client.SeparateStems(t.Context(), StemSeparationRequest{Media: []byte("mix"), Variation: "four"})
	require.ErrorContains(t, err, "stem variation")

	responses := map[string][]byte{
		"not a zip": []byte("nope"),
		"no audio":  stemArchive(t, map[string]string{"notes.txt": "x"}),
	}
	for name, body := range responses {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write(body)
			}))
			t.Cleanup(server.Close)
			client, err := NewClientWithHTTPClient(Config{APIKey: "test-key", BaseURL: server.URL}, server.Client())
			require.NoError(t, err)
			_, err = client.SeparateStems(t.Context(), StemSeparationRequest{Media: []byte("mix")})
			var apiErr *Error
			require.ErrorAs(t, err, &apiErr)
			require.Equal(t, ErrorCodeInvalidResponse, apiErr.Code)
		})
	}
}
