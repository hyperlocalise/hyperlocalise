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
import { EVERY_LANGUAGE, type EmailRules, type SavedEmail } from "./emails";
import type { LoadEmailPreview } from "./use-email-preview";

export const savedEmailsFixture: SavedEmail[] = [
  {
    type: "job_assigned",
    locale: EVERY_LANGUAGE,
    subject: "{{recipient}}, {{title}} is yours",
    message:
      "Please confirm within two hours that you can take it.\nQuestions? Ask Priya at vendors@example.com.",
    revision: 2,
  },
  {
    type: "job_assigned",
    locale: "fr-FR",
    subject: "{{recipient}}, {{title}} est pour vous",
    message: "Merci de confirmer dans les deux heures.",
    revision: 1,
  },
  {
    type: "job_overdue",
    locale: "de-DE",
    subject: "",
    message: "Bitte melde dich bei uns, wenn du mehr Zeit brauchst.",
    revision: 1,
  },
];

export const emailRulesFixture: EmailRules = {
  locales: ["en", "de-DE", "fr-FR", "ja-JP"],
  variables: () => ["recipient", "title", "project", "words", "due", "workspace"],
  problem: (_field, text) => {
    const address = /https?:\/\/\S+/.exec(text);
    if (address) return { kind: "web_address", found: address[0] };
    const variable = /\{\{(?!recipient|title|project|words|due|workspace)[^{}]*\}\}/.exec(text);
    return variable ? { kind: "unknown_variable", found: variable[0] } : null;
  },
};

const VALUES: Record<string, string> = {
  recipient: "Maya",
  title: "Checkout page",
  project: "Online shop",
  words: "1,240 words",
  due: "Tuesday, December 29",
  workspace: "Northwind",
};
const fill = (text: string) =>
  text.replace(/\{\{(\w+)\}\}/g, (written, name: string) => VALUES[name] ?? written);

/** A small stand-in for the email the server makes. */
export const loadPreviewFixture: LoadEmailPreview = async ({ subject, message }, layout) => {
  const standardSubject = "You were assigned Checkout page";
  const own = fill(message)
    .split("\n")
    .map((line) => `<p style="margin:0 0 8px">${line}</p>`)
    .join("");
  const update = (title: string) =>
    `<section style="border-top:1px solid #ddd;padding:16px 0">${own}<h2 style="font-size:16px">${title}</h2><p>1,240 words, due Tuesday, December 29</p></section>`;
  return {
    subject:
      layout === "grouped" ? "2 updates in Northwind" : fill(subject).trim() || standardSubject,
    standardSubject,
    html: `<!doctype html><html lang="en"><body style="font:14px sans-serif;margin:24px;color:#222;background:#fff">${update("Checkout page")}${layout === "grouped" ? update("Help center") : ""}</body></html>`,
  };
};
