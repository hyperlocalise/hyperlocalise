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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";
import type { HyperlabVariant } from "@/packages/hyperlab/running-experiments/experiment";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { trafficTabMessages } from "../changing-traffic/traffic-tab.messages";
import { addVariantDialogMessages } from "./add-variant-dialog.messages";
import { renameVariantDialogMessages as messages } from "./rename-variant-dialog.messages";

export function RenameVariantDialog({
  variant,
  isPending,
  failure,
  onRename,
}: {
  variant: HyperlabVariant;
  isPending: boolean;
  failure: Pick<ReturnType<typeof useHyperlabFailure>, "notice" | "clear">;
  onRename: (key: string, onDone: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(variant.key);
  const intl = useIntl();
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          setKey(variant.key);
          failure.clear();
          setOpen(true);
        }}
      >
        <FormattedMessage {...messages.rename} />
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          failure.clear();
        }}
        title={<FormattedMessage {...messages.renameTitle} />}
        description={<FormattedMessage {...messages.renameBody} />}
        showDescription
        failure={failure.notice}
        submitLabel={<FormattedMessage {...trafficTabMessages.save} />}
        submitDisabled={key.trim() === variant.key}
        pending={isPending}
        // When it fails, the dialog stays open to correct the name.
        onSubmit={() => onRename(key.trim(), () => setOpen(false))}
      >
        <FormDialogName
          label={intl.formatMessage(experimentWordsMessages.variantKeyLabel)}
          placeholder={intl.formatMessage(addVariantDialogMessages.variantKeyPlaceholder)}
          value={key}
          required={intl.formatMessage(addVariantDialogMessages.variantKeyRequired)}
          disabled={isPending}
          onValueChange={setKey}
        />
      </FormDialog>
    </>
  );
}
