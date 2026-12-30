// Stands in for the Autumn API (https://docs.useautumn.com) with the calls the web app, go-svc and
// public-api make. Customers and their usage are in memory.
//
// - Every workspace starts on Growth, the first time it is named. Autumn refuses a customer it does
//   not know and starts new ones on the default plan.
// - `billing.attach` changes the plan at once, without a payment. Tests use it to choose a plan.
// - The limits below are the mock's own, not the real plans'.
// - The private billing service, when it is in the stack, charges its own models (`custom/...`), which it
//   adds with `features.update`. A person sets their markup in the real dashboard; here it is 0.
// - A call that is not listed here gets a 404, so a new one does not pass unnoticed.
import { createServer } from "node:http";

const PORT = 4020;
const DAY_MS = 24 * 60 * 60 * 1000;
const UNLIMITED = Number.POSITIVE_INFINITY;
const STARTED_AT = Date.now();

// A number is an allowance, and `true` a feature that is on or off.
const GROWTH_FEATURES = {
  ai_features: true,
  ai_tokens: 100,
  translation_jobs: 1000,
  agent_runs: 1000,
  seats: UNLIMITED,
  projects: UNLIMITED,
  automations: 50,
  integrations: 50,
  automation_workflow: true,
  "queries-board": true,
  guidelines: true,
  guideline_checks: 10000,
};
const PLANS = {
  free: {
    name: "Free",
    price: null,
    features: {
      translation_jobs: 10,
      seats: 1,
      projects: 1,
      integrations: 2,
    },
  },
  growth: {
    name: "Growth",
    price: 99,
    features: GROWTH_FEATURES,
  },
  // Sold by us and not in the app, so it has no price here. The app asks for it by its id.
  enterprise: {
    name: "Enterprise",
    price: null,
    features: { ...GROWTH_FEATURES, automations: UNLIMITED },
  },
};
const NEW_CUSTOMER_PLAN = "growth";
// Used up and given back as resources come and go, so these do not reset each month.
const RESOURCES = new Set(["seats", "projects", "automations", "integrations"]);
const USD_PER_MILLION_TOKENS = 1;
const CREDIT_FEATURE = "ai_tokens";

const customers = new Map();
/** The credit feature's models, as `features.update` last set them. */
let models = {};
/** Every token charge, oldest first. */
const events = [];

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function customerOf(body) {
  const id = body.customer_id;
  if (!id) {
    throw new ApiError(400, "invalid_request", "customer_id is required");
  }
  let customer = customers.get(id);
  if (!customer) {
    customer = {
      id,
      name: null,
      email: null,
      createdAt: Date.now(),
      usage: {},
      usedKeys: new Set(),
    };
    startPlan(customer, NEW_CUSTOMER_PLAN);
    customers.set(id, customer);
  }
  return customer;
}

function startPlan(customer, planId) {
  if (!PLANS[planId]) {
    throw new ApiError(404, "plan_not_found", `Plan ${planId} not found`);
  }
  Object.assign(customer, { planId, startedAt: Date.now(), canceledAt: null });
}

const periodEnd = (customer) => customer.startedAt + 30 * DAY_MS;

function balanceOf(customer, featureId) {
  const granted = PLANS[customer.planId].features[featureId];
  if (typeof granted !== "number") {
    return null;
  }
  const usage = customer.usage[featureId] ?? 0;
  const unlimited = granted === UNLIMITED;
  return {
    feature_id: featureId,
    granted: unlimited ? 0 : granted,
    remaining: unlimited ? 0 : Math.max(0, granted - usage),
    usage,
    unlimited,
    overage_allowed: false,
    max_purchase: null,
    next_reset_at: RESOURCES.has(featureId) ? null : periodEnd(customer),
  };
}

function flagOf(customer, featureId) {
  return PLANS[customer.planId].features[featureId] === true
    ? {
        id: `flag_${featureId}`,
        plan_id: customer.planId,
        expires_at: null,
        feature_id: featureId,
      }
    : null;
}

