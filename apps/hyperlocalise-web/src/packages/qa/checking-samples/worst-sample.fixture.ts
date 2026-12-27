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
import type { Person } from "@/components/ui/person-avatar";

import type { Sample, SampleError, SampleString } from "./sample";
import { failedSample } from "./sample.fixture";

/** What real projects have, all at once: long names, right-to-left text, tags, links and huge counts. */
export const longName: Person = {
  userId: "aleksandra",
  name: "Aleksandra Wiśniewska-Kowalczyk von Hohenstein-Montgomery III",
};
export const emailName: Person = {
  userId: "bart",
  name: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
};
export const shortName: Person = { userId: "jo", name: "Jo" };
export const arabicName: Person = { userId: "omar", name: "عمر عبد الرحمن" };

const error = (
  id: string,
  target: string,
  marked: string | null,
  rest: Partial<SampleError> = {},
): SampleError => {
  const at = marked === null ? -1 : target.indexOf(marked);
  return {
    id,
    dimension: "accuracy",
    subcategory: null,
    severity: "minor",
    spanStart: marked === null ? null : at,
    spanEnd: marked === null ? null : at + marked.length,
    comment: "",
    ...rest,
  };
};

const terms =
  "By placing an order through https://shop.northwind-industries-holdings.example.com/en-us/checkout/confirmation?session=8f14e45fceea167a5a36dedd4bea2543&utm_campaign=returns you accept our terms of sale, our returns policy, and the processing of your personal data as described in the privacy notice. This applies to every item in the order, including items sent separately, gifts, vouchers, and anything we add free of charge.\n\nIf you don't agree, please close this page.";
const arabicTerms =
  "بتقديم طلب عبر https://shop.northwind-industries-holdings.example.com/en-us/checkout/confirmation?session=8f14e45fceea167a5a36dedd4bea2543&utm_campaign=returns فإنك توافق على شروط البيع وسياسة الإرجاع ومعالجة بياناتك الشخصية كما هو موضح في إشعار الخصوصية.\n\nإذا كنت لا توافق، فيرجى إغلاق هذه الصفحة.";
const tags =
  '{count, plural, =0 {No items} one {<strong>#</strong> item in <link href="/orders/{orderId}">your order</link>} other {<strong>#</strong> items in <link href="/orders/{orderId}">your order</link>}}';
const compound = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft";

const string = (
  id: string,
  source: string,
  target: string,
  errors: SampleError[] = [],
  rest: Partial<SampleString> = {},
): SampleString => ({
  id,
  part: "random",
  source,
  target,
  words: source.split(/\s+/).length,
  estimate: null,
  checked: true,
  errors,
  ...rest,
});

export const worstStrings: SampleString[] = [
  string("terms", terms, arabicTerms, [
    error("a", arabicTerms, "سياسة الإرجاع", {
      severity: "critical",
      subcategory: "mistranslation",
      comment:
        "This is the return policy of the old shop, which ended in March. Legal asked us to use the wording from the contract that was signed in April, and to never shorten it.\nSee https://intranet.northwind-industries-holdings.example.com/legal/wording/returns-policy-2026-04-final-v12",
    }),
    error("b", arabicTerms, null, { dimension: "locale_conventions", severity: "major" }),
  ]),
  string("ok", "OK", "OK"),
  string("tags", tags, tags, [
    error("c", tags, "{orderId}", { dimension: "design_and_markup", subcategory: "markup_tag" }),
    error("d", tags, "<strong>#</strong> item in", { severity: "neutral", dimension: "style" }),
    error("e", tags, "item in <link", { severity: "major", dimension: "terminology" }),
  ]),
  string("compound", compound, `${compound}📦`, [error("f", compound, compound)]),
  string("thai", "Free returns", "คืนสินค้าได้ฟรีภายในสามสิบวันนับจากวันที่ได้รับพัสดุ", [], {
    part: "risky",
    estimate: 0,
  }),
  string("spaces", "  Two  spaces\tand a tab ", "  Zwei  Leerzeichen\tund ein Tab ", [], {
    part: "risky",
    estimate: 100,
  }),
];

export const worstSample: Sample = {
  ...failedSample,
  id: "worst_1",
  sourceLocale: "sr-Latn-RS",
  targetLocale: "ar-SA",
  reviewer: longName,
  translator: emailName,
  randomStrings: 4999,
  riskyStrings: 1,
  checkedStrings: 5000,
  words: 1_284_112,
  passMark: 99.75,
  score: 0,
  errors: { critical: 1284, major: 12_840, minor: 128_400, neutral: 1 },
  riskyErrors: { neutral: 1 },
  riskyChecked: 1,
  stringsLeft: 1_000_000,
  canSendBack: true,
  more: { strings: 1, words: 1 },
};

/** One of everything, and a score that is just under the pass mark. */
export const smallestSample: Sample = {
  ...failedSample,
  id: "worst_2",
  targetLocale: "zh-Hant-HK",
  reviewer: shortName,
  translator: null,
  randomStrings: 1,
  riskyStrings: 0,
  riskyChecked: 0,
  riskyErrors: {},
  checkedStrings: 1,
  words: 1,
  passMark: 98,
  score: 97.99,
  errors: { minor: 1 },
  stringsLeft: 1,
  canSendBack: false,
  more: null,
};

/** As many as a large task gives: 20% of 5,000 strings, twice. */
export const manyStrings: SampleString[] = Array.from({ length: 2000 }, (_, index) => ({
  ...worstStrings[index % worstStrings.length]!,
  id: `many-${index}`,
}));
