package visualcapture

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

// Limits of a capture and the values its columns hold.
const (
	MaxImageBytes  = 10 * 1024 * 1024
	MaxHTMLBytes   = 25 * 1024 * 1024
	MaxVideoBytes  = 200 * 1024 * 1024
	MaxOccurrences = 5000
	MaxIDLen       = 512
	MaxNodeIDLen   = 256
	MaxKeyLen      = 2048
	MaxLocaleLen   = 35
	MaxViewport    = 10_000
	// About 24 hours, which keeps millisecond offsets inside a Postgres integer.
	MaxDurationMs = 24 * 60 * 60 * 1000

	MediaImage = "image"
	MediaHTML  = "html"
	MediaVideo = "video"

	OccurrenceImageRegion = "image_region"
	OccurrenceHTMLNode    = "html_node"
	OccurrenceVideoRange  = "video_range"

	KeyNotFound  = "not_found"
	KeyAmbiguous = "ambiguous"

	maxTitleRunes = 256
	regionEpsilon = 1e-9
)

var sha256Pattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// assetContentTypes lists the content types each media type accepts, with
// the object name the bytes are stored under. HTML is a portable bundle (a zip archive).
// Video is MP4 only: it is the one container finalize can check (internal/mp4probe).
var assetContentTypes = map[string]map[string]string{
	MediaImage: {"image/png": "image.png", "image/jpeg": "image.jpg", "image/webp": "image.webp"},
	MediaHTML:  {"application/zip": "bundle.zip"},
	MediaVideo: {"video/mp4": "video.mp4"},
}

var assetMaxBytes = map[string]int64{
	MediaImage: MaxImageBytes,
	MediaHTML:  MaxHTMLBytes,
	MediaVideo: MaxVideoBytes,
}

var occurrenceKindForMedia = map[string]string{
	MediaImage: OccurrenceImageRegion,
	MediaHTML:  OccurrenceHTMLNode,
	MediaVideo: OccurrenceVideoRange,
}

// Sources lists what can produce a capture.
var Sources = map[string]struct{}{
	"storybook": {}, "upload": {}, "figma": {}, "extension": {}, "api": {},
}

