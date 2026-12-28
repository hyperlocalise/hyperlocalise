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

describe("hyperlocalise/ai-button-cost", () => {
  it("reports AI buttons and menu items in a file that shows no cost", () => {
    expect(
      lint(
        "ai-button-cost",
        `const a = <Button onClick={run}><UnicornIcon /> Translate</Button>;
        const b = <DropdownMenuItem onClick={run}>{busy ? <Spinner /> : <UnicornIcon />}</DropdownMenuItem>;
        const c = <SelectionBarAction icon={<UnicornIcon />}>Match</SelectionBarAction>;`,
      ),
    ).toHaveLength(3);
  });

  it("allows them where the cost is shown", () => {
    for (const source of [
      "@/components/ui/ai-cost",
      "@/packages/ai/pricing-small-actions/small-ai-costs",
    ]) {
      expect(
        lint(
          "ai-button-cost",
          `import { cost } from "${source}";
          const a = <Button onClick={run}><UnicornIcon /> Translate</Button>;`,
        ),
      ).toEqual([]);
    }
  });

  it("reports a dialog that starts AI work without its cost, whatever the file imports", () => {
    expect(
      lint(
        "ai-button-cost",
        `import { AiCostLine } from "@/components/ui/ai-cost";
        const a = <FormDialog submitIcon={<UnicornIcon />} />;
        const b = <FormDialog submitIcon={isAi ? <UnicornIcon /> : <PlusIcon />} />;`,
      ),
    ).toHaveLength(2);
    expect(
      lint(
        "ai-button-cost",
        `const a = <FormDialog submitIcon={<UnicornIcon />} aiCost={cost} />;
        const b = <FormDialog submitIcon={<UnicornIcon />} {...props} />;`,
      ),
    ).toEqual([]);
  });

  it("allows the unicorn as a sign, and other icons", () => {
    expect(
      lint(
        "ai-button-cost",
        `const a = <Badge><UnicornIcon /> AI</Badge>;
        const b = <Button><PlusIcon /> Add</Button>;
        const c = <Button render={<Menu title={<UnicornIcon />} />}>More</Button>;`,
      ),
    ).toEqual([]);
  });
});
