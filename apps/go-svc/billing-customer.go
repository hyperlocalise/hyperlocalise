package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

const (
	autumnCheckoutRedirectAlways = "always"
	billingInvoiceLimit          = 50
)

type workspaceBillingSnapshot struct {
	PlanID            string                   `json:"planId"`
	PlanName          string                   `json:"planName"`
	Status            *string                  `json:"status"`
	BillingPeriod     *string                  `json:"billingPeriod"`
	CanceledAt        *int64                   `json:"canceledAt"`
	CurrentPeriodEnd  *int64                   `json:"currentPeriodEnd"`
	HasBillingAccount bool                     `json:"hasBillingAccount"`
	Email             *string                  `json:"email"`
	TaxID             *string                  `json:"taxId"`
	Address           *workspaceBillingAddress `json:"address"`
	PaymentMethod     *workspacePaymentMethod  `json:"paymentMethod"`
	AITokens          workspaceAITokenBalance  `json:"aiTokens"`
}

type workspaceBillingAddress struct {
	LegalName  string `json:"legalName"`
	Line1      string `json:"line1"`
	Line2      string `json:"line2"`
	City       string `json:"city"`
	State      string `json:"state"`
	PostalCode string `json:"postalCode"`
	Country    string `json:"country"`
}

type workspacePaymentMethod struct {
	Brand    string `json:"brand"`
	Last4    string `json:"last4"`
	ExpMonth int    `json:"expMonth"`
	ExpYear  int    `json:"expYear"`
}

type workspaceAITokenBalance struct {
	FeatureID string  `json:"featureId"`
	Remaining float64 `json:"remaining"`
	Granted   float64 `json:"granted"`
	Usage     float64 `json:"usage"`
	// Unlimited is also true while usage over the credit goes on and is invoiced, because installed copies
	// of Iris don't read the two fields below it.
	Unlimited bool `json:"unlimited"`
	// OverageAllowed means usage over the credit is invoiced, up to OverageLimit if there is one.
	OverageAllowed bool     `json:"overageAllowed"`
	OverageLimit   *float64 `json:"overageLimit"`
	NextResetAt    *int64   `json:"nextResetAt"`
}

type workspaceInvoice struct {
	ID        string  `json:"id"`
	Status    string  `json:"status"`
	Total     float64 `json:"total"`
	Currency  string  `json:"currency"`
	CreatedAt int64   `json:"createdAt"`
	HostedURL *string `json:"hostedUrl"`
}

type billingCheckoutBody struct {
	PlanID     string `json:"planId"`
	SuccessURL string `json:"successUrl"`
	CancelURL  string `json:"cancelUrl"`
	ReturnURL  string `json:"returnUrl"`
}

type billingPortalBody struct {
	ReturnURL string `json:"returnUrl"`
}

var paidAutumnPlans = map[string]string{
	autumn.PlanStarter:    "Starter",
	autumn.PlanGrowth:     "Growth",
	autumn.PlanEnterprise: "Enterprise",
}

func (api *billingAPI) serveBilling(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:read", "billing_read_forbidden", "Billing settings require workspace admin access")
	if !ok {
		return
	}
	snapshot, err := api.billingSnapshot(ctx, actor.OrganizationID)
	if err != nil {
		writeBillingError(w, r, "customer", err)
		return
	}
	writeJSON(w, http.StatusOK, snapshot)
}

func (api *billingAPI) serveInvoices(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:read", "billing_read_forbidden", "Billing settings require workspace admin access")
	if !ok {
		return
	}
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		writeJSON(w, http.StatusOK, emptyInvoicePage())
		return
	}
	listed, err := api.autumn.ListInvoices(ctx, autumn.ListInvoicesRequest{
		CustomerID:  actor.OrganizationID,
		Limit:       billingInvoiceLimit,
		StartCursor: strings.TrimSpace(r.URL.Query().Get("cursor")),
	})
	if err != nil {
		if autumn.IsNotFound(err) {
			writeJSON(w, http.StatusOK, emptyInvoicePage())
			return
		}
		writeBillingError(w, r, "invoices", mapAutumnBillingError(err, "Unable to load invoices"))
		return
	}
	invoices := make([]workspaceInvoice, 0, len(listed.List))
	for _, invoice := range listed.List {
		invoices = append(invoices, workspaceInvoice{
			ID:        invoice.ID,
			Status:    invoice.Status,
			Total:     invoice.Total,
			Currency:  invoice.Currency,
			CreatedAt: invoice.CreatedAt,
			HostedURL: invoice.HostedInvoiceURL,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"invoices": invoices, "nextCursor": listed.NextCursor})
}

