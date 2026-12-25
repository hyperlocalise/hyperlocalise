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
import {
  ArrowsClockwiseIcon,
  CheckIcon,
  ChecksIcon,
  DownloadSimpleIcon,
  SkipForwardIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { PadlockIcon } from "@/components/ui/app-icons";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { StatusMark } from "@/components/ui/status-badge";

import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { translationImportOptionsMessages as messages } from "./translation-import-options.messages";

const APPROVE_HELP = {
  needs_review: messages.approveNoneHelp,
  approve_changed: messages.approveChangedHelp,
  approved: messages.approveAllHelp,
};

/**
 * What an import does with its rows, as the rows of a dialog: which ones it approves, and whether
 * it replaces approved text and takes rows that match the source. People who can't approve are told
 * that their rows wait for review, and only choose the last one.
 */
export function TranslationImportOptions({
  status,
  onStatusChange,
  protections,
  onProtectionsChange,
  disabled = false,
  canApprove = true,
}: {
  status: TranslationImportStatus;
  onStatusChange: (status: TranslationImportStatus) => void;
  protections: TranslationImportProtections;
  onProtectionsChange: (protections: TranslationImportProtections) => void;
  disabled?: boolean;
  canApprove?: boolean;
}) {
  const intl = useIntl();
  const approve = intl.formatMessage(messages.approve);
  const approvedText = intl.formatMessage(messages.approvedText);
  const sameAsSource = intl.formatMessage(messages.sameAsSource);

  return (
    <Rows spacing="0">
      {canApprove ? (
        <>
          <OptionRow label={approve} help={<FormattedMessage {...APPROVE_HELP[status]} />}>
            <OptionSelect<TranslationImportStatus>
              label={approve}
              value={status}
              disabled={disabled}
              onValueChange={onStatusChange}
              options={[
                {
                  value: "needs_review",
                  label: intl.formatMessage(messages.approveNone),
                  icon: <StatusMark size="small" status="waiting" />,
                },
                {
                  value: "approve_changed",
                  label: intl.formatMessage(messages.approveChanged),
                  icon: <CheckIcon aria-hidden className="size-3.5 text-success" />,
                },
                {
                  value: "approved",
                  label: intl.formatMessage(messages.approveAll),
                  icon: <ChecksIcon aria-hidden className="size-3.5 text-success" />,
                },
              ]}
            />
          </OptionRow>
          <OptionRow
            label={approvedText}
            help={
              <FormattedMessage
                {...(protections.overwriteApproved
                  ? messages.replaceApprovedHelp
                  : messages.keepApprovedHelp)}
              />
            }
          >
            <OptionSelect
              label={approvedText}
              value={protections.overwriteApproved ? "replace" : "keep"}
              disabled={disabled}
              onValueChange={(choice) =>
                onProtectionsChange({ ...protections, overwriteApproved: choice === "replace" })
              }
              options={[
                {
                  value: "keep",
                  label: intl.formatMessage(messages.keepApproved),
                  icon: <PadlockIcon aria-hidden className="size-3.5" />,
                },
                {
                  value: "replace",
                  label: intl.formatMessage(messages.replaceApproved),
                  icon: <ArrowsClockwiseIcon aria-hidden className="size-3.5 text-warning" />,
                },
              ]}
            />
          </OptionRow>
        </>
      ) : (
        <OptionRow label={approve}>
          <Box display="flex" spacing="1u" paddingStart="1u">
            <Box tagName="span" paddingTop="0.5u">
              <StatusMark size="small" status="waiting" />
            </Box>
            <FormattedMessage {...messages.reviewOnly} />
          </Box>
        </OptionRow>
      )}
      <OptionRow
        label={sameAsSource}
        help={
          <FormattedMessage
            {...(protections.allowEqualToSource ? messages.importSameHelp : messages.skipSameHelp)}
          />
        }
      >
        <OptionSelect
          label={sameAsSource}
          value={protections.allowEqualToSource ? "import" : "skip"}
          disabled={disabled}
          onValueChange={(choice) =>
            onProtectionsChange({ ...protections, allowEqualToSource: choice === "import" })
          }
          options={[
            {
              value: "skip",
              label: intl.formatMessage(messages.skipSame),
              icon: <SkipForwardIcon aria-hidden className="size-3.5" />,
            },
            {
              value: "import",
              label: intl.formatMessage(messages.importSame),
              icon: <DownloadSimpleIcon aria-hidden className="size-3.5" />,
            },
          ]}
        />
      </OptionRow>
    </Rows>
  );
}

/** What an import may replace: approved translations only for someone who may approve them. */
export function allowedTranslationImportProtections(
  protections: TranslationImportProtections,
  canApprove: boolean,
): TranslationImportProtections {
  return canApprove ? protections : { ...protections, overwriteApproved: false };
}
