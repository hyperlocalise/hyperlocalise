package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/ssm"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
)

const (
	gitlabForwardMaxBodyBytes   = 5 << 20 // 5 MiB
	gitlabForwardMaxQueryBytes  = 4 << 10 // 4 KiB
	gitlabForwardMaxOutputBytes = 10 << 20
	gitlabForwardReadTimeout    = 15 * time.Second
	gitlabForwardWriteTimeout   = 60 * time.Second
	gitlabArchiveTimeout        = 120 * time.Second
	gitlabArchiveMaxFiles       = 5000 // work-tree files; .git has its own limits
	gitlabBasePathMaxLength     = 256
	gitlabArchiveMaxBytes       = 50 << 20 // 50 MiB of work-tree files, uncompressed
	// .git is counted apart from the work tree, so a packfile holding recent
	// history cannot use up the work tree's budget. After a clone .git holds a
	// few dozen files (packs, index, refs, up to ~100 loose objects from a
	// small fetch); its bytes are almost all packfile. The web app mirrors all
	// four limits in apps/hyperlocalise-web/src/lib/gitlab/gitlab-egress.ts.
	gitlabArchiveGitMaxFiles = 500
	gitlabArchiveGitMaxBytes = 30 << 20 // 30 MiB
	gitlabCloneDepthMax      = 50
	gitlabGitOutputTailBytes = 512
)

// gitlabGitBinary is the git CLI the archive route runs. The runtime image
// must ship it (see Dockerfile.ecs); without it every archive fails at once.
const gitlabGitBinary = "git"

// logGitLabGitAvailability reports at startup when the git CLI is missing, so
// a runtime image without git is visible before the first archive request.
func logGitLabGitAvailability() {
	if _, err := exec.LookPath(gitlabGitBinary); err != nil {
		slog.Error("git not found; /internal/gitlab/archive will fail", "error", err.Error())
	}
}

// gitlabGitRedacted replaces remote details in git output.
const gitlabGitRedacted = "<redacted>"

// gitlabGitOutputTail keeps the end of git's output for error reports. The
// token travels in a header git does not print. git does quote the remote, so
// every value in redact (clone URL, host, repository path) is replaced before
// the text reaches logs or traces. The cut is moved to a rune boundary so the
// result stays valid UTF-8.
func gitlabGitOutputTail(out []byte, redact ...string) string {
	text := strings.ToValidUTF8(string(out), "\uFFFD")
	for _, value := range redact {
		if value = strings.TrimSpace(value); value != "" {
			text = strings.ReplaceAll(text, value, gitlabGitRedacted)
		}
	}
	text = strings.TrimSpace(text)
	if len(text) > gitlabGitOutputTailBytes {
		start := len(text) - gitlabGitOutputTailBytes
		for start < len(text) && !utf8.RuneStart(text[start]) {
			start++
		}
		text = text[start:]
	}
	return text
}

// gitlabGitRedactions lists the remote details to strip from git output,
// longest first so the clone URL is replaced whole before its parts.
func gitlabGitRedactions(base *url.URL, cloneURL, repositoryFullName string) []string {
	return []string{
		cloneURL,
		strings.TrimSuffix(cloneURL, ".git"),
		base.Host,
		strings.Trim(strings.TrimSpace(repositoryFullName), "/"),
	}
}

type gitlabForwardRequest struct {
	BaseURL     string `json:"baseUrl"`
	Path        string `json:"path"`
	Method      string `json:"method"`
	Query       string `json:"query"`
	BodyJSON    string `json:"bodyJson"`
	Accept      string `json:"accept"`
	AccessToken string `json:"accessToken"`
}

type gitlabForwardResponse struct {
	Status      int    `json:"status"`
	BodyBase64  string `json:"bodyBase64"`
	ContentType string `json:"contentType"`
}

type gitlabArchiveRequest struct {
	BaseURL            string `json:"baseUrl"`
	RepositoryFullName string `json:"repositoryFullName"`
	Revision           string `json:"revision"`
	Depth              int    `json:"depth"`
	AccessToken        string `json:"accessToken"`
}

type gitlabArchiveResponse struct {
	Revision  string `json:"revision"`
	Archive   string `json:"archiveBase64"`
	FileCount int    `json:"fileCount"`
	// Depth is the clone depth actually used. It is 1 when recent history did
	// not fit in the .git limits and the archive fell back to a shallow clone.
	Depth int `json:"depth"`
}

// gitlabArchiveTooLargeError reports which part of the archive went over its
// limit: the .git history, or the repository's own files.
type gitlabArchiveTooLargeError struct {
	history bool
}

func (e *gitlabArchiveTooLargeError) Error() string {
	if e.history {
		return "gitlab repository history is too large"
	}
	return "gitlab repository is too large"
}

var gitlabRepoNameSegment = regexp.MustCompile(`^[A-Za-z0-9_.\-]+$`)

// gitlabSessionAuthAvailable reports whether session auth is configured. GitLab
// egress routes require a valid session token; they are unavailable when the
// session-auth secret is absent.
func gitlabSessionAuthAvailable() bool {
	return strings.TrimSpace(os.Getenv("WORKOS_COOKIE_PASSWORD")) != ""
}

