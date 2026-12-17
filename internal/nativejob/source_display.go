package nativejob

import (
	"net/url"
	"regexp"
	"slices"
	"strings"
)

// How a file job names its source file to people, as the web app's
// native-job-source-file-display.ts: the name the file was uploaded with, never a stored file ID,
// storage key or Blob URL.

var (
	storedFileIDPattern = regexp.MustCompile(`(?i)^file_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	// StorageKeyPrefixPattern matches the part of a stored file key before its filename.
	StorageKeyPrefixPattern = regexp.MustCompile(`(?:^|/)organizations/[^/]+/(?:projects/[^/]+|workspace)/files/[^/]+/`)
	httpURLPrefixPattern    = regexp.MustCompile(`(?i)^https?://`)
	leadingDotSlashPattern  = regexp.MustCompile(`^(?:\./)+`)
	repeatedSlashPattern    = regexp.MustCompile(`/+`)
)

// TrimSpace drops the whitespace JavaScript's String.prototype.trim drops.
func TrimSpace(value string) string {
	return strings.TrimFunc(value, isJSTrimRune)
}

func isJSTrimRune(r rune) bool {
	if r <= ' ' {
		return r == ' ' || (r >= '\t' && r <= '\r')
	}
	switch r {
	case '\u00a0', '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff':
		return true
	}
	return false
}

func isStoredFileID(value string) bool {
	return storedFileIDPattern.MatchString(TrimSpace(value))
}

// IsInternalStorageFilename reports whether a name is a stored file ID, storage key or Blob URL
// rather than a name people gave the file.
func IsInternalStorageFilename(value string) bool {
	trimmed := TrimSpace(value)
	if trimmed == "" {
		return false
	}
	if isStoredFileID(trimmed) || hasVercelBlobHost(trimmed) || StorageKeyPrefixPattern.MatchString(trimmed) {
		return true
	}
	return strings.HasPrefix(trimmed, "organizations/") && strings.Contains(trimmed, "/files/")
}

func hasVercelBlobHost(value string) bool {
	parsed, err := url.Parse(value)
	if err != nil || parsed.Hostname() == "" {
		return false
	}
	switch strings.ToLower(parsed.Scheme) {
	case "http", "https":
	default:
		return false
	}
	return strings.HasSuffix(strings.ToLower(parsed.Hostname()), ".blob.vercel-storage.com")
}

// OriginalFilename is the name a stored file was uploaded with, from its stored filename, key or
// URL. It is "file" when none can be told.
func OriginalFilename(filename string) string {
	trimmed := TrimSpace(filename)
	if trimmed == "" || isStoredFileID(trimmed) {
		return "file"
	}
	candidate := trimmed
	if httpURLPrefixPattern.MatchString(candidate) {
		if parsed, err := url.Parse(candidate); err == nil {
			candidate = parsed.Path
		}
	}
	if location := StorageKeyPrefixPattern.FindStringIndex(candidate); location != nil {
		candidate = candidate[:location[0]] + candidate[location[1]:]
	}
	if name := basenameFromSourcePath(candidate); name != "" {
		return name
	}
	return "file"
}

func basenameFromSourcePath(path string) string {
	normalized := strings.ReplaceAll(path, `\`, "/")
	normalized = leadingDotSlashPattern.ReplaceAllString(normalized, "")
	normalized = repeatedSlashPattern.ReplaceAllString(normalized, "/")
	parts := slices.DeleteFunc(strings.Split(normalized, "/"), func(part string) bool { return part == "" })
	if len(parts) == 0 {
		return normalized
	}
	return parts[len(parts)-1]
}

// SourceDisplay is the file name and path a file job shows for its source: the original name,
// and the project path when there is one that is not a storage name.
func SourceDisplay(filename, sourcePath string) (sourceFilename, displayPath string) {
	sourceFilename = OriginalFilename(filename)
	displayPath = sourceFilename
	if trimmed := TrimSpace(sourcePath); trimmed != "" && !IsInternalStorageFilename(trimmed) {
		displayPath = trimmed
	}
	return sourceFilename, displayPath
}
