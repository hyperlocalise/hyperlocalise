/**
 * Works out what `scripts/e2e.sh` can leave alone: images whose files have not changed, and a stack
 * that already runs them.
 *
 *   node scripts/e2e-stack.mjs plan                     # what to build, and whether the stack can stay
 *   node scripts/e2e-stack.mjs services                 # every service with an image of its own
 *   node scripts/e2e-stack.mjs tag <service>...         # name the images just built after their files
 *   node scripts/e2e-stack.mjs save                     # remember what the running stack was made from, after `plan`
 *
 * With E2E_BILLING_REPO, the stack also has what that checkout's docker-compose.e2e.yml adds.
 *
 * An image is named after a hash of its Dockerfile and of every file that its COPY lines take from
 * the checkout, so uncommitted changes count. The COPY lines are read from the Dockerfile: there is
 * no second list to keep up to date.
 *
 * `plan` prints one instruction on each line:
 *   build <service>    no image has these files
 *   update <service>   the running stack can stay, with a new container for this service
 *   fresh <reason>     the stack has to start again, empty
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** A checkout of our private billing service, or undefined. */
const BILLING_REPO = process.env.E2E_BILLING_REPO && resolve(process.env.E2E_BILLING_REPO);
/** The same files as `compose` in e2e.sh. */
const COMPOSE_FILES = [ROOT, BILLING_REPO]
  .filter(Boolean)
  .map((root) => join(root, "docker-compose.e2e.yml"))
  .filter((file) => existsSync(file));
const STATE_FILE = join(ROOT, "apps/hyperlocalise-web/.cache/e2e-stack.json");
const PLAN_FILE = join(ROOT, "apps/hyperlocalise-web/.cache/e2e-plan.json");
const MIGRATIONS = join(ROOT, "apps/hyperlocalise-web/drizzle");
const PROJECT = "hyperlocalise-e2e";
/** Images kept for each service, so going back to the last branch builds nothing. */
const KEPT_IMAGES = 2;
/**
 * They keep nothing in memory that a test needs, so they can be replaced while the rest runs. Keep the
 * list the same as app_services in e2e.sh. Services built from BILLING_REPO can be replaced too.
 */
const REPLACEABLE = ["web", "go-svc", "public-api", "harmonia"];

const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...options });
const lines = (text) => text.split("\n").filter(Boolean);
const sha = (text) => createHash("sha256").update(text).digest("hex");

