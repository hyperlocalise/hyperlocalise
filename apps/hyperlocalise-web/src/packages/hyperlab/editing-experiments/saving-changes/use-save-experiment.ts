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
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useAction } from "@/hooks/use-action";
import { parseOptionalJsonText } from "@/packages/hyperlab/editing-flags/flag-json";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";

import type { ExperimentChanges } from "../experiment-changes";
import { saveExperimentMessages as messages } from "./use-save-experiment.messages";

type Request = {
  send: () => Promise<unknown>;
  /** Forgets the change, once the page has the new value. */
  onSaved?: () => void;
};

/**
 * What a save sends, in the order it is sent. What a version gains goes before what it loses, as a
 * running experiment can't be left with nothing to show in between.
 */
function requestsFor(store: HyperlabExperimentStore, changes: ExperimentChanges): Request[] {
  const gains: Request[] = [];
  const losses: Request[] = [];

  for (const variant of store.serverVariants) {
    if (store.changed.has(`pack:${variant.id}`)) {
      const pack = store.variantPack(variant);
      (pack ? gains : losses).push({ send: () => changes.setPack(variant.id, pack || null) });
    }
  }
  const { flagValueDrafts, flagEnabledDrafts } = store;
  for (const id of new Set([...Object.keys(flagValueDrafts), ...Object.keys(flagEnabledDrafts)])) {
    const text = flagValueDrafts[id];
    const enabled = flagEnabledDrafts[id];
    const value = text === undefined ? undefined : parseOptionalJsonText(text);
    (enabled === false ? losses : gains).push({
      send: () =>
        changes.updateFlag(id, {
          ...(enabled === undefined ? {} : { enabled }),
          ...(value?.ok ? { payload: value.value } : {}),
        }),
      onSaved: () => {
        if (text !== undefined) store.markFlagValueSaved(id, text);
        if (enabled !== undefined) store.markFlagEnabledSaved(id, enabled);
      },
    });
  }

  const settings: Request[] = [];
  if (store.detailsDirty || store.rolloutDirty) {
    const { detailsDraft, rolloutDraft, detailsDirty, scheduleDirty, rolloutDirty } = store;
    settings.push({
      send: async () => {
        await changes.update({
          ...(detailsDirty ? { name: detailsDraft.name.trim() } : {}),
          ...(scheduleDirty
            ? {
                timezone: detailsDraft.timezone,
                startAt: store.startWall.iso,
                endAt: store.endWall.iso,
              }
            : {}),
          ...(rolloutDirty
            ? {
                audienceId: rolloutDraft.audienceId || null,
                rolloutPercentage: rolloutDraft.rolloutPercentage,
              }
            : {}),
        });
        // Before the page loads again, which only replaces what is saved.
        store.markDetailsSaved(detailsDraft);
        store.markRolloutSaved(rolloutDraft);
      },
    });
  }
  if (store.splitDirty) {
    const shares = { ...store.variantSplits };
    settings.push({
      send: async () => {
        await changes.shareTraffic(
          store.serverVariants.map((variant) => ({
            variantId: variant.id,
            rolloutPercentage: shares[variant.id] ?? variant.rolloutPercentage,
          })),
        );
        store.markSplitsSaved(shares);
      },
    });
  }
  for (const variant of store.serverVariants) {
    if (store.changed.has(`audience:${variant.id}`)) {
      const audienceId = store.variantAudience(variant) || null;
      settings.push({ send: () => changes.updateVariant(variant.id, { audienceId }) });
    }
  }
  return [...gains, ...losses, ...settings];
}

/**
 * Saves every change on the page. Each kind of change has its own request, so when one is refused
 * the others are saved, and what is left stays on the page as not saved.
 */
export function useSaveExperiment(
  store: HyperlabExperimentStore,
  changes: ExperimentChanges,
  onReload: () => Promise<unknown>,
) {
  const intl = useIntl();
  const failure = useHyperlabFailure();
  const done = useDoneMark();
  const save = useAction({
    onStart: failure.clear,
    run: async (_input: undefined) => {
      const saved: Request[] = [];
      const errors: unknown[] = [];
      // One after the other, because the server checks each against what is saved by then.
      for (const request of requestsFor(store, changes)) {
        try {
          await request.send();
          saved.push(request);
        } catch (error) {
          errors.push(error);
        }
      }
      await onReload();
      for (const request of saved) request.onSaved?.();
      if (errors.length > 0) throw errors[0];
    },
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (_input, error) => failure.show(messages.saveFailed, error),
  });
  return { save, failure, done };
}
