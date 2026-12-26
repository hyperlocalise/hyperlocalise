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

const rule = "one-unicorn";

describe("hyperlocalise/one-unicorn", () => {
  it("allows the unicorn's parts, sizes and a colored icon beside it", () => {
    expect(
      lint(
        rule,
        `const ok = (
          <>
            <UnicornIcon className="size-4 shrink-0 text-sm" aria-hidden />
            <span className="text-success"><UnicornIcon /></span>
            <Empty><EmptyHeader><EmptyScene scene="files" /></EmptyHeader></Empty>
          </>
        );`,
      ),
    ).toEqual([]);
  });

  it("reports drawings loaded outside their parts", () => {
    const source = `const a = <img src="/images/unicorn.svg" />;
      const b = "/images/ai-unicorn.svg";
      const c = \`/images/empty-scenes/\${name}.svg\`;`;
    expect(lint(rule, source)).toHaveLength(3);
    expect(lint(rule, source, undefined, "components/ui/empty-scene.tsx")).toEqual([]);
    expect(lint(rule, source, undefined, "components/unicorn-icon/unicorn-icon.tsx")).toEqual([]);
  });

  it("reports a color or weight on the unicorn", () => {
    expect(lint(rule, `const a = <UnicornIcon className="size-4 text-success" />;`)).toHaveLength(
      1,
    );
    expect(
      lint(rule, `const a = <UnicornIcon className={cn("size-4", on && "text-primary")} />;`),
    ).toHaveLength(1);
    expect(lint(rule, `const a = <UnicornIcon weight="fill" color="red" />;`)).toHaveLength(2);
  });

  it("reports a scene in a dialog, sheet, menu or picker", () => {
    for (const place of [
      "DialogContent",
      "Sheet",
      "PopoverContent",
      "DropdownMenuContent",
      "ComboboxEmpty",
    ]) {
      expect(
        lint(rule, `const a = <${place}><Empty><EmptyScene scene="rest" /></Empty></${place}>;`),
      ).toHaveLength(1);
    }
  });

  it("allows a scene in the card behind the connection sign", () => {
    const source = `const a = <PopoverContent><EmptyScene scene="files" /></PopoverContent>;`;
    const card = "packages/workspace/showing-connection/explaining/connection-card.tsx";
    expect(lint(rule, source, undefined, card)).toEqual([]);
  });
});
