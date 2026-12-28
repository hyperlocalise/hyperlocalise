package notion

import (
	"net/url"
	"regexp"
	"strings"

	"github.com/google/uuid"
)

// NormalizeID returns a page id in its dashed form, or "" if value is not one.
func NormalizeID(value string) string {
	id, err := uuid.Parse(strings.TrimSpace(value))
	if err != nil {
		return ""
	}
	return id.String()
}

var trailingID = regexp.MustCompile(`(?:^|-)([0-9a-fA-F]{32})$`)

// PageIDFromLink reads the page id out of a link copied from Notion, such as
// https://www.notion.so/acme/Style-guide-0123…, or returns "" if link is not one.
func PageIDFromLink(link string) string {
	parsed, err := url.Parse(strings.TrimSpace(link))
	if err != nil || parsed.Scheme != "https" {
		return ""
	}
	host := strings.ToLower(parsed.Hostname())
	known := false
	for _, domain := range []string{"notion.so", "notion.com", "notion.site"} {
		known = known || host == domain || strings.HasSuffix(host, "."+domain)
	}
	if !known {
		return ""
	}
	// A page opened next to a database has the database in the path and itself in "p".
	if id := NormalizeID(parsed.Query().Get("p")); id != "" {
		return id
	}
	path := strings.TrimRight(parsed.Path, "/")
	last := path[strings.LastIndex(path, "/")+1:]
	if id := NormalizeID(last); id != "" {
		return id
	}
	if match := trailingID.FindStringSubmatch(last); match != nil {
		return NormalizeID(match[1])
	}
	return ""
}
