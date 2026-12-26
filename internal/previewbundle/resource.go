package previewbundle

import (
	"net/url"
	"path"
	"regexp"
	"strings"
)

var urlSchemePattern = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9+.\-]*:`)

// resolver keeps resource URLs to files in the archive. A URL with a scheme or a host is
// removed with a warning; a relative URL to a file that is not in the archive, or that
// leaves it, is an error.
type resolver struct {
	files    map[string]*archiveFile
	problems *problemList
	warnings *problemList
}

type resolveOutcome int

const (
	// resolvedLocal: the URL names a file in the archive; use the rewritten URL.
	resolvedLocal resolveOutcome = iota
	// resolvedFragment: the URL is only a fragment, such as an SVG `#id` reference.
	resolvedFragment
	// resolvedDrop: remove the URL. A warning or problem has been recorded if needed.
	resolvedDrop
)

// resolve checks raw, referenced from the file at from, against the archive. baseDir is
// the directory relative URLs resolve against ("" for the root). allowed lists the kinds
// of file the reference may load.
func (r *resolver) resolve(raw, from, baseDir string, allowed []fileKind, allowFragment bool) (string, resolveOutcome) {
	// Browsers drop ASCII tab and newline anywhere in a URL and trim surrounding spaces.
	cleaned := strings.Map(func(c rune) rune {
		if c == '\t' || c == '\n' || c == '\r' {
			return -1
		}
		return c
	}, raw)
	cleaned = strings.Trim(cleaned, " \f\x00")
	if cleaned == "" {
		return "", resolvedDrop
	}
	if strings.HasPrefix(cleaned, "#") {
		if allowFragment {
			return cleaned, resolvedFragment
		}
		return "", resolvedDrop
	}
	if urlSchemePattern.MatchString(cleaned) || strings.HasPrefix(cleaned, "//") ||
		strings.HasPrefix(cleaned, `\\`) || strings.HasPrefix(cleaned, `/\`) {
		r.warnings.addf(CodeExternalResourceRemoved, from, "removed %s: only files in the bundle can be loaded", describeURL(cleaned))
		return "", resolvedDrop
	}
	fragment := ""
	if i := strings.IndexByte(cleaned, '#'); i >= 0 {
		cleaned, fragment = cleaned[:i], cleaned[i:]
	}
	if i := strings.IndexByte(cleaned, '?'); i >= 0 {
		cleaned = cleaned[:i]
	}
	if strings.Contains(cleaned, `\`) {
		r.problems.addf(CodeResourceOutside, from, "%q uses a backslash; use forward slashes", raw)
		return "", resolvedDrop
	}
	decoded, err := url.PathUnescape(cleaned)
	if err != nil {
		r.problems.addf(CodeResourceMissing, from, "%q is not a valid URL", raw)
		return "", resolvedDrop
	}
	var target string
	if strings.HasPrefix(decoded, "/") {
		target = path.Clean(strings.TrimLeft(decoded, "/"))
	} else {
		target = path.Clean(path.Join(baseDir, decoded))
	}
	if target == ".." || strings.HasPrefix(target, "../") || target == "." || target == "" {
		r.problems.addf(CodeResourceOutside, from, "%q points outside the bundle", raw)
		return "", resolvedDrop
	}
	file, ok := r.files[target]
	if !ok {
		r.problems.addf(CodeResourceMissing, from, "%q is not in the bundle; add %s to the archive", raw, target)
		return "", resolvedDrop
	}
	if !kindAllowed(file.kind, allowed) {
		r.problems.addf(CodeResourceKind, from, "%q is a %s; only a %s can be loaded here", raw, file.kind, describeKinds(allowed))
		return "", resolvedDrop
	}
	return relativeURL(baseDir, target) + fragment, resolvedLocal
}

func kindAllowed(kind fileKind, allowed []fileKind) bool {
	for _, candidate := range allowed {
		if candidate == kind {
			return true
		}
	}
	return false
}

// describeURL names an external URL in a warning without echoing all of it: data URLs
// can be megabytes and URLs can carry tokens.
func describeURL(raw string) string {
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "//") {
		return "a URL on another host"
	}
	if i := strings.IndexByte(lower, ':'); i > 0 {
		scheme := lower[:i]
		switch scheme {
		case "http", "https":
			return "a URL on another host"
		default:
			return "a " + scheme + ": URL"
		}
	}
	return "an external URL"
}

// relativeURL is the URL from a file in fromDir to target, both archive paths. Each
// segment is percent-encoded, so the result never reads as a scheme or a query.
func relativeURL(fromDir, target string) string {
	var from []string
	if fromDir != "" && fromDir != "." {
		from = strings.Split(fromDir, "/")
	}
	to := strings.Split(target, "/")
	common := 0
	for common < len(from) && common < len(to)-1 && from[common] == to[common] {
		common++
	}
	parts := make([]string, 0, len(from)-common+len(to)-common)
	for range from[common:] {
		parts = append(parts, "..")
	}
	for _, segment := range to[common:] {
		parts = append(parts, url.PathEscape(segment))
	}
	return strings.Join(parts, "/")
}

// dirOf is the directory relative URLs in a file resolve against.
func dirOf(name string) string {
	dir := path.Dir(name)
	if dir == "." {
		return ""
	}
	return dir
}