function planBody(id) {
  const { name, price, features } = PLANS[id];
  return {
    id,
    name,
    description: null,
    group: null,
    version: 1,
    add_on: false,
    auto_enable: id === NEW_CUSTOMER_PLAN,
    price: price === null ? null : { amount: price, interval: "month" },
    items: Object.entries(features).map(([featureId, granted]) => ({
      feature_id: featureId,
      included: typeof granted === "number" && granted !== UNLIMITED ? granted : 0,
      unlimited: granted === UNLIMITED,
      pooled: false,
      reset:
        typeof granted === "number" && !RESOURCES.has(featureId) ? { interval: "month" } : null,
      price: null,
    })),
    created_at: STARTED_AT,
    env: "sandbox",
    archived: false,
    config: { ignore_past_due: false, anchor_to_month_start: false },
    metadata: {},
    base_variant_id: null,
  };
}

function customerBody(customer) {
  const balances = {};
  const flags = {};
  for (const featureId of Object.keys(PLANS[customer.planId].features)) {
    const balance = balanceOf(customer, featureId);
    if (balance) {
      balances[featureId] = balance;
    } else {
      flags[featureId] = flagOf(customer, featureId);
    }
  }
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    created_at: customer.createdAt,
    fingerprint: null,
    stripe_id: null,
    env: "sandbox",
    metadata: {},
    send_email_receipts: false,
    billing_controls: {},
    subscriptions: [
      {
        id: `sub_${customer.id}`,
        plan: planBody(customer.planId),
        plan_id: customer.planId,
        auto_enable: customer.planId === NEW_CUSTOMER_PLAN,
        add_on: false,
        status: "active",
        past_due: false,
        canceled_at: customer.canceledAt,
        expires_at: customer.canceledAt ? periodEnd(customer) : null,
        trial_ends_at: null,
        started_at: customer.startedAt,
        current_period_start: customer.startedAt,
        current_period_end: periodEnd(customer),
        quantity: 1,
      },
    ],
    purchases: [],
    licenses: [],
    balances,
    flags,
    payment_method: null,
    billing_details: null,
  };
}

/** Refuses a key that this customer already used, as Autumn does. */
function useKey(customer, key) {
  if (!key) return;
  if (customer.usedKeys.has(key)) {
    throw new ApiError(409, "duplicate_idempotency_key", "This key was already used");
  }
  customer.usedKeys.add(key);
}

function creditFeature() {
  return { id: CREDIT_FEATURE, type: "ai_credit_system", model_markups: models };
}

function tokenPrice(body) {
  const { input_tokens: input = 0, output_tokens: output = 0, model_id: modelId } = body;
  if (!modelId?.startsWith("custom/")) {
    return ((input + output) * USD_PER_MILLION_TOKENS) / 1_000_000;
  }
  const model = models[modelId];
  if (!model) {
    throw new ApiError(400, "invalid_request", `Model ${modelId} not found`);
  }
  const cost = (input * model.input_cost + output * model.output_cost) / 1_000_000;
  return cost * (1 + model.markup / 100);
}

/** Charges tokens. Unless the call lets it go below zero, the balance gives only what it has. */
function trackTokens(body, headers) {
  const customer = customerOf(body);
  const featureId = body.feature_id ?? CREDIT_FEATURE;
  const price = tokenPrice(body);
  useKey(customer, headers["idempotency-key"]);
  const balance = balanceOf(customer, featureId);
  const available = balance?.unlimited ? price : (balance?.remaining ?? 0);
  const charged = body.overage_behavior === "cap" ? Math.min(price, available) : price;
  const deductions =
    balance && charged > 0
      ? [
          {
            feature_id: featureId,
            value: charged,
            balance_id: `balance_${featureId}`,
            plan_id: customer.planId,
            reset: null,
          },
        ]
      : [];
  events.push({
    customer_id: customer.id,
    feature_id: featureId,
    timestamp: Date.now(),
    value: price,
    properties: { ...body.properties, model: body.model_id },
    deductions,
  });
  return { ...track(customer, featureId, charged), value: price, deductions };
}