func writeGitLabEgressError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "message": message})
}

// writeGitLabTimeout answers with a dedicated code so the web app reports a
// slow GitLab server as a timeout rather than a general failure.
func writeGitLabTimeout(w http.ResponseWriter) {
	writeGitLabEgressError(w, http.StatusGatewayTimeout, "gitlab_timeout", "GitLab did not answer in time")
}

func gitlabUpstreamTimedOut(ctx context.Context, err error) bool {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return true
	}
	var netErr net.Error
	return errors.As(err, &netErr) && netErr.Timeout()
}

// Fixed egress addresses served to the Integrations UI. go-svc tasks run in the
// same private subnets as public-api, so the public-api NAT addresses are this
// service's egress addresses too.
const defaultGitLabEgressParameterName = "/hyperlocalise/prod/ecs/public-api/nat_public_ip_addresses"

var (
	gitlabEgressMu       sync.Mutex
	gitlabEgressCachedAt time.Time
	gitlabEgressCached   []string
	gitlabEgressCacheTTL = 5 * time.Minute
)

func splitGitLabEgressAddresses(value string) []string {
	parts := strings.Split(value, ",")
	addresses := make([]string, 0, len(parts))
	for _, part := range parts {
		address := strings.TrimSpace(part)
		if address == "" {
			continue
		}
		if net.ParseIP(address) == nil {
			continue
		}
		addresses = append(addresses, address)
	}
	return addresses
}

func gitlabEgressParameterName() string {
	if name := strings.TrimSpace(os.Getenv("NAT_EGRESS_PARAMETER_NAME")); name != "" {
		return name
	}
	return defaultGitLabEgressParameterName
}

// readNATParameterValue reads one SSM parameter value. A variable so tests can
// stub the AWS call without credentials.
var readNATParameterValue = func(ctx context.Context, name string) (string, error) {
	cfg, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
	if err != nil {
		return "", fmt.Errorf("load AWS configuration: %w", err)
	}
	client := ssm.NewFromConfig(cfg)
	output, err := client.GetParameter(ctx, &ssm.GetParameterInput{Name: aws.String(name)})
	if err != nil {
		return "", fmt.Errorf("read egress parameter: %w", err)
	}
	if output.Parameter == nil || output.Parameter.Value == nil {
		return "", errors.New("egress parameter has no value")
	}
	return *output.Parameter.Value, nil
}

// resolveGitLabEgressAllowlist reads the NAT allowlist from the shared SSM
// parameter named by NAT_EGRESS_PARAMETER_NAME.
func resolveGitLabEgressAllowlist(ctx context.Context) ([]string, error) {
	gitlabEgressMu.Lock()
	defer gitlabEgressMu.Unlock()
	if len(gitlabEgressCached) > 0 && time.Since(gitlabEgressCachedAt) < gitlabEgressCacheTTL {
		return gitlabEgressCached, nil
	}
	raw, err := readNATParameterValue(ctx, gitlabEgressParameterName())
	if err != nil {
		return nil, err
	}
	addresses := splitGitLabEgressAddresses(raw)
	if len(addresses) == 0 {
		return nil, errors.New("egress parameter has no addresses")
	}
	gitlabEgressCached = addresses
	gitlabEgressCachedAt = time.Now()
	return addresses, nil
}

// gitlabEgressAPI serves the fixed egress allowlist to browsers over a
// session-authenticated org route, so the Integrations UI calls go-svc
// directly instead of proxying through the web app.
type gitlabEgressAPI struct {
	pool       dictionaryPool
	membership organizationMembershipLookup
}

func (api *gitlabEgressAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET "+orgRoutePrefix+"/gitlab/egress", http.HandlerFunc(api.serveEgress))
}

func (api *gitlabEgressAPI) serveEgress(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.pool == nil {
		slog.Warn("gitlab egress unavailable: no database pool")
		writeGitLabEgressError(w, http.StatusServiceUnavailable, "gitlab_egress_unavailable", "Fixed egress addresses are temporarily unavailable")
		return
	}
	claims, ok := r.Context().Value(authContextKey{}).(AuthClaims)
	if !ok {
		writeGitLabEgressError(w, http.StatusUnauthorized, "unauthorized", "Authentication required")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	actor, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, r.PathValue("organizationSlug"))
	if err != nil {
		if access, ok := errors.AsType[*publicauth.AccessError](err); ok {
			writeGitLabEgressError(w, access.Status, access.Code, access.Message)
		} else {
			slog.Warn("gitlab egress actor lookup failed", "error", err.Error())
			writeGitLabEgressError(w, http.StatusServiceUnavailable, "gitlab_egress_unavailable", "Fixed egress addresses are temporarily unavailable")
		}
		return
	}
	if !authz.HasCapability(actor.Role, "integrations:read") && !authz.HasCapability(actor.Role, "integrations:write") {
		writeGitLabEgressError(w, http.StatusForbidden, "forbidden", "Insufficient permissions")
		return
	}
	addresses, err := resolveGitLabEgressAllowlist(ctx)
	if err != nil {
		slog.Warn("gitlab egress allowlist unavailable", "error", err.Error())
		writeGitLabEgressError(w, http.StatusServiceUnavailable, "gitlab_egress_unavailable", "Fixed egress addresses are temporarily unavailable")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]any{"egress": map[string]any{"allowlist": addresses}})
}

