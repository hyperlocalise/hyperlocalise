/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/** Runs the GitHub Action of `action.yml` on this machine, as a job on GitHub would. */
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

import { parse } from "yaml";

import { CHECKOUT, cliPath, type HlFolder } from "./hl-cli";

const ACTION_PATH = resolve(import.meta.dirname, "../../../../..");
/** It downloads a release. The tests use the `hl` of this checkout. */
const INSTALL_STEP = "Install Hyperlocalise";
const JOB_TIMEOUT_MS = 60_000;

type ActionStep = {
  id?: string;
  name: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
};
type ActionFile = {
  inputs: Record<string, { default?: string }>;
  outputs: Record<string, { value: string }>;
  runs: { steps: ActionStep[] };
};

export type ActionResult = {
  /** The step that stopped the pull request, or null when the check is green. */
  failedStep: string | null;
  /** What the steps printed. GitHub shows its `::error` and `::warning` lines next to the code. */
  log: string;
  /** The text on the job's page. */
  summary: string;
  outputs: Record<string, string>;
};

/** A pull request, and the server that answers for GitHub's API. */
export type PullRequest = { number: number; apiUrl: string; token: string };

type Lookup = (name: string) => string;

/** The value of an expression of GitHub Actions. It knows only what `action.yml` uses. */
function evaluate(expression: string, lookup: Lookup) {
  const tokens = expression.match(/'[^']*'|==|!=|&&|\|\||[()]|[\w.-]+/g) ?? [];
  const value = (): string | boolean => {
    const token = tokens.shift() ?? "";
    if (token === "(") {
      const inner = either();
      tokens.shift();
      return inner;
    }
    return token.startsWith("'") ? token.slice(1, -1) : lookup(token);
  };
  const comparison = () => {
    const left = value();
    if (tokens[0] !== "==" && tokens[0] !== "!=") {
      return left;
    }
    const isEqual = tokens.shift() === "==";
    return (left === value()) === isEqual;
  };
  const both = () => {
    let result = comparison();
    while (tokens[0] === "&&") {
      tokens.shift();
      const right = comparison();
      result = result && right;
    }
    return result;
  };
  const either = (): string | boolean => {
    let result = both();
    while (tokens[0] === "||") {
      tokens.shift();
      const right = both();
      result = result || right;
    }
    return result;
  };
  const result = either();
  if (tokens.length > 0) {
    throw new Error(`Can't read the expression "${expression}" of action.yml`);
  }
  return result;
}

const fillIn = (text: string, lookup: Lookup) =>
  text.replace(/\$\{\{(.*?)\}\}/g, (_, expression: string) => String(evaluate(expression, lookup)));

function runBash(script: string, cwd: string, env: Record<string, string>) {
  return new Promise<{ exitCode: number | null; log: string }>((resolveResult, reject) => {
    // As GitHub starts `shell: bash`.
    const child = spawn("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
      cwd,
      env: { NODE_ENV: "production", ...env },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: JOB_TIMEOUT_MS,
    });
    let log = "";
    const append = (chunk: Buffer) => {
      log += chunk.toString("utf8");
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", reject);
    child.on("close", (exitCode) => resolveResult({ exitCode, log }));
  });
}

/** The `name=value` lines that a step wrote to GITHUB_OUTPUT. */
const parseOutputs = (text: string) =>
  text
    .split("\n")
    .filter(Boolean)
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)] as const);

/**
 * Runs the action with these inputs in a folder that stands for the checked out repository. Steps
 * with `uses` are left out: they set up Go and upload the report. Call `installHl` first.
 */
export async function runGitHubAction(
  folder: HlFolder,
  inputs: Record<string, string>,
  pullRequest?: PullRequest,
): Promise<ActionResult> {
  const action = parse(await readFile(join(ACTION_PATH, "action.yml"), "utf8")) as ActionFile;
  const unknownInput = Object.keys(inputs).find((name) => !(name in action.inputs));
  if (unknownInput) {
    throw new Error(`action.yml has no input "${unknownInput}"`);
  }

  const runner = await mkdtemp(join(tmpdir(), "hl-action-e2e-"));
  try {
    const bin = join(runner, "bin");
    const outputFile = join(runner, "output");
    const summaryFile = join(runner, "summary.md");
    await mkdir(bin);
    await symlink(cliPath(CHECKOUT), join(bin, "hyperlocalise"));
    await writeFile(summaryFile, "");

    const values = new Map<string, string>([
      ["github.action_path", ACTION_PATH],
      ["github.token", pullRequest?.token ?? ""],
      ["github.event.pull_request.number", String(pullRequest?.number ?? "")],
    ]);
    for (const [name, input] of Object.entries(action.inputs)) {
      values.set(`inputs.${name}`, inputs[name] ?? input.default ?? "");
    }
    // On GitHub too, a value that is not there is empty.
    const lookup: Lookup = (name) => values.get(name) ?? "";

    let log = "";
    let failedStep: string | null = null;
    for (const step of action.runs.steps) {
      const condition = step.if?.replace(/^\$\{\{([\s\S]*)\}\}$/, "$1") ?? "'true'";
      if (!step.run || step.name === INSTALL_STEP || !evaluate(condition, lookup)) {
        continue;
      }
      await writeFile(outputFile, "");
      const stepEnv = Object.entries(step.env ?? {}).map(
        ([name, text]) => [name, fillIn(text, lookup)] as const,
      );
      const result = await runBash(fillIn(step.run, lookup), folder.path, {
        PATH: [bin, process.env.PATH].join(delimiter),
        HOME: runner,
        RUNNER_TEMP: runner,
        GITHUB_ACTION: "hyperlocalise",
        GITHUB_ACTION_PATH: ACTION_PATH,
        GITHUB_API_URL: pullRequest?.apiUrl ?? "",
        GITHUB_JOB: "localization",
        GITHUB_OUTPUT: outputFile,
        GITHUB_REPOSITORY: "acme/shop",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_RUN_ID: "1",
        GITHUB_STEP_SUMMARY: summaryFile,
        ...Object.fromEntries(stepEnv),
      });
      log += result.log;
      for (const [name, value] of parseOutputs(await readFile(outputFile, "utf8"))) {
        values.set(`steps.${step.id}.outputs.${name}`, value);
      }
      if (result.exitCode !== 0) {
        failedStep = step.name;
        break;
      }
    }

    return {
      failedStep,
      log,
      summary: await readFile(summaryFile, "utf8"),
      outputs: Object.fromEntries(
        Object.entries(action.outputs).map(([name, { value }]) => [name, fillIn(value, lookup)]),
      ),
    };
  } finally {
    await rm(runner, { recursive: true, force: true });
  }
}
