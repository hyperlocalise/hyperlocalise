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
import { FlaskIcon, PlusIcon, ToggleRightIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { useAction } from "@/hooks/use-action";
import { requestErrorReason } from "@/packages/hyperlab/explaining-failures/request-error";

import type { HyperlabFlag } from "./flag";
import { createFlagDialogMessages as messages } from "./create-flag-dialog.messages";
import { flagKindBadgeMessages } from "./flag-kind-badge.messages";

/** The keys the API accepts. It checks again. */
const FLAG_KEY_PATTERN = /^[a-z0-9._-]+$/;

type FlagDraft = { key: string; kind: HyperlabFlag["kind"]; description: string };

const EMPTY_DRAFT: FlagDraft = { key: "", kind: "experiment", description: "" };

/** The button that creates a flag, with its dialog. */
export function HyperlabCreateFlagDialog({
  onCreate,
}: {
  /** Resolves once the flag is open, or the page is on its way to it. */
  onCreate: (flag: {
    key: string;
    kind: HyperlabFlag["kind"];
    description?: string;
  }) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const { key, kind, description } = draft;
  const patchDraft = (patch: Partial<FlagDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setDraft(EMPTY_DRAFT);
  };
  const isKeyValid = FLAG_KEY_PATTERN.test(key);
  const [attempted, setAttempted] = useState(false);

  const creation = useAction({
    run: (_input: void) => onCreate({ key, kind, description: description || undefined }),
    onDone: () => changeOpen(false),
  });

  const kindLabel = intl.formatMessage(messages.filterKind);

  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          creation.clearError();
          setAttempted(false);
          changeOpen(true);
        }}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.createFlag} />
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          creation.clearError();
          changeOpen(next);
        }}
        title={<FormattedMessage {...messages.createFlagTitle} />}
        description={<FormattedMessage {...messages.createFlagIntro} />}
        failure={
          creation.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.createFlagFailed)}
              reason={requestErrorReason(creation.error)}
            />
          ) : null
        }
        note={<FormattedMessage {...messages.createFlagKeyHint} />}
        submitIcon={<PlusIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.createFlag} />}
        pending={creation.isPending}
        onSubmit={() => {
          setAttempted(true);
          if (isKeyValid) creation.start();
        }}
      >
        <FormDialogName
          label={intl.formatMessage(messages.columnFlag)}
          placeholder={intl.formatMessage(messages.flagKeyPlaceholder)}
          value={key}
          disabled={creation.isPending}
          error={
            !isKeyValid && (key !== "" || attempted)
              ? intl.formatMessage(messages.flagKeyProblem)
              : undefined
          }
          onValueChange={(next) => patchDraft({ key: next })}
        />
        <FormDialogText
          label={intl.formatMessage(messages.description)}
          placeholder={intl.formatMessage(messages.flagNotePlaceholder)}
          value={description}
          disabled={creation.isPending}
          onValueChange={(next) => patchDraft({ description: next })}
        />
        <OptionRow label={kindLabel} help={<FormattedMessage {...messages.flagKindHint} />}>
          <OptionSelect
            label={kindLabel}
            value={kind}
            disabled={creation.isPending}
            onValueChange={(next) => patchDraft({ kind: next })}
            options={[
              {
                value: "experiment",
                label: intl.formatMessage(flagKindBadgeMessages.kindExperiment),
                icon: <FlaskIcon aria-hidden className="size-3.5" />,
              },
              {
                value: "config",
                label: intl.formatMessage(flagKindBadgeMessages.kindConfig),
                icon: <ToggleRightIcon aria-hidden className="size-3.5" />,
              },
            ]}
          />
        </OptionRow>
      </FormDialog>
    </>
  );
}