// validateGitLabBaseURL parses the saved server address: an http/https origin,
// optionally with a path prefix for a GitLab served under a subpath. Private
// hosts are rejected unless ALLOW_PRIVATE_GITLAB=true is set for local
// development.
func validateGitLabBaseURL(raw string) (*url.URL, error) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed == nil {
		return nil, errors.New("invalid gitlab server address")
	}
	if parsed.Scheme != "https" && parsed.Scheme != "http" {
		return nil, errors.New("gitlab server address must use https or http")
	}
	if parsed.User != nil {
		return nil, errors.New("gitlab server address must not contain credentials")
	}
	host := parsed.Hostname()
	if host == "" {
		return nil, errors.New("gitlab server address must have a host")
	}
	prefix, err := gitlabBasePathPrefix(parsed)
	if err != nil {
		return nil, err
	}
	if parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, errors.New("gitlab server address must be an origin")
	}
	if err := rejectPrivateGitLabHost(host); err != nil {
		return nil, err
	}
	out := *parsed
	out.Path = prefix
	out.RawPath = ""
	out.RawQuery = ""
	out.Fragment = ""
	return &out, nil
}

// gitlabBasePathPrefix returns the server address path without a trailing
// slash. Only plain segments are allowed, so the prefix can never escape or
// re-encode the /api/v4/ path appended to it.
func gitlabBasePathPrefix(parsed *url.URL) (string, error) {
	invalid := errors.New("invalid gitlab server address path")
	escaped := parsed.EscapedPath()
	if strings.Contains(escaped, "%") || len(escaped) > gitlabBasePathMaxLength {
		return "", invalid
	}
	prefix := strings.TrimRight(escaped, "/")
	if prefix == "" {
		return "", nil
	}
	for segment := range strings.SplitSeq(strings.TrimPrefix(prefix, "/"), "/") {
		if segment == "." || segment == ".." || !gitlabRepoNameSegment.MatchString(segment) {
			return "", invalid
		}
	}
	return prefix, nil
}

func allowPrivateGitLab() bool {
	return strings.TrimSpace(os.Getenv("ALLOW_PRIVATE_GITLAB")) == "true"
}