// Viewport is the CSS pixel size a screen was captured at.
type Viewport struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Region is a box in percent of an image.
type Region struct {
	Left   float64 `json:"left"`
	Top    float64 `json:"top"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// Asset describes the bytes of a revision.
type Asset struct {
	MediaType     string `json:"mediaType"`
	ContentType   string `json:"contentType"`
	ContentSHA256 string `json:"contentSha256"`
	ByteSize      int64  `json:"byteSize"`
	DurationMs    *int   `json:"durationMs"`
}

// Occurrence names a string by key and, when the key is not
// unique in the project branch, by the source file path that holds it.
type Occurrence struct {
	Key        string  `json:"key"`
	SourcePath *string `json:"sourcePath"`
	Region     *Region `json:"region"`
	NodeID     *string `json:"nodeId"`
	StartMs    *int    `json:"startMs"`
	EndMs      *int    `json:"endMs"`
}

// RevisionInput is a new content of a capture, with the strings it shows.
type RevisionInput struct {
	Source               string       `json:"source"`
	SourceInstance       string       `json:"sourceInstance"`
	ScreenID             string       `json:"screenId"`
	Locale               string       `json:"locale"`
	Viewport             Viewport     `json:"viewport"`
	Variant              *string      `json:"variant"`
	Title                *string      `json:"title"`
	Asset                Asset        `json:"asset"`
	FallbackScreenshotID *string      `json:"fallbackScreenshotId"`
	Occurrences          []Occurrence `json:"occurrences"`
	// resizeCaptureID is the capture whose viewport height becomes this one's.
	resizeCaptureID string
}

// Capture is a stored screen.
type Capture struct {
	ID             string   `json:"id"`
	Source         string   `json:"source"`
	SourceInstance string   `json:"sourceInstance"`
	ScreenID       string   `json:"screenId"`
	Locale         string   `json:"locale"`
	Viewport       Viewport `json:"viewport"`
	Variant        string   `json:"variant"`
	Title          *string  `json:"title"`
}

// Revision is one content of a capture.
type Revision struct {
	ID                   string  `json:"id"`
	Revision             int     `json:"revision"`
	MediaType            string  `json:"mediaType"`
	ContentType          string  `json:"contentType"`
	Status               string  `json:"status"`
	FallbackScreenshotID *string `json:"fallbackScreenshotId"`
	DurationMs           *int    `json:"durationMs"`
	OccurrenceCount      int     `json:"occurrenceCount"`
}

// UnresolvedKey reports an occurrence the import could not bind.
// Index is the occurrence's position in the request.
type UnresolvedKey struct {
	Index       int      `json:"index"`
	Key         string   `json:"key"`
	SourcePath  *string  `json:"sourcePath"`
	Reason      string   `json:"reason"`
	SourcePaths []string `json:"sourcePaths,omitempty"`
}

// NormalizeRevision validates the request and fills defaults. It returns
// the object name the asset is stored under.
func NormalizeRevision(body *RevisionInput) (string, error) {
	invalid := func(message string) error {
		return failure(400, "invalid_project_payload", message)
	}
	body.Source = strings.TrimSpace(body.Source)
	if _, ok := Sources[body.Source]; !ok {
		return "", invalid("Capture source must be storybook, upload, figma, extension or api")
	}
	body.SourceInstance = strings.TrimSpace(body.SourceInstance)
	body.ScreenID = strings.TrimSpace(body.ScreenID)
	body.Locale = strings.TrimSpace(body.Locale)
	if body.SourceInstance == "" || len(body.SourceInstance) > MaxIDLen ||
		body.ScreenID == "" || len(body.ScreenID) > MaxIDLen {
		return "", invalid("A capture needs a sourceInstance and screenId of at most 512 bytes")
	}
	if body.Locale == "" || len(body.Locale) > MaxLocaleLen {
		return "", invalid("A capture needs a locale")
	}
	if body.Viewport.Width < 1 || body.Viewport.Width > MaxViewport ||
		body.Viewport.Height < 1 || body.Viewport.Height > MaxViewport {
		return "", invalid("Viewport width and height must be between 1 and 10000")
	}
	variant := "default"
	if body.Variant != nil {
		if trimmed := strings.TrimSpace(*body.Variant); trimmed != "" {
			variant = trimmed
		}
	}
	if len(variant) > MaxIDLen {
		return "", invalid("Variant must be at most 512 bytes")
	}
	body.Variant = &variant
	body.Title = trimmedTitle(body.Title)

	asset := &body.Asset
	asset.MediaType = strings.TrimSpace(asset.MediaType)
	contentTypes, ok := assetContentTypes[asset.MediaType]
	if !ok {
		return "", invalid("Asset mediaType must be image, html or video")
	}
	asset.ContentType = strings.ToLower(strings.TrimSpace(asset.ContentType))
	objectName, ok := contentTypes[asset.ContentType]
	if !ok {
		return "", failure(415, "visual_context_asset_unsupported_type", "Unsupported content type for this asset media type")
	}
	asset.ContentSHA256 = strings.ToLower(strings.TrimSpace(asset.ContentSHA256))
	if !sha256Pattern.MatchString(asset.ContentSHA256) {
		return "", invalid("Asset contentSha256 must be a hex SHA-256 digest")
	}
	if asset.ByteSize <= 0 || asset.ByteSize > assetMaxBytes[asset.MediaType] {
		return "", failure(413, "visual_context_upload_too_large", "The asset is empty or exceeds the size limit for its media type")
	}
	if asset.MediaType == MediaVideo {
		if asset.DurationMs == nil || *asset.DurationMs <= 0 || *asset.DurationMs > MaxDurationMs {
			return "", invalid("A video asset needs a positive durationMs")
		}
	} else if asset.DurationMs != nil {
		return "", invalid("Only video assets have a durationMs")
	}

	if len(body.Occurrences) > MaxOccurrences {
		return "", invalid("A revision has at most 5000 occurrences")
	}
	kind := occurrenceKindForMedia[asset.MediaType]
	for i := range body.Occurrences {
		if err := normalizeOccurrence(&body.Occurrences[i], kind, asset.DurationMs); err != nil {
			return "", err
		}
	}
	return objectName, nil
}

func normalizeOccurrence(occurrence *Occurrence, kind string, durationMs *int) error {
	invalid := func(message string) error {
		return failure(400, "invalid_project_payload", message)
	}
	occurrence.Key = strings.TrimSpace(occurrence.Key)
	if occurrence.Key == "" || len(occurrence.Key) > MaxKeyLen {
		return invalid("Each occurrence needs a key")
	}
	if occurrence.SourcePath != nil {
		path := strings.TrimSpace(*occurrence.SourcePath)
		if len(path) > 2048 {
			return invalid("Occurrence sourcePath is too long")
		}
		if path == "" {
			occurrence.SourcePath = nil
		} else {
			occurrence.SourcePath = &path
		}
	}
	hasRegion := occurrence.Region != nil
	hasNode := occurrence.NodeID != nil
	hasRange := occurrence.StartMs != nil || occurrence.EndMs != nil
	switch kind {
	case OccurrenceImageRegion:
		if !hasRegion || hasNode || hasRange {
			return invalid("Image occurrences need a region and nothing else")
		}
		return ValidateRegion(occurrence.Region)
	case OccurrenceHTMLNode:
		if !hasNode || hasRegion || hasRange {
			return invalid("HTML occurrences need a nodeId and nothing else")
		}
		node := strings.TrimSpace(*occurrence.NodeID)
		if node == "" || len(node) > MaxNodeIDLen {
			return invalid("Occurrence nodeId must be 1 to 256 bytes")
		}
		occurrence.NodeID = &node
	case OccurrenceVideoRange:
		if occurrence.StartMs == nil || occurrence.EndMs == nil || hasRegion || hasNode {
			return invalid("Video occurrences need startMs and endMs and nothing else")
		}
		if *occurrence.StartMs < 0 || *occurrence.EndMs <= *occurrence.StartMs ||
			(durationMs != nil && *occurrence.EndMs > *durationMs) {
			return invalid("Video occurrences need 0 <= startMs < endMs <= durationMs")
		}
	}
	return nil
}

// ValidateRegion refuses a box that does not fit in its image.
func ValidateRegion(region *Region) error {
	if region == nil {
		return nil
	}
	if region.Left < 0 || region.Left > 100 || region.Top < 0 || region.Top > 100 ||
		region.Width <= 0 || region.Width > 100 || region.Height <= 0 || region.Height > 100 ||
		region.Left+region.Width > 100+regionEpsilon ||
		region.Top+region.Height > 100+regionEpsilon {
		return failure(400, "invalid_project_payload", "Invalid screenshot marker")
	}
	return nil
}

func trimmedTitle(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if utf8.RuneCountInString(trimmed) > maxTitleRunes {
		trimmed = strings.TrimSpace(string([]rune(trimmed)[:maxTitleRunes]))
	}
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
