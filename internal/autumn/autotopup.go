package autumn

import (
	"context"
	"log/slog"
	"strings"
	"time"
)

// autoTopupAPIVersion is the first version we know to return why top-ups are paused and what they
// charged this month.
const autoTopupAPIVersion = "2.8.0"

// AutoTopup is how a workspace buys AI credit by itself. One unit of credit is one US dollar.
type AutoTopup struct {
	FeatureID string `json:"feature_id"`
	Enabled   bool   `json:"enabled"`
	// Threshold is the balance below which credit is bought. Autumn never buys any at 0.
	Threshold     float64                 `json:"threshold"`
	Quantity      float64                 `json:"quantity"`
	PurchaseLimit *AutoTopupPurchaseLimit `json:"purchase_limit,omitempty"`
	// Suspension is only read. Autumn sets it after several failed payments in a row.
	Suspension *AutoTopupSuspension `json:"suspension,omitempty"`
}

// AutoTopupPurchaseLimit caps what top-ups may charge in a period.
type AutoTopupPurchaseLimit struct {
	LimitType string   `json:"limit_type,omitempty"`
	Interval  string   `json:"interval,omitempty"`
	Limit     *float64 `json:"limit,omitempty"`
	// Amount and Count are what the period has used. Sending them would change them.
	Amount float64 `json:"amount,omitempty"`
	Count  float64 `json:"count,omitempty"`
	// NextResetAt is when the period ends, in Unix milliseconds. Only read.
	NextResetAt *float64 `json:"next_reset_at,omitempty"`
}

type AutoTopupSuspension struct {
	Reason string `json:"reason"`
}

// MonthlyAutoTopupLimit stops top-ups before they charge more than usd in a month.
func MonthlyAutoTopupLimit(usd float64) *AutoTopupPurchaseLimit {
	return &AutoTopupPurchaseLimit{LimitType: "amount", Interval: "month", Limit: &usd}
}

// periodEnded reports whether Amount and Count are of a period that is over. Autumn may start the
// next one only when it tops up again, so refusing work by the old numbers would keep them.
func (l *AutoTopupPurchaseLimit) periodEnded() bool {
	return l.NextResetAt != nil && time.UnixMilli(int64(*l.NextResetAt)).Before(time.Now())
}

// ChargedUSD is what top-ups charged in this period.
func (l *AutoTopupPurchaseLimit) ChargedUSD() float64 {
	if l.periodEnded() {
		return 0
	}
	return l.Amount
}

func (l *AutoTopupPurchaseLimit) allows(quantity float64) bool {
	if l == nil || l.Limit == nil {
		return true
	}
	if l.LimitType == "amount" {
		return l.ChargedUSD()+quantity <= *l.Limit
	}
	return l.periodEnded() || l.Count < *l.Limit
}

// AutoTopupState is whether and how a workspace tops up its AI credit.
type AutoTopupState struct {
	// Available says that the plan sells AI credit by the dollar.
	Available        bool
	HasPaymentMethod bool
	// Settings is nil until someone sets it up.
	Settings *AutoTopup
}

// WillTopUp reports whether Autumn buys credit once the balance is low.
func (s AutoTopupState) WillTopUp() bool {
	settings := s.Settings
	return s.Available && s.HasPaymentMethod && settings != nil && settings.Enabled &&
		settings.Threshold > 0 && settings.Suspension == nil && settings.PurchaseLimit.allows(settings.Quantity)
}

type autoTopupCustomer struct {
	Subscriptions []struct {
		PlanID string `json:"plan_id"`
		Status string `json:"status"`
		AddOn  bool   `json:"add_on"`
		Plan   *struct {
			Items []struct {
				FeatureID string `json:"feature_id"`
				Price     *struct {
					Interval      string `json:"interval"`
					BillingMethod string `json:"billing_method"`
				} `json:"price"`
			} `json:"items"`
		} `json:"plan"`
	} `json:"subscriptions"`
	// Only its presence matters.
	PaymentMethod   any `json:"payment_method"`
	BillingControls struct {
		AutoTopups []AutoTopup `json:"auto_topups"`
	} `json:"billing_controls"`
}

