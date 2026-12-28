// @vitest-environment happy-dom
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
import { act, renderHook, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import {
  hyperlabAbControlVariant,
  hyperlabAbExperiment,
  hyperlabAbTreatmentVariant,
  hyperlabCheckoutAssignment,
  hyperlabCheckoutFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";

import type { ExperimentChanges } from "../experiment-changes";
import { useSaveExperiment } from "./use-save-experiment";

const variants = [hyperlabAbControlVariant, hyperlabAbTreatmentVariant];

function setUp() {
  const store = new HyperlabExperimentStore();
  store.applyServer(hyperlabAbExperiment, variants);
  const sent: string[] = [];
  const send = (name: string) =>
    vi.fn(async (..._args: unknown[]): Promise<unknown> => sent.push(name));
  const changes = {
    update: send("update"),
    remove: send("remove"),
    addVariant: vi.fn(async () => hyperlabAbTreatmentVariant),
    updateVariant: send("updateVariant"),
    removeVariant: send("removeVariant"),
    setPack: vi.fn(async (_id: string, pack: string | null) => sent.push(pack ? "add" : "clear")),
    shareTraffic: send("shareTraffic"),
    createFlag: vi.fn(async () => hyperlabCheckoutFlag),
    addFlag: send("addFlag"),
    updateFlag: send("updateFlag"),
    removeFlag: send("removeFlag"),
  } satisfies ExperimentChanges;
  const onReload = vi.fn(async () => {});
  const { result } = renderHook(() => useSaveExperiment(store, changes, onReload), {
    wrapper: ({ children }) => (
      <IntlProvider locale="en" messages={{}}>
        {children}
      </IntlProvider>
    ),
  });
  const save = async () => {
    act(() => result.current.save.start(undefined));
    await waitFor(() => expect(onReload).toHaveBeenCalled());
    await waitFor(() => expect(result.current.save.isPending).toBe(false));
  };
  return { store, changes, sent, onReload, result, save };
}

describe("useSaveExperiment", () => {
  it("sends only what changed, and gives a version its new strings before it takes any away", async () => {
    const { store, changes, sent, save } = setUp();
    store.applyServer(hyperlabAbExperiment, [
      { ...hyperlabAbControlVariant, ota: { distributionId: "pack-1" } as never },
      hyperlabAbTreatmentVariant,
    ]);
    store.setVariantPack(hyperlabAbControlVariant.id, "");
    store.setVariantPack(hyperlabAbTreatmentVariant.id, "pack-2");
    store.setName("Japan checkout headline 2");

    await save();

    expect(sent).toEqual(["add", "clear", "update"]);
    expect(changes.setPack).toHaveBeenCalledWith(hyperlabAbControlVariant.id, null);
    expect(changes.update).toHaveBeenCalledWith({ name: "Japan checkout headline 2" });
  });

  it("sends the value of a flag and whether it is on together", async () => {
    const { store, changes, save } = setUp();
    store.setFlagValueDraft(hyperlabCheckoutAssignment.id, '{"label":"Buy"}');
    store.setFlagEnabledDraft(hyperlabCheckoutAssignment.id, false);

    await save();

    expect(changes.updateFlag).toHaveBeenCalledExactlyOnceWith(hyperlabCheckoutAssignment.id, {
      enabled: false,
      payload: { label: "Buy" },
    });
    expect(store.isDirty).toBe(false);
  });

  it("saves the rest when one change is refused, and keeps that one as not saved", async () => {
    const { store, changes, result, save } = setUp();
    changes.updateFlag.mockRejectedValueOnce(new Error("refused"));
    store.setFlagEnabledDraft(hyperlabCheckoutAssignment.id, false);
    store.setName("Japan checkout headline 2");

    await save();

    expect(changes.update).toHaveBeenCalledOnce();
    expect([...store.changed]).toEqual([`enabled:${hyperlabCheckoutAssignment.id}`]);
    expect(result.current.failure.notice).not.toBeNull();
  });
});
