// Package previewbundle reads, validates and sanitizes portable HTML preview bundles
// (`.hlpreview.zip`, format version 1).
//
// A bundle is one screen at one viewport and locale: a zip archive with `manifest.json`,
// `index.html`, CSS, images, fonts and an optional fallback screenshot. Storybook
// captures and hand-authored bundles use the same format and go through the same code.
// The format does not depend on Storybook.
//
// Validate checks an archive against the limits, removes active content from the HTML
// and CSS, keeps only resource URLs that point at files in the archive and returns the
// sanitized files with a digest of the normalized content. Manual uploads and CI captures
// use the same validator.
package previewbundle

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"
)

const (
	// FormatName is the manifest's `format` value.
	FormatName = "hlpreview"
	// FormatVersion is the manifest version this package reads.
	FormatVersion = 1
	// ManifestPath is where the manifest sits in the archive.
	ManifestPath = "manifest.json"
	// EntryPath is the page the renderer opens.
	EntryPath = "index.html"
	// NodeAttribute marks an element that shows a string. Its value is a node ID from the
	// manifest's `nodes`.
	NodeAttribute = "data-hl-node"

	// DirectionLTR and DirectionRTL are the manifest's text directions.
	DirectionLTR = "ltr"
	DirectionRTL = "rtl"

	// DefaultVariant is the variant of a capture that names none.
	DefaultVariant = "default"

	maxManifestBytes = 2 * 1024 * 1024
	maxIDLen         = 512
	maxNodeIDLen     = 256
	maxKeyLen        = 2048
	maxSourcePathLen = 2048
	maxLocaleLen     = 35
	maxViewportSide  = 10_000
	maxNodes         = 5000
)

// SourceTypes lists the producers a manifest can name. `html` is a hand-authored bundle.
var SourceTypes = []string{"storybook", "html", "figma", "extension"}

// Manifest is `manifest.json`.
type Manifest struct {
	Format    string   `json:"format"`
	Version   int      `json:"version"`
	Source    Source   `json:"source"`
	Locale    string   `json:"locale"`
	Direction string   `json:"direction"`
	Viewport  Viewport `json:"viewport"`
	// Screenshot is the path of an optional fallback image in the archive.
	Screenshot string `json:"screenshot,omitempty"`
	Nodes      []Node `json:"nodes"`
	// CapturedAt is display metadata and is not part of the digest.
	CapturedAt string `json:"capturedAt,omitempty"`
	// Digest is optional in an upload. When present it must equal the computed digest.
	Digest string `json:"digest,omitempty"`
}

// Source names what produced the bundle and which screen it shows.
type Source struct {
	Type string `json:"type"`
	// ScreenID is stable across captures. For Storybook it is the story ID.
	ScreenID string `json:"screenId"`
	// Title is display metadata, such as the story's name.
	Title   string `json:"title,omitempty"`
	Variant string `json:"variant,omitempty"`
}

// Viewport is the CSS pixel size the screen was captured at.
type Viewport struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Node maps an element (`data-hl-node="<id>"`) to the string it shows. Several nodes can
// show the same key.
type Node struct {
	ID  string `json:"id"`
	Key string `json:"key"`
	// SourcePath is the file that holds the key, when the key is not unique in the project.
	SourcePath string `json:"sourcePath,omitempty"`
}

// parseManifest decodes and checks the manifest. Unknown fields are refused so a typo is
// reported instead of ignored.
func parseManifest(raw []byte) (Manifest, []Problem) {
	var manifest Manifest
	if len(raw) > maxManifestBytes {
		return manifest, []Problem{{Code: CodeManifestInvalid, Path: ManifestPath, Message: "manifest.json is larger than 2 MB"}}
	}
	if !utf8.Valid(raw) {
		return manifest, []Problem{{Code: CodeManifestInvalid, Path: ManifestPath, Message: "manifest.json is not UTF-8"}}
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&manifest); err != nil {
		return manifest, []Problem{{Code: CodeManifestInvalid, Path: ManifestPath, Message: "manifest.json is not valid: " + err.Error()}}
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return manifest, []Problem{{Code: CodeManifestInvalid, Path: ManifestPath, Message: "manifest.json has content after the manifest object"}}
	}
	return manifest, checkManifest(&manifest)
}

