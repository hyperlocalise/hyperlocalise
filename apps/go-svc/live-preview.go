package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/browserorigin"
	"golang.org/x/net/idna"
)

// Live website previews: a project lists the staging pages that may show its drafts, and the
// content editor opens one of them in a window. The page runs the SDK in apps/live-preview-js. It
// takes drafts only with a session token from here, which it checks with the verify route itself,
// so a page that is not on the list gets nothing and an editor nobody signed in to sends nothing.

const (
	livePreviewVerifyPath      = "/v1/live-preview/verify"
	livePreviewVerifyTimeout   = 5 * time.Second
	livePreviewVerifyBodyLimit = 8 << 10
	// The editor renews a session at half of this. A page keeps no drafts for longer once the
	// editor is gone, or the person lost access to the project.
	livePreviewSessionTTL = 10 * time.Minute
	// livePreviewTokenVersion changes when the token payload changes shape.
	livePreviewTokenVersion    = 1
	livePreviewTokenKeyMessage = "go-svc-live-preview"
	livePreviewMaxURLs         = 10
	livePreviewMaxURLLength    = 2048
)

var (
	errLivePreviewURL           = errors.New("not an address a live preview can open")
	errLivePreviewToken         = errors.New("live preview token is not valid")
	errLivePreviewNotConfigured = errors.New("live preview signing is not configured")

	livePreviewHost = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$`)
	// livePreviewIDNA turns an internationalised host into punycode the way browsers do. Unlike
	// idna.Lookup, it keeps names such as ab--cd.example, which browsers open.
	livePreviewIDNA = idna.New(idna.MapForLookup(), idna.Transitional(false), idna.BidiRule(),
		idna.CheckHyphens(false), idna.StrictDomainName(false))
)

// livePreviewOrigin is the origin of one address on a project's list. An address is https, or http
// on the reader's own computer, and may hold {locale} in its path or query but not in its host. An
// internationalised host comes back as punycode, as in the browser's Origin.
func livePreviewOrigin(raw string) (string, error) {
	if len(raw) > livePreviewMaxURLLength {
		return "", errLivePreviewURL
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Opaque != "" || parsed.User != nil || parsed.Host == "" {
		return "", errLivePreviewURL
	}
	hostname := strings.ToLower(parsed.Hostname())
	ip := net.ParseIP(hostname)
	if ip == nil {
		hostname, err = livePreviewIDNA.ToASCII(hostname)
		if err != nil || !livePreviewHost.MatchString(hostname) {
			return "", errLivePreviewURL
		}
		port := parsed.Port()
		parsed.Host = hostname
		if port != "" {
			parsed.Host = net.JoinHostPort(hostname, port)
		}
	}
	loopback := hostname == "localhost" || (ip != nil && ip.IsLoopback())
	if parsed.Scheme != "https" && (parsed.Scheme != "http" || !loopback) {
		return "", errLivePreviewURL
	}
	return browserorigin.Canonical(parsed), nil
}

// normalizeLivePreviewURLs trims the addresses, drops empty and repeated ones, and refuses a list
// with an address a live preview can't open.
func normalizeLivePreviewURLs(raw []string) ([]string, error) {
	urls := []string{}
	for _, entry := range raw {
		entry = strings.TrimSpace(entry)
		if entry == "" || slices.Contains(urls, entry) {
			continue
		}
		if _, err := livePreviewOrigin(entry); err != nil {
			return nil, projectFailureDetails(http.StatusBadRequest, "invalid_live_preview_url",
				"Use https addresses, or http addresses on localhost", map[string]any{"url": entry})
		}
		urls = append(urls, entry)
	}
	if len(urls) > livePreviewMaxURLs {
		return nil, projectFailureDetails(http.StatusBadRequest, "too_many_live_preview_urls",
			"Too many live preview addresses", map[string]any{"max": livePreviewMaxURLs})
	}
	return urls, nil
}

// livePreviewAllows reports whether a page on origin may show the drafts of a project with this
// list of addresses.
func livePreviewAllows(urls []string, origin string) bool {
	return origin != "" && slices.ContainsFunc(urls, func(raw string) bool {
		allowed, err := livePreviewOrigin(raw)
		return err == nil && allowed == origin
	})
}

// livePreviewToken is the signed content of a session token. The page can read it, so it names no
// person.
type livePreviewToken struct {
	Version        int    `json:"v"`
	OrganizationID string `json:"org"`
	ProjectID      string `json:"project"`
	Origin         string `json:"origin"`
	ExpiresAt      int64  `json:"exp"`
}

func livePreviewSignature(encoded string) ([]byte, error) {
	secret := os.Getenv("WORKOS_COOKIE_PASSWORD")
	if secret == "" {
		return nil, errLivePreviewNotConfigured
	}
	key := hmac.New(sha256.New, []byte(secret))
	_, _ = key.Write([]byte(livePreviewTokenKeyMessage))
	mac := hmac.New(sha256.New, key.Sum(nil))
	_, _ = mac.Write([]byte(encoded))
	return mac.Sum(nil), nil
}

func signLivePreviewToken(token livePreviewToken) (string, error) {
	token.Version = livePreviewTokenVersion
	payload, err := json.Marshal(token)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	signature, err := livePreviewSignature(encoded)
	if err != nil {
		return "", err
	}
	return encoded + "." + base64.RawURLEncoding.EncodeToString(signature), nil
}

func verifyLivePreviewToken(raw string, now time.Time) (livePreviewToken, error) {
	encoded, signature, ok := strings.Cut(raw, ".")
	if !ok || encoded == "" {
		return livePreviewToken{}, errLivePreviewToken
	}
	expected, err := livePreviewSignature(encoded)
	if err != nil {
		return livePreviewToken{}, err
	}
	provided, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || !hmac.Equal(provided, expected) {
		return livePreviewToken{}, errLivePreviewToken
	}
	payload, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return livePreviewToken{}, errLivePreviewToken
	}
	var token livePreviewToken
	if err := json.Unmarshal(payload, &token); err != nil || token.Version != livePreviewTokenVersion ||
		now.Unix() >= token.ExpiresAt {
		return livePreviewToken{}, errLivePreviewToken
	}
	return token, nil
}

type createLivePreviewSessionRequest struct {
	Origin string `json:"origin"`
}

// createLivePreviewSessionHandler starts or renews a live preview for someone who may read the
// project in the content editor.
func (api *projectAPI) createLivePreviewSessionHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var req createLivePreviewSessionRequest
	if err := decodeProjectBody(r, &req); err != nil {
		return nil, 0, err
	}
	// Everyone who can open the project in the editor can start a live preview.
	behavior, err := loadContentEditorBehaviorWith(r.Context(), api.pool, projectID, actor, formatProjectReadAccessSQL(3, 4, 2))
	if isNoRows(err) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, err
	}
	if !livePreviewAllows(behavior.livePreviewURLs, req.Origin) {
		return nil, 0, projectFailure(http.StatusForbidden, "live_preview_origin_not_allowed",
			"The project settings do not list this website for live previews")
	}
	token, err := signLivePreviewToken(livePreviewToken{
		OrganizationID: actor.organizationID,
		ProjectID:      projectID,
		Origin:         req.Origin,
		ExpiresAt:      time.Now().Add(livePreviewSessionTTL).Unix(),
	})
	if errors.Is(err, errLivePreviewNotConfigured) {
		return nil, 0, projectFailure(http.StatusServiceUnavailable, "live_preview_unavailable", "Live previews are unavailable")
	}
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"livePreviewSession": map[string]any{
		"token":            token,
		"origin":           req.Origin,
		"expiresInSeconds": int(livePreviewSessionTTL.Seconds()),
	}}, http.StatusCreated, nil
}

// verifyLivePreviewHandler tells a page whether a session token is for it. It needs no sign-in: the
// token was signed here, names the page's origin, and tells the page nothing but its own project.
func (api *projectAPI) verifyLivePreviewHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), livePreviewVerifyTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	r.Body = http.MaxBytesReader(w, r.Body, livePreviewVerifyBodyLimit)
	response, err := api.verifyLivePreview(r)
	if err != nil {
		writeProjectError(w, r, "live_preview_verify", err)
		return
	}
	projectJSON(ctx, w, http.StatusOK, response)
}

func (api *projectAPI) verifyLivePreview(r *http.Request) (any, error) {
	var req struct {
		Token string `json:"token"`
	}
	if err := decodeProjectBody(r, &req); err != nil {
		return nil, err
	}
	now := time.Now()
	token, err := verifyLivePreviewToken(req.Token, now)
	if errors.Is(err, errLivePreviewToken) {
		return nil, projectFailure(http.StatusUnauthorized, "invalid_live_preview_session", "The live preview session is not valid or has expired")
	}
	if err != nil {
		return nil, err
	}
	notAllowed := projectFailure(http.StatusForbidden, "live_preview_origin_not_allowed", "This website may not show the project's drafts")
	// The browser sets Origin, so a page can't pass on a token that was made for another site.
	origin, ok := browserorigin.Parse(r.Header.Get("Origin"))
	if !ok || browserorigin.Canonical(origin) != token.Origin {
		return nil, notAllowed
	}
	if api.pool == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "projects_unavailable", "Projects are unavailable")
	}
	var urls []string
	err = api.pool.QueryRow(r.Context(), `
		select live_preview_urls from projects where id = $1 and organization_id = $2`,
		token.ProjectID, token.OrganizationID,
	).Scan(&urls)
	if err != nil && !isNoRows(err) {
		return nil, err
	}
	if !livePreviewAllows(urls, token.Origin) {
		return nil, notAllowed
	}
	return map[string]any{"livePreviewSession": map[string]any{
		"projectId":        token.ProjectID,
		"origin":           token.Origin,
		"expiresInSeconds": token.ExpiresAt - now.Unix(),
	}}, nil
}
