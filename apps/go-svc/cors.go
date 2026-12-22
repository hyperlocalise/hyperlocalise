package main

import (
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
)

const corsMaxAgeSeconds = "600"

var defaultBrowserOrigins = []string{
	"https://hyperlocalise.com",
	"https://www.hyperlocalise.com",
	"https://hyperlocalize.com",
	"https://www.hyperlocalize.com",
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		if strings.HasPrefix(r.URL.Path, figmaPluginRoutePrefix) && isFigmaPluginOrigin(origin) {
			setFigmaPluginCORS(w.Header(), r, origin)
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		if allowedBrowserOrigin(origin, r.Host) {
			header := w.Header()
			header.Set("Access-Control-Allow-Origin", origin)
			header.Add("Vary", "Origin")
			header.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS")
			header.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, If-None-Match, Idempotency-Key, X-API-Key, X-Go-Svc-Research-Token, "+irisThreadIDHeader+", "+irisThreadTitleHeader)
			header.Set("Access-Control-Expose-Headers", "Content-Disposition, Content-Type, ETag, Idempotent-Replayed, X-Export-Extension")
			header.Set("Access-Control-Max-Age", corsMaxAgeSeconds)
			if strings.EqualFold(r.Header.Get("Access-Control-Request-Private-Network"), "true") {
				header.Set("Access-Control-Allow-Private-Network", "true")
			}
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// figmaPluginOrigins are where the plugin window runs. A published plugin is an iframe with an
// opaque origin, which the browser sends as "null".
var figmaPluginOrigins = []string{"null", "https://www.figma.com", "https://figma.com"}

func isFigmaPluginOrigin(origin string) bool {
	return slices.Contains(figmaPluginOrigins, origin)
}

// setFigmaPluginCORS opens the Figma plugin routes, and only those, to the plugin window. The
// plugin sends its credentials in headers. Cookies are never allowed, and the routes read none.
func setFigmaPluginCORS(header http.Header, r *http.Request, origin string) {
	allowOrigin := origin
	if origin == "null" {
		allowOrigin = "*"
	}
	header.Set("Access-Control-Allow-Origin", allowOrigin)
	header.Add("Vary", "Origin")
	header.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	header.Set("Access-Control-Allow-Headers", "Content-Type, "+figmaAccessTokenHeader+", "+figmaConnectionTokenHeader)
	header.Set("Access-Control-Max-Age", corsMaxAgeSeconds)
	if strings.EqualFold(r.Header.Get("Access-Control-Request-Private-Network"), "true") {
		header.Set("Access-Control-Allow-Private-Network", "true")
	}
}

func denyBrowserMutation(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	}
	// CSRF is a cookie attack. Iris desktop (and the web GoSvcClient) send
	// Authorization: Bearer and omit cookies. Those requests cannot be forged
	// by a third-party page unless the attacker already has the access token.
	// Packaged Iris loads file://, so Chromium sends Origin: null (or omits
	// Origin and sets Sec-Fetch-Site: cross-site) and would otherwise 403.
	if _, err := sessionCookieValue(r); err != nil && bearerAccessToken(r) != "" {
		return false
	}
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin != "" {
		return !allowedBrowserOrigin(origin, r.Host)
	}
	return r.Header.Get("Sec-Fetch-Site") == "cross-site"
}

func allowedBrowserOrigin(origin, requestHost string) bool {
	parsed, ok := parseBrowserOrigin(origin)
	if !ok {
		return false
	}
	if strings.EqualFold(parsed.Host, requestHost) {
		return true
	}
	if isLoopbackOrigin(parsed) {
		return true
	}
	canonical := canonicalOrigin(parsed)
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
		allowed, extraOK := parseBrowserOrigin(trimmed)
		if extraOK && canonical == canonicalOrigin(allowed) {
			return true
		}
	}
	return false
}

func parseBrowserOrigin(origin string) (*url.URL, bool) {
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

func canonicalOrigin(parsed *url.URL) string {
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