/** The paths that a Dockerfile's COPY and ADD lines take from the build context. */
export function copiedPaths(dockerfile) {
  const paths = [];
  for (const line of dockerfile.replace(/\\\n/g, " ").split("\n")) {
    if (/^\s*RUN\s.*--mount=\S*type=bind/i.test(line)) {
      throw new Error(`e2e-stack.mjs cannot follow a bind mount: ${line.trim()}`);
    }
    const match = /^\s*(?:COPY|ADD)\s+(.*)$/i.exec(line);
    if (!match) continue;
    const words = match[1].trim().split(/\s+/);
    if (words.some((word) => word.startsWith("--from="))) continue;
    const args = words.filter((word) => !word.startsWith("--"));
    if (args.some((arg) => /^(?:\[|<<|https?:)/.test(arg)) || args.length < 2) {
      throw new Error(`e2e-stack.mjs cannot read this line: ${line.trim()}`);
    }
    paths.push(...args.slice(0, -1));
  }
  return paths;
}

/**
 * Turns a .dockerignore into Git exclude patterns. Docker matches a pattern from the top of the build
 * context and Git at any depth, so each one gets the context's folder in front.
 */
export function gitExcludes(dockerignore, contextPath) {
  const prefix = contextPath ? `/${contextPath}/` : "/";
  return dockerignore
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((pattern) => {
      if (pattern.startsWith("!")) {
        throw new Error(`e2e-stack.mjs cannot follow an exception in .dockerignore: ${pattern}`);
      }
      return prefix + pattern.replace(/^\//, "");
    });
}

/** Whether a COPY source takes a file: the file itself, a folder above it, or a pattern such as *.mjs. */
export function isCopied(source, file) {
  if (source === "." || file === source || file.startsWith(`${source}/`)) return true;
  if (!/[*?]/.test(source)) return false;
  const pattern = source
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]");
  return new RegExp(`^${pattern}(?:/|$)`).test(file);
}

/** Reads a checkout. Each file, and each .dockerignore, is read once for all the images that use it. */
export function openCheckout(root) {
  const git = (...args) =>
    run("git", ["-c", "core.quotePath=off", "ls-files", "-z", ...args], { cwd: root })
      .split("\0")
      .filter(Boolean);
  const allFiles = [...new Set(git("--cached", "--others", "--exclude-standard"))].sort();
  const contexts = new Map();
  const hashes = new Map();

  function contextFiles(context, ignoreFile) {
    const key = `${context}\0${ignoreFile ?? ""}`;
    if (!contexts.has(key)) {
      const contextPath = relative(root, context);
      let files = allFiles.filter((file) => isCopied(contextPath || ".", file));
      if (ignoreFile) {
        const folder = mkdtempSync(join(tmpdir(), "e2e-stack-"));
        try {
          const excludes = join(folder, "excludes");
          writeFileSync(excludes, gitExcludes(readFileSync(ignoreFile, "utf8"), contextPath).join("\n"));
          const ignored = new Set([
            ...git("--cached", "--ignored", `--exclude-from=${excludes}`),
            ...git("--others", "--ignored", `--exclude-from=${excludes}`),
          ]);
          files = files.filter((file) => !ignored.has(file));
        } finally {
          rmSync(folder, { recursive: true });
        }
      }
      contexts.set(key, files);
    }
    return contexts.get(key);
  }

  /** The files that a build takes from the checkout, relative to its top. */
  function buildFiles({ context, dockerfile }) {
    const ignoreFile = [`${dockerfile}.dockerignore`, join(context, ".dockerignore")].find((file) =>
      existsSync(file),
    );
    const files = contextFiles(context, ignoreFile);
    const taken = new Set();
    for (const path of copiedPaths(readFileSync(dockerfile, "utf8"))) {
      const source = join(relative(root, context), path).replace(/\/$/, "");
      const matches = files.filter((file) => isCopied(source, file));
      if (matches.length === 0) throw new Error(`${dockerfile} copies ${path}, which has no files`);
      for (const file of matches) taken.add(file);
    }
    return [...taken].sort();
  }

  /** A file's name, whether it is executable, and its content. A deleted file is an empty string. */
  function fileHash(file) {
    if (!hashes.has(file)) {
      const path = join(root, file);
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat || stat.isDirectory()) {
        hashes.set(file, "");
      } else {
        const link = stat.isSymbolicLink();
        const kind = link ? "link" : stat.mode & 0o100 ? "executable" : "file";
        hashes.set(file, `${file} ${kind} ${sha(link ? readlinkSync(path) : readFileSync(path))}\n`);
      }
    }
    return hashes.get(file);
  }

  /** Changes with everything that decides what is in the image, except the public images it starts from. */
  function imageHash({ context, dockerfile, args = {}, target = "" }) {
    const platform = process.env.DOCKER_DEFAULT_PLATFORM ?? "";
    const parts = [JSON.stringify([args, target, platform]), readFileSync(dockerfile, "utf8")];
    for (const file of buildFiles({ context, dockerfile })) parts.push(fileHash(file));
    return sha(parts.join("\0")).slice(0, 16);
  }

  return { buildFiles, fileHash, imageHash };
}

/**
 * Compares the running stack with what this checkout needs. `saved` is what the stack was made from,
 * and `containers` the containers there are now.
 */
export function planStack({ saved, wanted, containers, replaceable = REPLACEABLE }) {
  const fresh = (reason) => ({ fresh: reason, update: [] });
  if (containers.length === 0) return fresh("none is running");
  if (!saved) return fresh("this checkout did not start the one that is running");
  for (const [service, id] of Object.entries(saved.containers)) {
    const container = containers.find((other) => other.id === id);
    if (!container) return fresh(`${service} was started again or removed`);
    // Data is in memory, so a container that stopped has lost it.
    if (container.state !== "running" || /\((?:unhealthy|health: starting)\)/.test(container.status)) {
      return fresh(`${service} is not healthy`);
    }
  }
  if (saved.config !== wanted.config) return fresh("its settings changed");
  const services = new Set([...Object.keys(saved.images), ...Object.keys(wanted.images)]);
  const changed = [...services].filter((name) => saved.images[name] !== wanted.images[name]);
  const replaced = changed.filter((name) => !replaceable.includes(name));
  if (replaced.length > 0) return fresh(`${replaced.join(", ")} changed`);
  // The database has the saved migrations. More can follow them, but none can be taken back.
  if (saved.migrations.some((migration, index) => wanted.migrations[index] !== migration)) {
    return fresh("the database has migrations that this checkout does not");
  }
  return { fresh: null, update: changed };
}

function composeConfig() {
  const files = COMPOSE_FILES.flatMap((file) => ["-f", file]);
  return JSON.parse(run("docker", ["compose", ...files, "config", "--format", "json"]));
}

/** The services that do their work at the start, then exit: others wait for them to complete. */
export function oneOffServices(config) {
  const waits = Object.values(config.services).flatMap(({ depends_on }) =>
    Object.entries(depends_on ?? {}),
  );
  return new Set(
    waits
      .filter(([, { condition }]) => condition === "service_completed_successfully")
      .map(([name]) => name),
  );
}

const isFromBillingRepo = ({ context }) =>
  Boolean(BILLING_REPO) && !relative(BILLING_REPO, context).startsWith("..");

function imageName(service, definition) {
  return definition.image ?? `${PROJECT}-${service}`;
}

