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
/**
 * The skills that developers install for their coding agent, from this checkout instead of GitHub.
 * The installer is the one from npm that docs/skills names. What an agent makes of a skill is not
 * tested: the test holds the files it gets, and that the commands in them exist.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { beforeAll, describe, expect, it } from "vite-plus/test";

import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlFolder,
  type HlFolder,
  installHl,
} from "../helpers/hl-cli";

const execFileAsync = promisify(execFile);

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "../../../../../..");
/** Pinned, so a new release of the installer can't fail this test. */
const INSTALLER = "skills@1.12.2";
const INSTALLED_FOLDER = ".claude/skills";
const TIMEOUT_MS = 180_000;

/** Every skill for customers, with its files. The repository's own skills must not be among them. */
const SKILLS = {
  "add-context": ["SKILL.md"],
  "audit-i18n": ["SKILL.md"],
  "break-localisation": ["SKILL.md"],
  hyperlocalise: ["SKILL.md"],
  "i18n-engineer": ["SKILL.md", "messages.md"],
  "improve-i18n": ["SKILL.md"],
  "review-i18n": ["SKILL.md"],
};

/** Installs skills into the folder for Claude Code, as `npx skills add` does. */
async function addSkills(folder: HlFolder, names: readonly string[]) {
  const home = await mkdtemp(join(tmpdir(), "skills-home-"));
  try {
    await execFileAsync(
      "npx",
      [
        "--yes",
        INSTALLER,
        "add",
        REPO_ROOT,
        ...names.flatMap((name) => ["--skill", name]),
        ...["--agent", "claude-code", "--copy", "--yes"],
      ],
      { cwd: folder.path, env: { ...process.env, HOME: home, DISABLE_TELEMETRY: "1" } },
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

/** The files of each installed skill. */
async function readInstalled(folder: HlFolder) {
  const root = join(folder.path, INSTALLED_FOLDER);
  const names = (await readdir(root)).toSorted();
  const files = await Promise.all(names.map((name) => readdir(join(root, name))));
  return Object.fromEntries(names.map((name, index) => [name, files[index]!.toSorted()]));
}

/** The `hyperlocalise` commands that a skill names, inline or in a code block. */
function commandsIn(skill: string) {
  const blocks = [...skill.matchAll(/```sh\n([\s\S]*?)```/g)].flatMap(([, code]) =>
    code!.split("\n"),
  );
  const inline = [...skill.replace(/```[\s\S]*?```/g, "").matchAll(/`([^`]+)`/g)].map(
    ([, code]) => code!,
  );
  return [...blocks, ...inline]
    .map((code) => /(?:^|\| )hyperlocalise ([a-z].*)$/.exec(code)?.[1])
    .filter((command) => command !== undefined)
    .map((command) => ({
      command,
      flags: [...command.matchAll(/(?<= )--[a-z-]+/g)].map(([flag]) => flag),
    }));
}

describe("skills for coding agents", () => {
  beforeAll(() => installHl(CHECKOUT), CLI_INSTALL_TIMEOUT_MS);

  // @journey dev.assistant.skills
  it(
    "installs one skill or all of them, and none of the repository's own",
    async () => {
      const folder = await createHlFolder(CHECKOUT, {});
      try {
        await addSkills(folder, ["review-i18n"]);
        expect(await readInstalled(folder)).toEqual({ "review-i18n": SKILLS["review-i18n"] });

        await addSkills(folder, ["*"]);
        expect(await readInstalled(folder)).toEqual(SKILLS);
        for (const [name, files] of Object.entries(SKILLS)) {
          for (const file of files) {
            const installed = await folder.read(join(INSTALLED_FOLDER, name, file));
            expect(installed.toString()).toBe(
              await readFile(join(REPO_ROOT, "skills", name, file), "utf8"),
            );
          }
          const page = await readFile(join(REPO_ROOT, "docs/skills", `${name}.mdx`), "utf8");
          expect(page).toContain(`npx skills add hyperlocalise/hyperlocalise --skill ${name}\n`);
        }
      } finally {
        await folder.remove();
      }
    },
    TIMEOUT_MS,
  );

  // @journey dev.assistant.skills
  it(
    "gives the agent only commands and options that our CLI has",
    async () => {
      const folder = await createHlFolder(CHECKOUT, {});
      try {
        await addSkills(folder, ["hyperlocalise"]);
        const skill = await folder.read(`${INSTALLED_FOLDER}/hyperlocalise/SKILL.md`);
        const commands = commandsIn(skill.toString());
        expect(commands.length).toBeGreaterThan(15);
        for (const { command, flags } of commands) {
          // Groups such as `sync` have commands of their own. The rest of the words are arguments.
          const [name, action] = command.split(" ");
          const path = ["eval", "screenshots", "sync"].includes(name!) ? [name!, action!] : [name!];
          const help = await folder.run([...path, "--help"]);
          expect(help, command).toMatchObject({ exitCode: 0, stderr: "" });
          // For a command it does not know, `hl` prints the help of the one above it.
          expect(help.stdout, command).toMatch(
            new RegExp(`Usage:\\n +hl ${path.join(" ")}(?: |\\n)`),
          );
          for (const flag of flags) {
            expect(help.stdout, command).toMatch(new RegExp(`${flag}\\b`));
          }
        }
      } finally {
        await folder.remove();
      }
    },
    TIMEOUT_MS,
  );
});
