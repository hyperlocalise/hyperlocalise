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
import { useState, type ReactElement, type ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter } from "@/components/ui/meter";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";

import type { Sample, StartSampleValues } from "./sample";
import { sampleCardMessages as messages } from "./sample-card.messages";
import { countErrors, SampleScore } from "./sample-text";
import { StartSampleDialog, type SampleChoice } from "./start-sample-dialog";

export type SampleAction = "sent_back" | "rest" | "more";

export type SampleCardProps<T extends Sample = Sample> = {
  /** One for each language that has a sample, the newest one of each. */
  samples: readonly T[];
  /** Managers start a sample and decide what to do about it. Others only read it. */
  canManage: boolean;
  /** The languages without a sample. */
  choices: readonly SampleChoice[];
  reviewers: readonly Person[];
  translator?: Person | null;
  /** This is the reviewer's own page, where checking is the first thing to do. */
  isOwnPage?: boolean;
  /** The link to a sample's strings, or null for people who may not open them. */
  renderLink: (sample: T) => ReactElement | null;
  onStart: (values: StartSampleValues) => Promise<void>;
  onAct: (sample: T, action: SampleAction) => Promise<void>;
};

/** On a finished translation task: check a part of it, and act on what the reviewer found. */
export function SampleCard<T extends Sample>({
  samples,
  canManage,
  choices,
  reviewers,
  translator = null,
  isOwnPage = false,
  renderLink,
  onStart,
  onAct,
}: SampleCardProps<T>) {
  const [asking, setAsking] = useState(false);
  // The dialog keeps what it opened with. Starting a check takes its language out of `choices`
  // before the dialog has closed, and the last one would take the dialog with it.
  const [asked, setAsked] = useState<readonly SampleChoice[] | null>(null);
  const canStart = canManage && choices.length > 0;
  if (samples.length === 0 && !canStart) return null;
  const ask = () => {
    setAsked(choices);
    setAsking(true);
  };
  // One solid button for the whole card, also when two languages failed.
  const firstToDecide = samples.find(
    (sample) => sample.status === "done" && !sample.passed && !sample.outcome,
  );

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="3u"
      borderRadius="medium"
      border="standard"
      background="surface"
      padding="2u"
    >
      <Row spacing="2u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Rows spacing="0.5u">
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...messages.title} />
          </Title>
          {samples.length === 0 ? (
            <Text size="small">
              <FormattedMessage {...messages.offer} />
            </Text>
          ) : null}
        </Rows>
        {canStart ? (
          <Button variant="outline" size="sm" onClick={ask}>
            <FormattedMessage
              {...(samples.length === 0 ? messages.start : messages.checkAnother)}
            />
          </Button>
        ) : null}
      </Row>
      {samples.map((sample) => (
        <SampleSection
          key={sample.id}
          sample={sample}
          named={samples.length > 1 || choices.length > 0}
          canManage={canManage}
          isFirstToDecide={sample === firstToDecide}
          isOwnPage={isOwnPage}
          link={renderLink(sample)}
          onAct={(action) => onAct(sample, action)}
        />
      ))}
      {canStart || asked ? (
        <StartSampleDialog
          open={asking}
          onOpenChange={setAsking}
          choices={asked ?? choices}
          reviewers={reviewers}
          translator={translator}
          onStart={onStart}
        />
      ) : null}
    </Box>
  );
}

function SampleSection({
  sample,
  named,
  canManage,
  isFirstToDecide,
  isOwnPage,
  link,
  onAct,
}: {
  sample: Sample;
  /** Says which language it is, when the task has several. */
  named: boolean;
  canManage: boolean;
  isFirstToDecide: boolean;
  isOwnPage: boolean;
  link: ReactElement | null;
  onAct: (action: SampleAction) => Promise<void>;
}) {
  const { reviewer, status, checkedStrings } = sample;
  const total = sample.randomStrings + sample.riskyStrings;
  const isDone = status === "done";
  // Fades in when it is decided here, not each time that the page opens.
  const [outcomeAtFirst] = useState(sample.outcome);
  const language = named ? (
    <Text tagName="span" size="small" weight="medium">
      <Language locale={sample.targetLocale} show="name" />
    </Text>
  ) : null;

  if (!isDone) {
    return (
      <Rows spacing="1u">
        <Row spacing="2u" alignY="center" alignX="spaceBetween" collapseBelow="small">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            {language}
            <StatusBadge status={checkedStrings > 0 ? "running" : "queued"}>
              <FormattedMessage
                {...(checkedStrings > 0 ? messages.checking : messages.notStarted)}
              />
            </StatusBadge>
            {reviewer ? (
              <>
                <PersonAvatar {...reviewer} size="xs" />
                <Text tagName="span" size="small" lang="" breakBehavior="word">
                  {reviewer.name}
                </Text>
              </>
            ) : (
              <Text tagName="span" size="small">
                <FormattedMessage {...messages.nobody} />
              </Text>
            )}
          </Row>
          {link ? (
            <Button variant={isOwnPage ? "default" : "outline"} size="sm" render={link}>
              <FormattedMessage {...(checkedStrings > 0 ? messages.goOn : messages.openCheck)} />
            </Button>
          ) : null}
        </Row>
        <Meter value={checkedStrings} max={total} />
        <Text size="small">
          <FormattedMessage {...messages.progress} values={{ checked: checkedStrings, total }} />
        </Text>
      </Rows>
    );
  }

  return (
    <Rows spacing="2u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {language}
        {reviewer ? (
          <>
            <PersonAvatar {...reviewer} size="xs" />
            <Text tagName="span" size="small" breakBehavior="word">
              <FormattedMessage {...messages.checkedBy} values={{ name: reviewer.name }} />
            </Text>
          </>
        ) : null}
      </Row>
      <SampleScore result={sample} />
      {sample.outcome ? (
        <Decided sample={sample} link={link} isNew={sample.outcome !== outcomeAtFirst} />
      ) : (
        <Decide
          sample={sample}
          canManage={canManage}
          isFirstToDecide={isFirstToDecide}
          link={link}
          onAct={onAct}
        />
      )}
    </Rows>
  );
}