func checkManifest(m *Manifest) []Problem {
	var problems []Problem
	add := func(code, message string) {
		problems = append(problems, Problem{Code: code, Path: ManifestPath, Message: message})
	}
	if m.Format != FormatName {
		add(CodeManifestInvalid, fmt.Sprintf("format must be %q", FormatName))
	}
	if m.Version != FormatVersion {
		add(CodeVersionUnsupported, fmt.Sprintf("version %d is not supported; this server reads version %d", m.Version, FormatVersion))
		return problems
	}
	m.Source.Type = strings.TrimSpace(m.Source.Type)
	if !containsString(SourceTypes, m.Source.Type) {
		add(CodeManifestInvalid, "source.type must be one of "+strings.Join(SourceTypes, ", "))
	}
	m.Source.ScreenID = strings.TrimSpace(m.Source.ScreenID)
	if m.Source.ScreenID == "" || len(m.Source.ScreenID) > maxIDLen {
		add(CodeManifestInvalid, "source.screenId must be 1 to 512 bytes")
	}
	m.Source.Title = strings.TrimSpace(m.Source.Title)
	if len(m.Source.Title) > maxIDLen {
		add(CodeManifestInvalid, "source.title must be at most 512 bytes")
	}
	m.Source.Variant = strings.TrimSpace(m.Source.Variant)
	if m.Source.Variant == "" {
		m.Source.Variant = DefaultVariant
	}
	if len(m.Source.Variant) > maxIDLen {
		add(CodeManifestInvalid, "source.variant must be at most 512 bytes")
	}
	m.Locale = strings.TrimSpace(m.Locale)
	if m.Locale == "" || len(m.Locale) > maxLocaleLen {
		add(CodeManifestInvalid, "locale must be 1 to 35 bytes")
	}
	if m.Direction != DirectionLTR && m.Direction != DirectionRTL {
		add(CodeManifestInvalid, `direction must be "ltr" or "rtl"`)
	}
	if m.Viewport.Width < 1 || m.Viewport.Width > maxViewportSide ||
		m.Viewport.Height < 1 || m.Viewport.Height > maxViewportSide {
		add(CodeManifestInvalid, "viewport width and height must be between 1 and 10000")
	}
	if len(m.Nodes) > maxNodes {
		add(CodeManifestInvalid, "a bundle maps at most 5000 nodes")
	}
	seen := make(map[string]struct{}, len(m.Nodes))
	for i := range m.Nodes {
		node := &m.Nodes[i]
		node.ID = strings.TrimSpace(node.ID)
		node.Key = strings.TrimSpace(node.Key)
		node.SourcePath = strings.TrimSpace(node.SourcePath)
		if node.ID == "" || len(node.ID) > maxNodeIDLen {
			add(CodeManifestInvalid, fmt.Sprintf("nodes[%d].id must be 1 to 256 bytes", i))
			continue
		}
		if _, dup := seen[node.ID]; dup {
			add(CodeNodeDuplicate, fmt.Sprintf("node %q is mapped more than once", node.ID))
		}
		seen[node.ID] = struct{}{}
		if node.Key == "" || len(node.Key) > maxKeyLen {
			add(CodeManifestInvalid, fmt.Sprintf("node %q needs a key of 1 to 2048 bytes", node.ID))
		}
		if len(node.SourcePath) > maxSourcePathLen {
			add(CodeManifestInvalid, fmt.Sprintf("node %q has a sourcePath longer than 2048 bytes", node.ID))
		}
	}
	m.Screenshot = strings.TrimSpace(m.Screenshot)
	m.Digest = strings.TrimSpace(m.Digest)
	if m.Digest != "" && !digestPattern.MatchString(m.Digest) {
		add(CodeManifestInvalid, `digest must be "sha256:" followed by 64 lowercase hex digits`)
	}
	return problems
}

func containsString(values []string, value string) bool {
	for _, candidate := range values {
		if candidate == value {
			return true
		}
	}
	return false
}
