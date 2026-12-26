package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/elevenlabs"
	"github.com/stretchr/testify/require"
)

func irisStemArchive(t *testing.T, files map[string]string) []byte {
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

func TestGenerateElevenLabsStemSeparation(t *testing.T) {
	var variation string
	archives := map[string][]byte{
		elevenlabs.StemVariationTwo: irisStemArchive(t, map[string]string{"vocals.mp3": "voice", "instrumental.mp3": "music"}),
		elevenlabs.StemVariationSix: irisStemArchive(t, map[string]string{"vocals.mp3": "voice", "drums.mp3": "drums", "Other Instruments.mp3": "other"}),
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/v1/music/stem-separation", r.URL.Path)
		require.NoError(t, r.ParseMultipartForm(1<<20))
		variation = r.FormValue("stem_variation_id")
		_, _ = w.Write(archives[variation])
	}))
	t.Cleanup(server.Close)
	client, err := elevenlabs.NewClientWithHTTPClient(elevenlabs.Config{APIKey: "k", BaseURL: server.URL}, server.Client())
	require.NoError(t, err)
	model, ok := irisModelByID("elevenlabs-stem-separation")
	require.True(t, ok)
	media := []irisProviderInput{{Role: "media", Bytes: []byte("clip"), ContentType: "video/mp4"}}

	outputs, err := generateElevenLabs(t.Context(), client, nil, irisProviderRequest{Model: model, Inputs: media})
	require.NoError(t, err)
	require.Equal(t, elevenlabs.StemVariationTwo, variation)
	require.Equal(t, []irisProviderOutput{
		{Bytes: []byte("music"), Filename: "background.mp3", ContentType: "audio/mpeg", MeterModel: "elevenlabs:" + elevenlabs.StemVariationTwo},
		{Bytes: []byte("voice"), Filename: "voice.mp3", ContentType: "audio/mpeg"},
	}, outputs)

	outputs, err = generateElevenLabs(t.Context(), client, nil, irisProviderRequest{Model: model, Inputs: media, Fields: irisGenerateRequest{"stems": float64(6)}})
	require.NoError(t, err)
	require.Equal(t, elevenlabs.StemVariationSix, variation)
	names := make([]string, 0, len(outputs))
	for _, output := range outputs {
		names = append(names, output.Filename)
	}
	require.Equal(t, []string{"other-instruments.mp3", "drums.mp3", "voice.mp3"}, names)

	_, err = generateElevenLabs(t.Context(), client, nil, irisProviderRequest{Model: model})
	require.ErrorContains(t, err, "media input is required")
}

func TestIrisStemName(t *testing.T) {
	require.Equal(t, "voice", irisStemName("Vocals", true))
	require.Equal(t, "voice", irisStemName("vocals", false))
	require.Equal(t, "background", irisStemName("instrumental", true))
	require.Equal(t, "bass", irisStemName("bass", false))
	require.Equal(t, "stem", irisStemName("!!", false))
}