const contactUsAboutEnterprise = "Contact us to set up, change or end an Enterprise contract"

func hasContractPlan(subscriptions []autumn.CustomerSubscription) bool {
	return slices.ContainsFunc(subscriptions, func(subscription autumn.CustomerSubscription) bool {
		return (subscription.Status == "active" || subscription.Status == "scheduled") && knownPlanTier(subscription.PlanID, "") == autumn.PlanEnterprise
	})
}

func (api *billingAPI) serveCheckout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeBillingError(w, r, "origin", billingFailure(403, "forbidden", "Cross-origin request denied"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:write", "billing_write_forbidden", "Only workspace admins can change plans or open the billing portal")
	if !ok {
		return
	}
	var body billingCheckoutBody
	if err := decodeBillingJSON(r, &body); err != nil {
		writeBillingError(w, r, "payload", billingFailure(400, "invalid_billing_payload", "Invalid billing payload"))
		return
	}
	planID := strings.ToLower(strings.TrimSpace(body.PlanID))
	if planID == autumn.PlanEnterprise {
		// It comes with a contract, and may be invoiced for usage over what it includes.
		writeBillingError(w, r, "plan", billingFailure(400, "invalid_plan", contactUsAboutEnterprise))
		return
	}
	if _, ok := paidAutumnPlans[planID]; !ok {
		writeBillingError(w, r, "plan", billingFailure(400, "invalid_plan", "Checkout only supports starter or growth"))
		return
	}
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		writeBillingError(w, r, "availability", billingFailure(503, "billing_unavailable", "Billing is unavailable"))
		return
	}
	customer, err := api.autumn.GetCustomer(ctx, actor.OrganizationID)
	if err != nil && !autumn.IsNotFound(err) {
		writeBillingError(w, r, "customer", mapAutumnBillingError(err, "Unable to start checkout"))
		return
	}
	if hasContractPlan(customer.Subscriptions) {
		// Another plan would end the contract, also one that starts later.
		writeBillingError(w, r, "plan", billingFailure(400, "invalid_plan", contactUsAboutEnterprise))
		return
	}
	attached, err := api.autumn.Attach(ctx, autumn.AttachRequest{
		CustomerID:   actor.OrganizationID,
		PlanID:       planID,
		SuccessURL:   strings.TrimSpace(body.SuccessURL),
		RedirectMode: autumnCheckoutRedirectAlways,
	})
	if err != nil {
		writeBillingError(w, r, "attach", mapAutumnBillingError(err, "Unable to start checkout"))
		return
	}
	url := strings.TrimSpace(derefBillingString(attached.PaymentURL))
	if url == "" {
		url = strings.TrimSpace(body.SuccessURL)
	}
	if url == "" {
		writeBillingError(w, r, "attach", billingFailure(502, "billing_checkout_url_missing", "Checkout did not return a payment URL"))
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"url": url, "planId": planID})
}

func (api *billingAPI) servePortal(w http.ResponseWriter, r *http.Request) {
	api.openPortal(w, r)
}

func (api *billingAPI) serveTopup(w http.ResponseWriter, r *http.Request) {
	api.openPortal(w, r)
}

func (api *billingAPI) openPortal(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if denyBrowserMutation(r) {
		writeBillingError(w, r, "origin", billingFailure(403, "forbidden", "Cross-origin request denied"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), billingRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)
	actor, ok := api.authorize(w, r, "billing:write", "billing_write_forbidden", "Only workspace admins can change plans or open the billing portal")
	if !ok {
		return
	}
	var body billingPortalBody
	if r.ContentLength != 0 {
		if err := decodeBillingJSON(r, &body); err != nil && !errors.Is(err, io.EOF) {
			writeBillingError(w, r, "payload", billingFailure(400, "invalid_billing_payload", "Invalid billing payload"))
			return
		}
	}
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		writeBillingError(w, r, "availability", billingFailure(503, "billing_unavailable", "Billing is unavailable"))
		return
	}
	opened, err := api.autumn.OpenPortal(ctx, autumn.OpenPortalRequest{
		CustomerID: actor.OrganizationID,
		ReturnURL:  strings.TrimSpace(body.ReturnURL),
	})
	if err != nil {
		writeBillingError(w, r, "portal", mapAutumnBillingError(err, "Unable to open the billing portal"))
		return
	}
	if strings.TrimSpace(opened.URL) == "" {
		writeBillingError(w, r, "portal", billingFailure(502, "billing_portal_url_missing", "Billing portal did not return a URL"))
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"url": opened.URL})
}