// rejectPrivateGitLabHost is a variable so tests can override it.
var rejectPrivateGitLabHost = func(host string) error {
	if allowPrivateGitLab() {
		return nil
	}
	if ip := net.ParseIP(host); ip != nil {
		if isRestrictedIP(ip) {
			return errors.New("gitlab server address must be a public host")
		}
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	addrs, err := net.DefaultResolver.LookupIP(ctx, "ip", host)
	if err != nil || len(addrs) == 0 {
		return errors.New("gitlab server address could not be resolved")
	}
	if slices.ContainsFunc(addrs, isRestrictedIP) {
		return errors.New("gitlab server address must be a public host")
	}
	return nil
}

func isRestrictedIP(ip net.IP) bool {
	if ip.IsUnspecified() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() {
		return true
	}
	if ip4 := ip.To4(); ip4 != nil {
		// 10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, 192.0.2/24, 198.51.100/24, 203.0.113/24.
		switch {
		case ip4[0] == 10:
			return true
		case ip4[0] == 172 && ip4[1] >= 16 && ip4[1] <= 31:
			return true
		case ip4[0] == 192 && ip4[1] == 168:
			return true
		case ip4[0] == 169 && ip4[1] == 254:
			return true
		case ip4[0] == 100 && ip4[1] >= 64 && ip4[1] <= 127:
			return true
		case ip4[0] == 192 && ip4[1] == 0 && ip4[2] == 2:
			return true
		case ip4[0] == 198 && ip4[1] == 51 && ip4[2] == 100:
			return true
		case ip4[0] == 203 && ip4[1] == 0 && ip4[2] == 113:
			return true
		}
		return false
	}
	// IPv6: reject unique-local (fc00::/7), link-local already covered, documentation 2001:db8::/32.
	if len(ip) == net.IPv6len {
		if ip[0]&0xfe == 0xfc {
			return true
		}
		if ip[0] == 0x20 && ip[1] == 0x01 && ip[2] == 0x0d && ip[3] == 0xb8 {
			return true
		}
	}
	return false
}

func validateGitLabForward(req gitlabForwardRequest) (*url.URL, error) {
	base, err := validateGitLabBaseURL(req.BaseURL)
	if err != nil {
		return nil, err
	}
	if req.Path == "" || !strings.HasPrefix(req.Path, "/api/v4/") {
		return nil, errors.New("gitlab request path must start with /api/v4/")
	}
	if len(req.Path) > 2048 {
		return nil, errors.New("invalid gitlab request path")
	}
	for _, r := range req.Path {
		if r < 0x20 || r == 0x7f {
			return nil, errors.New("invalid gitlab request path")
		}
	}
	// The web app sends API paths with encoded segments (a namespaced project
	// as acme%2Fweb). url.URL escapes Path on serialization, so an
	// already-encoded path must be stored as its decoded form plus the raw
	// encoding — otherwise %2F becomes %252F and GitLab answers 404 for a
	// repository the token can actually see.
	decoded, err := url.PathUnescape(req.Path)
	if err != nil {
		return nil, errors.New("invalid gitlab request path")
	}
	for segment := range strings.SplitSeq(decoded, "/") {
		if segment == "." || segment == ".." {
			return nil, errors.New("invalid gitlab request path")
		}
	}
	switch req.Method {
	case http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete:
	default:
		return nil, errors.New("unsupported gitlab request method")
	}
	if len(req.Query) > gitlabForwardMaxQueryBytes {
		return nil, errors.New("gitlab request query is too large")
	}
	if req.Query != "" {
		if _, err := url.ParseQuery(req.Query); err != nil {
			return nil, errors.New("invalid gitlab request query")
		}
	}
	if len(req.BodyJSON) > gitlabForwardMaxBodyBytes {
		return nil, errors.New("gitlab request body is too large")
	}
	if len(strings.TrimSpace(req.AccessToken)) == 0 || len(req.AccessToken) > 512 {
		return nil, errors.New("invalid gitlab access token")
	}
	if strings.ContainsAny(req.AccessToken, " \t\r\n") {
		return nil, errors.New("invalid gitlab access token")
	}
	upstream := *base
	upstream.Path = base.Path + decoded
	upstream.RawPath = base.Path + req.Path
	upstream.RawQuery = req.Query
	return &upstream, nil
}

// gitlabEgressDebug enables request-detail logging for diagnosing failures
// against allow-listed servers. Off by default: API paths name customer
// repositories, so they are only logged when explicitly enabled.
func gitlabEgressDebug() bool {
	return strings.TrimSpace(os.Getenv("GITLAB_EGRESS_DEBUG")) == "true"
}

// redactGitLabQuery drops token-like parameters before logging. Our client
// authenticates by header and never sends these, but a compromised caller must
// not be able to smuggle a secret into the logs through the query string.
func redactGitLabQuery(raw string) string {
	if raw == "" {
		return ""
	}
	values, err := url.ParseQuery(raw)
	if err != nil {
		return "?"
	}
	for key := range values {
		lowered := strings.ToLower(key)
		if strings.Contains(lowered, "token") || strings.Contains(lowered, "secret") || strings.Contains(lowered, "password") {
			values.Set(key, "REDACTED")
		}
	}
	return values.Encode()
}

func gitlabForwardTimeout(method string) time.Duration {
	if method == http.MethodGet {
		return gitlabForwardReadTimeout
	}
	return gitlabForwardWriteTimeout
}

var gitlabHTTPClient = &http.Client{
	Transport: newGitLabTransport(),
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

// newGitLabTransport re-checks the connected address so a host that resolved
// public during validation cannot rebind to a private one before the dial.
// Proxies are disabled: requests must leave through the NAT addresses.
func newGitLabTransport() *http.Transport {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	dialer := &net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second, Control: gitlabDialControl}
	transport.DialContext = dialer.DialContext
	return transport
}

func gitlabDialControl(_, address string, _ syscall.RawConn) error {
	if allowPrivateGitLab() {
		return nil
	}
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return err
	}
	ip := net.ParseIP(host)
	if ip == nil || isRestrictedIP(ip) {
		return errors.New("gitlab server address must be a public host")
	}
	return nil
}

