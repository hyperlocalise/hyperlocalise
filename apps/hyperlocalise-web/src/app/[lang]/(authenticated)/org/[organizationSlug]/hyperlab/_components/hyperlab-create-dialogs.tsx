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
import { useRouter } from "next/navigation";
import { FlaskIcon, PlusIcon, ToggleRightIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";

import { useHyperlabWorkspace } from "../store/hyperlab-workspace-context";

import { hyperlabMessages as messages } from "./hyperlab.messages";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabFlag,
} from "./hyperlab-api";
import { hyperlabLibraryMessages as libraryMessages } from "./hyperlab-library.messages";
import { libraryPaths } from "./hyperlab-usage";
import { requestErrorReason } from "./hyperlab-usage-ui";

/** The keys the API accepts. It checks again. */
const FLAG_KEY_PATTERN = /^[a-z0-9._-]+$/;

export const HyperlabCreateFlagDialog = observer(function HyperlabCreateFlagDialog({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId?: string;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { ui } = useHyperlabWorkspace();
  const open = ui.createFlagOpen;
  const { key, kind, description } = ui.createFlagDraft;
  const isKeyValid = FLAG_KEY_PATTERN.test(key);
  const [attempted, setAttempted] = useState(false);

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await client.flags.$post({
        param: { organizationSlug },
        json: { key, kind, description: description || undefined },
      });
      const body = await readHyperlabJson<{ flag: HyperlabFlag }>(
        response,
        intl.formatMessage(libraryMessages.createFlagFailed),
      );
      return body.flag;
    },
    onSuccess: async (flag) => {
      ui.resetCreateFlagDialog();
      await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.flags(organizationSlug) });
      router.push(libraryPaths(organizationSlug, "flags", projectId).item(flag.id));
    },
  });

  const kindLabel = intl.formatMessage(libraryMessages.filterKind);

  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          createMutation.reset();
          setAttempted(false);
          ui.setCreateFlagOpen(true);
        }}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.createFlag} />
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          createMutation.reset();
          ui.setCreateFlagOpen(next);
        }}
        title={<FormattedMessage {...messages.createFlagTitle} />}
        description={<FormattedMessage {...libraryMessages.createFlagIntro} />}
        failure={
          createMutation.error ? (
            <FailureNotice
              title={intl.formatMessage(libraryMessages.createFlagFailed)}
              reason={requestErrorReason(createMutation.error)}
            />
          ) : null
        }
        note={<FormattedMessage {...libraryMessages.createFlagKeyHint} />}
        submitIcon={<PlusIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.createFlag} />}
        pending={createMutation.isPending}
        onSubmit={() => {
          setAttempted(true);
          if (isKeyValid) createMutation.mutate();
        }}
      >
        <FormDialogName
          label={intl.formatMessage(libraryMessages.columnFlag)}
          placeholder={intl.formatMessage(messages.flagKeyPlaceholder)}
          value={key}
          disabled={createMutation.isPending}
          error={
            !isKeyValid && (key !== "" || attempted)
              ? intl.formatMessage(libraryMessages.flagKeyProblem)
              : undefined
          }
          onValueChange={(next) => ui.patchCreateFlagDraft({ key: next })}
        />
        <FormDialogText
          label={intl.formatMessage(libraryMessages.description)}
          placeholder={intl.formatMessage(messages.flagNotePlaceholder)}
          value={description}
          disabled={createMutation.isPending}
          onValueChange={(next) => ui.patchCreateFlagDraft({ description: next })}
        />
        <OptionRow label={kindLabel} help={<FormattedMessage {...messages.flagKindHint} />}>
          <OptionSelect
            label={kindLabel}
            value={kind}
            disabled={createMutation.isPending}
            onValueChange={(next) => ui.patchCreateFlagDraft({ kind: next })}
            options={[
              {
                value: "experiment",
                label: intl.formatMessage(libraryMessages.kindExperiment),
                icon: <FlaskIcon aria-hidden className="size-3.5" />,
              },
              {
                value: "config",
                label: intl.formatMessage(libraryMessages.kindConfig),
                icon: <ToggleRightIcon aria-hidden className="size-3.5" />,
              },
            ]}
          />
        </OptionRow>
      </FormDialog>
    </>
  );
});