function StringsLink({ link }: { link: ReactElement | null }) {
  return link ? (
    <Button size="sm" variant="quiet" render={link}>
      <FormattedMessage {...messages.seeStrings} />
    </Button>
  ) : null;
}

const FAILED = {
  sent_back: messages.failedToSendBack,
  rest: messages.failedToCreate,
  more: messages.failedToAdd,
} as const;

/** What can be done about the result, one button each, with a line that says what it does. */
function Decide({
  sample,
  canManage,
  isFirstToDecide,
  link,
  onAct,
}: {
  sample: Sample;
  canManage: boolean;
  isFirstToDecide: boolean;
  link: ReactElement | null;
  onAct: (action: SampleAction) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [acting, setActing] = useState<SampleAction | null>(null);
  const { translator, reviewer, more } = sample;

  async function act(action: SampleAction) {
    failure.clear();
    setActing(action);
    try {
      await onAct(action);
    } catch (error) {
      failure.show(intl.formatMessage(FAILED[action]), error);
    } finally {
      setActing(null);
    }
  }

  const errors = countErrors(sample.errors) + countErrors(sample.riskyErrors);
  const actions: { id: SampleAction; label: string; help: ReactNode }[] = [];
  if (canManage && !sample.passed && sample.canSendBack) {
    actions.push({
      id: "sent_back",
      label: intl.formatMessage(messages.sendBack),
      help: translator
        ? intl.formatMessage(messages.sendBackToHelp, { name: translator.name, errors })
        : intl.formatMessage(messages.sendBackHelp, { errors }),
    });
  }
  if (canManage && !sample.passed && reviewer && sample.stringsLeft > 0) {
    actions.push({
      id: "rest",
      label: intl.formatMessage(messages.rest),
      help: intl.formatMessage(messages.restHelp, {
        name: reviewer.name,
        strings: sample.stringsLeft,
      }),
    });
  }
  if (canManage && more) {
    actions.push({
      id: "more",
      label: intl.formatMessage(messages.more),
      help: intl.formatMessage(messages.moreHelp, {
        strings: more.strings,
        words: sample.words + more.words,
      }),
    });
  }

  return (
    <Rows spacing="1u">
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        {actions.map(({ id, label }, index) => (
          <Button
            key={id}
            size="sm"
            variant={index === 0 && isFirstToDecide ? "default" : "outline"}
            pending={acting === id}
            disabled={acting !== null}
            onClick={() => void act(id)}
          >
            {label}
          </Button>
        ))}
        <StringsLink link={link} />
      </Row>
      {actions.length > 0 ? (
        <Rows spacing="0.5u">
          {actions.map(({ id, label, help }) => (
            <Text key={id} size="small" breakBehavior="word">
              <FormattedMessage
                {...messages.action}
                values={{
                  action: label,
                  help,
                  strong: (chunks) => (
                    <Text tagName="span" size="inherit" weight="medium">
                      {chunks}
                    </Text>
                  ),
                }}
              />
            </Text>
          ))}
        </Rows>
      ) : null}
      {failure.notice}
    </Rows>
  );
}

function Decided({
  sample,
  link,
  isNew,
}: {
  sample: Sample;
  link: ReactElement | null;
  isNew: boolean;
}) {
  const { translator, reviewer } = sample;
  return (
    <Box entrance={isNew ? "fade" : undefined}>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Row spacing="1u" alignY="center" width="auto" minWidth="0" constrainChildren={false}>
          <CheckIcon aria-hidden className="size-4 shrink-0 text-success" weight="bold" />
          <Text size="small" tagName="span" breakBehavior="word">
            {sample.outcome === "rest" ? (
              <FormattedMessage
                {...(reviewer ? messages.restCreated : messages.restCreatedForNobody)}
                values={{ name: reviewer?.name, strings: sample.stringsLeft }}
              />
            ) : translator ? (
              <FormattedMessage {...messages.sentBackTo} values={{ name: translator.name }} />
            ) : (
              <FormattedMessage {...messages.sentBack} />
            )}
          </Text>
        </Row>
        <StringsLink link={link} />
      </Row>
    </Box>
  );
}
