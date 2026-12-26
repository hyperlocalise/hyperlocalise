package previewbundle

import (
	"archive/zip"
	"bytes"
	"errors"
	"io"
	"io/fs"
	"path"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Limits bounds what an archive may hold. Sizes are in bytes.
type Limits struct {
	// MaxArchiveBytes is the compressed size of the upload.
	MaxArchiveBytes int64
	// MaxExpandedBytes is the sum of every entry's uncompressed size.
	MaxExpandedBytes int64
	// MaxEntryBytes is one entry's uncompressed size.
	MaxEntryBytes int64
	// MaxEntries counts files and directories.
	MaxEntries int
	// MaxCompressionRatio refuses entries that expand more than this many times, once
	// they are larger than compressionRatioFloor.
	MaxCompressionRatio int64
}

const (
	defaultMaxArchiveBytes  = 25 * 1024 * 1024
	defaultMaxExpandedBytes = 50 * 1024 * 1024
	defaultMaxEntryBytes    = 20 * 1024 * 1024
	defaultMaxEntries       = 2000
	defaultMaxRatio         = 100
	// Small text files compress very well, so the ratio applies only above this size.
	compressionRatioFloor = 1024 * 1024
	maxPathLen            = 512
	maxPathDepth          = 16
)

// DefaultLimits are the limits the service applies.
func DefaultLimits() Limits {
	return Limits{
		MaxArchiveBytes:     defaultMaxArchiveBytes,
		MaxExpandedBytes:    defaultMaxExpandedBytes,
		MaxEntryBytes:       defaultMaxEntryBytes,
		MaxEntries:          defaultMaxEntries,
		MaxCompressionRatio: defaultMaxRatio,
	}
}

type fileKind int

const (
	kindUnknown fileKind = iota
	kindManifest
	kindHTML
	kindCSS
	kindImage
	kindFont
)

func (k fileKind) String() string {
	switch k {
	case kindManifest:
		return "manifest"
	case kindHTML:
		return "HTML page"
	case kindCSS:
		return "stylesheet"
	case kindImage:
		return "image"
	case kindFont:
		return "font"
	default:
		return "file"
	}
}

var extensionKinds = map[string]fileKind{
	".css":   kindCSS,
	".png":   kindImage,
	".jpg":   kindImage,
	".jpeg":  kindImage,
	".gif":   kindImage,
	".webp":  kindImage,
	".avif":  kindImage,
	".woff":  kindFont,
	".woff2": kindFont,
	".ttf":   kindFont,
	".otf":   kindFont,
}

// supportedTypesMessage is shown when an entry has an extension the format does not take.
const supportedTypesMessage = "a bundle holds manifest.json, index.html, .css, .png, .jpg, .gif, .webp, .avif, .woff, .woff2, .ttf and .otf files"

// archiveFile is one regular file read from the archive.
type archiveFile struct {
	path string
	kind fileKind
	data []byte
}

// readArchive opens the zip and returns its regular files by path. Problems with the
// archive itself stop the read; problems with single entries are collected.
func readArchive(raw []byte, limits Limits, problems, warnings *problemList) map[string]*archiveFile {
	if int64(len(raw)) > limits.MaxArchiveBytes {
		problems.addf(CodeArchiveTooLarge, "", "the archive is %d bytes; the limit is %d", len(raw), limits.MaxArchiveBytes)
		return nil
	}
	reader, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		problems.addf(CodeArchiveInvalid, "", "the upload is not a readable zip archive")
		return nil
	}
	if len(reader.File) > limits.MaxEntries {
		problems.addf(CodeTooManyEntries, "", "the archive has %d entries; the limit is %d", len(reader.File), limits.MaxEntries)
		return nil
	}
	files := make(map[string]*archiveFile, len(reader.File))
	folded := make(map[string]string, len(reader.File))
	var expanded int64
	entries := append([]*zip.File(nil), reader.File...)
	sort.SliceStable(entries, func(i, j int) bool { return entries[i].Name < entries[j].Name })
	for _, entry := range entries {
		name := entry.Name
		if isIgnoredEntry(name) {
			warnings.addf(CodeEntryIgnored, name, "operating system metadata is left out of the bundle")
			continue
		}
		mode := entry.Mode()
		if mode&fs.ModeSymlink != 0 {
			problems.addf(CodeSymlink, name, "symbolic links are not allowed; add the file itself")
			continue
		}
		isDir := mode.IsDir() || strings.HasSuffix(name, "/")
		if message := checkEntryPath(strings.TrimSuffix(name, "/")); message != "" {
			problems.addf(CodePathInvalid, name, "%s", message)
			continue
		}
		if isDir {
			continue
		}
		if !mode.IsRegular() {
			problems.addf(CodeEntryUnsupported, name, "only regular files and directories are allowed")
			continue
		}
		if entry.Flags&0x1 != 0 {
			problems.addf(CodeEntryUnsupported, name, "encrypted entries are not supported")
			continue
		}
		if entry.Method != zip.Store && entry.Method != zip.Deflate {
			problems.addf(CodeEntryUnsupported, name, "entries must be stored or deflated")
			continue
		}
		lower := strings.ToLower(name)
		if previous, dup := folded[lower]; dup {
			problems.addf(CodeEntryDuplicate, name, "the archive already has %s; paths must differ by more than letter case", previous)
			continue
		}
		folded[lower] = name
		kind := kindForPath(name)
		if kind == kindUnknown && (path.Base(name) == ManifestPath || path.Base(name) == EntryPath) {
			problems.addf(CodeNestedRoot, name, "manifest.json and index.html must be at the root of the archive; zip the folder's contents, not the folder")
			continue
		}
		if kind == kindUnknown {
			if strings.EqualFold(path.Ext(name), ".svg") {
				problems.addf(CodeFileTypeUnsupported, name, "SVG files can carry scripts and are not supported; export the image as PNG or WebP, or inline it in index.html")
			} else if strings.EqualFold(path.Ext(name), ".html") || strings.EqualFold(path.Ext(name), ".htm") {
				problems.addf(CodeFileTypeUnsupported, name, "a bundle is one page: only index.html is allowed")
			} else {
				problems.addf(CodeFileTypeUnsupported, name, "%s", supportedTypesMessage)
			}
			continue
		}
		if entry.UncompressedSize64 > uint64(limits.MaxEntryBytes) {
			problems.addf(CodeEntryTooLarge, name, "the file is %d bytes; the limit is %d", entry.UncompressedSize64, limits.MaxEntryBytes)
			continue
		}
		data, readErr := readEntry(entry, limits.MaxEntryBytes)
		if readErr != nil {
			if errors.Is(readErr, errEntryTooLarge) {
				problems.addf(CodeEntryTooLarge, name, "the file is larger than %d bytes", limits.MaxEntryBytes)
			} else {
				problems.addf(CodeArchiveInvalid, name, "the entry cannot be read: %s", readErr.Error())
			}
			continue
		}
		size := int64(len(data))
		if size > compressionRatioFloor && size > int64(entry.CompressedSize64)*limits.MaxCompressionRatio {
			problems.addf(CodeCompressionRatio, name, "the file expands more than %d times", limits.MaxCompressionRatio)
			continue
		}
		expanded += size
		if expanded > limits.MaxExpandedBytes {
			problems.addf(CodeExpandedTooLarge, "", "the files add up to more than %d bytes", limits.MaxExpandedBytes)
			return nil
		}
		if message := checkContent(kind, data); message != "" {
			code := CodeContentMismatch
			if kind == kindHTML || kind == kindCSS || kind == kindManifest {
				code = CodeNotUTF8
			}
			problems.addf(code, name, "%s", message)
			continue
		}
		files[name] = &archiveFile{path: name, kind: kind, data: data}
	}
	return files
}

