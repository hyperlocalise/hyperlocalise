// Stands in for Zernio (https://docs.zernio.com), where an automation makes paid ads. The app is
// unchanged: it calls https://zernio.com/api/v1, and docker/mock-gateway-e2e answers there.
//
// - Port 4411 is the API, with the calls the app makes:
//     GET  /api/v1/accounts        the connected accounts of the key
//     GET  /api/v1/ads/tree        the campaigns of `accountId`, with their ad sets and ads
//     GET  /api/v1/ads/{id}        one ad
//     POST /api/v1/ads/create      a campaign, an ad set and an ad, or an ad in `existingCampaignId`
//     POST /api/v1/ads/campaigns   a campaign without ads
//   An ad without a `status` starts to spend at once, as in the real API: ACTIVE. With
//   `validateOnly` nothing is made. The same Idempotency-Key and body gets the first answer again, and
//   the key with another body 422. A key that no test made gets 401.
// - Tests use the control API on plain HTTP port 4410:
//     PUT /keys/<key> { accounts }   makes a key. An account is { _id, platform, name }, and takes
//       ads for any ad account
//     DELETE /keys/<key>   Zernio refuses the key from now on. Its campaigns stay
//     GET /keys/<key>/campaigns   the campaigns made with the key, oldest first, with their ads
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const CONTROL_PORT = 4410;
const API_PORT = 4411;

/** Key -> { accounts, campaigns, answers, revoked }. `answers` are the created ones by idempotency key. */
const keys = new Map();

class ApiError extends Error {
  constructor(status, type, code, message, param) {
    super(message);
    this.status = status;
    this.body = { error: message, type, code, ...(param ? { param } : {}) };
  }
}

const invalid = (param, message = `${param} is required`) =>
  new ApiError(400, "invalid_request_error", "invalid_parameter", message, param);
const notFound = (what) =>
  new ApiError(404, "not_found_error", "resource_not_found", `${what} not found`);

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

