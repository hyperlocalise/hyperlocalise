package elevenlabs

import (
	"archive/zip"
	"bytes"
	"context"
	"io"
	"mime"
	"net/url"
	"path"
	"sort"
	"strings"
)

const (
	stemSeparationPath = "/v1/music/stem-separation"

	// StemVariationTwo splits the audio into vocals and everything else.
	StemVariationTwo = "two_stems_v1"
	// StemVariationSix splits the audio into vocals, drums, bass and other
	// instruments.
	StemVariationSix = "six_stems_v1"

	// maxStemArchiveBytes bounds what one stem may unpack to, so a hostile or
	// broken archive cannot exhaust memory.
	maxStemArchiveBytes = 1 << 30
)

// StemSeparationRequest splits a song or a mix into its stems.
type StemSeparationRequest struct {
	Media       []byte
	ContentType string
	// Variation is StemVariationTwo (the default) or StemVariationSix.
	Variation    string
	OutputFormat string
}

// Stem is one part of a separated mix. Name is the stem's file name in the
// archive ElevenLabs returns, without its extension (for example "vocals").
type Stem struct {
	Name  string
	Audio Audio
}

// SeparateStems splits the media into its stems, each as long as the media.
func (c *Client) SeparateStems(ctx context.Context, req StemSeparationRequest) ([]Stem, error) {
	if len(req.Media) == 0 {
		return nil, newError(ErrorCodeValidation, "media is required", stemSeparationPath, 0)
	}
	variation := firstNonEmpty(req.Variation, StemVariationTwo)
	if variation != StemVariationTwo && variation != StemVariationSix {
		return nil, newError(ErrorCodeValidation, "stem variation must be "+StemVariationTwo+" or "+StemVariationSix, stemSeparationPath, 0)
	}
	fields := url.Values{"stem_variation_id": {variation}}
	query := url.Values{}
	query.Set("output_format", firstNonEmpty(req.OutputFormat, defaultOutputFormat))
	body, _, err := c.doMultipart(ctx, stemSeparationPath, query, fields, "file", req.Media, req.ContentType)
	if err != nil {
		return nil, err
	}
	stems, err := unzipStems(body)
	if err != nil {
		return nil, err
	}
	if len(stems) == 0 {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned no stems", stemSeparationPath, 0)
	}
	return stems, nil
}

// unzipStems reads each audio file of the archive as a stem, by name.
func unzipStems(archive []byte) ([]Stem, error) {
	reader, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if err != nil {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an unreadable stem archive", stemSeparationPath, 0)
	}
	stems := make([]Stem, 0, len(reader.File))
	for _, file := range reader.File {
		if file.FileInfo().IsDir() {
			continue
		}
		base := path.Base(file.Name)
		if strings.HasPrefix(base, ".") || strings.HasPrefix(file.Name, "__MACOSX/") {
			continue
		}
		ext := strings.ToLower(path.Ext(base))
		contentType := stemContentType(ext)
		if contentType == "" {
			continue
		}
		raw, err := readZipFile(file)
		if err != nil {
			return nil, err
		}
		if len(raw) == 0 {
			continue
		}
		stems = append(stems, Stem{
			Name:  strings.TrimSuffix(base, path.Ext(base)),
			Audio: Audio{Bytes: raw, ContentType: contentType},
		})
	}
	sort.SliceStable(stems, func(i, j int) bool { return stems[i].Name < stems[j].Name })
	return stems, nil
}

func readZipFile(file *zip.File) ([]byte, error) {
	rc, err := file.Open()
	if err != nil {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an unreadable stem", stemSeparationPath, 0)
	}
	defer func() { _ = rc.Close() }()
	raw, err := io.ReadAll(io.LimitReader(rc, maxStemArchiveBytes+1))
	if err != nil {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an unreadable stem", stemSeparationPath, 0)
	}
	if len(raw) > maxStemArchiveBytes {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned a stem that is too large", stemSeparationPath, 0)
	}
	return raw, nil
}

func stemContentType(ext string) string {
	switch ext {
	case ".mp3":
		return "audio/mpeg"
	case ".wav":
		return "audio/wav"
	case ".opus", ".ogg":
		return "audio/ogg"
	case ".flac":
		return "audio/flac"
	case ".pcm":
		return "audio/pcm"
	}
	if contentType := mime.TypeByExtension(ext); strings.HasPrefix(contentType, "audio/") {
		return contentType
	}
	return ""
}