func (api *billingAPI) billingSnapshot(ctx context.Context, organizationID string) (workspaceBillingSnapshot, error) {
	snapshot := emptyBillingSnapshot()
	if api.autumn == nil || !api.autumn.HasSecretKey() {
		return snapshot, nil
	}
	customer, err := api.autumn.GetCustomer(ctx, organizationID, "payment_method", "billing_details", "subscriptions.plan")
	if err != nil {
		if autumn.IsNotFound(err) {
			return snapshot, nil
		}
		return workspaceBillingSnapshot{}, mapAutumnBillingError(err, "Unable to load billing")
	}
	return billingSnapshotFromCustomer(customer), nil
}

func emptyBillingSnapshot() workspaceBillingSnapshot {
	return workspaceBillingSnapshot{
		PlanID:            autumn.PlanFree,
		PlanName:          "Free",
		HasBillingAccount: false,
		AITokens: workspaceAITokenBalance{
			FeatureID: autumn.FeatureAITokens,
		},
	}
}

func billingSnapshotFromCustomer(customer autumn.Customer) workspaceBillingSnapshot {
	snapshot := emptyBillingSnapshot()
	snapshot.HasBillingAccount = strings.TrimSpace(customer.ID) != ""
	snapshot.Email = customer.Email
	if customer.BillingDetails != nil {
		if customer.BillingDetails.Email != nil {
			snapshot.Email = customer.BillingDetails.Email
		}
		snapshot.TaxID = customer.BillingDetails.TaxID
		snapshot.Address = mapBillingAddress(customer.BillingDetails)
	}
	if customer.PaymentMethod != nil && strings.TrimSpace(customer.PaymentMethod.Last4) != "" {
		snapshot.PaymentMethod = &workspacePaymentMethod{
			Brand:    customer.PaymentMethod.Brand,
			Last4:    customer.PaymentMethod.Last4,
			ExpMonth: customer.PaymentMethod.ExpMonth,
			ExpYear:  customer.PaymentMethod.ExpYear,
		}
	}
	if subscription, ok := activeCustomerSubscription(customer.Subscriptions); ok {
		snapshot.PlanID = canonicalPlanID(subscription.PlanID, subscriptionPlanName(subscription))
		snapshot.PlanName = planDisplayName(subscription)
		snapshot.Status = optionalBillingString(subscription.Status)
		snapshot.CanceledAt = subscription.CanceledAt
		snapshot.CurrentPeriodEnd = subscription.CurrentPeriodEnd
	}
	if balance, ok := customer.Balances[autumn.FeatureAITokens]; ok {
		snapshot.AITokens = workspaceAITokenBalance{
			FeatureID: autumn.FeatureAITokens,
			Remaining: max(0, derefFloat(balance.Remaining)),
			Granted:   derefFloat(balance.Granted),
			Usage:     derefFloat(balance.Usage),
			// Work doesn't stop at zero when usage over the credit is invoiced. Iris tells people that they
			// have no credit left when this is false and nothing remains.
			Unlimited:      balance.Unlimited || balance.OverageAllowed,
			OverageAllowed: balance.OverageAllowed && !balance.Unlimited,
			NextResetAt:    balance.NextResetAt,
		}
		if credit := &snapshot.AITokens; credit.OverageAllowed {
			credit.OverageLimit = customer.OverageLimit(autumn.FeatureAITokens)
			// The same check as before AI work starts.
			if limit := credit.OverageLimit; limit != nil && credit.Granted+*limit-credit.Usage < irisMinAICreditUSD {
				credit.Unlimited = false
			}
		}
	}
	return snapshot
}

// activeCustomerSubscription picks the workspace plan subscription. Among
// active ones a paid tier wins over free (the default free plan can stay
// active beside a paid one), and a known tier over anything else, such as an
// add-on. With nothing active, the first listed.
func activeCustomerSubscription(subscriptions []autumn.CustomerSubscription) (autumn.CustomerSubscription, bool) {
	if len(subscriptions) == 0 {
		return autumn.CustomerSubscription{}, false
	}
	best, bestRank := subscriptions[0], -1
	for _, subscription := range subscriptions {
		if subscription.Status != "active" {
			continue
		}
		if rank := subscriptionRank(subscription); rank > bestRank {
			best, bestRank = subscription, rank
		}
	}
	return best, true
}

