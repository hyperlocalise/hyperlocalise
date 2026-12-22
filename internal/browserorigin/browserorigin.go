// Package browserorigin decides which web pages may call the Go services from a browser.
package browserorigin

import (
	"net"
	"net/url"
	"os"
	"strings"
)

var defaultBrowserOrigins = []string{
	"https://hyperlocalise.com",
	"https://www.hyperlocalise.com",
	"https://hyperlocalize.com",
	"https://www.hyperlocalize.com",
}

// Allowed reports whether a page on origin may read responses from requestHost: the same host,
// a loopback page, a Hyperlocalise site, or an origin listed in GO_SVC_CORS_ORIGINS.
func Allowed(origin, requestHost string) bool {
	parsed, ok := Parse(origin)
	if !ok {
		return false
	}
	if strings.EqualFold(parsed.Host, requestHost) {
		return true
	}
	if isLoopbackOrigin(parsed) {
		return true
	}
	canonical := Canonical(parsed)
	for _, allowed := range defaultBrowserOrigins {
		if canonical == allowed {
			return true
		}
	}
	for _, extra := range strings.Split(os.Getenv("GO_SVC_CORS_ORIGINS"), ",") {
		trimmed := strings.TrimSpace(extra)
		if trimmed == "" {
			continue
		}
		allowed, extraOK := Parse(trimmed)
		if extraOK && canonical == Canonical(allowed) {
			return true
		}
	}
	return false
}

// Parse reads an Origin header. It reports false for "null" and anything that is not an http origin.
func Parse(origin string) (*url.URL, bool) {
	origin = strings.TrimSpace(origin)
	if origin == "" || origin == "null" {
		return nil, false
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Opaque != "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, false
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, false
	}
	if parsed.Path != "" && parsed.Path != "/" {
		return nil, false
	}
	if parsed.Host == "" {
		return nil, false
	}
	return parsed, true
}

// Canonical is the origin without a default port, in lower case.
func Canonical(parsed *url.URL) string {
	scheme := strings.ToLower(parsed.Scheme)
	hostname := strings.ToLower(parsed.Hostname())
	port := parsed.Port()
	if port == "" || isDefaultOriginPort(scheme, port) {
		if strings.Contains(hostname, ":") {
			return scheme + "://[" + hostname + "]"
		}
		return scheme + "://" + hostname
	}
	return scheme + "://" + net.JoinHostPort(hostname, port)
}

func isDefaultOriginPort(scheme, port string) bool {
	return (scheme == "https" && port == "443") || (scheme == "http" && port == "80")
}

func isLoopbackOrigin(parsed *url.URL) bool {
	host := parsed.Hostname()
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
