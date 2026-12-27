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
import type { IntlShape } from "react-intl";

import {
  chosenOptions,
  isEmptyValue,
  type CustomField,
  type CustomFieldType,
  type CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

export type FieldIntl = Pick<
  IntlShape,
  "locale" | "formatMessage" | "formatDate" | "formatNumber" | "formatList"
>;

/** A value in the reader's language. Empty when there is none. */
export function fieldText(
  field: CustomField,
  value: CustomFieldValue | undefined,
  intl: FieldIntl,
): string {
  if (isEmptyValue(value)) return "";
  switch (field.type) {
    case "single_select":
    case "multi_select":
      return intl.formatList(
        chosenOptions(field, value).map((option) => option.value),
        { type: "unit" },
      );
    case "number":
      return intl.formatNumber(Number(value), { maximumFractionDigits: 20 });
    case "date":
      return intl.formatDate(`${String(value)}T00:00:00Z`, {
        dateStyle: "medium",
        // A date is a day, the same one for everybody.
        timeZone: "UTC",
      });
    case "url":
      return String(value)
        .replace(/^https?:\/\/(www\.)?/i, "")
        .replace(/\/$/, "");
    case "checkbox":
      return intl.formatMessage(value ? messages.yes : messages.no);
    case "text":
      return String(value);
  }
}

/** The text a value starts with in a text box. A number has the reader's decimal sign. */
export function typedText(
  type: CustomFieldType,
  value: CustomFieldValue | undefined,
  intl: FieldIntl,
): string {
  if (isEmptyValue(value)) return "";
  return type === "number"
    ? intl.formatNumber(Number(value), {
        maximumFractionDigits: 20,
        useGrouping: false,
        numberingSystem: "latn",
      })
    : String(value);
}

/** A number as people write it in `locale`, or null when it isn't one. */
export function parseTypedNumber(text: string, locale: string): number | null {
  const parts = new Intl.NumberFormat(locale, { numberingSystem: "latn" }).formatToParts(12345.6);
  const decimal = parts.find((part) => part.type === "decimal")?.value ?? ".";
  let typed = text
    .normalize("NFKC")
    .replace(/[\s'’]/g, "")
    .replace(/[\u2212\u2013]/g, "-");
  const grouping = decimal === "," ? "." : ",";
  // A grouping sign stands before three digits. Anywhere else, people meant the decimal sign.
  if (new RegExp(`^[+-]?\\d{1,3}(\\${grouping}\\d{3})+(\\${decimal}\\d*)?$`).test(typed)) {
    typed = typed.replaceAll(grouping, "");
  }
  typed = typed.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(typed)) return null;
  const number = Number(typed);
  return Number.isFinite(number) ? number : null;
}

const MAX_TEXT = 10_000;
const MAX_URL = 2_048;

/** What is wrong with typed text, or null. Nothing typed is fine. */
export function typedProblem(type: CustomFieldType, text: string, intl: FieldIntl) {
  const typed = text.trim();
  if (!typed) return null;
  if (type === "number") {
    return parseTypedNumber(typed, intl.locale) === null
      ? intl.formatMessage(messages.notANumber, { example: intl.formatNumber(1200.5) })
      : null;
  }
  if (type === "url") {
    return typed.length > MAX_URL
      ? intl.formatMessage(messages.tooLong)
      : webAddress(typed) === null
        ? intl.formatMessage(messages.notALink)
        : null;
  }
  return typed.length > MAX_TEXT ? intl.formatMessage(messages.tooLong) : null;
}

/** A full address for what people typed, with https in front when they left it out. */
function webAddress(typed: string): string | null {
  if (/\s/.test(typed)) return null;
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  try {
    const { protocol, hostname } = new URL(address);
    const known = hostname === "localhost" || hostname.includes(".") || hostname.startsWith("[");
    return (protocol === "https:" || protocol === "http:") && known ? address : null;
  } catch {
    return null;
  }
}

/** The value of typed text that has no problem. */
export function valueFromText(
  type: CustomFieldType,
  text: string,
  intl: FieldIntl,
): CustomFieldValue {
  const typed = text.trim();
  if (!typed) return null;
  if (type === "number") return parseTypedNumber(typed, intl.locale);
  if (type === "url") return webAddress(typed);
  return typed;
}
