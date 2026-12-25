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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const examples = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ memory: { examples } }),
}));

import { findMemoryExamples } from "./memory-examples";

const project = { organizationId: "org_1", projectId: "proj_1", sourceLocale: "en-US" };
const example = (text: string) => ({ source: `${text}!`, target: `[${text}]` });

beforeEach(() => {
  examples.mockReset();
  examples.mockImplementation(async ({ texts }: { texts: string[] }) => ({
    examples: texts.map((text) => (text === "None" ? [] : [example(text)])),
  }));
});

describe("findMemoryExamples", () => {
  it("gives every key its text's examples, asking once for a repeated text", async () => {
    const result = await findMemoryExamples({
      ...project,
      entriesByLocale: { "fr-FR": { a: "Open", b: "Open", c: "None", d: " " }, "de-DE": {} },
    });

    expect(result).toEqual({
      examples: { "fr-FR": { a: [example("Open")], b: [example("Open")] } },
      complete: true,
    });
    expect(examples).toHaveBeenCalledExactlyOnceWith(
      { ...project, targetLocale: "fr-FR", texts: ["Open", "None"] },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("asks for at most 200 texts at a time", async () => {
    const entries = Object.fromEntries(
      Array.from({ length: 450 }, (_, index) => [`k${index}`, `Text ${index}`]),
    );

    const result = await findMemoryExamples({ ...project, entriesByLocale: { "fr-FR": entries } });

    expect(examples.mock.calls.map(([body]) => body.texts.length).toSorted((a, b) => b - a)).toEqual([
      200, 200, 50,
    ]);
    expect(Object.keys(result.examples["fr-FR"]!)).toHaveLength(450);
    expect(result.examples["fr-FR"]!.k449).toEqual([example("Text 449")]);
  });

  it("keeps what it found when the search fails", async () => {
    examples
      .mockResolvedValueOnce({ examples: [[example("Open")]] })
      .mockRejectedValue(new Error("unavailable"));

    const result = await findMemoryExamples({
      ...project,
      entriesByLocale: { "fr-FR": { a: "Open" }, "de-DE": { a: "Open" } },
    });

    expect(result).toEqual({ examples: { "fr-FR": { a: [example("Open")] } }, complete: false });
  });
});
