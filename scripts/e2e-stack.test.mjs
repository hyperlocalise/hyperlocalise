import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import {
  copiedPaths,
  gitExcludes,
  isCopied,
  oneOffServices,
  openCheckout,
  planStack,
} from "./e2e-stack.mjs";

test("reads what a Dockerfile copies from the checkout", () => {
  assert.deepEqual(
    copiedPaths(
      [
        "FROM node AS deps",
        "COPY package.json pnpm-lock.yaml ./",
        "COPY --chown=node:node docker/a.mjs \\\n  docker/b.mjs /app/",
        "COPY --link --from=builder /service /service",
        "RUN --mount=type=cache,target=/root/.cache go build",
        "# COPY not-this /app",
      ].join("\n"),
    ),
    ["package.json", "pnpm-lock.yaml", "docker/a.mjs", "docker/b.mjs"],
  );
});

test("refuses what it cannot follow, instead of missing a change", () => {
  assert.throws(() => copiedPaths('COPY ["a file", "/app"]'), /cannot read this line/);
  assert.throws(() => copiedPaths("COPY <<EOF /app/file"), /cannot read this line/);
  assert.throws(() => copiedPaths("RUN --mount=type=bind,target=/src make"), /bind mount/);
  assert.throws(() => gitExcludes("node_modules\n!node_modules/keep", ""), /exception/);
});

test("matches files, folders and patterns", () => {
  assert.ok(isCopied(".", "src/a.ts"));
  assert.ok(isCopied("internal", "internal/a/b.go"));
  assert.ok(!isCopied("internal", "internals/a.go"));
  assert.ok(isCopied("docker/mock/*.mjs", "docker/mock/server.mjs"));
  assert.ok(!isCopied("docker/mock/*.mjs", "docker/mock/lib/server.mjs"));
  assert.ok(!isCopied("docker/mock/*.mjs", "docker/mock/serverXmjs"));
});

function withCheckout(files, body) {
  const root = mkdtempSync(join(tmpdir(), "e2e-stack-test-"));
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  try {
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    for (const [path, content] of Object.entries(files)) write(path, content);
    body({ root, write });
  } finally {
    rmSync(root, { recursive: true });
  }
}

test("an image's hash changes only with the files that are in it", () => {
  const files = {
    ".gitignore": "secret.txt\n",
    ".dockerignore": "artifacts\n**/*_test.go\n",
    "app/Dockerfile": "COPY internal ./internal\n",
    "internal/a.go": "package a",
    "internal/a_test.go": "package a",
    "internal/artifacts/b.go": "package b",
    "docs/readme.md": "docs",
  };
  withCheckout(files, ({ root, write }) => {
    const image = { context: root, dockerfile: join(root, "app/Dockerfile") };
    const hash = () => openCheckout(root).imageHash(image);
    assert.deepEqual(openCheckout(root).buildFiles(image), [
      "internal/a.go",
      // Docker takes "artifacts" from the top of the context only.
      "internal/artifacts/b.go",
    ]);

    const before = hash();
    write("internal/a_test.go", "package a // changed");
    write("internal/secret.txt", "ignored by Git");
    write("docs/readme.md", "changed");
    assert.equal(hash(), before);

    write("internal/a.go", "package a // changed");
    const changed = hash();
    assert.notEqual(changed, before);

    write("internal/new.go", "package a");
    assert.notEqual(hash(), changed);
  });
});

test("a file's own .dockerignore wins over the one of the context", () => {
  const files = {
    "web/Dockerfile.e2e": "COPY . .\n",
    "web/Dockerfile.e2e.dockerignore": "**/*.test.ts\n",
    "web/.dockerignore": "src\n",
    "web/src/a.ts": "a",
    "web/src/a.test.ts": "a",
    "other/b.ts": "b",
  };
  withCheckout(files, ({ root }) => {
    const context = join(root, "web");
    const found = openCheckout(root).buildFiles({
      context,
      dockerfile: join(context, "Dockerfile.e2e"),
    });
    assert.deepEqual(found, [
      "web/.dockerignore",
      "web/Dockerfile.e2e",
      "web/Dockerfile.e2e.dockerignore",
      "web/src/a.ts",
    ]);
  });
});

const wanted = { config: "c", images: { web: "1", "slack-mock": "1" }, migrations: ["0001", "0002"] };
const saved = { ...wanted, containers: { web: "id-web", postgres: "id-postgres" } };
const containers = [
  { id: "id-web", service: "web", state: "running", status: "Up 2 minutes (healthy)" },
  { id: "id-postgres", service: "postgres", state: "running", status: "Up 2 minutes (healthy)" },
  { id: "id-seed", service: "seed", state: "exited", status: "Exited (0) 2 minutes ago" },
];

test("keeps a stack that nothing changed", () => {
  assert.deepEqual(planStack({ saved, wanted, containers }), { fresh: null, update: [] });
});

test("replaces only the app's own services", () => {
  const web = { ...wanted, images: { ...wanted.images, web: "2" } };
  assert.deepEqual(planStack({ saved, wanted: web, containers }), { fresh: null, update: ["web"] });
  const mock = { ...wanted, images: { web: "2", "slack-mock": "2" } };
  assert.match(planStack({ saved, wanted: mock, containers }).fresh, /slack-mock changed/);
});

test("replaces a service that another checkout adds", () => {
  const added = { ...wanted, images: { ...wanted.images, added: "2" } };
  const before = { ...saved, images: { ...saved.images, added: "1" } };
  const replaceable = ["web", "added"];
  assert.deepEqual(planStack({ saved: before, wanted: added, containers, replaceable }), {
    fresh: null,
    update: ["added"],
  });
});

test("finds the services that exit once their work is done", () => {
  const services = {
    web: {
      depends_on: {
        migrate: { condition: "service_completed_successfully" },
        postgres: { condition: "service_healthy" },
      },
    },
    migrate: {},
    postgres: {},
  };
  assert.deepEqual([...oneOffServices({ services })], ["migrate"]);
});

test("starts again when the running stack does not fit", () => {
  const reason = (change) => planStack({ saved, wanted, containers, ...change }).fresh;
  assert.match(reason({ containers: [] }), /none is running/);
  assert.match(reason({ saved: null }), /did not start/);
  assert.match(reason({ containers: containers.slice(1) }), /web was started again/);
  assert.match(reason({ wanted: { ...wanted, config: "d" } }), /settings changed/);
  for (const change of [
    { state: "exited", status: "Exited (137) 1 minute ago" },
    { state: "running", status: "Up 2 minutes (unhealthy)" },
    { state: "running", status: "Up 2 seconds (health: starting)" },
  ]) {
    assert.match(reason({ containers: [{ ...containers[0], ...change }, containers[1]] }), /not healthy/);
  }
});

test("a database can take more migrations, but not lose or change one", () => {
  const plan = (migrations) => planStack({ saved, wanted: { ...wanted, migrations }, containers });
  assert.equal(plan(["0001", "0002", "0003"]).fresh, null);
  assert.match(plan(["0001"]).fresh, /migrations/);
  assert.match(plan(["0001", "0002b", "0003"]).fresh, /migrations/);
});
