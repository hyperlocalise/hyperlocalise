// Stands in for the Autumn API (https://docs.useautumn.com) with the calls our services make. Customers and their usage are in memory.
//
// - Every workspace starts on Growth, the first time it is named. Autumn refuses a customer it does
//   not know and starts new ones on the default plan.
// - `billing.attach` changes the plan at once, without a payment. Tests use it to choose a plan. With
//   `customize.items` a customer gets AI credit models of its own, in place of all of the mock's.
// - Enterprise can use more AI credit than it includes, and is invoiced for the rest, up to the spend
//   limit that `customers.update` sets. Other plans stop.
// - On Enterprise a charge is taken in full past the credit, whatever its `overage_behavior`. At the spend
//   limit it still answers 200, but takes nothing. On other plans it takes no more than the balance has.
// - The shapes and the refusals follow what Autumn's sandbox answered in December 2026 to the calls that
//   our AI billing makes. Amounts, limits and IDs are the mock's own.
// - The limits below are the mock's own, not the real plans'.
// - A plan without `activity_log_history_days` shows all activity, as Growth does. Pro has a limit too,
//   but the app doesn't sell it yet, so `plans.list` leaves it out.
// - Tokens have one price, except those of the AI credit feature's models. models.json holds these, in the
//   form of Autumn's `model_markups`. Its numbers are made up for e2e: never put a real one there. It is
//   read on each call, and wins over `features.update`.
// - A call that is not listed here gets a 404, so a new one does not pass unnoticed.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const PORT = 4020;
const MODELS_FILE = "/app/models.json";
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
      activity_log_history_days: 10,
    },
  },
  pro: {
    name: "Pro",
    price: null,
    unlisted: true,
    features: { ...GROWTH_FEATURES, activity_log_history_days: 40 },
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
    overage: "ai_tokens",
    features: {
      ...GROWTH_FEATURES,
      automations: UNLIMITED,
      // Two years. The contract says how many, so each workspace has its own number.
      activity_log_history_days: 730,
      activity_log_export: true,
    },
  },
};
const NEW_CUSTOMER_PLAN = "growth";
// Used up and given back as resources come and go, or never used up, so these do not reset each month.
const RESOURCES = new Set([
  "seats",
  "projects",
  "automations",
  "integrations",
  "activity_log_history_days",
]);
const USD_PER_MILLION_TOKENS = 1;
const AI_CREDIT = "ai_tokens";
/** Each dollar over the credit is invoiced as a dollar. */
const OVERAGE_PRICE = {
  amount: 1,
  billing_units: 1,
  billing_method: "usage_based",
  max_purchase: null,
};

const customers = new Map();
/** The models that the last `features.update` sent. */
let updatedModels = {};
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
      spendLimits: [],
      usedKeys: new Set(),
    };
    startPlan(customer, NEW_CUSTOMER_PLAN);
    customers.set(id, customer);
  }
  return customer;
}

function startPlan(customer, planId) {
  if (!PLANS[planId]) {
    throw new ApiError(404, "product_not_found", `Product ${planId} not found`);
  }
  Object.assign(customer, { planId, startedAt: Date.now(), canceledAt: null, ownMarkups: null });
}

/** How far a customer may go past what its plan includes of a feature. */
function overageLimit(customer, featureId) {
  if (PLANS[customer.planId].overage !== featureId) return 0;
  const limit = customer.spendLimits.find((entry) => entry.feature_id === featureId);
  return limit?.enabled ? (limit.overage_limit ?? UNLIMITED) : UNLIMITED;
}

const periodEnd = (customer) => customer.startedAt + 30 * DAY_MS;

function balanceOf(customer, featureId) {
  const granted = PLANS[customer.planId].features[featureId];
  if (typeof granted !== "number") {
    return null;
  }
  const usage = customer.usage[featureId] ?? 0;
  const unlimited = granted === UNLIMITED;
  const resetsAt = RESOURCES.has(featureId) ? null : periodEnd(customer);
  return {
    feature_id: featureId,
    granted: unlimited ? 0 : granted,
    remaining: unlimited ? 0 : Math.max(0, granted - usage),
    usage,
    unlimited,
    // Autumn says so at the spend limit too. Only `balances.check` says whether work can go on.
    overage_allowed: PLANS[customer.planId].overage === featureId,
    max_purchase: null,
    next_reset_at: resetsAt,
    breakdown: [
      {
        id: `balance_${customer.id}_${featureId}`,
        plan_id: customer.planId,
        included_grant: unlimited ? 0 : granted,
        prepaid_grant: 0,
        remaining: unlimited ? 0 : Math.max(0, granted - usage),
        usage,
        unlimited,
        reset: resetsAt ? { interval: "month", resets_at: resetsAt } : null,
        price: PLANS[customer.planId].overage === featureId ? OVERAGE_PRICE : null,
        expires_at: null,
      },
    ],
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

function planBody(id, ownMarkups = null) {
  const { name, price, features, overage } = PLANS[id];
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
      price: featureId === overage ? { ...OVERAGE_PRICE, interval: "month" } : null,
      ...(ownMarkups && featureId === AI_CREDIT
        ? { feature_override: { markups: ownMarkups } }
        : {}),
    })),
    created_at: STARTED_AT,
    env: "sandbox",
    archived: false,
    config: { ignore_past_due: false, anchor_to_month_start: false },
    metadata: {},
    base_variant_id: null,
  };
}

