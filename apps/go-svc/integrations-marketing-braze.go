package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"

	"golang.org/x/sync/errgroup"
	"golang.org/x/text/language"
)

const (
	brazeListLimit = 100
	// brazeMaxPages bounds the lists that end only with an empty page.
	brazeMaxPages = 101
)

// brazeRestBaseURLs mirrors BRAZE_REST_ENDPOINTS in apps/hyperlocalise-web/src/lib/braze/constants.ts.
var brazeRestBaseURLs = map[string]string{
	"iad-01": "https://rest.iad-01.braze.com",
	"iad-02": "https://rest.iad-02.braze.com",
	"iad-03": "https://rest.iad-03.braze.com",
	"iad-04": "https://rest.iad-04.braze.com",
	"iad-05": "https://rest.iad-05.braze.com",
	"iad-06": "https://rest.iad-06.braze.com",
	"iad-07": "https://rest.iad-07.braze.com",
	"iad-08": "https://rest.iad-08.braze.com",
	"us-10":  "https://rest.us-10.braze.com",
	"fra-01": "https://rest.fra-01.braze.eu",
	"fra-02": "https://rest.fra-02.braze.eu",
	"au-01":  "https://rest.au-01.braze.com",
	"id-01":  "https://rest.id-01.braze.com",
	"jp-01":  "https://rest.jp-01.braze.com",
	"kr-01":  "https://rest.kr-01.braze.com",
}

// brazePermissionPings has one cheap read for each permission the automations need.
var brazePermissionPings = []struct{ permission, path string }{
	{"templates.email.list", "/templates/email/list?limit=1"},
	{"content_blocks.list", "/content_blocks/list?limit=1"},
	{"campaigns.list", "/campaigns/list?page=0"},
	{"canvas.list", "/canvas/list?page=0"},
}

func brazeTemporarilyUnavailable() error {
	return brazeProvider.failure(http.StatusServiceUnavailable, "temporarily_unavailable", "Braze did not accept the request. Wait a moment and try saving again.")
}

func (api *pipesAPI) pingBraze(ctx context.Context, apiKey, endpoint string) error {
	client := api.bearerClient(brazeRestBaseURLs[endpoint], apiKey)
	statuses := make([]int, len(brazePermissionPings))
	var wait sync.WaitGroup
	for i, check := range brazePermissionPings {
		wait.Add(1)
		go func() {
			defer wait.Done()
			// A transport failure leaves the status at 0.
			statuses[i], _, _ = client.get(ctx, check.path)
		}()
	}
	wait.Wait()

	succeeded, unreachable, transient := 0, 0, 0
	var denied []string
	for i, status := range statuses {
		switch {
		case status == 0:
			unreachable++
		case status >= 200 && status <= 299:
			succeeded++
		case status == http.StatusUnauthorized || status == http.StatusForbidden:
			denied = append(denied, brazePermissionPings[i].permission)
		case status == http.StatusTooManyRequests || status >= 500:
			transient++
		}
	}
	switch {
	case succeeded == len(brazePermissionPings):
		return nil
	case succeeded > 0 && len(denied) > 0:
		return brazeProvider.failure(http.StatusBadRequest, "permission_missing",
			"This API key is missing Braze permissions: "+strings.Join(denied, ", ")+". Add them in Settings → APIs and Identifiers, then save again.")
	case len(denied) > 0 && unreachable == 0 && transient == 0:
		return brazeProvider.failure(http.StatusBadRequest, "credentials_invalid", "Braze rejected this API key for that REST cluster. Check both and try again.")
	case transient > 0 && (unreachable == 0 || len(denied) > 0):
		return brazeTemporarilyUnavailable()
	default:
		return brazeProvider.failure(http.StatusBadRequest, "cluster_unreachable", "Could not reach that Braze REST cluster. Confirm the cluster matches the instance that issued the key.")
	}
}

