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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { changedValues, draftFromValues, draftProblem, valuesFromDraft } from "./field-draft";

const intl = createIntl({ locale: "en-US" });
const german = createIntl({ locale: "de-DE" });
const [client, order, , budget, , brief, legal] = jobFieldsFixture;

describe("a form of fields", () => {
  it.each([intl, german])("saves nothing when nothing was changed", (locale) => {
    const draft = draftFromValues(jobFieldsFixture, customFieldValuesFixture, locale);
    const saved = valuesFromDraft(jobFieldsFixture, draft, locale);
    expect(changedValues(jobFieldsFixture, customFieldValuesFixture, saved)).toEqual({});
  });

  it("empties a field with null", () => {
    const draft = {
      ...draftFromValues(jobFieldsFixture, customFieldValuesFixture, intl),
      [order!.id]: "",
    };
    const saved = valuesFromDraft(jobFieldsFixture, draft, intl);
    expect(changedValues(jobFieldsFixture, customFieldValuesFixture, saved)).toEqual({
      [order!.id]: null,
    });
  });

  it("reads numbers the way people write them", () => {
    expect(valuesFromDraft([budget!], { [budget!.id]: "1,250.5" }, intl)).toEqual({
      [budget!.id]: 1250.5,
    });
    expect(valuesFromDraft([budget!], { [budget!.id]: "1.250,5" }, german)).toEqual({
      [budget!.id]: 1250.5,
    });
  });

  it("asks for required values, and for ones that fit", () => {
    expect(draftProblem(client!, null, intl)).not.toBeNull();
    expect(draftProblem(order!, "  ", intl)).not.toBeNull();
    expect(draftProblem(budget!, "", intl)).toBeNull();
    expect(draftProblem(budget!, "a lot", intl)).not.toBeNull();
    expect(draftProblem(brief!, "javascript:alert(1)", intl)).not.toBeNull();
  });

  it("takes an empty box for no when an answer is required", () => {
    const required = { ...legal!, required: true };
    expect(draftProblem(required, null, intl)).toBeNull();
    expect(valuesFromDraft([required], {}, intl)).toEqual({ [legal!.id]: false });
  });
});