var errEntryTooLarge = errors.New("entry too large")

// readEntry reads at most limit bytes. The zip reader checks the CRC once the entry is
// read to the end.
func readEntry(entry *zip.File, limit int64) ([]byte, error) {
	reader, err := entry.Open()
	if err != nil {
		return nil, err
	}
	defer func() { _ = reader.Close() }()
	data, err := io.ReadAll(io.LimitReader(reader, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errEntryTooLarge
	}
	return data, nil
}

// isIgnoredEntry is metadata macOS adds when it zips a folder.
func isIgnoredEntry(name string) bool {
	return strings.HasPrefix(name, "__MACOSX/") || path.Base(name) == ".DS_Store"
}

// checkEntryPath returns why a path is refused, or "". A path is relative, uses forward
// slashes, has no `.` or `..` segments and no characters a file system or URL would read
// differently.
func checkEntryPath(name string) string {
	switch {
	case name == "":
		return "the entry has no name"
	case len(name) > maxPathLen:
		return "the path is longer than 512 bytes"
	case !utf8.ValidString(name):
		return "the path is not UTF-8"
	case strings.HasPrefix(name, "/"):
		return "absolute paths are not allowed"
	case strings.Contains(name, `\`):
		return "use forward slashes in paths"
	}
	for _, r := range name {
		if unicode.IsControl(r) || r == ':' || r == '?' || r == '#' || r == '%' {
			return "the path has a character that is not allowed (control characters, :, ?, # or %)"
		}
	}
	segments := strings.Split(name, "/")
	if len(segments) > maxPathDepth {
		return "the path is nested more than 16 folders deep"
	}
	for _, segment := range segments {
		switch segment {
		case "":
			return "the path has an empty segment"
		case ".", "..":
			return "paths may not contain . or .. segments"
		}
	}
	return ""
}

func kindForPath(name string) fileKind {
	switch name {
	case ManifestPath:
		return kindManifest
	case EntryPath:
		return kindHTML
	}
	return extensionKinds[strings.ToLower(path.Ext(name))]
}

// checkContent returns why the bytes do not match the file's type, or "".
func checkContent(kind fileKind, data []byte) string {
	switch kind {
	case kindManifest, kindHTML, kindCSS:
		if !utf8.Valid(data) {
			return "the file must be UTF-8 text"
		}
	case kindImage:
		if !isImage(data) {
			return "the file is not a PNG, JPEG, GIF, WebP or AVIF image"
		}
	case kindFont:
		if !isFont(data) {
			return "the file is not a WOFF, WOFF2, TrueType or OpenType font"
		}
	}
	return ""
}

func isImage(data []byte) bool {
	switch {
	case bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")):
		return true
	case bytes.HasPrefix(data, []byte("\xff\xd8\xff")):
		return true
	case bytes.HasPrefix(data, []byte("GIF87a")), bytes.HasPrefix(data, []byte("GIF89a")):
		return true
	case len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return true
	case len(data) >= 12 && string(data[4:8]) == "ftyp" && (string(data[8:12]) == "avif" || string(data[8:12]) == "avis"):
		return true
	}
	return false
}

func isFont(data []byte) bool {
	for _, magic := range []string{"wOFF", "wOF2", "\x00\x01\x00\x00", "true", "OTTO"} {
		if bytes.HasPrefix(data, []byte(magic)) {
			return true
		}
	}
	return false
}

// checkRoot reports an archive without a manifest at its root.
func checkRoot(files map[string]*archiveFile, problems *problemList) {
	if _, ok := files[ManifestPath]; !ok {
		problems.addf(CodeManifestMissing, ManifestPath, "the archive has no manifest.json at its root")
	}
}

func describeKinds(kinds []fileKind) string {
	names := make([]string, 0, len(kinds))
	for _, kind := range kinds {
		names = append(names, kind.String())
	}
	return strings.Join(names, " or ")
}
