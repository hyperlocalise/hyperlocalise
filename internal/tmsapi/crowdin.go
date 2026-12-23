package tmsapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/crowdin/crowdin-api-client-go/crowdin"
	"github.com/crowdin/crowdin-api-client-go/crowdin/model"
)

const (
	crowdinCloudHost = "api.crowdin.com"
	crowdinAPIPath   = "/api/v2"
	crowdinPageLimit = 500
)

// Crowdin calls Crowdin's API v2 through our fork of its SDK. Use the SDK's
// services, or the methods here to decode into your own types.
type Crowdin struct {
	*crowdin.Client
	// path is what comes before every path given to JSON.
	path string
}

// NewCrowdinSDK returns a client signed in with an API token. Give httpClient a
// CrowdinTransport to call another host than api.crowdin.com.
func NewCrowdinSDK(token string, httpClient *http.Client) (*Crowdin, error) {
	sdk, err := crowdin.NewClient(token, crowdin.WithHTTPClient(httpClient))
	if err != nil {
		return nil, err
	}
	return &Crowdin{Client: sdk, path: crowdinAPIPath}, nil
}

// NewCrowdin returns a client signed in by cfg.Auth, for the API at cfg.BaseURL,
// which ends in /api/v2.
func NewCrowdin(cfg Config) (*Crowdin, error) {
	base, err := url.Parse(strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/"))
	if err != nil {
		return nil, fmt.Errorf("parse Crowdin base URL: %w", err)
	}
	if base.String() == "" {
		base = &url.URL{Scheme: "https", Host: crowdinCloudHost, Path: crowdinAPIPath}
	}
	root := &url.URL{Scheme: base.Scheme, Host: base.Host}
	doer := cfg.HTTP
	if doer == nil {
		doer = http.DefaultClient
	}
	signed := roundTripper(func(req *http.Request) (*http.Response, error) {
		req = req.Clone(req.Context())
		req.Header.Del("Authorization")
		req.Header.Set("Accept", "application/json")
		if cfg.Auth != nil {
			name, value, err := cfg.Auth(req.Context())
			if err != nil {
				return nil, err
			}
			req.Header.Set(name, value)
		}
		return doer.Do(req)
	})
	// The transport replaces the SDK's own sign-in, which wants some token.
	client, err := NewCrowdinSDK("signed-by-transport", &http.Client{
		Transport: CrowdinTransport(signed, root),
		// doer already follows the redirects it wants to follow.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	})
	if err != nil {
		return nil, err
	}
	client.path = base.Path
	return client, nil
}

type roundTripper func(*http.Request) (*http.Response, error)

func (f roundTripper) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

// CrowdinTransport sends requests for api.crowdin.com to root instead.
func CrowdinTransport(base http.RoundTripper, root *url.URL) http.RoundTripper {
	if base == nil {
		base = http.DefaultTransport
	}
	if root != nil && root.Path == "" {
		// Joining onto an empty path makes a relative one.
		root = &url.URL{Scheme: root.Scheme, Host: root.Host, Path: "/"}
	}
	return roundTripper(func(req *http.Request) (*http.Response, error) {
		if root == nil || !strings.EqualFold(req.URL.Host, crowdinCloudHost) {
			return base.RoundTrip(req)
		}
		moved := req.Clone(req.Context())
		target := root.JoinPath(req.URL.EscapedPath())
		target.RawQuery = req.URL.RawQuery
		moved.URL, moved.Host = target, target.Host
		return base.RoundTrip(moved)
	})
}

// JSON sends a request and decodes the response into out. A nil out ignores the
// response. A refusal is an *Error.
func (c *Crowdin) JSON(ctx context.Context, method, path string, body, out any) error {
	path = c.path + path
	var res *crowdin.Response
	var err error
	switch method {
	case http.MethodGet:
		res, err = c.Get(ctx, path, nil, out)
	case http.MethodPost:
		res, err = c.Post(ctx, path, body, out)
	case http.MethodPatch:
		res, err = c.Patch(ctx, path, body, out)
	case http.MethodPut:
		res, err = c.Put(ctx, path, body, out)
	case http.MethodDelete:
		res, err = c.Delete(ctx, path, out)
	default:
		return fmt.Errorf("crowdin: unsupported method %s", method)
	}
	if res != nil && res.Response != nil && (res.StatusCode < 200 || res.StatusCode > 299) {
		return &Error{Status: res.StatusCode, Message: strings.TrimSpace(crowdinMessage(err))}
	}
	return err
}

// crowdinMessage is Crowdin's own explanation, or "" when it gave none.
func crowdinMessage(err error) string {
	var refused *model.ErrorResponse
	var invalid *model.ValidationErrorResponse
	var invalidBatch *model.BatchValidationErrorResponse
	switch {
	case errors.As(err, &refused):
		return refused.Err.Message
	case errors.As(err, &invalid):
		return invalid.Error()
	case errors.As(err, &invalidBatch):
		return invalidBatch.Error()
	default:
		return ""
	}
}

type crowdinItem[T any] struct {
	Data T `json:"data"`
}

// CrowdinGet reads one resource out of Crowdin's {"data":…} envelope.
func CrowdinGet[T any](ctx context.Context, c *Crowdin, path string) (T, error) {
	return CrowdinSend[T](ctx, c, http.MethodGet, path, nil)
}

// CrowdinSend changes a resource and returns it.
func CrowdinSend[T any](ctx context.Context, c *Crowdin, method, path string, body any) (T, error) {
	var out crowdinItem[T]
	err := c.JSON(ctx, method, path, body, &out)
	return out.Data, err
}

// crowdinPage reads one page of a collection. path can have a query.
func crowdinPage[T any](ctx context.Context, c *Crowdin, path string, offset, limit int) ([]T, error) {
	separator := "?"
	if strings.Contains(path, "?") {
		separator = "&"
	}
	var page struct {
		Data []json.RawMessage `json:"data"`
	}
	path += separator + "limit=" + strconv.Itoa(limit) + "&offset=" + strconv.Itoa(offset)
	if err := c.JSON(ctx, http.MethodGet, path, nil, &page); err != nil {
		return nil, err
	}
	items := make([]T, 0, len(page.Data))
	for _, raw := range page.Data {
		var item crowdinItem[T]
		if err := json.Unmarshal(raw, &item); err != nil {
			return nil, fmt.Errorf("decode response: %w", err)
		}
		items = append(items, item.Data)
	}
	return items, nil
}

// CrowdinList reads a whole collection. path can have a query.
func CrowdinList[T any](ctx context.Context, c *Crowdin, path string) ([]T, error) {
	items := []T{}
	err := List{}.pages(crowdinPageLimit, func(page, limit int, _ url.Values) (int, bool, error) {
		batch, err := crowdinPage[T](ctx, c, path, page*limit, limit)
		items = append(items, batch...)
		return len(batch), false, err
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}