// brazeClientFor uses the signed-in member's own key and cluster.
func (api *pipesAPI) brazeClientFor(ctx context.Context, actor pipesActor) (marketingClient, error) {
	apiKey, err := api.apiKeyFor(ctx, actor.accountRef(), brazeProvider.slug)
	if err != nil {
		return marketingClient{}, brazeProvider.connectionFailure(err)
	}
	endpoint, err := api.savedMarketingSetting(ctx, actor, pipesSettingsBraze)
	if err != nil {
		return marketingClient{}, err
	}
	if endpoint == "" {
		return marketingClient{}, brazeProvider.failure(http.StatusBadRequest, "endpoint_missing", "Save a Braze REST cluster in Integrations before using it.")
	}
	return api.bearerClient(brazeRestBaseURLs[endpoint], apiKey), nil
}

func (api *pipesAPI) getBrazeLibrary(r *http.Request, actor pipesActor) (any, int, error) {
	projectID, err := optionalQueryID(r, "projectId", 128)
	if err != nil {
		return nil, 0, err
	}
	client, err := api.brazeClientFor(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	copyIDs, err := api.brazeCopyIDs(r.Context(), actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	suffixes, err := api.brazeProjectSuffixes(r.Context(), actor.organizationID, projectID)
	if err != nil {
		return nil, 0, err
	}
	library, err := listBrazeLibrary(r.Context(), client, copyIDs, suffixes)
	if err != nil {
		return nil, 0, brazeProvider.listFailure(r.Context(), "library", err)
	}
	return library, http.StatusOK, nil
}

// brazeCopyIDs are the translated copies automations made in Braze for this workspace.
func (api *pipesAPI) brazeCopyIDs(ctx context.Context, organizationID string) (map[string]struct{}, error) {
	rows, err := api.pool.Query(ctx, `
        select distinct copy.value
        from braze_template_sync_states s,
            jsonb_each_text(case when jsonb_typeof(s.locale_copy_ids)='object' then s.locale_copy_ids else '{}'::jsonb end) copy
        where s.organization_id=$1 and copy.value is not null`, organizationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := map[string]struct{}{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		if strings.TrimSpace(id) != "" {
			ids[id] = struct{}{}
		}
	}
	return ids, rows.Err()
}

func (api *pipesAPI) brazeProjectSuffixes(ctx context.Context, organizationID, projectID string) ([]string, error) {
	if projectID == "" {
		return nil, nil
	}
	var source string
	var targetsJSON []byte
	err := api.pool.QueryRow(ctx, `
        select coalesce(source_locale, 'en'), coalesce(target_locales::text, '[]')::text
        from projects where id=$1 and organization_id=$2`, projectID, organizationID).Scan(&source, &targetsJSON)
	if isNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var values []any
	if json.Unmarshal(targetsJSON, &values) != nil {
		return nil, nil //nolint:nilerr // without readable target languages there are no suffixes
	}
	targets := make([]string, 0, len(values))
	for _, value := range values {
		if locale, ok := value.(string); ok {
			targets = append(targets, locale)
		}
	}
	return brazeLocaleSuffixes(source, targets), nil
}

// normalizeBrazeLocale is the tag written onto translated copies, such as fr-FR in Welcome_fr-FR.
func normalizeBrazeLocale(locale string) string {
	normalized := strings.ReplaceAll(strings.TrimSpace(locale), "_", "-")
	tag, err := language.Raw.Parse(normalized)
	if err != nil {
		return normalized
	}
	return tag.String()
}

func brazeLocaleSuffixes(source string, targets []string) []string {
	if strings.TrimSpace(source) == "" {
		source = "en"
	}
	sourceSuffix := normalizeBrazeLocale(source)
	seen := map[string]struct{}{}
	suffixes := make([]string, 0, len(targets))
	for _, target := range targets {
		suffix := normalizeBrazeLocale(target)
		if strings.TrimSpace(target) == "" || suffix == sourceSuffix {
			continue
		}
		key := strings.ToLower(suffix)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		suffixes = append(suffixes, suffix)
	}
	return suffixes
}

var brazeLocaleShapedSuffix = regexp.MustCompile(`_([A-Za-z]{2,3})(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|[0-9]{3}))?$`)

func isBrazeLocaleCopyName(name string, suffixes []string) bool {
	name = strings.TrimSpace(name)
	for _, suffix := range suffixes {
		suffix = strings.TrimSpace(suffix)
		if suffix != "" && strings.HasSuffix(strings.ToLower(name), "_"+strings.ToLower(suffix)) {
			return true
		}
	}
	return brazeLocaleShapedSuffix.MatchString(name)
}

type brazeLibrary struct {
	Templates     []marketingItem `json:"templates"`
	ContentBlocks []marketingItem `json:"contentBlocks"`
}

// listBrazeLibrary lists email templates and Content Blocks without their translated copies.
func listBrazeLibrary(ctx context.Context, client marketingClient, copyIDs map[string]struct{}, suffixes []string) (brazeLibrary, error) {
	library := brazeLibrary{Templates: []marketingItem{}, ContentBlocks: []marketingItem{}}
	add := func(list *[]marketingItem, id, name string) {
		if _, isCopy := copyIDs[id]; isCopy || isBrazeLocaleCopyName(name, suffixes) {
			return
		}
		*list = append(*list, marketingItem{ID: id, Name: name})
	}
	group, ctx := errgroup.WithContext(ctx)
	group.Go(func() error {
		return eachBrazePage(func(query string) (int, error) {
			var page struct {
				Templates []struct {
					ID   string `json:"email_template_id"`
					Name string `json:"template_name"`
				} `json:"templates"`
			}
			err := client.getJSON(ctx, "/templates/email/list?"+query, &page)
			for _, item := range page.Templates {
				add(&library.Templates, item.ID, item.Name)
			}
			return len(page.Templates), err
		})
	})
	group.Go(func() error {
		return eachBrazePage(func(query string) (int, error) {
			var page struct {
				Blocks []struct {
					ID   string `json:"content_block_id"`
					Name string `json:"name"`
				} `json:"content_blocks"`
			}
			err := client.getJSON(ctx, "/content_blocks/list?"+query, &page)
			for _, item := range page.Blocks {
				add(&library.ContentBlocks, item.ID, item.Name)
			}
			return len(page.Blocks), err
		})
	})
	return library, group.Wait()
}

// eachBrazePage reads pages until one comes back short. The request timeout bounds it. Braze refuses
// an offset of 0, so the first page is asked for without one.
func eachBrazePage(read func(query string) (int, error)) error {
	query := fmt.Sprintf("limit=%d", brazeListLimit)
	for offset := 0; ; {
		page := query
		if offset > 0 {
			page = fmt.Sprintf("%s&offset=%d", query, offset)
		}
		count, err := read(page)
		if err != nil {
			return err
		}
		if count < brazeListLimit {
			return nil
		}
		offset += count
	}
}

type brazeCampaigns struct {
	Campaigns []marketingItem `json:"campaigns"`
	Canvases  []marketingItem `json:"canvases"`
}

func (api *pipesAPI) getBrazeCampaigns(r *http.Request, actor pipesActor) (any, int, error) {
	client, err := api.brazeClientFor(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	campaigns, err := listBrazeCampaigns(r.Context(), client)
	if err != nil {
		return nil, 0, brazeProvider.listFailure(r.Context(), "campaigns", err)
	}
	return campaigns, http.StatusOK, nil
}

func listBrazeCampaigns(ctx context.Context, client marketingClient) (brazeCampaigns, error) {
	var result brazeCampaigns
	group, ctx := errgroup.WithContext(ctx)
	group.Go(func() (err error) {
		result.Campaigns, err = listBrazePages(ctx, client, "/campaigns/list", "campaigns")
		return err
	})
	group.Go(func() (err error) {
		result.Canvases, err = listBrazePages(ctx, client, "/canvas/list", "canvases")
		return err
	})
	return result, group.Wait()
}

func listBrazePages(ctx context.Context, client marketingClient, path, key string) ([]marketingItem, error) {
	items := []marketingItem{}
	for page := range brazeMaxPages {
		var body map[string]json.RawMessage
		if err := client.getJSON(ctx, fmt.Sprintf("%s?page=%d", path, page), &body); err != nil {
			return nil, err
		}
		var batch []marketingItem
		if raw := body[key]; raw != nil {
			if err := json.Unmarshal(raw, &batch); err != nil {
				return nil, fmt.Errorf("read response from %s: %w", path, err)
			}
		}
		if len(batch) == 0 {
			break
		}
		for _, item := range batch {
			if strings.TrimSpace(item.ID) == "" {
				continue
			}
			if item.Name == "" {
				item.Name = item.ID
			}
			items = append(items, item)
		}
	}
	return items, nil
}
