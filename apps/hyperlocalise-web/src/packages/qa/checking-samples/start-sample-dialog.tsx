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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";

import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { RELIABLE_SAMPLE_WORDS, type SampleSize, type StartSampleValues } from "./sample";
import { sampleTextMessages } from "./sample-text.messages";
import { startSampleDialogMessages as messages } from "./start-sample-dialog.messages";

const DEFAULT_PERCENT = 10;

/** What can be checked in one language of a task. */
export type SampleChoice = {
  targetLocale: string;
  sizes: readonly SampleSize[];
  /** How many risky strings a sample would add. 0 without AI estimates. */
  riskyStrings: number;
};

/** Asks how much of a finished task to check, and who does it. */
export function StartSampleDialog({
  open,
  onOpenChange,
  choices,
  reviewers,
  translator = null,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** One for each language of the task that has translations. */
  choices: readonly SampleChoice[];
  /** People who may review, without the one who translated. */
  reviewers: readonly Person[];
  translator?: Person | null;
  /** Rejects with the reason when the task could not be made. The dialog stays open. */
  onStart: (values: StartSampleValues) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);
  const [locale, setLocale] = useState(choices[0]?.targetLocale);
  const [percent, setPercent] = useState(DEFAULT_PERCENT);
  const [risky, setRisky] = useState(true);
  const [reviewerId, setReviewerId] = useState<string>();

  const choice = choices.find((one) => one.targetLocale === locale) ?? choices[0];
  const size = choice?.sizes.find((one) => one.percent === percent) ?? choice?.sizes[0];
  const reviewer = reviewers.find((person) => person.userId === reviewerId);
  const riskyStrings = choice?.riskyStrings ?? 0;

  async function start() {
    if (!choice || !size || !reviewer?.userId) return;
    failure.clear();
    setPending(true);
    try {
      await onStart({
        targetLocale: choice.targetLocale,
        percent: size.percent,
        risky: risky && riskyStrings > 0,
        reviewerUserId: reviewer.userId,
      });
      onOpenChange(false);
    } catch (error) {
      failure.show(intl.formatMessage(messages.failed), error);
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) failure.clear();
        onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={failure.notice}
      submitLabel={<FormattedMessage {...messages.submit} />}
      submitDisabled={reviewers.length === 0 || !size || size.strings === 0}
      missing={[!reviewer && intl.formatMessage(messages.reviewerRequired)]}
      pending={pending}
      note={
        size ? (
          <FormattedMessage
            {...messages.total}
            values={{ strings: size.strings + (risky ? riskyStrings : 0) }}
          />
        ) : null
      }
      onSubmit={() => void start()}
    >
      {choices.length > 1 ? (
        <OptionRow label={<FormattedMessage {...messages.language} />}>
          <OptionSelect
            label={intl.formatMessage(messages.language)}
            value={choice?.targetLocale ?? ""}
            onValueChange={setLocale}
            options={choices.map(({ targetLocale }) => ({
              value: targetLocale,
              label: formatLocaleOptionLabel(intl, targetLocale),
              icon: <LanguageFlag locale={targetLocale} />,
            }))}
          />
        </OptionRow>
      ) : null}
      <OptionRow
        label={<FormattedMessage {...messages.size} />}
        help={size ? <FormattedMessage {...messages.sizeHelp} values={size} /> : null}
      >
        <Box paddingStart="1u">
          <SegmentedControl
            aria-label={intl.formatMessage(messages.size)}
            size="compact"
            value={String(size?.percent)}
            onValueChange={(value) => setPercent(Number(value))}
          >
            {(choice?.sizes ?? []).map((one) => (
              <SegmentedControlItem key={one.percent} value={String(one.percent)}>
                {intl.formatNumber(one.percent / 100, { style: "percent" })}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </Box>
      </OptionRow>
      {size && size.words < RELIABLE_SAMPLE_WORDS ? (
        <Text size="small" tone="warn">
          <FormattedMessage
            {...sampleTextMessages.fewWords}
            values={{ words: RELIABLE_SAMPLE_WORDS }}
          />
        </Text>
      ) : null}
      <OptionRow
        label={<FormattedMessage {...messages.risky} />}
        help={riskyStrings > 0 ? <FormattedMessage {...messages.riskyHelp} /> : null}
      >
        {riskyStrings > 0 ? (
          <OptionCheckbox checked={risky} onCheckedChange={setRisky}>
            <FormattedMessage {...messages.riskyOption} values={{ count: riskyStrings }} />
          </OptionCheckbox>
        ) : (
          <Box paddingStart="1u">
            <Text tagName="span" size="small">
              <FormattedMessage {...messages.noRisky} />
            </Text>
          </Box>
        )}
      </OptionRow>
      <OptionRow
        label={<FormattedMessage {...messages.reviewer} />}
        help={
          translator ? (
            <FormattedMessage {...messages.translatorLeftOut} values={{ name: translator.name }} />
          ) : null
        }
      >
        {reviewers.length === 0 ? (
          <Box paddingStart="1u">
            <Text tagName="span" size="small">
              <FormattedMessage {...messages.nobody} />
            </Text>
          </Box>
        ) : (
          <PropertyMenu
            name={intl.formatMessage(messages.reviewer)}
            value={reviewer?.name ?? intl.formatMessage(messages.chooseReviewer)}
            empty={!reviewer}
            icon={reviewer ? <PersonAvatar {...reviewer} size="xs" alone /> : undefined}
            searchPlaceholder={intl.formatMessage(messages.findPerson)}
            showCaret
            groups={[
              {
                id: "people",
                options: reviewers.map((person) => ({
                  value: person.userId ?? person.name,
                  label: person.name,
                  icon: <PersonAvatar {...person} size="xs" alone />,
                  checked: person.userId === reviewerId,
                  onSelect: () => setReviewerId(person.userId ?? undefined),
                })),
              },
            ]}
          />
        )}
      </OptionRow>
    </FormDialog>
  );
}