function track(customer, featureId, value) {
  customer.usage[featureId] = (customer.usage[featureId] ?? 0) + value;
  return { customer_id: customer.id, value, balance: balanceOf(customer, featureId) };
}

const calls = {
  "customers.get": (body) => customerBody(customerOf(body)),
  "customers.get_or_create": (body) => {
    const customer = customerOf(body);
    customer.name = body.name ?? customer.name;
    customer.email = body.email ?? customer.email;
    return customerBody(customer);
  },
  "plans.list": () => ({ list: Object.keys(PLANS).map(planBody) }),
  "balances.check": (body) => {
    const customer = customerOf(body);
    const required = body.required_balance ?? 1;
    const balance = balanceOf(customer, body.feature_id);
    const flag = flagOf(customer, body.feature_id);
    return {
      allowed: Boolean(flag || (balance && (balance.unlimited || balance.remaining >= required))),
      customer_id: customer.id,
      required_balance: required,
      balance,
      flag,
    };
  },
  // Ends a hold that `balances.check` made with a `lock`. The mock never takes a hold off the balance.
  "balances.finalize": (body) => {
    customerOf(body);
    return { success: true };
  },
  "balances.track": (body) => {
    const customer = customerOf(body);
    useKey(customer, body.idempotency_key);
    return track(customer, body.feature_id, body.value ?? 1);
  },
  "balances.track_tokens": trackTokens,
  // The page is never full: tests charge a few times.
  "events.list": (body) => {
    const { start = 0, end = Number.POSITIVE_INFINITY } = body.custom_range ?? {};
    const list = events.filter(
      (event) =>
        event.customer_id === body.customer_id &&
        (!body.feature_id || event.feature_id === body.feature_id) &&
        event.timestamp >= start &&
        event.timestamp <= end,
    );
    return { list: list.reverse(), next_cursor: null };
  },
  // The billing service calls it at its start to check its key.
  "features.list": () => ({ list: [creditFeature()] }),
  "features.get": creditFeature,
  "features.update": (body) => {
    models = Object.fromEntries(
      Object.entries(body.model_markups ?? {}).map(([id, model]) => [id, { markup: 0, ...model }]),
    );
    return creditFeature();
  },
  "billing.attach": (body) => {
    const customer = customerOf(body);
    startPlan(customer, body.plan_id);
    return { customer_id: customer.id, payment_url: null };
  },
  "billing.update": (body) => {
    const customer = customerOf(body);
    if (body.cancel_action === "cancel_end_of_cycle") {
      customer.canceledAt = Date.now();
    } else if (body.cancel_action === "uncancel") {
      customer.canceledAt = null;
    } else {
      throw new ApiError(400, "invalid_request", "The Autumn mock only cancels and restores plans");
    }
    return { customer_id: customer.id, payment_url: null };
  },
  // There is no portal, so this goes straight back.
  "billing.open_customer_portal": (body) => ({
    customer_id: customerOf(body).id,
    url: body.return_url ?? "http://localhost:3000",
  }),
  "invoices.list": () => ({ list: [], next_cursor: null }),
};

async function answer(request) {
  if (request.method === "GET" && request.url === "/health") {
    return { status: "ok" };
  }
  const name = /^\/v1\/([a-z_.]+)$/.exec(request.url)?.[1] ?? "";
  if (request.method !== "POST" || !Object.hasOwn(calls, name)) {
    const message = `The Autumn mock has no reply for ${request.method} ${request.url}`;
    console.error(message);
    throw new ApiError(404, "not_found", message);
  }
  if (!request.headers.authorization?.startsWith("Bearer ")) {
    throw new ApiError(401, "invalid_secret_key", "A secret key is required");
  }
  const chunks = await Array.fromAsync(request);
  return calls[name](JSON.parse(Buffer.concat(chunks).toString() || "{}"), request.headers);
}

const server = createServer(async (request, response) => {
  let status = 200;
  let body;
  try {
    body = await answer(request);
  } catch (error) {
    status = error instanceof ApiError ? error.status : 500;
    body = { message: error.message, code: error.code ?? "internal_error" };
  }
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
});
server.listen(PORT, () => console.log(`Autumn mock listening on ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