async function readText(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const newId = () => randomUUID().replaceAll("-", "").slice(0, 24);

function accountOf(account, { accountId, adAccountId, name, status = "ACTIVE" }) {
  for (const [param, value] of Object.entries({ accountId, adAccountId, name })) {
    if (!value) throw invalid(param);
  }
  if (status !== "ACTIVE" && status !== "PAUSED") {
    throw invalid("status", "status must be ACTIVE or PAUSED");
  }
  const found = account.accounts.find(({ _id }) => _id === accountId);
  if (!found) throw notFound("Account");
  return { ...found, status };
}

function newCampaign(body, { platform, status }) {
  return {
    platformCampaignId: newId(),
    campaignName: body.name,
    accountId: body.accountId,
    adAccountId: body.adAccountId,
    platform,
    objective: body.goal,
    status,
    adSets: [],
  };
}

function createCampaign(account, body) {
  const found = accountOf(account, body);
  if (!body.goal) throw invalid("goal");
  if (body.validateOnly) {
    return { status: 200, body: { status: "VALIDATED" } };
  }
  const campaign = newCampaign(body, found);
  account.campaigns.push(campaign);
  return {
    status: 201,
    body: {
      adAccountId: body.adAccountId,
      campaignId: campaign.platformCampaignId,
      objective: body.goal,
      status: found.status,
    },
  };
}

function createAd(account, body) {
  const found = accountOf(account, body);
  const existing = body.existingCampaignId
    ? account.campaigns.find(
        ({ platformCampaignId }) => platformCampaignId === body.existingCampaignId,
      )
    : undefined;
  if (body.existingCampaignId && !existing) throw notFound("Campaign");
  if (!existing) {
    for (const param of ["goal", "budgetAmount", "budgetType"]) {
      if (!body[param]) throw invalid(param);
    }
  }
  if (body.validateOnly) {
    return { status: 200, body: { status: "VALIDATED" } };
  }
  const campaign = existing ?? newCampaign(body, found);
  if (!existing) {
    account.campaigns.push(campaign);
  }
  const ad = {
    _id: newId(),
    name: body.name,
    platform: found.platform,
    // What a person sees until the platform has reviewed the ad, whatever it was made as.
    status: "pending_review",
    configuredStatus: found.status,
    goal: body.goal ?? campaign.objective,
    ...(body.budgetAmount
      ? { budget: { amount: body.budgetAmount, type: body.budgetType ?? "daily" } }
      : {}),
    platformAdAccountId: body.adAccountId,
    platformCampaignId: campaign.platformCampaignId,
    creative: {
      headline: body.headline,
      body: body.body,
      linkUrl: body.linkUrl,
      imageUrl: body.imageUrl,
      callToAction: body.callToAction,
    },
    targeting: body.targeting,
  };
  campaign.adSets.push({ platformAdSetId: newId(), adSetName: body.name, ads: [ad] });
  return { status: 201, body: { message: "Ad created", ad } };
}

/** Answers a request that makes something, once for each idempotency key. */
function createOnce(account, idempotencyKey, text, create) {
  const earlier = idempotencyKey && account.answers.get(idempotencyKey);
  if (earlier) {
    if (earlier.text !== text) {
      throw new ApiError(
        422,
        "invalid_request_error",
        "idempotency_key_reused",
        "Idempotency-Key was used with another body",
      );
    }
    return earlier.answer;
  }
  const answer = create(account, JSON.parse(text));
  if (idempotencyKey) {
    account.answers.set(idempotencyKey, { text, answer });
  }
  return answer;
}

const CREATE = {
  "/api/v1/ads/create": createAd,
  "/api/v1/ads/campaigns": createCampaign,
};

async function answerApi(req) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const key = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
  const account = keys.get(key);
  if (!account || account.revoked) {
    throw new ApiError(401, "authentication_error", "invalid_api_key", "Invalid API key");
  }
  if (req.method === "GET" && pathname === "/api/v1/accounts") {
    return { status: 200, body: { accounts: account.accounts } };
  }
  if (req.method === "GET" && pathname === "/api/v1/ads/tree") {
    const accountId = searchParams.get("accountId");
    if (!accountId) throw invalid("accountId");
    const campaigns = account.campaigns.filter((campaign) => campaign.accountId === accountId);
    return {
      status: 200,
      body: {
        campaigns,
        pagination: { page: 1, limit: 20, total: campaigns.length, pages: 1 },
      },
    };
  }
  if (req.method === "POST" && CREATE[pathname]) {
    const text = await readText(req);
    return createOnce(account, req.headers["idempotency-key"], text, CREATE[pathname]);
  }
  const adId = /^\/api\/v1\/ads\/([^/]+)$/.exec(pathname)?.[1];
  if (req.method === "GET" && adId) {
    const ad = account.campaigns
      .flatMap(({ adSets }) => adSets.flatMap(({ ads }) => ads))
      .find(({ _id }) => _id === adId);
    if (!ad) throw notFound("Ad");
    return { status: 200, body: { ad } };
  }
  throw new ApiError(404, "not_found_error", "not_found", `The mock has no ${req.method} ${pathname}`);
}

const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    if (error instanceof ApiError) {
      return sendJson(res, error.status, error.body);
    }
    console.error(error);
    return sendJson(res, 500, { error: String(error) });
  });
};

createServer(
  guard(async (req, res) => {
    const { status, body } = await answerApi(req);
    sendJson(res, status, body);
  }),
).listen(API_PORT, "0.0.0.0", () => console.log(`zernio-mock: API on port ${API_PORT}`));

createServer(
  guard(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/health") {
      return sendJson(res, 200, { status: "ok" });
    }
    const [, key, campaigns] = /^\/keys\/([^/]+)(\/campaigns)?$/.exec(pathname) ?? [];
    if (key && !campaigns && req.method === "PUT") {
      const { accounts } = JSON.parse(await readText(req));
      keys.set(key, { accounts, campaigns: [], answers: new Map(), revoked: false });
      return sendJson(res, 200, {});
    }
    const account = keys.get(key);
    if (account && !campaigns && req.method === "DELETE") {
      account.revoked = true;
      return sendJson(res, 200, {});
    }
    if (account && campaigns && req.method === "GET") {
      return sendJson(res, 200, { campaigns: account.campaigns });
    }
    return sendJson(res, 404, { error: "not_found" });
  }),
).listen(CONTROL_PORT, "0.0.0.0", () =>
  console.log(`zernio-mock: controls on port ${CONTROL_PORT}`),
);
