package glossarypicture

import (
	"bytes"
	"image"
	"image/png"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNew(t *testing.T) {
	var body bytes.Buffer
	require.NoError(t, png.Encode(&body, image.NewRGBA(image.Rect(0, 0, 1, 1))))
	content := body.Bytes()

	for given, want := range map[string]string{
		"pump.png": "pump.png", " C:\\Pictures\\pump.png ": "pump.png", "../../pump.png": "pump.png",
		"pump": "pump.png", "": "picture.png", "/": "picture.png",
	} {
		picture, err := New(given, content)
		require.NoError(t, err)
		require.Equal(t, want, picture.Filename, given)
		require.Equal(t, "image/png", picture.ContentType)
	}

	_, err := New("pump.png", nil)
	require.ErrorIs(t, err, ErrTooLarge)
	_, err = New("pump.png", append(content, make([]byte, MaxBytes)...))
	require.ErrorIs(t, err, ErrTooLarge)
	for _, other := range []string{`<svg xmlns="http://www.w3.org/2000/svg"/>`, "GIF89a", "text"} {
		_, err = New("pump.png", []byte(other))
		require.ErrorIs(t, err, ErrUnsupported, "the name does not decide the type")
	}
}

func TestIsFileID(t *testing.T) {
	require.True(t, IsFileID("file_7f1c1c0e-6a0f-4b43-9d2e-0a5a3a2f4d11"))
	for _, other := range []string{"", "file_", "file_pump.png", "https://example.com/pump.png", "7f1c1c0e-6a0f-4b43-9d2e-0a5a3a2f4d11"} {
		require.False(t, IsFileID(other), other)
	}
}
