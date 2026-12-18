package previewbundle

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"time"
)

var digestPattern = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)

// Result is a bundle that passed validation.
type Result struct {
	// Manifest is normalized: trimmed, with the default variant filled in and Digest set.
	Manifest Manifest
	// Digest identifies the normalized content (see Digest).
	Digest string
	// Files are the sanitized files by archive path, manifest.json included.
	Files map[string][]byte
	// Warnings list content that was removed, such as external URLs and event handlers.
	Warnings []Problem
}

// Validate checks a `.hlpreview.zip` archive and returns its sanitized content. Any
// problem refuses the whole bundle with a *ValidationError that lists them all.
func Validate(raw []byte, limits Limits) (*Result, error) {
	problems, warnings := &problemList{}, &problemList{}
	files := readArchive(raw, limits, problems, warnings)
	if files == nil || !problems.empty() {
		return nil, invalid(problems)
	}
	checkRoot(files, problems)
	if !problems.empty() {
		return nil, invalid(problems)
	}
	manifest, manifestProblems := parseManifest(files[ManifestPath].data)
	problems.add(manifestProblems...)
	entry, hasEntry := files[EntryPath]
	if !hasEntry {
		problems.addf(CodeEntryMissing, EntryPath, "the archive has no index.html at its root")
	}
	if !problems.empty() {
		return nil, invalid(problems)
	}
	if manifest.Screenshot != "" {
		if shot, ok := files[manifest.Screenshot]; !ok || shot.kind != kindImage {
			problems.addf(CodeScreenshotInvalid, ManifestPath, "screenshot %q must be a PNG, JPEG, GIF, WebP or AVIF image in the archive", manifest.Screenshot)
		}
	}

	resolver := &resolver{files: files, problems: problems, warnings: warnings}
	css := &cssSanitizer{resolver: resolver}
	sanitized := make(map[string][]byte, len(files))
	for _, name := range sortedPaths(files) {
		file := files[name]
		switch file.kind {
		case kindCSS:
			sanitized[name] = []byte(css.sanitize(string(file.data), name, dirOf(name)))
		case kindImage, kindFont:
			sanitized[name] = file.data
		}
	}
	page, nodes, ok := sanitizeHTML(entry.data, resolver, css)
	if ok {
		sanitized[EntryPath] = page
		for _, node := range manifest.Nodes {
			switch count := nodes[node.ID]; {
			case count == 0:
				problems.addf(CodeNodeMissing, EntryPath, "node %q (key %q) has no element with %s=%q", node.ID, node.Key, NodeAttribute, node.ID)
			case count > 1:
				problems.addf(CodeNodeDuplicate, EntryPath, "node %q is on %d elements; give each element its own node ID", node.ID, count)
			}
		}
	}

	raws := make(map[string][]byte, len(files))
	for name, file := range files {
		if name != ManifestPath {
			raws[name] = file.data
		}
	}
	digest := Digest(manifest, raws)
	if manifest.Digest != "" && manifest.Digest != digest {
		problems.addf(CodeDigestMismatch, ManifestPath, "the manifest's digest does not match its content; the content's digest is %s", digest)
	}
	if !problems.empty() {
		return nil, invalid(problems)
	}
	// The digest names the upload's content. The published manifest leaves it out: its
	// files are the sanitized ones, which would not match it.
	published := manifest
	published.Digest = ""
	manifest.Digest = digest
	encoded, err := json.MarshalIndent(published, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("encode manifest: %w", err)
	}
	sanitized[ManifestPath] = append(encoded, '\n')
	return &Result{Manifest: manifest, Digest: digest, Files: sanitized, Warnings: warnings.list()}, nil
}

func invalid(problems *problemList) error {
	return &ValidationError{Problems: problems.list()}
}

type digestFile struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
}

type digestInput struct {
	Format     string       `json:"format"`
	Version    int          `json:"version"`
	Source     Source       `json:"source"`
	Locale     string       `json:"locale"`
	Direction  string       `json:"direction"`
	Viewport   Viewport     `json:"viewport"`
	Screenshot string       `json:"screenshot"`
	Nodes      []Node       `json:"nodes"`
	Files      []digestFile `json:"files"`
}

// Digest identifies a bundle's content: the manifest without capturedAt and digest, the
// nodes in ID order, and the SHA-256 of every other file as packaged, in path order. Two
// captures of an unchanged screen get the same digest whatever their timestamps or zip
// settings, so a client can skip the upload. files holds every archive file except
// manifest.json; the manifest must already be normalized, as Validate returns it.
func Digest(manifest Manifest, files map[string][]byte) string {
	nodes := append([]Node(nil), manifest.Nodes...)
	sort.Slice(nodes, func(i, j int) bool {
		if nodes[i].ID != nodes[j].ID {
			return nodes[i].ID < nodes[j].ID
		}
		return nodes[i].Key < nodes[j].Key
	})
	input := digestInput{
		Format: manifest.Format, Version: manifest.Version, Source: manifest.Source,
		Locale: manifest.Locale, Direction: manifest.Direction, Viewport: manifest.Viewport,
		Screenshot: manifest.Screenshot, Nodes: nodes, Files: make([]digestFile, 0, len(files)),
	}
	if input.Nodes == nil {
		input.Nodes = []Node{}
	}
	paths := make([]string, 0, len(files))
	for name := range files {
		if name != ManifestPath && !isIgnoredEntry(name) {
			paths = append(paths, name)
		}
	}
	sort.Strings(paths)
	for _, name := range paths {
		sum := sha256.Sum256(files[name])
		input.Files = append(input.Files, digestFile{Path: name, SHA256: hex.EncodeToString(sum[:])})
	}
	encoded, err := json.Marshal(input)
	if err != nil {
		// Strings and ints always encode.
		panic(err)
	}
	sum := sha256.Sum256(encoded)
	return "sha256:" + hex.EncodeToString(sum[:])
}

// IsDigest reports whether value has the form Digest returns.
func IsDigest(value string) bool {
	return digestPattern.MatchString(value)
}

// zipEpoch is the modification time of every entry, so the same content gives the same
// archive bytes.
var zipEpoch = time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC)

// Archive writes the sanitized files as a zip with entries in path order and fixed
// timestamps.
func (r *Result) Archive() ([]byte, error) {
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	paths := make([]string, 0, len(r.Files))
	for name := range r.Files {
		paths = append(paths, name)
	}
	sort.Strings(paths)
	for _, name := range paths {
		header := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: zipEpoch}
		header.SetMode(0o644)
		entry, err := writer.CreateHeader(header)
		if err != nil {
			return nil, err
		}
		if _, err := entry.Write(r.Files[name]); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func sortedPaths(files map[string]*archiveFile) []string {
	paths := make([]string, 0, len(files))
	for name := range files {
		paths = append(paths, name)
	}
	sort.Strings(paths)
	return paths
}
