// Runs Payload's Vercel Blob emulator and adds what our Go client needs and it does not have. The
// client is internal/objectstore/vercelblob, which follows the `@vercel/blob` SDK:
//
// - signed links: `/signed-token`, and the check of a link's signature, expiry and limits
// - access: a request needs the store's token or a signed link, as for a private store
// - `x-if-match`, which replaces a file only if it has not changed
// - errors as {"error":{"code","message"}}
import { createHmac, timingSafeEqual } from "node:crypto";

import emulator from "./dist/index.js";

const PORT = 4030;
const API_PATH = "/api/blob";
const TOKEN = process.env.BLOB_READ_WRITE_TOKEN;
if (!TOKEN) {
  throw new Error("BLOB_READ_WRITE_TOKEN is required");
}

const hmac = (key, text) => createHmac("sha256", key).update(text).digest("base64url");
const signingToken = (delegation) => hmac(TOKEN, `signing:${delegation}`);

function same(left, right) {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
}

function failure(status, code, message) {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "access-control-allow-origin": "*" } },
  );
}

/** The delegation holds its own terms, signed, so nothing has to be remembered. */
async function issueSignedToken(request) {
  const terms = Buffer.from(await request.text()).toString("base64url");
  const delegationToken = `${terms}.${hmac(TOKEN, terms)}`;
  return Response.json({ delegationToken, clientSigningToken: signingToken(delegationToken) });
}

/** Why a signed link is refused, or undefined when it is good. */
function signedLinkProblem(request, url, pathname) {
  const query = new Map(url.searchParams);
  const delegation = query.get("vercel-blob-delegation");
  const [terms, proof = ""] = delegation.split(".");
  if (!same(proof, hmac(TOKEN, terms))) {
    return "The delegation is not valid";
  }
  const { operations, pathname: allowedPathname, validUntil, ...limits } = JSON.parse(
    Buffer.from(terms, "base64url").toString(),
  );
  const operation = request.method.toLowerCase();
  if (!operations.includes(operation) || pathname !== allowedPathname) {
    return "The link is for another file or operation";
  }
  if (Date.now() > validUntil) {
    return "The link has expired";
  }
  const unsigned = new Set(["pathname", "vercel-blob-delegation", "vercel-blob-signature"]);
  const lines = [...query].filter(([name]) => !unsigned.has(name)).map((pair) => pair.join("="));
  const signed = [`operation=${operation}`, `pathname=${pathname}`, ...lines].sort().join("\n");
  if (!same(query.get("vercel-blob-signature") ?? "", hmac(signingToken(delegation), signed))) {
    return "The signature does not match";
  }
  if (operation === "put") {
    const { allowedContentTypes, maximumSizeInBytes } = limits;
    if (allowedContentTypes && !allowedContentTypes.includes(request.headers.get("x-content-type"))) {
      return "The content type is not allowed";
    }
    if (maximumSizeInBytes && Number(request.headers.get("content-length")) > maximumSizeInBytes) {
      return "The file is too large";
    }
  }
}

async function currentEtag(pathname) {
  const query = new URLSearchParams({ url: pathname });
  const response = await emulator.fetch(new Request(`http://localhost${API_PATH}?${query}`));
  return response.ok ? (await response.json()).etag : undefined;
}

/** The emulator reports some errors as {"error":"text"}. */
async function withErrorBody(response) {
  if (response.ok || !response.headers.get("content-type")?.includes("json")) {
    return response;
  }
  const { error } = await response.json();
  return typeof error === "string"
    ? failure(response.status, "bad_request", error)
    : failure(response.status, error.code, error.message);
}

async function answer(request) {
  const url = new URL(request.url);
  if (url.pathname === "/health") {
    return new Response("ok");
  }
  if (request.method === "OPTIONS") {
    return emulator.fetch(request);
  }

  const isApi = url.pathname === API_PATH || url.pathname.startsWith(`${API_PATH}/`);
  const pathname = isApi
    ? (url.searchParams.get("pathname") ?? "")
    : decodeURIComponent(url.pathname.slice(1));
  const headers = new Headers(request.headers);
  if (url.searchParams.has("vercel-blob-delegation")) {
    const problem = signedLinkProblem(request, url, pathname);
    if (problem) {
      return failure(403, "forbidden", problem);
    }
    const overwrite = url.searchParams.get("vercel-blob-allow-overwrite") === "true";
    headers.set("x-allow-overwrite", overwrite ? "1" : "0");
  } else if (!same(request.headers.get("authorization") ?? "", `Bearer ${TOKEN}`)) {
    return failure(403, "forbidden", "The store's token or a signed link is required");
  } else if (url.pathname === `${API_PATH}/signed-token` && request.method === "POST") {
    return issueSignedToken(request);
  }

  const expectedEtag = request.headers.get("x-if-match");
  if (expectedEtag && (await currentEtag(pathname)) !== expectedEtag) {
    return failure(412, "precondition_failed", "The file has changed");
  }
  const response = await withErrorBody(await emulator.fetch(new Request(request, { headers })));
  // Read whole, because a streamed reply has no content-length, which our client reads.
  return new Response(await response.arrayBuffer(), response);
}

// One response for a request that cannot be read, such as a damaged delegation.
Bun.serve({
  port: PORT,
  fetch: (request) =>
    answer(request).catch((error) => {
      console.error(error);
      return failure(400, "bad_request", "The request could not be read");
    }),
});
console.log(`Blob mock listening on ${PORT}`);
