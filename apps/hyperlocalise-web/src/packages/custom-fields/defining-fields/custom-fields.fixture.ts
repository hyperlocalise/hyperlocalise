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
import type { CustomField, CustomFieldValues } from "./custom-field";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function field(n: number, name: string, rest: Partial<CustomField>): CustomField {
  return {
    id: id(n),
    key: name.toLowerCase().replaceAll(" ", "_"),
    name,
    description: "",
    type: "text",
    usedOn: ["job"],
    required: false,
    options: [],
    ...rest,
  };
}

const options = (n: number, ...values: string[]) =>
  values.map((value, index) => ({ id: id(n * 100 + index), value }));

/** A field of every type, for stories and tests. */
export const customFieldsFixture = [
  field(1, "Client", {
    type: "single_select",
    description: "Who pays for this job.",
    usedOn: ["job", "project"],
    required: true,
    options: options(1, "Northwind", "Bluebird Travel", "Kestrel Bikes"),
  }),
  field(2, "PO number", { description: "On the order that the client sent.", required: true }),
  field(3, "Channels", {
    type: "multi_select",
    usedOn: ["job", "project"],
    options: options(3, "Website", "App", "Email", "Print"),
  }),
  field(4, "Budget", { type: "number" }),
  field(5, "Launch day", { type: "date", usedOn: ["job", "project"] }),
  field(6, "Brief", { type: "url" }),
  field(7, "Legal check", { type: "checkbox" }),
] satisfies CustomField[];

export const jobFieldsFixture = customFieldsFixture.filter((item) => item.usedOn.includes("job"));

export const customFieldValuesFixture: CustomFieldValues = {
  [id(1)]: id(100),
  [id(2)]: "PO-20418",
  [id(3)]: [id(300), id(302)],
  [id(4)]: 4800,
  [id(5)]: "2026-07-01",
  [id(6)]: "https://example.com/briefs/summer",
  [id(7)]: true,
};

const LONG_LINK =
  "https://example.com/workspaces/northwind/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved";

/** Names, choices and values that people do use, and that no layout is drawn for. */
export const worstCaseFieldsFixture = [
  field(51, "Who signs off the final wording before it goes to print in every country", {
    type: "single_select",
    description:
      "Ask the brand team if you are not sure. Legal texts always go to the office in Munich first, then to the country. See https://example.com/workspaces/northwind/projects/q3-launch/docs/9f8e7d6c5b4a for the list.",
    usedOn: ["job", "project"],
    required: true,
    options: [
      ...options(
        51,
        "Aleksandra Wiśniewska-Kowalczyk, Head of Brand and Communications for Central Europe",
        "Jo",
        "نور الهدى عبد الرحمن",
        "Rechtsschutzversicherungsgesellschaften",
      ),
      ...Array.from({ length: 60 }, (_, index) => ({
        id: id(6000 + index),
        value: `Office ${index + 1}`,
      })),
    ],
  }),
  field(52, "Datenschutzgrundverordnungsprüfung", { type: "checkbox", required: true }),
  field(53, "Q", { type: "number" }),
  field(54, "اسم العميل", { required: true }),
  field(55, "<b>Markets</b> &amp; regions", {
    type: "multi_select",
    usedOn: ["project", "job"],
    options: options(
      55,
      "Benelux",
      "Deutschland, Österreich und die Schweiz",
      "customer-feedback-from-enterprise-onboarding",
      "日本",
      "Nordics",
      "Brasil",
      "MENA",
      "US",
    ),
  }),
  field(56, "🦊 Brief", { type: "url" }),
  field(57, "Đặng Thị Ngọc Hân's day", { type: "date" }),
] satisfies CustomField[];

export const worstCaseValuesFixture: CustomFieldValues = {
  [id(51)]: id(5100),
  [id(52)]: false,
  [id(53)]: -12345678.905,
  [id(54)]:
    "bartholomew.fitzgerald@northwind-industries-holdings.example.com, and in August Seán O'Brien-Ó Súilleabháin",
  [id(55)]: worstCaseFieldsFixture[4]!.options.map((option) => option.id),
  [id(56)]: LONG_LINK,
  [id(57)]: "1970-01-01",
};