// sellsAICredit looks for the one-off prepaid AI credit that Autumn needs to top up. Free
// workspaces only ever add credit by hand.
func (c autoTopupCustomer) sellsAICredit() bool {
	for _, subscription := range c.Subscriptions {
		planID := strings.ToLower(subscription.PlanID)
		isFree := planID == PlanFree || strings.HasPrefix(planID, PlanFree+"_") || strings.HasPrefix(planID, PlanFree+"-")
		if subscription.Status != "active" || subscription.AddOn || isFree || subscription.Plan == nil {
			continue
		}
		for _, item := range subscription.Plan.Items {
			if item.FeatureID == AITokens && item.Price != nil &&
				item.Price.Interval == "one_off" && item.Price.BillingMethod == "prepaid" {
				return true
			}
		}
	}
	return false
}

// GetAutoTopup reads a workspace's auto top-up. A workspace Autumn does not know has none.
func (c *Client) GetAutoTopup(ctx context.Context, customerID string) (AutoTopupState, error) {
	var customer autoTopupCustomer
	err := c.post(ctx, "/v1/customers.get", autoTopupAPIVersion, getCustomerBody{
		CustomerID: strings.TrimSpace(customerID),
		Expand:     []string{"payment_method", "subscriptions.plan", "billing_controls.auto_topups.purchase_limit"},
	}, &customer)
	if IsNotFound(err) {
		return AutoTopupState{}, nil
	}
	if err != nil {
		return AutoTopupState{}, err
	}
	state := AutoTopupState{Available: customer.sellsAICredit(), HasPaymentMethod: customer.PaymentMethod != nil}
	for _, settings := range customer.BillingControls.AutoTopups {
		if settings.FeatureID == AITokens {
			state.Settings = &settings
		}
	}
	return state, nil
}

type updateAutoTopupBody struct {
	CustomerID      string `json:"customer_id"`
	BillingControls struct {
		AutoTopups []AutoTopup `json:"auto_topups"`
	} `json:"billing_controls"`
}

// SetAutoTopup calls POST /v1/customers.update. The other billing controls stay as they are.
func (c *Client) SetAutoTopup(ctx context.Context, customerID string, settings AutoTopup) error {
	settings.FeatureID, settings.Suspension = AITokens, nil
	if limit := settings.PurchaseLimit; limit != nil {
		if limit.Limit == nil {
			settings.PurchaseLimit = nil
		} else {
			settings.PurchaseLimit = &AutoTopupPurchaseLimit{LimitType: limit.LimitType, Interval: limit.Interval, Limit: limit.Limit}
		}
	}
	body := updateAutoTopupBody{CustomerID: strings.TrimSpace(customerID)}
	body.BillingControls.AutoTopups = []AutoTopup{settings}
	return c.post(ctx, "/v1/customers.update", autoTopupAPIVersion, body, nil)
}

// CheckAICredit is Check for AI credit, and also allows the work of a workspace that is about to be
// topped up. Autumn tops up when usage is charged, so refusing work at an empty balance would keep
// it empty. It stops allowing work when Autumn pauses the top-ups after failed payments, or when
// they reach the workspace's monthly limit.
func (c *Client) CheckAICredit(ctx context.Context, customerID string, requiredUSD float64) (CheckResponse, error) {
	credit, err := c.Check(ctx, CheckRequest{CustomerID: customerID, FeatureID: AITokens, RequiredBalance: &requiredUSD})
	if err != nil || credit.Allowed {
		return credit, err
	}
	topup, err := c.GetAutoTopup(ctx, customerID)
	if err != nil {
		// The error can hold Autumn's answer, with balances and payment details.
		status, _ := HTTPStatus(err)
		slog.WarnContext(ctx, "auto_topup_unreadable", "organization_id", customerID, "status", status)
		return credit, nil
	}
	credit.Allowed = topup.WillTopUp()
	return credit, nil
}