/** Autumn leaves the plan's details out unless the call expands `subscriptions.plan`. */
function customerBody(customer, { expand = [] } = {}) {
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
    billing_controls: customer.spendLimits.length > 0 ? { spend_limits: customer.spendLimits } : {},
    subscriptions: [
      {
        id: `sub_${customer.id}`,
        ...(expand.includes("subscriptions.plan")
          ? { plan: planBody(customer.planId, customer.ownMarkups) }
          : {}),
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

function track(customer, featureId, value) {
  customer.usage[featureId] = (customer.usage[featureId] ?? 0) + value;
  return { customer_id: customer.id, value, balance: balanceOf(customer, featureId) };
}

/** Refuses a key that this customer already used. */
function useKey(customer, key) {
  if (!key) return;
  if (customer.usedKeys.has(key)) {
    throw new ApiError(
      409,
      "duplicate_idempotency_key",
      `Another request with idempotency key ${key} has already been received`,
    );
  }
  customer.usedKeys.add(key);
}

const readModels = () => ({ ...updatedModels, ...JSON.parse(readFileSync(MODELS_FILE, "utf8")) });

const aiCreditFeature = () => ({
  id: AI_CREDIT,
  type: "ai_credit_system",
  model_markups: readModels(),
});

function tokenPrice(
  { model_id: modelId, input_tokens: input = 0, output_tokens: output = 0 },
  { ownMarkups },
) {
  const model = readModels()[modelId];
  // Autumn knows the prices of AI providers' models, but not of ours.
  if (!model && modelId.startsWith("custom/")) {
    throw new ApiError(
      400,
      "invalid_request",
      `Custom model ${modelId} is missing input_cost or output_cost in model_markups`,
    );
  }
  // A model that the customer's own markups lack gets their default, or no markup at all.
  const own = ownMarkups && {
    markup: ownMarkups.model_markups?.[modelId]?.markup ?? ownMarkups.default_markup ?? 0,
  };
  if (!model) {
    const price = ((input + output) * USD_PER_MILLION_TOKENS) / 1_000_000;
    return price * (1 + (own?.markup ?? 0) / 100);
  }
  const cost = (input * (model.input_cost ?? 0) + output * (model.output_cost ?? 0)) / 1_000_000;
  const { markup = 0 } = own ?? model;
  return cost * (1 + markup / 100);
}

function trackTokens(body, headers) {
  const customer = customerOf(body);
  for (const field of ["input_tokens", "output_tokens"]) {
    if (body[field] < 0) {
      const message = `${field}: Too small: expected number to be >=0`;
      throw new ApiError(400, "invalid_inputs", message);
    }
  }
  const featureId = body.feature_id ?? AI_CREDIT;
  const price = tokenPrice(body, customer);
  useKey(customer, headers["idempotency-key"]);
  const balance = balanceOf(customer, featureId);
  const overage = balance ? Math.max(0, balance.usage - balance.granted) : 0;
  const past = Math.max(0, overageLimit(customer, featureId) - overage);
  const charged = balance?.unlimited ? price : Math.min(price, (balance?.remaining ?? 0) + past);
  // The web app's Autumn SDK refuses a deduction that lacks any of these fields.
  const deduction = {
    balance_id: `balance_${customer.id}_${featureId}`,
    feature_id: featureId,
    plan_id: customer.planId,
    reset: { interval: "month", resets_at: periodEnd(customer) },
    value: charged,
  };
  const deductions = charged > 0 ? [deduction] : [];
  events.push({
    id: `event_${events.length + 1}`,
    customer_id: customer.id,
    feature_id: featureId,
    timestamp: Date.now(),
    value: price,
    properties: {
      ...body.properties,
      model: body.model_id,
      input_tokens: body.input_tokens ?? 0,
      output_tokens: body.output_tokens ?? 0,
      cost: price,
      tier_applied: false,
    },
    // The answer has an empty list where the event has null.
    deductions: charged > 0 ? [{ ...deduction, units: charged }] : null,
  });
  return { ...track(customer, featureId, charged), value: price, deductions };
}

const calls = {
  "customers.get": (body) => customerBody(customerOf(body), body),
  "customers.get_or_create": (body) => {
    const customer = customerOf(body);
    customer.name = body.name ?? customer.name;
    customer.email = body.email ?? customer.email;
    return customerBody(customer, body);
  },
  // Only the spend limits can be changed here.
  "customers.update": (body) => {
    const customer = customerOf(body);
    customer.spendLimits =
      body.billing_controls?.spend_limits?.map((limit) => ({ ...limit, source: "customer" })) ??
      customer.spendLimits;
    return customerBody(customer);
  },
  "plans.list": () => ({
    list: Object.keys(PLANS)
      .filter((id) => !PLANS[id].unlisted)
      .map((id) => planBody(id)),
  }),
  "balances.check": (body) => {
    const customer = customerOf(body);
    const required = body.required_balance ?? 1;
    const balance = balanceOf(customer, body.feature_id);
    const flag = flagOf(customer, body.feature_id);
    return {
      allowed: Boolean(
        flag ||
        (balance &&
          (balance.unlimited ||
            balance.granted + overageLimit(customer, body.feature_id) - balance.usage >= required)),
      ),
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
  // Token charges only, newest first, all on one page.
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
  // The AI credit feature is the only one the mock describes.
  "features.list": () => ({ list: [aiCreditFeature()] }),
  "features.get": aiCreditFeature,
  "features.update": (body) => {
    updatedModels = body.model_markups ?? updatedModels;
    return aiCreditFeature();
  },
  "billing.attach": (body) => {
    const customer = customerOf(body);
    startPlan(customer, body.plan_id);
    const credit = body.customize?.items?.find((item) => item.feature_id === AI_CREDIT);
    customer.ownMarkups = credit?.feature_override?.markups ?? null;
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
    body = { message: error.message, code: error.code ?? "internal_error", env: "sandbox" };
  }
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
});
server.listen(PORT, () => console.log(`Autumn mock listening on ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
