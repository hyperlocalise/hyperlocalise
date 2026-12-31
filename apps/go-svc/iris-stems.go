package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/elevenlabs"
)

// Stem separation splits a video or audio file into the voice and the
// background music, so Iris can keep the music under a dub or re-voice, or
// mute the speech under new subtitles. `stems: 6` splits the background
// further into drums, bass and the other instruments.

const (
	irisStemsTwo = 2
	irisStemsSix = 6

	irisStemVoice      = "voice"
	irisStemBackground = "background"
)

// irisStemVariation reads the request's `stems` (2 or 6) as an ElevenLabs
// stem variation. Without one it is the two-stem split.
func irisStemVariation(value any) (string, error) {
	var n int
	switch v := value.(type) {
	case nil:
		return elevenlabs.StemVariationTwo, nil
	case float64:
		if v != float64(int(v)) {
			return "", fmt.Errorf("stems takes 2 or 6")
		}
		n = int(v)
	case int:
		n = v
	case json.Number:
		parsed, err := v.Int64()
		if err != nil {
			return "", fmt.Errorf("stems takes 2 or 6")
		}
		n = int(parsed)
	default:
		return "", fmt.Errorf("stems takes 2 or 6")
	}
	switch n {
	case irisStemsTwo:
		return elevenlabs.StemVariationTwo, nil
	case irisStemsSix:
		return elevenlabs.StemVariationSix, nil
	default:
		return "", fmt.Errorf("stems takes 2 or 6")
	}
}

// generateStems returns one audio file per stem, each as long as the input:
// voice.mp3 and background.mp3 for the two-stem split.
func generateStems(ctx context.Context, client *elevenlabs.Client, req irisProviderRequest) ([]irisProviderOutput, error) {
	media, ok := firstInput(req.Inputs, "media", "audio", "video")
	if !ok {
		return nil, fmt.Errorf("media input is required")
	}
	variation, err := irisStemVariation(req.Fields["stems"])
	if err != nil {
		return nil, err
	}
	stems, err := client.SeparateStems(ctx, elevenlabs.StemSeparationRequest{
		Media:       media.Bytes,
		ContentType: media.ContentType,
		Variation:   variation,
	})
	if err != nil {
		return nil, err
	}
	two := variation == elevenlabs.StemVariationTwo
	outputs := make([]irisProviderOutput, 0, len(stems))
	seen := map[string]int{}
	for _, stem := range stems {
		name := irisStemName(stem.Name, two)
		seen[name]++
		if seen[name] > 1 {
			name = fmt.Sprintf("%s-%d", name, seen[name])
		}
		outputs = append(outputs, irisProviderOutput{
			Bytes:       stem.Audio.Bytes,
			Filename:    name + "." + irisAudioExtension(stem.Audio.ContentType),
			ContentType: defaultType(stem.Audio.ContentType, "audio/mpeg"),
		})
	}
	return withIrisMeterModel(outputs, "elevenlabs:"+variation), nil
}

// irisStemName names a stem the way Iris asks for it: the speech is always
// "voice"; in the two-stem split everything else is "background".
func irisStemName(name string, two bool) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	if strings.Contains(lower, "vocal") || strings.Contains(lower, "voice") || strings.Contains(lower, "speech") {
		return irisStemVoice
	}
	if two || lower == "" {
		return irisStemBackground
	}
	var b strings.Builder
	for _, r := range lower {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
		default:
			b.WriteRune('-')
		}
	}
	if out := strings.Trim(b.String(), "-"); out != "" {
		return out
	}
	return "stem"
}

func irisAudioExtension(contentType string) string {
	switch {
	case strings.Contains(contentType, "wav"):
		return "wav"
	case strings.Contains(contentType, "ogg"), strings.Contains(contentType, "opus"):
		return "ogg"
	case strings.Contains(contentType, "flac"):
		return "flac"
	case strings.Contains(contentType, "pcm"):
		return "pcm"
	default:
		return "mp3"
	}
}
