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
import { describe, expect, it } from "vite-plus/test";

import { buildWebflowLocalePatch } from "./webflow-locale-patch";

const componentSource =
  '<p>Hi</p><wf-component component-id="abc" data-w-id="inst-1" prop-title="Heads up"></wf-component>';
const safeComponentTranslation =
  '<p>Bonjour</p><wf-component component-id="abc" data-w-id="inst-1" prop-title="Attention"></wf-component>';
const brokenComponentTranslation =
  '<p>Bonjour</p><wf-component component-id="abc" prop-title="Attention"></wf-component>';

const fields = [
  { slug: "name", type: "PlainText" as const },
  { slug: "body", type: "RichText" as const },
  { slug: "summary", type: "RichText" as const },
];

describe("buildWebflowLocalePatch", () => {
  it("writes every approved field when the RichText components are intact", () => {
    const patch = buildWebflowLocalePatch({
      fields,
      sourceMap: { name: "Hello", body: componentSource, summary: "<p>Short</p>" },
      approvedMap: { name: "Bonjour", body: safeComponentTranslation, summary: "<p>Court</p>" },
    });

    expect(patch).toEqual({
      ok: true,
      fieldData: { name: "Bonjour", body: safeComponentTranslation, summary: "<p>Court</p>" },
    });
  });

  it("writes nothing for the locale when one RichText field would break a component", () => {
    // The broken field is in the middle, so a per-field skip would still have
    // written `name` and `summary` and left the item half translated.
    const patch = buildWebflowLocalePatch({
      fields,
      sourceMap: { name: "Hello", body: componentSource, summary: "<p>Short</p>" },
      approvedMap: { name: "Bonjour", body: brokenComponentTranslation, summary: "<p>Court</p>" },
    });

    expect(patch).toEqual({ ok: false, code: "wf_component_write_rejected" });
  });

  it("skips fields without an approved translation", () => {
    const patch = buildWebflowLocalePatch({
      fields,
      sourceMap: { name: "Hello", body: componentSource },
      approvedMap: { name: "Bonjour" },
    });

    expect(patch).toEqual({ ok: true, fieldData: { name: "Bonjour" } });
  });

  it("does not run the component guard on plain text fields", () => {
    const patch = buildWebflowLocalePatch({
      fields: [{ slug: "name", type: "PlainText" }],
      sourceMap: { name: componentSource },
      approvedMap: { name: brokenComponentTranslation },
    });

    expect(patch).toEqual({ ok: true, fieldData: { name: brokenComponentTranslation } });
  });
});
