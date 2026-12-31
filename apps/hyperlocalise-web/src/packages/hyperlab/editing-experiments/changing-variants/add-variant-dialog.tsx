"use client";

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
import { PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { useAction } from "@/hooks/use-action";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";
import type { HyperlabVariant } from "@/packages/hyperlab/running-experiments/experiment";
import { equalVariantRollouts } from "@/packages/hyperlab/splitting-traffic/rollout";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { ExperimentChanges } from "../experiment-changes";
import { addVariantDialogMessages as messages } from "./add-variant-dialog.messages";

export function AddVariantDialog({
  variants,
  isActive,
  onAdd,
  onReload,
  onAdded,
}: {
  variants: HyperlabVariant[];
  /** Visitors must not reach a version before it has something to show them. */
  isActive: boolean;
  onAdd: ExperimentChanges["addVariant"];
  onReload: () => Promise<unknown>;
  /** Runs once the page has the new version. */
  onAdded: (variantId: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const failure = useHyperlabFailure();
  const addition = useAction({
    onStart: failure.clear,
    run: (_input: void) => {
      const shares = equalVariantRollouts(variants.length + 1);
      return onAdd({
        key: key.trim(),
        isControl: variants.length === 0,
        ...(isActive
          ? { rolloutPercentage: 0 }
          : {
              rolloutPercentage: shares[shares.length - 1] ?? 10000,
              siblingRollouts: variants.map((variant, index) => ({
                variantId: variant.id,
                rolloutPercentage: shares[index] ?? 0,
              })),
            }),
      });
    },
    onDone: async (variant) => {
      setOpen(false);
      setKey("");
      await onReload();
      onAdded(variant.id);
    },
    onFail: (_input, error) => failure.show(messages.addVersionFailed, error),
  });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          failure.clear();
          setOpen(true);
        }}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...experimentWordsMessages.addVariant} />
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          failure.clear();
        }}
        title={<FormattedMessage {...messages.addVariantTitle} />}
        description={
          <FormattedMessage
            {...(isActive ? messages.addVariantRunningHint : messages.addVariantDescription)}
          />
        }
        showDescription
        failure={failure.notice}
        submitIcon={<PlusIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...experimentWordsMessages.addVariant} />}
        pending={addition.isPending}
        onSubmit={() => addition.start()}
      >
        <FormDialogName
          label={intl.formatMessage(experimentWordsMessages.variantKeyLabel)}
          placeholder={intl.formatMessage(messages.variantKeyPlaceholder)}
          value={key}
          required={intl.formatMessage(messages.variantKeyRequired)}
          disabled={addition.isPending}
          onValueChange={setKey}
        />
      </FormDialog>
    </>
  );
}
