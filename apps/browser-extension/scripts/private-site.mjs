/** A made-up website behind a sign-in, and a stand-in for the public API, for `verify-chromium.mjs`. */
import { createServer } from "node:http";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="green"/></svg>`;

/** Everything here must never leave the computer. */
export const SECRETS = [
  "Jane Example",
  "jane@example.test",
  "4,310.55",
  "typed-secret",
  "typed-note",
  "session-abc",
  "token-in-link",
  "customer-8841",
  "hidden-csrf",
  "frame-secret",
  "never-shown",
  "tooltip-secret",
];

export const STRINGS = [
  { key: "account.title", sourceText: "Your account", filePath: "locales/en.json" },
  { key: "account.pay", sourceText: "Pay now", filePath: "locales/en.json" },
  { key: "account.save", sourceText: "Save changes", filePath: "locales/en.json" },
  { key: "legacy.save", sourceText: "Save changes", filePath: "legacy/en.json" },
  { key: "dialog.title", sourceText: "Confirm your payment", filePath: "locales/en.json" },
  { key: "shadow.help", sourceText: "Need help?", filePath: "locales/en.json" },
].map((string, index) => ({ id: `00000000-0000-4000-8000-00000000000${index}`, ...string }));

const page = (cdn) => `<!doctype html>
<html lang="en-US">
<head>
  <title>Account</title>
  <meta name="csrf-token" content="hidden-csrf">
  <link rel="stylesheet" href="/app.css">
  <link rel="stylesheet" href="${cdn}/theme.css">
</head>
<body data-user="customer-8841">
  <header><h1>Your account</h1><img src="/avatar.png?sig=session-abc" alt="Jane Example" width="40" height="40">
    <img src="/icon.svg" width="24" height="24"></header>
  <p id="customer-8841" title="tooltip-secret">Signed in as <b>Jane Example</b> (jane@example.test)</p>
  <p class="balance">$4,310.55</p>
  <a href="/pay?t=token-in-link">Pay now</a>
  <form><input id="name" placeholder="Card holder"><input id="pin" type="password"><textarea id="note"></textarea>
    <button type="button" id="save">Save changes</button></form>
  <p style="display:none">never-shown</p>
  <x-help></x-help>
  <iframe src="${cdn}/frame.html" width="300" height="60"></iframe>
  <div class="tall">End of the page</div>
  <script>
    document.querySelector("#name").value = "typed-secret";
    document.querySelector("#pin").value = "typed-secret";
    document.querySelector("#note").value = "typed-note";
    const root = document.querySelector("x-help").attachShadow({ mode: "open" });
    root.innerHTML = "<style>span{color:rgb(200,0,0)}</style><span>Need help?</span>";
    document.querySelector("#save").onclick = () => {
      document.body.insertAdjacentHTML("beforeend", '<div role="dialog" class="dialog"><h2>Confirm your payment</h2></div>');
    };
  </script>
</body></html>`;

const APP_CSS = `body{margin:0;font:16px sans-serif}header{position:sticky;top:0;display:flex;gap:12px;background:#eee;padding:12px}
.balance{font-size:32px}.tall{margin-top:1200px}.dialog{position:fixed;inset:30% 30% auto;padding:24px;background:#fff;border:1px solid #000}`;

function listen(handler, port = 0) {
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      const chunks = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => handler(request, response, Buffer.concat(chunks)));
    });
    server.listen(port, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      }),
    );
  });
}

export async function startPrivateSite() {
  const cdn = await listen((request, response) => {
    if (request.url === "/theme.css") {
      response.setHeader("Content-Type", "text/css");
      response.end("h1{color:rgb(0,0,200)}");
    } else if (request.url === "/frame.html") {
      response.setHeader("Content-Type", "text/html");
      response.end("<p>frame-secret</p>");
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  const site = await listen((request, response) => {
    if (request.url === "/login") {
      response.setHeader("Set-Cookie", "session=session-abc; Path=/; HttpOnly; SameSite=Strict");
      response.end("signed in");
      return;
    }
    if (!request.headers.cookie?.includes("session=session-abc")) {
      response.statusCode = 401;
      response.end("Sign in first");
      return;
    }
    const files = {
      "/account": ["text/html", page(cdn.url)],
      "/app.css": ["text/css", APP_CSS],
      "/avatar.png": ["image/png", PNG],
      "/icon.svg": ["image/svg+xml", SVG],
    };
    const file = files[request.url.split("?")[0]];
    if (!file) response.statusCode = 404;
    else response.setHeader("Content-Type", file[0]);
    response.end(file?.[1]);
  });
  return { site, cdn };
}

/** Answers like the public API and keeps what it was sent. */
export async function startPublicApi(port) {
  const received = {
    previews: [],
    screenshots: [],
    uploads: [],
    markers: [],
    translations: [],
    others: [],
  };
  const stored = new Map([
    [
      STRINGS[1].id,
      { text: "Payer maintenant", status: "approved", updatedAt: "2026-12-01T00:00:00Z" },
    ],
  ]);
  const api = await listen((request, response, body) => {
    const url = new URL(request.url, "http://api.test");
    const answer = (status, value) => {
      response.statusCode = status;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(value));
    };
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "*");
    response.setHeader("Access-Control-Allow-Methods", "*");
    if (request.method === "OPTIONS") return answer(200, {});
    if (request.method === "PUT" && url.pathname === "/bucket") {
      received.uploads.push(body);
      return answer(200, {});
    }
    if (request.headers["x-api-key"] !== "test-key") return answer(401, { error: "unauthorized" });
    const paged = (name, items) =>
      answer(200, { [name]: items, pagination: { offset: 0, limit: 100, total: items.length } });
    const path = url.pathname.replace("/v1/projects", "");
    const upload = { url: `http://127.0.0.1:${port}/bucket`, method: "PUT", headers: {} };
    if (path === "") {
      return paged("projects", [
        {
          id: "project_1",
          name: "Web app",
          source: "native",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
        },
      ]);
    }
    if (path.endsWith("/branches")) {
      return paged("branches", [{ name: "main", isDefault: true, status: "active" }]);
    }
    if (path.endsWith("/translations")) {
      received.others.push(Buffer.from(url.search));
      return paged(
        "translations",
        [...stored].map(([stringId, item]) => ({ stringId, ...item })),
      );
    }
    const [, stringId] = /\/strings\/([^/]+)\/translations\//.exec(path) ?? [];
    if (stringId && request.method === "PUT") {
      const change = JSON.parse(body.toString());
      received.translations.push({ path, ...change });
      stored.set(stringId, { ...change, updatedAt: new Date().toISOString() });
    }
    if (stringId) {
      const item = stored.get(stringId);
      return item
        ? answer(200, { translation: { stringId, ...item } })
        : answer(404, { error: "translation_not_found" });
    }
    if (path.endsWith("/strings/search")) {
      received.others.push(body);
      return paged("strings", STRINGS);
    }
    if (path.endsWith("/previews")) {
      received.previews.push(body);
      return answer(201, {
        preview: { captureId: "capture_1", revisionId: "revision_1", unresolved: [], warnings: [] },
      });
    }
    if (path.endsWith("/screenshots") && request.method === "GET") return paged("screenshots", []);
    if (path.endsWith("/screenshots")) {
      received.screenshots.push(JSON.parse(body.toString()));
      return answer(201, { screenshot: { id: "screenshot_1" }, upload });
    }
    if (path.endsWith("/finalize")) return answer(200, { screenshot: { id: "screenshot_1" } });
    return answer(404, { error: "not_found" });
  }, port);
  return { ...api, received };
}
