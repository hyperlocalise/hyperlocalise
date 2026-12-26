package previewbundle

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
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

	// archive is Files zipped, as Archive returns it.
	archive []byte
}

// ReadManifest reads and checks only the manifest of an archive, for a caller that has to
// register a bundle before it runs Validate. It does not vouch for the rest of the archive.
// A manifest it cannot read is a *ValidationError.
func ReadManifest(raw []byte, limits Limits) (Manifest, error) {
	problems := &problemList{}
	if int64(len(raw)) > limits.MaxArchiveBytes {
		problems.addf(CodeArchiveTooLarge, "", "the archive is %d bytes; the limit is %d", len(raw), limits.MaxArchiveBytes)
		return Manifest{}, invalid(problems)
	}
	reader, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		problems.addf(CodeArchiveInvalid, "", "the upload is not a readable zip archive")
		return Manifest{}, invalid(problems)
	}
	for _, entry := range reader.File {
		if entry.Name != ManifestPath {
			continue
		}
		data, err := readEntry(entry, maxManifestBytes)
		if err != nil {
			problems.addf(CodeManifestInvalid, ManifestPath, "manifest.json cannot be read: %s", err.Error())
			return Manifest{}, invalid(problems)
		}
		manifest, manifestProblems := parseManifest(data)
		problems.add(manifestProblems...)
		if !problems.empty() {
			return Manifest{}, invalid(problems)
		}
		return manifest, nil
	}
	checkRoot(nil, problems)
	return Manifest{}, invalid(problems)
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
	result := &Result{Manifest: manifest, Digest: digest, Files: sanitized, Warnings: warnings.list()}
	// The limits apply to the upload, but the editor loads the sanitized copy and checks
	// the same limits. Sanitizing adds bytes and the copy may compress less well than the
	// upload, so check the copy too: a bundle accepted here must load there.
	var expanded int64
	for _, data := range sanitized {
		expanded += int64(len(data))
	}
	if expanded > limits.MaxExpandedBytes {
		problems.addf(CodeExpandedTooLarge, "", "the sanitized files add up to %d bytes; the limit is %d", expanded, limits.MaxExpandedBytes)
		return nil, invalid(problems)
	}
	archive, err := writeArchive(sanitized)
	if err != nil {
		return nil, fmt.Errorf("write archive: %w", err)
	}
	if int64(len(archive)) > limits.MaxArchiveBytes {
		problems.addf(CodeArchiveTooLarge, "", "the sanitized archive is %d bytes; the limit is %d", len(archive), limits.MaxArchiveBytes)
		return nil, invalid(problems)
	}
	result.archive = archive
	return result, nil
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

// Archive returns the sanitized files as a zip with entries in path order and fixed
// timestamps. Validate has checked its size against the limits.
func (r *Result) Archive() ([]byte, error) {
	if r.archive != nil {
		return r.archive, nil
	}
	return writeArchive(r.Files)
}

// writeArchive zips files at the best Deflate level, so the stored copy stays as close
// as it can to the size of an upload compressed at a high setting.
func writeArchive(files map[string][]byte) ([]byte, error) {
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	writer.RegisterCompressor(zip.Deflate, func(w io.Writer) (io.WriteCloser, error) {
		return flate.NewWriter(w, flate.BestCompression)
	})
	paths := make([]string, 0, len(files))
	for name := range files {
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
		if _, err := entry.Write(files[name]); err != nil {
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