func (h *handler) gitlabForward(w http.ResponseWriter, r *http.Request) {
	if !gitlabSessionAuthAvailable() || !requireServerCallToken(w, r) {
		if gitlabSessionAuthAvailable() {
			return
		}
		writeUnauthorized(w, "service authentication unavailable")
		return
	}
	var req gitlabForwardRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, gitlabForwardMaxBodyBytes+65536))
	if err := decoder.Decode(&req); err != nil {
		writeGitLabEgressError(w, http.StatusBadRequest, "invalid_body", "Invalid GitLab forward request")
		return
	}
	upstream, err := validateGitLabForward(req)
	if err != nil {
		writeGitLabEgressError(w, http.StatusBadRequest, "invalid_gitlab_request", "Invalid GitLab request")
		return
	}
	timeout := gitlabForwardTimeout(req.Method)
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()
	upstreamReq, err := http.NewRequestWithContext(ctx, req.Method, upstream.String(), nil)
	if err != nil {
		writeGitLabEgressError(w, http.StatusBadGateway, "gitlab_forward_failed", "GitLab request could not be sent")
		return
	}
	if req.BodyJSON != "" {
		upstreamReq.Body = io.NopCloser(strings.NewReader(req.BodyJSON))
		upstreamReq.ContentLength = int64(len(req.BodyJSON))
		upstreamReq.GetBody = func() (io.ReadCloser, error) {
			return io.NopCloser(strings.NewReader(req.BodyJSON)), nil
		}
		upstreamReq.Header.Set("Content-Type", "application/json")
	}
	upstreamReq.Header.Set("Authorization", "Bearer "+req.AccessToken)
	accept := strings.TrimSpace(req.Accept)
	if accept == "" {
		accept = "application/json"
	}
	upstreamReq.Header.Set("Accept", accept)
	upstreamReq.Header.Set("User-Agent", "hyperlocalise-go-svc/gitlab-egress")

	resp, err := gitlabHTTPClient.Do(upstreamReq)
	if err != nil {
		slog.Warn("gitlab forward failed before an answer", "error_name", errorName(err))
		if gitlabUpstreamTimedOut(ctx, err) {
			writeGitLabTimeout(w)
			return
		}
		writeGitLabEgressError(w, http.StatusBadGateway, "gitlab_forward_failed", "GitLab request failed")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, gitlabForwardMaxOutputBytes+1))
	if err != nil {
		if gitlabUpstreamTimedOut(ctx, err) {
			writeGitLabTimeout(w)
			return
		}
		writeGitLabEgressError(w, http.StatusBadGateway, "gitlab_forward_failed", "GitLab response could not be read")
		return
	}
	if len(body) > gitlabForwardMaxOutputBytes {
		writeGitLabEgressError(w, http.StatusBadGateway, "gitlab_response_too_large", "GitLab response was too large")
		return
	}
	// Upstream 4xx/5xx carry no customer data by default — just method and
	// status. Set GITLAB_EGRESS_DEBUG=true to also log host, path and query
	// (redacted) while diagnosing an allow-listed server.
	if resp.StatusCode >= 400 {
		attrs := []any{"method", req.Method, "status", resp.StatusCode}
		if gitlabEgressDebug() {
			attrs = append(attrs,
				"host", upstream.Host,
				"path", req.Path,
				"query", redactGitLabQuery(req.Query),
			)
		}
		slog.Warn("gitlab upstream answered with an error", attrs...)
	} else if gitlabEgressDebug() {
		slog.Debug("gitlab upstream answered",
			"method", req.Method,
			"status", resp.StatusCode,
			"host", upstream.Host,
			"path", req.Path,
		)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(gitlabForwardResponse{
		Status:      resp.StatusCode,
		BodyBase64:  base64.StdEncoding.EncodeToString(body),
		ContentType: resp.Header.Get("Content-Type"),
	})
}

func errorName(err error) string {
	if err == nil {
		return "unknown"
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "TimeoutError"
	}
	type causer interface{ Error() string }
	var _ causer = err
	return "request_failed"
}

func validateGitLabArchive(req gitlabArchiveRequest) (base *url.URL, depth int, err error) {
	base, err = validateGitLabBaseURL(req.BaseURL)
	if err != nil {
		return nil, 0, err
	}
	parts := strings.Split(req.RepositoryFullName, "/")
	if len(parts) < 2 || len(parts) > 20 || len(req.RepositoryFullName) > 512 {
		return nil, 0, errors.New("invalid gitlab repository name")
	}
	for _, part := range parts {
		if part == "." || part == ".." || !gitlabRepoNameSegment.MatchString(part) {
			return nil, 0, errors.New("invalid gitlab repository name")
		}
	}
	revision := strings.TrimSpace(req.Revision)
	if revision == "" || len(revision) > 255 || strings.HasPrefix(revision, "-") || strings.ContainsAny(revision, " \t\r\n~^:?*[") {
		return nil, 0, errors.New("invalid gitlab revision")
	}
	depth = req.Depth
	if depth <= 0 {
		depth = 1
	}
	if depth > gitlabCloneDepthMax {
		return nil, 0, errors.New("gitlab clone depth is too large")
	}
	if len(strings.TrimSpace(req.AccessToken)) == 0 || len(req.AccessToken) > 512 {
		return nil, 0, errors.New("invalid gitlab access token")
	}
	return base, depth, nil
}

// gitlabCloneURL has no credentials: it is stored as the archive's origin
// remote, and the token travels in an Authorization header instead.
func gitlabCloneURL(base *url.URL, repositoryFullName string) string {
	clone := *base
	clone.User = nil
	clone.Path = base.Path + "/" + strings.Trim(strings.TrimSpace(repositoryFullName), "/") + ".git"
	clone.RawPath = ""
	clone.RawQuery = ""
	clone.Fragment = ""
	return clone.String()
}

