package autumn

import "context"

// Plan is the subset of plans.list that says what a plan includes. Prices are left out on purpose.
type Plan struct {
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	AddOn bool       `json:"add_on"`
	Items []PlanItem `json:"items"`
}

// PlanItem is one feature of a plan. A feature that is only on or off has nothing included.
type PlanItem struct {
	FeatureID string  `json:"feature_id"`
	Included  float64 `json:"included"`
	Unlimited bool    `json:"unlimited"`
}

// ListPlans calls POST /v1/plans.list.
func (c *Client) ListPlans(ctx context.Context) ([]Plan, error) {
	var out struct {
		List []Plan `json:"list"`
	}
	err := c.post(ctx, "/v1/plans.list", c.apiVersion, struct{}{}, &out)
	return out.List, err
}
