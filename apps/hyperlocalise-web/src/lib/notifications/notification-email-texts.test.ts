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
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import { NOTIFICATION_TYPE_GROUPS } from "./notification-choices";
import {
  EMAIL_MESSAGE_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  emailTextFor,
  emailTextProblem,
  emailVariables,
  fillEmailText,
  isNotificationEmailType,
  LINKED_ENDINGS,
} from "./notification-email-texts";

const goSource = (file: string) =>
  readFileSync(resolve(import.meta.dirname, "../../../../go-svc", file), "utf8");

// go-svc's tests read the same cases.
const cases: { type: IssueNotificationType; text: string; problem: string | null }[] = JSON.parse(
  goSource("testdata/notification-email-texts.json"),
);

describe("what a workspace may write in an email", () => {
  it.each(cases)("$type: $text", ({ type, text, problem }) => {
    expect(emailTextProblem("message", text, type)?.kind ?? null).toBe(problem);
  });

  it("names the web address it found", () => {
    expect(emailTextProblem("message", "Read (Agency.com).", "comment")).toEqual({
      kind: "web_address",
      found: "Agency.com",
    });
  });

  it("counts characters, not bytes", () => {
    const limit = EMAIL_SUBJECT_MAX_LENGTH;
    expect(emailTextProblem("subject", "🦄".repeat(limit), "comment")).toBeNull();
    expect(emailTextProblem("subject", "a".repeat(limit + 1), "comment")).toEqual({
      kind: "too_long",
      limit,
    });
  });

  it("follows the same rules in go-svc", () => {
    const source = goSource("settings-notification-emails.go");
    const list = (name: string) => {
      const [, body] = source.match(new RegExp(`${name}\\s*=\\s*\\[\\]string\\{([\\s\\S]*?)\\}`))!;
      return [...body!.matchAll(/"([\w.]+)"/g)].map(([, word]) => word!).toSorted();
    };
    const types = (Object.keys(NOTIFICATION_TYPE_GROUPS) as IssueNotificationType[]).filter(
      isNotificationEmailType,
    );
    const having = (variable: "actor" | "words" | "due" | "project") =>
      types.filter((type) => emailVariables(type).includes(variable)).toSorted();

    expect(list("notificationEmailActorTypes")).toEqual(having("actor"));
    expect(list("notificationEmailWordsTypes")).toEqual(having("words"));
    expect(list("notificationEmailDueTypes")).toEqual(having("due"));
    expect(list("notificationEmailTypesWithoutProject")).toEqual(
      types.filter((type) => !having("project").includes(type)).toSorted(),
    );
    expect(list("linkedEndings")).toEqual(LINKED_ENDINGS.toSorted());
    expect(source).toContain(`notificationEmailSubjectMaxLength = ${EMAIL_SUBJECT_MAX_LENGTH}`);
    expect(source).toContain(`notificationEmailMessageMaxLength = ${EMAIL_MESSAGE_MAX_LENGTH}`);
  });
});

describe("filling in a text", () => {
  it("puts in every value once, whatever a value holds", () => {
    expect(
      fillEmailText("{{recipient}}: {{ title }} for {{recipient}}", {
        recipient: "Ana",
        title: "{{recipient}} $& page",
      }),
    ).toBe("Ana: {{recipient}} $& page for Ana");
  });
});

describe("the text for a reader", () => {
  const texts = [
    { type: "comment", locale: "all", subject: "", message: "Hello" },
    { type: "comment", locale: "fr-FR", subject: "", message: "Bonjour" },
    { type: "comment", locale: "de-DE", subject: " ", message: "" },
  ] as const;

  it.each([
    ["fr-FR", "Bonjour"],
    ["ja-JP", "Hello"],
    // Taken back, so German readers get the text for every language.
    ["de-DE", "Hello"],
  ] as const)("in %s is %s", (locale, message) => {
    expect(emailTextFor(texts, "comment", locale)?.message).toBe(message);
  });

  it("is ours for other emails", () => {
    expect(emailTextFor(texts, "mentioned", "fr-FR")).toBeNull();
  });
});