func (h *handler) gitlabArchive(w http.ResponseWriter, r *http.Request) {
	if !gitlabSessionAuthAvailable() || !requireServerCallToken(w, r) {
		if gitlabSessionAuthAvailable() {
			return
		}
		writeUnauthorized(w, "service authentication unavailable")
		return
	}
	var req gitlabArchiveRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536))
	if err := decoder.Decode(&req); err != nil {
		writeGitLabEgressError(w, http.StatusBadRequest, "invalid_body", "Invalid GitLab archive request")
		return
	}
	base, depth, err := validateGitLabArchive(req)
	if err != nil {
		writeGitLabEgressError(w, http.StatusBadRequest, "invalid_gitlab_request", "Invalid GitLab archive request")
		return
	}
	if _, err := exec.LookPath(gitlabGitBinary); err != nil {
		recordGitLabArchiveError(r, err)
		slog.ErrorContext(r.Context(), "gitlab archive unavailable: git not found", "error", err.Error())
		writeGitLabEgressError(w, http.StatusServiceUnavailable, "gitlab_archive_unavailable", "GitLab repository archiving is unavailable")
		return
	}
	extendWriteDeadline(w, gitlabArchiveTimeout)
	ctx, cancel := context.WithTimeout(r.Context(), gitlabArchiveTimeout)
	defer cancel()
	archive, fileCount, usedDepth, err := archiveGitLabRepository(ctx, base, req, depth)
	if err != nil {
		if _, ok := errors.AsType[*gitlabArchiveNotFoundError](err); ok {
			writeGitLabEgressError(w, http.StatusNotFound, "gitlab_not_found", "GitLab repository or revision was not found")
			return
		}
		if tooLarge, ok := errors.AsType[*gitlabArchiveTooLargeError](err); ok {
			recordGitLabArchiveError(r, err)
			slog.WarnContext(r.Context(), "gitlab archive too large", "history", tooLarge.history)
			writeGitLabEgressError(w, http.StatusRequestEntityTooLarge, "gitlab_archive_too_large", gitlabArchiveTooLargeMessage(tooLarge))
			return
		}
		if gitlabUpstreamTimedOut(ctx, err) {
			writeGitLabTimeout(w)
			return
		}
		recordGitLabArchiveError(r, err)
		if errors.Is(err, exec.ErrNotFound) {
			slog.ErrorContext(r.Context(), "gitlab archive unavailable: git not found", "error", err.Error())
			writeGitLabEgressError(w, http.StatusServiceUnavailable, "gitlab_archive_unavailable", "GitLab repository archiving is unavailable")
			return
		}
		slog.WarnContext(r.Context(), "gitlab archive failed", "error", err.Error())
		writeGitLabEgressError(w, http.StatusBadGateway, "gitlab_archive_failed", "GitLab repository could not be archived")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(gitlabArchiveResponse{
		Revision:  strings.TrimSpace(req.Revision),
		Archive:   base64.StdEncoding.EncodeToString(archive),
		FileCount: fileCount,
		Depth:     usedDepth,
	})
}

func gitlabArchiveTooLargeMessage(err *gitlabArchiveTooLargeError) string {
	if err.history {
		return fmt.Sprintf("GitLab repository history is too large to load (over %d MiB in .git, even with only the latest commit)", gitlabArchiveGitMaxBytes>>20)
	}
	return fmt.Sprintf("GitLab repository is too large to load (over %d files or %d MiB)", gitlabArchiveMaxFiles, gitlabArchiveMaxBytes>>20)
}

// archiveGitLabRepository clones at the requested depth. When the work tree
// fits but recent history does not fit in the .git limits, it clones again at
// depth 1 so the caller gets a working repository with less history instead
// of an error. It returns the depth it used.
func archiveGitLabRepository(ctx context.Context, base *url.URL, req gitlabArchiveRequest, depth int) ([]byte, int, int, error) {
	archive, fileCount, err := cloneGitLabArchive(ctx, base, req, depth)
	var tooLarge *gitlabArchiveTooLargeError
	if err == nil || !errors.As(err, &tooLarge) || !tooLarge.history || gitlabCloneDepth(depth) == 1 {
		return archive, fileCount, gitlabCloneDepth(depth), err
	}
	slog.InfoContext(ctx, "gitlab archive history over limit; retrying at depth 1", "requested_depth", gitlabCloneDepth(depth))
	archive, fileCount, err = cloneGitLabArchive(ctx, base, req, 1)
	return archive, fileCount, 1, err
}

// recordGitLabArchiveError puts the failure on the request span, whose status
// the tracing middleware sets only to "HTTP <code>", so APM shows the cause.
func recordGitLabArchiveError(r *http.Request, err error) {
	span := trace.SpanFromContext(r.Context())
	span.RecordError(err)
	span.SetAttributes(attribute.String("gitlab.archive.error", err.Error()))
}

// gitlabCloneDepthArg maps the requested depth to a fixed flag so no request
// value reaches the git command line. Callers ask for a shallow checkout or
// for recent history.
func gitlabCloneDepthArg(depth int) string {
	return "--depth=" + strconv.Itoa(gitlabCloneDepth(depth))
}

// gitlabCloneDepth is the depth a request actually gets: 1 for a shallow
// checkout, otherwise gitlabCloneDepthMax.
func gitlabCloneDepth(depth int) int {
	if depth <= 1 {
		return 1
	}
	return gitlabCloneDepthMax
}