function wantedImages(config, checkout) {
  const billingCheckout = BILLING_REPO && openCheckout(BILLING_REPO);
  return Object.entries(config.services)
    .filter(([, definition]) => definition.build)
    .map(([service, definition]) => {
      const { context, dockerfile, args, target } = definition.build;
      const external = isFromBillingRepo(definition.build);
      const hash = (external ? billingCheckout : checkout).imageHash({
        context,
        dockerfile: resolve(context, dockerfile),
        args,
        target,
      });
      return { service, name: imageName(service, definition), hash, external };
    });
}

/** The settings of every service, with the files that are mounted into them. */
function configHash(config) {
  const parts = [JSON.stringify(config)];
  for (const definition of Object.values(config.services)) {
    for (const { type, source } of definition.volumes ?? []) {
      if (type === "bind" && statSync(source, { throwIfNoEntry: false })?.isFile()) {
        parts.push(readFileSync(source, "utf8"));
      }
    }
  }
  return sha(parts.join("\0"));
}

function wantedStack(config, images, checkout) {
  return {
    config: configHash(config),
    images: Object.fromEntries(images.map(({ service, hash }) => [service, hash])),
    migrations: readdirSync(MIGRATIONS)
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .map((file) => checkout.fileHash(relative(ROOT, join(MIGRATIONS, file)))),
  };
}

function stackContainers() {
  const format = [
    "{{.ID}}",
    '{{.Label "com.docker.compose.service"}}',
    "{{.State}}",
    "{{.Status}}",
  ].join("\t");
  return lines(
    run("docker", [
      "ps",
      "--all",
      "--no-trunc",
      `--filter=label=com.docker.compose.project=${PROJECT}`,
      `--format=${format}`,
    ]),
  ).map((line) => {
    const [id, service, state, status] = line.split("\t");
    return { id, service, state, status };
  });
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

function localTags() {
  return new Set(
    lines(run("docker", ["image", "ls", "--format={{.Repository}}:{{.Tag}}", `${PROJECT}-*`])),
  );
}

function plan() {
  const config = composeConfig();
  const checkout = openCheckout(ROOT);
  const images = wantedImages(config, checkout);
  const wanted = wantedStack(config, images, checkout);
  const { fresh, update } = planStack({
    saved: readJson(STATE_FILE),
    wanted,
    containers: stackContainers(),
    replaceable: [
      ...REPLACEABLE,
      ...images.filter(({ external }) => external).map(({ service }) => service),
    ],
  });
  // Until `save`, nobody knows what the stack holds: a run that stops half way leads to a fresh one.
  if (fresh || update.length > 0) rmSync(STATE_FILE, { force: true });
  writeJson(PLAN_FILE, wanted);

  const tags = localTags();
  for (const { service, name, hash } of images) {
    if (tags.has(`${name}:src-${hash}`)) {
      // Another branch may have been the last to build it.
      run("docker", ["tag", `${name}:src-${hash}`, `${name}:latest`]);
    } else {
      console.log(`build ${service}`);
    }
  }
  for (const service of update) console.log(`update ${service}`);
  if (fresh) console.log(`fresh ${fresh}`);
}

function tag(services) {
  const planned = readJson(PLAN_FILE);
  for (const { service, name, hash } of wantedImages(composeConfig(), openCheckout(ROOT))) {
    if (!services.includes(service)) continue;
    if (planned.images[service] !== hash) {
      // The image may have the files from before or after the change, so the next run builds it again.
      console.error(`==> Files of ${service} changed during its build. The next run builds it again.`);
      planned.images[service] = "changed during its build";
      continue;
    }
    run("docker", ["tag", `${name}:latest`, `${name}:src-${hash}`]);
    // Newest first.
    const old = lines(run("docker", ["image", "ls", "--format={{.Tag}}", name]))
      .filter((other) => other.startsWith("src-") && other !== `src-${hash}`)
      .slice(KEPT_IMAGES - 1);
    if (old.length > 0) {
      run("docker", ["image", "rm", ...old.map((other) => `${name}:${other}`)]);
    }
  }
  writeJson(PLAN_FILE, planned);
}

function save() {
  const oneOff = oneOffServices(composeConfig());
  const containers = stackContainers().filter(({ service }) => !oneOff.has(service));
  writeJson(STATE_FILE, {
    ...readJson(PLAN_FILE),
    containers: Object.fromEntries(containers.map(({ id, service }) => [service, id])),
  });
}

function main() {
  const [command, ...services] = process.argv.slice(2);
  if (command === "plan") plan();
  else if (command === "services") {
    const { services: all } = composeConfig();
    console.log(Object.keys(all).filter((name) => all[name].build).join("\n"));
  } else if (command === "tag") tag(services);
  else if (command === "save") save();
  else throw new Error("Usage: node scripts/e2e-stack.mjs plan | services | tag <service>... | save");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
