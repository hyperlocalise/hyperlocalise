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
// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useChangesInTurn } from "./use-changes-in-turn";

const add = (item: string) => (list: string[]) => [...list, item];

function setUp() {
  const answers: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const onSave = vi.fn(
    (_list: string[]) =>
      new Promise<void>((resolve, reject) => {
        answers.push({ resolve, reject });
      }),
  );
  const start = ["a"];
  const hook = renderHook(({ saved }) => useChangesInTurn(saved, onSave), {
    initialProps: { saved: start },
  });
  return { answers, onSave, hook };
}

describe("useChangesInTurn", () => {
  it("shows changes at once and saves them one after another", async () => {
    const { answers, onSave, hook } = setUp();

    await act(async () => void hook.result.current.change(add("b")));
    await act(async () => void hook.result.current.change(add("c")));
    expect(hook.result.current.value).toEqual(["a", "b", "c"]);
    expect(onSave.mock.calls).toEqual([[["a", "b"]]]);

    await act(async () => answers[0]!.resolve());
    expect(onSave).toHaveBeenLastCalledWith(["a", "b", "c"]);
    await act(async () => answers[1]!.resolve());
    expect(hook.result.current.value).toEqual(["a", "b", "c"]);
  });

  it("leaves a failed change out of the next save", async () => {
    const { answers, onSave, hook } = setUp();

    let failed: Promise<unknown> | undefined;
    await act(async () => {
      failed = hook.result.current.change(add("b")).catch((error: Error) => error.message);
      void hook.result.current.change(add("c"));
    });
    await act(async () => answers[0]!.reject(new Error("Offline")));
    expect(await failed).toBe("Offline");
    expect(onSave).toHaveBeenLastCalledWith(["a", "c"]);

    await act(async () => answers[1]!.resolve());
    expect(hook.result.current.value).toEqual(["a", "c"]);
  });

  it("shows what is fetched after a save", async () => {
    const { answers, hook } = setUp();

    await act(async () => void hook.result.current.change(add("b")));
    await act(async () => answers[0]!.resolve());
    hook.rerender({ saved: ["a", "b", "from someone else"] });
    expect(hook.result.current.value).toEqual(["a", "b", "from someone else"]);
  });
});