// gitlabGitEnv keeps git from prompting, using stored credentials, using a
// proxy, or following redirects: a public host redirecting to a private address
// would bypass rejectPrivateGitLabHost. Network commands also get the token as
// a header and pin the host to the address that was checked.
func gitlabGitEnv(network gitlabGitNetwork) []string {
	env := make([]string, 0, len(os.Environ())+12)
	for _, kv := range os.Environ() {
		key, _, _ := strings.Cut(kv, "=")
		switch strings.ToLower(key) {
		case "http_proxy", "https_proxy", "all_proxy":
			continue
		}
		env = append(env, kv)
	}
	configs := [][2]string{
		{"credential.helper", ""},
		{"http.followRedirects", "false"},
	}
	if network.resolve != "" {
		configs = append(configs, [2]string{"http.curloptResolve", network.resolve})
	}
	if network.authorization != "" {
		configs = append(configs, [2]string{"http.extraHeader", "Authorization: " + network.authorization})
	}
	env = append(env,
		"GIT_TERMINAL_PROMPT=0",
		"GIT_ALLOW_PROTOCOL=http:https",
		"GIT_CONFIG_COUNT="+strconv.Itoa(len(configs)),
	)
	for i, kv := range configs {
		env = append(env,
			fmt.Sprintf("GIT_CONFIG_KEY_%d=%s", i, kv[0]),
			fmt.Sprintf("GIT_CONFIG_VALUE_%d=%s", i, kv[1]),
		)
	}
	return env
}

type gitlabGitNetwork struct {
	resolve       string
	authorization string
}

func gitlabBasicAuthorization(accessToken string) string {
	return "Basic " + base64.StdEncoding.EncodeToString([]byte("oauth2:"+accessToken))
}

// gitlabResolvePin resolves the server once and returns a curl resolve entry
// (host:port:address), so git connects to the address that passed the
// private-host check instead of resolving the name again.
func gitlabResolvePin(ctx context.Context, base *url.URL) (string, error) {
	host := base.Hostname()
	if net.ParseIP(host) != nil {
		return "", nil
	}
	port := base.Port()
	if port == "" {
		port = "443"
		if base.Scheme == "http" {
			port = "80"
		}
	}
	lookupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	addrs, err := net.DefaultResolver.LookupIP(lookupCtx, "ip", host)
	if err != nil || len(addrs) == 0 {
		return "", errors.New("gitlab server address could not be resolved")
	}
	var pinned net.IP
	for _, addr := range addrs {
		if !allowPrivateGitLab() && isRestrictedIP(addr) {
			return "", errors.New("gitlab server address must be a public host")
		}
		if pinned == nil || (pinned.To4() == nil && addr.To4() != nil) {
			pinned = addr
		}
	}
	address := pinned.String()
	if pinned.To4() == nil {
		address = "[" + address + "]"
	}
	return host + ":" + port + ":" + address, nil
}

type gitlabArchiveNotFoundError struct{ msg string }

func (e *gitlabArchiveNotFoundError) Error() string { return e.msg }

func cloneGitLabArchive(ctx context.Context, base *url.URL, req gitlabArchiveRequest, depth int) ([]byte, int, error) {
	pin, err := gitlabResolvePin(ctx, base)
	if err != nil {
		return nil, 0, err
	}
	remote := gitlabGitEnv(gitlabGitNetwork{resolve: pin, authorization: gitlabBasicAuthorization(req.AccessToken)})
	local := gitlabGitEnv(gitlabGitNetwork{})
	cloneURL := gitlabCloneURL(base, req.RepositoryFullName)
	redact := gitlabGitRedactions(base, cloneURL, req.RepositoryFullName)
	workdir, err := os.MkdirTemp("", "gitlab-archive-")
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = os.RemoveAll(workdir) }()
	checkoutDir := filepath.Join(workdir, "repo")
	// An empty template keeps git's sample hooks and other template files out
	// of .git, so they are not archived or written into the sandbox.
	templateDir := filepath.Join(workdir, "template")
	if err := os.Mkdir(templateDir, 0o700); err != nil {
		return nil, 0, err
	}

	clone := exec.CommandContext(ctx, gitlabGitBinary, "clone", gitlabCloneDepthArg(depth), "--no-checkout", "--template="+templateDir, "--", cloneURL, checkoutDir)
	clone.Env = remote
	if out, err := clone.CombinedOutput(); err != nil {
		output := string(out)
		if isGitNotFoundOutput(output) {
			return nil, 0, &gitlabArchiveNotFoundError{msg: "repository or revision not found"}
		}
		return nil, 0, fmt.Errorf("git clone failed: %w: %s", err, gitlabGitOutputTail(out, redact...))
	}
	revision := strings.TrimSpace(req.Revision)
	checkout := exec.CommandContext(ctx, gitlabGitBinary, "-C", checkoutDir, "checkout", "-q", revision)
	checkout.Env = local
	if _, err := checkout.CombinedOutput(); err != nil {
		// A shallow clone holds only the default branch. Another branch, a tag,
		// or a commit outside that history is fetched on its own; git records it
		// only in FETCH_HEAD because no remote-tracking ref matches.
		fetch := exec.CommandContext(ctx, gitlabGitBinary, "-C", checkoutDir, "fetch", gitlabCloneDepthArg(depth), "--", "origin", revision)
		fetch.Env = remote
		if out, err := fetch.CombinedOutput(); err != nil {
			output := string(out)
			if isGitNotFoundOutput(output) {
				return nil, 0, &gitlabArchiveNotFoundError{msg: "repository or revision not found"}
			}
			return nil, 0, fmt.Errorf("git fetch failed: %w: %s", err, gitlabGitOutputTail(out, redact...))
		}
		fetchHead, err := os.ReadFile(filepath.Join(checkoutDir, ".git", "FETCH_HEAD"))
		if err != nil {
			return nil, 0, fmt.Errorf("git fetch left no FETCH_HEAD: %w", err)
		}
		retry := exec.CommandContext(ctx, gitlabGitBinary, "-C", checkoutDir, "checkout", "-q", "--detach", "FETCH_HEAD")
		if branch, ok := gitlabFetchedBranch(string(fetchHead)); ok {
			retry = exec.CommandContext(ctx, gitlabGitBinary, "-C", checkoutDir, "checkout", "-q", "-B", branch, "FETCH_HEAD")
		}
		retry.Env = local
		if out, err := retry.CombinedOutput(); err != nil {
			if isGitNotFoundOutput(string(out)) {
				return nil, 0, &gitlabArchiveNotFoundError{msg: "repository or revision not found"}
			}
			return nil, 0, fmt.Errorf("git checkout failed: %w: %s", err, gitlabGitOutputTail(out, redact...))
		}
	}
	return buildGitLabArchive(checkoutDir)
}

