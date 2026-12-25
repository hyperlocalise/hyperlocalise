package notion

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const pageID = "0c0f4d3e-1111-4222-8333-444455556666"

// localNotion sends the client's requests to a test server.
type localNotion struct{ server *httptest.Server }

func (l localNotion) Do(req *http.Request) (*http.Response, error) {
	target, err := url.Parse(l.server.URL)
	if err != nil {
		return nil, err
	}
	req.URL.Scheme, req.URL.Host = target.Scheme, target.Host
	return l.server.Client().Do(req)
}

func testClient(t *testing.T, handler http.HandlerFunc) Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return Client{HTTP: localNotion{server}, Token: "secret"}
}

func write(t *testing.T, w http.ResponseWriter, body string) {
	t.Helper()
	_, err := w.Write([]byte(body))
	require.NoError(t, err)
}

func TestSearchPagesLeavesOutTrashedPages(t *testing.T) {
	client := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/v1/search", r.URL.Path)
		require.Equal(t, "Bearer secret", r.Header.Get("Authorization"))
		require.Equal(t, apiVersion, r.Header.Get("Notion-Version"))
		write(t, w, `{"results":[
			{"object":"page","id":"0c0f4d3e111142228333444455556666","url":"https://www.notion.so/x","last_edited_time":"2026-12-24T10:00:00.000Z",
			 "icon":{"type":"emoji","emoji":"📘"},"properties":{"Name":{"type":"title","title":[{"plain_text":"Style "},{"plain_text":"guide"}]}}},
			{"object":"page","id":"1c0f4d3e111142228333444455556666","in_trash":true,"properties":{}}
		],"next_cursor":"more"}`)
	})
	pages, next, err := client.SearchPages(t.Context(), "style", "")
	require.NoError(t, err)
	require.Equal(t, "more", next)
	require.Equal(t, []Page{{ID: pageID, Title: "Style guide", URL: "https://www.notion.so/x", Icon: "📘", LastEditedAt: "2026-12-24T10:00:00.000Z"}}, pages)
}

func TestDatabasesAreFoundByTheirDataSources(t *testing.T) {
	client := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/databases/"+pageID {
			write(t, w, `{"object":"database","id":"0c0f4d3e111142228333444455556666","title":[{"plain_text":"Products"}],
				"data_sources":[{"id":"1c0f4d3e111142228333444455556666","name":"Shop"},{"id":"2c0f4d3e111142228333444455556666","name":""}]}`)
			return
		}
		require.Equal(t, "/v1/search", r.URL.Path)
		body, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		require.Contains(t, string(body), `"value":"data_source"`)
		write(t, w, `{"results":[{"object":"data_source","id":"1c0f4d3e111142228333444455556666","title":[{"plain_text":"Shop"}],
			"properties":{"Name":{"id":"title","type":"title","title":{}}}}]}`)
	})
	found, _, err := client.SearchDatabases(t.Context(), "shop", "")
	require.NoError(t, err)
	require.Len(t, found, 1)
	require.Equal(t, "Shop", found[0].Title)
	byLink, err := client.Databases(t.Context(), pageID)
	require.NoError(t, err)
	require.Len(t, byLink, 2)
	require.Equal(t, []string{"Shop", "Products"}, []string{byLink[0].Title, byLink[1].Title})
	require.Equal(t, "1c0f4d3e-1111-4222-8333-444455556666", byLink[0].ID)
}

func TestMarkdownReadsThePartsNotionLeftOut(t *testing.T) {
	client := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "v2", r.URL.Query().Get("markdown_version"))
		switch r.URL.Path {
		case "/v1/pages/" + pageID + "/markdown":
			write(t, w, `{"markdown":"first","truncated":true,"unknown_block_ids":["second","form"]}`)
		case "/v1/pages/second/markdown":
			write(t, w, `{"markdown":"second","truncated":false,"unknown_block_ids":[]}`)
		default:
			w.WriteHeader(http.StatusNotFound)
			write(t, w, `{"code":"object_not_found"}`)
		}
	})
	markdown, complete, err := client.Markdown(t.Context(), pageID)
	require.NoError(t, err)
	require.False(t, complete, "one block could not be read")
	require.Equal(t, "first\n\nsecond", markdown)
}

