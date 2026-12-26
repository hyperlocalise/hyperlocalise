package vercelblob

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

// maxSignedTTL is the limit every driver puts on signed requests.
const maxSignedTTL = time.Hour

// signedToken is the SDK's issueSignedToken() result: a delegation for one pathname and
// operation, and the key that signs URLs under it.
type signedToken struct {
	DelegationToken    string `json:"delegationToken"`
	ClientSigningToken string `json:"clientSigningToken"`
}

// PresignUpload signs a PUT of one blob, as the SDK's issueSignedToken() and presignUrl() do.
// Vercel Blob has no exact size: a positive ContentLength only caps it, so callers must check the
// stored size before they use the file.
func (s *Store) PresignUpload(ctx context.Context, input objectstore.Upload, ttl time.Duration) (objectstore.SignedRequest, error) {
	if err := validatePresign(input.Key, ttl); err != nil {
		return objectstore.SignedRequest{}, err
	}
	if input.ContentType == "" || input.ContentLength < 0 {
		return objectstore.SignedRequest{}, objectstore.ErrInvalidInput
	}
	expiresAt := time.Now().Add(ttl).Truncate(time.Millisecond)
	body := map[string]any{
		"pathname": input.Key, "operations": []string{"put"}, "validUntil": expiresAt.UnixMilli(),
		"allowedContentTypes": []string{input.ContentType},
	}
	params := map[string]string{
		"vercel-blob-add-random-suffix":     "false",
		"vercel-blob-allow-overwrite":       strconv.FormatBool(!input.IfAbsent),
		"vercel-blob-allowed-content-types": input.ContentType,
	}
	if input.ContentLength > 0 {
		body["maximumSizeInBytes"] = input.ContentLength
		params["vercel-blob-maximum-size-in-bytes"] = strconv.FormatInt(input.ContentLength, 10)
	}
	token, err := s.issueSignedToken(ctx, body)
	if err != nil {
		return objectstore.SignedRequest{}, err
	}
	query := token.sign("put", input.Key, params)
	query.Set("pathname", input.Key)
	header := http.Header{}
	header.Set("x-api-version", apiVersion)
	header.Set("x-vercel-blob-store-id", s.storeID)
	header.Set("x-vercel-blob-access", s.access)
	header.Set("x-content-type", input.ContentType)
	return objectstore.SignedRequest{
		URL: s.apiURL + "/?" + query.Encode(), Method: http.MethodPut, Headers: header, ExpiresAt: expiresAt,
	}, nil
}

// PresignDownload signs a GET of one blob. A public store's URLs need no signature and do not
// expire.
func (s *Store) PresignDownload(ctx context.Context, key string, ttl time.Duration) (objectstore.SignedRequest, error) {
	if err := validatePresign(key, ttl); err != nil {
		return objectstore.SignedRequest{}, err
	}
	target, err := s.blobURL(key)
	if err != nil {
		return objectstore.SignedRequest{}, err
	}
	expiresAt := time.Now().Add(ttl).Truncate(time.Millisecond)
	signed := objectstore.SignedRequest{URL: target, Method: http.MethodGet, Headers: http.Header{}, ExpiresAt: expiresAt}
	if s.access == AccessPublic {
		return signed, nil
	}
	parsed, err := url.Parse(target)
	if err != nil {
		return objectstore.SignedRequest{}, objectstore.ErrInvalidInput
	}
	pathname := key
	if strings.HasPrefix(key, "https://") || strings.HasPrefix(key, "http://") {
		pathname = strings.TrimPrefix(parsed.Path, "/")
	}
	token, err := s.issueSignedToken(ctx, map[string]any{
		"pathname": pathname, "operations": []string{"get"}, "validUntil": expiresAt.UnixMilli(),
	})
	if err != nil {
		return objectstore.SignedRequest{}, err
	}
	parsed.RawQuery = token.sign("get", pathname, nil).Encode()
	signed.URL = parsed.String()
	return signed, nil
}

func validatePresign(key string, ttl time.Duration) error {
	if err := objectstore.ValidateKey(key); err != nil {
		return err
	}
	if ttl <= 0 || ttl > maxSignedTTL {
		return objectstore.ErrInvalidInput
	}
	return nil
}

// issueSignedToken asks the Blob API for a delegation; only the read-write token may.
func (s *Store) issueSignedToken(ctx context.Context, input map[string]any) (signedToken, error) {
	body, err := json.Marshal(input)
	if err != nil {
		return signedToken{}, err
	}
	req, err := s.apiRequest(ctx, http.MethodPost, "/signed-token", strings.NewReader(string(body)))
	if err != nil {
		return signedToken{}, err
	}
	req.Header.Set("content-type", "application/json")
	resp, err := s.http.Do(req)
	if err != nil {
		return signedToken{}, fmt.Errorf("vercel blob signed token: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return signedToken{}, apiError(resp)
	}
	var token signedToken
	if err := json.NewDecoder(resp.Body).Decode(&token); err != nil {
		return signedToken{}, fmt.Errorf("vercel blob signed token: decode: %w", err)
	}
	if token.DelegationToken == "" || token.ClientSigningToken == "" {
		return signedToken{}, errors.New("vercel blob signed token: incomplete response")
	}
	return token, nil
}

// sign is the SDK's presign(): an HMAC over the sorted operation, pathname and parameters. It
// returns the query a signed URL carries. The URL expires with the delegation.
func (t signedToken) sign(operation, pathname string, params map[string]string) url.Values {
	lines := []string{"operation=" + operation, "pathname=" + pathname}
	query := url.Values{}
	for name, value := range params {
		lines = append(lines, name+"="+value)
		query.Set(name, value)
	}
	slices.Sort(lines)
	mac := hmac.New(sha256.New, []byte(t.ClientSigningToken))
	mac.Write([]byte(strings.Join(lines, "\n")))
	query.Set("vercel-blob-delegation", t.DelegationToken)
	query.Set("vercel-blob-signature", base64.RawURLEncoding.EncodeToString(mac.Sum(nil)))
	return query
}
