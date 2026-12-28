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
import { create } from "@bufbuild/protobuf";
import { expect, it } from "vite-plus/test";

import { ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { pendingEdit } from "@/lib/harmonia/replica";

import { ContentEditorEditsStore } from "./content-editor-edits-store";

it("knows which strings wait in this browser, only while nothing gets through", () => {
  const edits = new ContentEditorEditsStore(() => Promise.resolve());
  const pending = [
    pendingEdit(create(ScopeSchema), {
      case: "saveTranslation",
      value: { keyId: "a", locale: "fr", text: "Salut" },
    }),
  ];
  edits.update({ pending, rejected: [], connection: "online" });
  expect(edits.isKeptHere(["a"], "fr")).toBe(false);
  edits.update({ pending, rejected: [], connection: "offline" });
  expect(edits.isKeptHere(["b", "a"], "fr")).toBe(true);
  expect(edits.isKeptHere(["a"], "de")).toBe(false);
  expect(edits.isKeptHere(["b"], "fr")).toBe(false);
});