// subscriptionRank orders active subscriptions: paid tier, then free, then
// anything else.
func subscriptionRank(subscription autumn.CustomerSubscription) int {
	switch knownPlanTier(subscription.PlanID, subscriptionPlanName(subscription)) {
	case "":
		return 0
	case autumn.PlanFree:
		return 1
	default:
		return 2
	}
}

func subscriptionPlanName(subscription autumn.CustomerSubscription) string {
	if subscription.Plan != nil && subscription.Plan.Name != nil {
		return *subscription.Plan.Name
	}
	return ""
}

// knownPlanTier maps an Autumn plan to free, starter, growth or enterprise.
// Autumn ids and names can carry suffixes ("growth_monthly", "Growth Plan"),
// so it matches the id, then the id's leading word, then the name's. It
// returns "" when nothing matches.
func knownPlanTier(planID, name string) string {
	for _, candidate := range []string{planID, name} {
		normalized := strings.ToLower(strings.TrimSpace(candidate))
		if isKnownPlanTier(normalized) {
			return normalized
		}
		words := strings.FieldsFunc(normalized, func(r rune) bool {
			return r == '_' || r == '-' || r == ' '
		})
		if len(words) > 0 && isKnownPlanTier(words[0]) {
			return words[0]
		}
	}
	return ""
}

func isKnownPlanTier(planID string) bool {
	if planID == autumn.PlanFree {
		return true
	}
	_, ok := paidAutumnPlans[planID]
	return ok
}

// canonicalPlanID returns the tier id clients compare against, or the raw
// Autumn id for plans outside the known tiers.
func canonicalPlanID(planID, name string) string {
	if tier := knownPlanTier(planID, name); tier != "" {
		return tier
	}
	return planID
}

func planDisplayName(subscription autumn.CustomerSubscription) string {
	if subscription.Plan != nil && subscription.Plan.Name != nil && strings.TrimSpace(*subscription.Plan.Name) != "" {
		return strings.TrimSpace(*subscription.Plan.Name)
	}
	tier := knownPlanTier(subscription.PlanID, "")
	if name, ok := paidAutumnPlans[tier]; ok {
		return name
	}
	if tier == autumn.PlanFree {
		return "Free"
	}
	return formatPlanIDLabel(subscription.PlanID)
}

func formatPlanIDLabel(planID string) string {
	parts := strings.FieldsFunc(planID, func(r rune) bool { return r == '_' || r == '-' })
	for i, part := range parts {
		if part == "" {
			continue
		}
		parts[i] = strings.ToUpper(part[:1]) + part[1:]
	}
	return strings.Join(parts, " ")
}

func mapBillingAddress(details *autumn.CustomerBillingDetails) *workspaceBillingAddress {
	if details == nil || details.Address == nil {
		return nil
	}
	address := details.Address
	mapped := &workspaceBillingAddress{
		LegalName:  derefBillingString(details.Name),
		Line1:      derefBillingString(address.Line1),
		Line2:      derefBillingString(address.Line2),
		City:       derefBillingString(address.City),
		State:      derefBillingString(address.State),
		PostalCode: derefBillingString(address.PostalCode),
		Country:    derefBillingString(address.Country),
	}
	if mapped.LegalName == "" && mapped.Line1 == "" && mapped.City == "" && mapped.Country == "" {
		return nil
	}
	return mapped
}

func emptyInvoicePage() map[string]any {
	return map[string]any{"invoices": []workspaceInvoice{}, "nextCursor": nil}
}

func mapAutumnBillingError(err error, fallback string) error {
	status, ok := autumn.HTTPStatus(err)
	if !ok {
		return billingFailure(http.StatusBadGateway, "billing_upstream_error", fallback)
	}
	switch status {
	case http.StatusUnauthorized, http.StatusForbidden:
		// Autumn rejected the server API key. Do not leak 401/403 to the caller.
		return billingFailure(http.StatusBadGateway, "billing_upstream_error", fallback)
	}
	if status >= 400 && status < 500 {
		return billingFailure(status, "billing_upstream_error", fallback)
	}
	return billingFailure(http.StatusBadGateway, "billing_upstream_error", fallback)
}

func decodeBillingJSON(r *http.Request, dest any) error {
	decoder := json.NewDecoder(io.LimitReader(r.Body, 64<<10))
	if err := decoder.Decode(dest); err != nil {
		return err
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return io.ErrUnexpectedEOF
	}
	return nil
}

func derefBillingString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func derefFloat(value *float64) float64 {
	if value == nil {
		return 0
	}
	return *value
}

func optionalBillingString(value string) *string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