// gitlabFetchedBranch returns the branch name git recorded in FETCH_HEAD
// ("<sha>\t\tbranch '<name>' of <url>"), so the checkout keeps that name
// instead of a detached HEAD. Tags and commits have no branch name.
func gitlabFetchedBranch(fetchHead string) (string, bool) {
	firstLine, _, _ := strings.Cut(fetchHead, "\n")
	_, rest, found := strings.Cut(firstLine, "\tbranch '")
	if !found {
		return "", false
	}
	name, _, found := strings.Cut(rest, "' of ")
	if !found || name == "" || strings.HasPrefix(name, "-") {
		return "", false
	}
	return name, true
}

func isGitNotFoundOutput(output string) bool {
	lowered := strings.ToLower(output)
	return strings.Contains(lowered, "not found") ||
		strings.Contains(lowered, "could not find") ||
		strings.Contains(lowered, "unknown revision") ||
		strings.Contains(lowered, "did not match any file")
}

// gitlabArchiveLimits holds the limits buildGitLabArchive applies. It is a
// variable only so tests can lower it.
var gitlabArchiveLimits = struct {
	workFiles, gitFiles int
	workBytes, gitBytes int64
}{
	workFiles: gitlabArchiveMaxFiles,
	workBytes: gitlabArchiveMaxBytes,
	gitFiles:  gitlabArchiveGitMaxFiles,
	gitBytes:  gitlabArchiveGitMaxBytes,
}

// gitlabArchiveBudget tracks one part of the archive against its limits.
type gitlabArchiveBudget struct {
	files, maxFiles int
	bytes, maxBytes int64
	history         bool
}

// add counts one file, or reports that the part is over its limits.
func (b *gitlabArchiveBudget) add(size int64) error {
	if b.files+1 > b.maxFiles || b.bytes+size > b.maxBytes {
		return &gitlabArchiveTooLargeError{history: b.history}
	}
	b.files++
	b.bytes += size
	return nil
}

// isGitLabArchiveGitPath reports whether rel (slash-separated, relative to
// the checkout) is inside the top-level .git directory.
func isGitLabArchiveGitPath(rel string) bool {
	return rel == ".git" || strings.HasPrefix(rel, ".git/")
}

func buildGitLabArchive(root string) ([]byte, int, error) {
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	limits := gitlabArchiveLimits
	work := gitlabArchiveBudget{maxFiles: limits.workFiles, maxBytes: limits.workBytes}
	git := gitlabArchiveBudget{maxFiles: limits.gitFiles, maxBytes: limits.gitBytes, history: true}
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return nil
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		name := filepath.ToSlash(rel)
		budget := &work
		if isGitLabArchiveGitPath(name) {
			budget = &git
		}
		// Check the size from the directory entry first, so an oversized
		// file is never read into memory.
		if err := budget.add(info.Size()); err != nil {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if extra := int64(len(data)) - info.Size(); extra > 0 {
			if budget.bytes+extra > budget.maxBytes {
				return &gitlabArchiveTooLargeError{history: budget.history}
			}
			budget.bytes += extra
		}
		mode := int64(0o644)
		if info.Mode().Perm()&0o111 != 0 {
			mode = 0o755
		}
		header := &tar.Header{
			Name:    name,
			Mode:    mode,
			Size:    int64(len(data)),
			ModTime: info.ModTime(),
		}
		if err := tw.WriteHeader(header); err != nil {
			return err
		}
		if _, err := tw.Write(data); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		_ = tw.Close()
		_ = gz.Close()
		return nil, 0, err
	}
	if err := tw.Close(); err != nil {
		_ = gz.Close()
		return nil, 0, err
	}
	if err := gz.Close(); err != nil {
		return nil, 0, err
	}
	return buf.Bytes(), work.files + git.files, nil
}
