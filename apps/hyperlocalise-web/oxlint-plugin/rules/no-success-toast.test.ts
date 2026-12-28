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

const withToast = (code: string, imports = "{ toast }") =>
  lint("no-success-toast", `import ${imports} from "sonner"; ${code}`);

describe("hyperlocalise/no-success-toast", () => {
  it.each([
    'toast("Saved");',
    'toast.success("Saved");',
    'toast.info("Stopped");',
    'toast.message("Undone", { action });',
    "toast.promise(save(), {});",
  ])("reports %s", (code) => {
    expect(withToast(code)).toHaveLength(1);
  });

  it("follows another name for the import", () => {
    expect(withToast('notify.success("Saved");', "{ toast as notify }")).toHaveLength(1);
  });

  it.each(['toast.error("Couldn\'t save");', 'toast.warning("2 left");', "toast.dismiss(id);"])(
    "allows %s",
    (code) => {
      expect(withToast(code)).toEqual([]);
    },
  );

  it("leaves other toasts alone", () => {
    expect(lint("no-success-toast", 'const toast = make(); toast.success("Saved");')).toEqual([]);
  });

  it("allows a line that says why its place is gone", () => {
    expect(
      withToast(
        '\n// oxlint-disable-next-line hyperlocalise/no-success-toast -- The page is gone.\ntoast.success("Deleted");',
      ),
    ).toEqual([]);
  });
});
