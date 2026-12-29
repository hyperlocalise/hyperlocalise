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
import type { ProjectCaptureNode } from "@/packages/screenshots/describing-screenshots/capture";

export const projectCaptureNodesFixture: ProjectCaptureNode[] = [
  {
    nodeId: "save",
    key: "actions.save",
    sourcePath: null,
    status: "ambiguous",
    binding: null,
    candidates: [
      {
        translationKeyId: "k1",
        key: "actions.save",
        sourcePath: "locales/web.json",
        sourceText: "Save",
      },
      {
        translationKeyId: "k2",
        key: "actions.save",
        sourcePath: "locales/app.json",
        sourceText: "Save changes",
      },
    ],
  },
  {
    nodeId: "promo",
    key: "promo.banner",
    sourcePath: null,
    status: "not_found",
    binding: null,
    candidates: [],
  },
  {
    nodeId: "cta",
    key: "checkout.pay",
    sourcePath: null,
    status: "bound",
    binding: {
      translationKeyId: "k3",
      key: "checkout.pay",
      sourcePath: "locales/web.json",
      sourceText: "Pay now",
    },
    candidates: [],
  },
];