func TestRequestsWaitForTheRateLimit(t *testing.T) {
	calls := 0
	client := testClient(t, func(w http.ResponseWriter, _ *http.Request) {
		calls++
		if calls == 1 {
			w.Header().Set("Retry-After", "0")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		write(t, w, `{"object":"page","id":"`+pageID+`"}`)
	})
	page, err := client.Page(t.Context(), pageID)
	require.NoError(t, err)
	require.Equal(t, pageID, page.ID)
	require.Equal(t, 2, calls)
}

func TestErrorsKeepTheirKind(t *testing.T) {
	for status, want := range map[int]error{
		http.StatusUnauthorized: ErrUnauthorized,
		http.StatusForbidden:    ErrNotFound,
		http.StatusNotFound:     ErrNotFound,
		http.StatusBadRequest:   ErrInvalid,
	} {
		client := testClient(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) })
		_, err := client.Page(t.Context(), pageID)
		require.ErrorIs(t, err, want)
	}
	// A long wait is left to the next check instead of holding this request.
	client := testClient(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Retry-After", "600")
		w.WriteHeader(http.StatusTooManyRequests)
	})
	_, err := client.Page(t.Context(), pageID)
	require.ErrorIs(t, err, ErrUnavailable)
	client.HTTP = failingHTTP{}
	_, err = client.Page(t.Context(), pageID)
	require.ErrorIs(t, err, ErrUnavailable)
}

type failingHTTP struct{}

func (failingHTTP) Do(*http.Request) (*http.Response, error) { return nil, errors.New("no route") }

func TestPageIDFromLink(t *testing.T) {
	for link, want := range map[string]string{
		"https://www.notion.so/acme/Style-guide-0c0f4d3e111142228333444455556666?pvs=4":                      pageID,
		"https://acme.notion.site/0c0f4d3e111142228333444455556666":                                          pageID,
		"https://app.notion.com/p/" + pageID:                                                                 pageID,
		"https://www.notion.so/ffffffffffffffffffffffffffffffff?v=1&p=0c0f4d3e111142228333444455556666&pm=s": pageID,
		"https://notion.so.example.com/0c0f4d3e111142228333444455556666":                                     "",
		"http://www.notion.so/0c0f4d3e111142228333444455556666":                                              "",
		"Style guide": "",
	} {
		require.Equal(t, want, PageIDFromLink(link), link)
	}
}

func TestPlainMarkdown(t *testing.T) {
	source := strings.Join([]string{
		`<h2 color="blue">Tone</h2>`,
		``,
		`<callout icon="💡" color="gray_bg">`,
		``,
		`Say **please**, never \<blink>.<br><u>Always</u>.`,
		``,
		`</callout>`,
		``,
		`<toggle heading="h3">Dates`,
		``,
		`<ul>`,
		`<li>From <date start="2026-01-02"/></li>`,
		`</ul>`,
		``,
		`</toggle>`,
		``,
		`<table header-row="true">`,
		`<tr>`,
		`<td>Term</td>`,
		`<td>Use</td>`,
		`</tr>`,
		`<tr>`,
		`<td>login</td>`,
		`<td>sign in</td>`,
		`</tr>`,
		`</table>`,
		``,
		`![A caption](https://files.example.com/signed?token=1)`,
		``,
		`<todo checked>Done</todo>`,
		``,
		"Write `<page>` and <mypage> as they are.",
		``,
		"```html",
		`<callout>kept</callout>`,
		"```",
		``,
		`<page url="https://www.notion.so/0c0f4d3e111142228333444455556666">French</page>`,
		``,
		`<database url="https://www.notion.so/1c0f4d3e111142228333444455556666">Terms</database>`,
	}, "\n")
	text, subpages := PlainMarkdown(source)
	require.Equal(t, strings.Join([]string{
		`## Tone`,
		``,
		`Say **please**, never <blink>. Always.`,
		``,
		`### Dates`,
		``,
		`- From 2026-01-02`,
		``,
		`| Term | Use |`,
		`| --- | --- |`,
		`| login | sign in |`,
		``,
		`A caption`,
		``,
		`- [x] Done`,
		``,
		"Write `<page>` and <mypage> as they are.",
		``,
		"```html",
		`<callout>kept</callout>`,
		"```",
		``,
		`French`,
		``,
		`Terms`,
	}, "\n"), text)
	require.Equal(t, []Subpage{{ID: pageID, Title: "French", URL: "https://www.notion.so/0c0f4d3e111142228333444455556666"}}, subpages)
}
