package main

import (
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/browserorigin"
)

// The browser asks again for each URL, not once for the API. Chromium keeps an answer for two hours
// at most, and Safari for ten minutes.
const corsMaxAgeSeconds = "7200"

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
		if r.URL.Path == livePreviewVerifyPath {
			setLivePreviewCORS(w.Header(), origin)
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		if browserorigin.Allowed(origin, r.Host) {
			header := w.Header()
			header.Set("Access-Control-Allow-Origin", origin)
			header.Add("Vary", "Origin")
			header.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS")
			header.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, If-None-Match, Idempotency-Key, Prefer, X-API-Key, X-Go-Svc-Research-Token, "+irisThreadIDHeader+", "+irisThreadTitleHeader)
			header.Set("Access-Control-Expose-Headers", "Content-Disposition, Content-Type, ETag, Idempotent-Replayed, Location, Retry-After, X-Export-Extension")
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

// setLivePreviewCORS lets any website ask whether a live preview session is for it. The route takes
// no cookie or sign-in, and answers only about a signed token that names the asking origin.
func setLivePreviewCORS(header http.Header, origin string) {
	header.Add("Vary", "Origin")
	if _, ok := browserorigin.Parse(origin); !ok {
		return
	}
	header.Set("Access-Control-Allow-Origin", origin)
	header.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	header.Set("Access-Control-Allow-Headers", "Content-Type")
	header.Set("Access-Control-Max-Age", corsMaxAgeSeconds)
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
		return !browserorigin.Allowed(origin, r.Host)
	}
	return r.Header.Get("Sec-Fetch-Site") == "cross-site"
}
