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

import { lint } from "../test/lint.ts";

describe("hyperlocalise/dialog-shape", () => {
  it.each([
    'import { FormDialog } from "@/components/ui/form-dialog";\nexport const A = () => <FormDialog open />;',
    // A component of this name from elsewhere.
    'import { DialogContent } from "./video";\nexport const A = () => <DialogContent />;',
  ])("allows %s", (source) => {
    expect(lint("dialog-shape", source)).toEqual([]);
  });

  it.each([
    'import { Dialog, DialogContent } from "@/components/ui/dialog";\nexport const A = () => <Dialog><DialogContent>Text</DialogContent></Dialog>;',
    'import { AlertDialogContent } from "@/components/ui/alert-dialog";\nexport const A = () => <AlertDialogContent />;',
    'import { DialogContent as Content } from "@/components/ui/dialog";\nexport const A = () => <Content />;',
  ])("reports %s", (source) => {
    expect(lint("dialog-shape", source)).toHaveLength(1);
  });
});
