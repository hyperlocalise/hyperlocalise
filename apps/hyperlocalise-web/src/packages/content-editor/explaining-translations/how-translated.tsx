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
import type { ReactNode } from "react";
import { ArrowRightIcon, CheckCircleIcon, FolderIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { CommentIcon, GuidelineIcon, JobsIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { MatchScore } from "@/components/ui/match-score";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { WrittenBy } from "@/components/ui/written-by";
import { contentLang } from "@/lib/i18n/content-language";
import { formatModelName } from "@/lib/models/format-model-name";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { TRANSLATION_ORIGIN_WRITERS } from "@/packages/strings/describing-strings/translation-origin-writer";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { howTranslatedMessages as messages } from "./how-translated.messages";
import type { TranslationFacts } from "./translation-facts";

type Term = TranslationFacts["glossaryTerms"][number];

/**
 * How a string's translation was made: who or what wrote it, what AI was given, and what a person
 * should check. It gives no confidence of AI's own, because models judge themselves poorly.
 */
export function HowTranslated({
  how,
  sourceLocale,
  targetLocale,
  contextActions,
}: {
  how: TranslationFacts | null;
  sourceLocale: string;
  targetLocale: string;
  /** Ways to give AI more to go by, shown when it had only the text. */
  contextActions?: ReactNode;
}) {
  if (!how) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.noTranslation} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.noTranslationDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const byAi = how.origin === "machine" || how.origin === "machine_post_edited";
  return (
    <Rows spacing="1.5u">
      <Writer how={how} byAi={byAi} />
      {byAi ? (
        <WhatAiUsed
          how={how}
          sourceLocale={sourceLocale}
          targetLocale={targetLocale}
          contextActions={contextActions}
        />
      ) : null}
    </Rows>
  );
}

function Writer({ how, byAi }: { how: TranslationFacts; byAi: boolean }) {
  const intl = useIntl();
  const writtenAt = formatTimestamp(how.translatedAt, intl);
  return (
    <Rows spacing="0.25u">
      <Text size="small" weight="medium">
        <WrittenBy writer={TRANSLATION_ORIGIN_WRITERS[how.origin]} />
      </Text>
      <Text size="xsmall" tone="subtle">
        {how.model ? (
          <FormattedMessage
            {...messages.modelAndTime}
            values={{ model: formatModelName(how.model.model), time: writtenAt }}
          />
        ) : (
          writtenAt
        )}
      </Text>
      {how.edit ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...(how.edit.name ? messages.changedBy : messages.changedAt)}
            values={{ name: how.edit.name, time: formatTimestamp(how.edit.at, intl) }}
          />
        </Text>
      ) : null}
      {byAi ? null : (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          {how.memoryMatchPercent === null ? null : (
            <MatchScore percent={how.memoryMatchPercent} size="xs" />
          )}
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.noAi} />
          </Text>
        </Row>
      )}
    </Rows>
  );
}

function WhatAiUsed({
  how,
  sourceLocale,
  targetLocale,
  contextActions,
}: {
  how: TranslationFacts;
  sourceLocale: string;
  targetLocale: string;
  contextActions?: ReactNode;
}) {
  const intl = useIntl();
  const { glossaryTerms, matches, quality } = how;
  return (
    <>
      <TermWarning terms={glossaryTerms} askedAgain={how.askedAgain} />
      {how.earlierSourceText === null ? null : (
        <Warning title={<FormattedMessage {...messages.sourceChanged} />}>
          <FormattedMessage
            {...messages.sourceChangedDescription}
            values={{ text: how.earlierSourceText }}
          />
        </Warning>
      )}
      {how.checks.includes("text_only") ? (
        <Warning title={<FormattedMessage {...messages.textOnly} />} actions={contextActions}>
          <FormattedMessage {...messages.textOnlyDescription} />
        </Warning>
      ) : null}
      {how.originalText === null ? null : (
        <Text size="small">
          <FormattedMessage {...messages.originalText} values={{ text: how.originalText }} />
        </Text>
      )}
      {how.saved ? null : (
        <Text size="small">
          <FormattedMessage {...messages.notSaved} />
        </Text>
      )}
      {how.machineTranslation && how.model ? (
        <Text size="small">
          <FormattedMessage
            {...messages.engineTextOnly}
            values={{ engine: formatModelName(how.model.model) }}
          />
        </Text>
      ) : null}

      {glossaryTerms.length > 0 ? (
        <Group
          title={<FormattedMessage {...messages.glossaryTerms} />}
          aside={
            <FormattedMessage
              {...messages.termsUsed}
              values={{
                used: glossaryTerms.filter((term) => term.followed).length,
                total: glossaryTerms.length,
              }}
            />
          }
        >
          <List spacing="1u">
            {glossaryTerms.map((term) => (
              <TermLine
                key={`${term.source}\0${term.target}`}
                term={term}
                sourceLocale={sourceLocale}
                targetLocale={targetLocale}
              />
            ))}
          </List>
        </Group>
      ) : null}

      {matches.length > 0 ? (
        <Group title={<FormattedMessage {...messages.matches} />}>
          <List spacing="1.5u">
            {matches.map((match) => (
              <ListItem key={`${match.source}\0${match.target}`}>
                <Rows spacing="0.5u">
                  <Row spacing="1u" alignY="center" constrainChildren={false}>
                    {match.matchPercent === null ? null : (
                      <MatchScore percent={match.matchPercent} />
                    )}
                    {match.memoryName ? (
                      <Text tagName="span" size="xsmall">
                        {match.memoryName}
                      </Text>
                    ) : null}
                  </Row>
                  <Text
                    size="small"
                    dir="auto"
                    lang={contentLang(targetLocale)}
                    breakBehavior="word"
                  >
                    <MessageText text={match.target} />
                  </Text>
                  <Text
                    size="xsmall"
                    tone="subtle"
                    dir="auto"
                    lang={contentLang(sourceLocale)}
                    breakBehavior="word"
                  >
                    <MessageText text={match.source} />
                  </Text>
                </Rows>
              </ListItem>
            ))}
          </List>
        </Group>
      ) : null}

      <Context how={how} />

      {quality ? (
        <Group
          title={<FormattedMessage {...messages.quality} />}
          aside={
            <Text tagName="span" size="small" tone="content" weight="medium">
              <FormattedMessage
                {...messages.qualityScore}
                values={{ score: <Estimate value={quality.score} precision="exact" /> }}
              />
            </Text>
          }
        >
          <Rows spacing="1u">
            {quality.reason ? (
              <Text size="small" dir="auto" lang="">
                {quality.reason}
              </Text>
            ) : null}
            <NumberSource kind="estimated">
              <FormattedMessage
                {...messages.qualitySource}
                values={{ date: intl.formatDate(quality.estimatedAt, { dateStyle: "medium" }) }}
              />
            </NumberSource>
          </Rows>
        </Group>
      ) : null}
    </>
  );
}

function TermWarning({ terms, askedAgain }: { terms: readonly Term[]; askedAgain: boolean }) {
  const missed = terms.filter((term) => !term.followed);
  const [first] = missed;
  if (!first) return null;
  const one = missed.length === 1;
  return (
    <Warning
      title={
        one ? (
          <FormattedMessage {...messages.checkTerm} values={{ term: first.source }} />
        ) : (
          <FormattedMessage {...messages.checkTerms} values={{ count: missed.length }} />
        )
      }
    >
      {one ? (
        <FormattedMessage
          {...(first.forbidden ? messages.termForbidden : messages.termMissing)}
          values={{ target: first.target }}
        />
      ) : (
        <FormattedMessage {...messages.termsMissing} />
      )}
      {askedAgain ? (
        <>
          {" "}
          <FormattedMessage {...messages.askedAgain} />
        </>
      ) : null}
    </Warning>
  );
}

function TermLine({
  term,
  sourceLocale,
  targetLocale,
}: {
  term: Term;
  sourceLocale: string;
  targetLocale: string;
}) {
  const note = term.forbidden
    ? term.followed
      ? messages.dontUse
      : messages.dontUseButThere
    : term.followed
      ? undefined
      : messages.notInTranslation;
  return (
    <Line
      icon={
        term.followed ? (
          <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-success" />
        ) : (
          <WarningIcon aria-hidden weight="fill" className="size-4 text-warning" />
        )
      }
      note={note ? <FormattedMessage {...note} /> : undefined}
    >
      <mark
        lang={contentLang(sourceLocale)}
        className="rounded-sm bg-info-muted px-0.5 text-foreground"
      >
        {term.source}
      </mark>{" "}
      <ArrowRightIcon
        aria-hidden
        className="inline size-4 text-muted-foreground rtl:-scale-x-100"
      />{" "}
      <Text tagName="span" size="inherit" lang={contentLang(targetLocale)}>
        {term.target}
      </Text>
      {note ? null : (
        <VisuallyHidden>
          {" "}
          <FormattedMessage {...messages.inTranslation} />
        </VisuallyHidden>
      )}
    </Line>
  );
}

function Context({ how }: { how: TranslationFacts }) {
  const { guidelines, projectContext, jobDescription, stringContext, screenshot } = how;
  if (
    guidelines.length === 0 &&
    !projectContext &&
    !jobDescription &&
    !stringContext &&
    !screenshot
  ) {
    return null;
  }
  return (
    <Group title={<FormattedMessage {...messages.context} />}>
      <List spacing="1u">
        {guidelines.map((guideline) => (
          <Line
            key={`${guideline.title}\0${guideline.version}`}
            icon={<GuidelineIcon aria-hidden className="size-4" />}
            note={
              <FormattedMessage
                {...(guideline.omitted
                  ? messages.guidelineOmitted
                  : guideline.mandatory
                    ? messages.guidelineMandatory
                    : messages.guidelineVersion)}
                values={{ version: guideline.version }}
              />
            }
          >
            {guideline.title}
          </Line>
        ))}
        {projectContext ? (
          <Line icon={<FolderIcon aria-hidden className="size-4" />}>
            <FormattedMessage {...messages.projectContext} values={{ text: projectContext }} />
          </Line>
        ) : null}
        {jobDescription ? (
          <Line icon={<JobsIcon aria-hidden className="size-4" />}>
            <FormattedMessage {...messages.jobDescription} values={{ text: jobDescription }} />
          </Line>
        ) : null}
        {stringContext ? (
          <Line icon={<CommentIcon aria-hidden className="size-4" />}>
            <FormattedMessage {...messages.stringContext} values={{ text: stringContext }} />
          </Line>
        ) : null}
        {screenshot ? (
          <Line icon={<ScreenshotsIcon aria-hidden className="size-4" />}>
            <FormattedMessage {...messages.screenshot} />
          </Line>
        ) : null}
      </List>
    </Group>
  );
}

function Warning({
  title,
  children,
  actions,
}: {
  title: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Alert intent="warning" size="compact" announce="static">
      <WarningIcon aria-hidden weight="fill" />
      <AlertDescription spacing="0.5u">
        <Text size="small" tone="inherit" weight="medium" breakBehavior="anywhere">
          {title}
        </Text>
        <Text size="small" tone="inherit" breakBehavior="anywhere">
          {children}
        </Text>
        {actions ? (
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {actions}
          </Row>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function Group({
  title,
  aside,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box tagName="section" border="top" borderTone="faint" paddingTop="1.5u">
      <Rows spacing="1u">
        <Row spacing="1u" align="spaceBetween" alignY="center" constrainChildren={false}>
          <Title tagName="h3" typographyRole="label-title" tone="subtle">
            {title}
          </Title>
          {aside ? (
            <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
              {aside}
            </Text>
          ) : null}
        </Row>
        {children}
      </Rows>
    </Box>
  );
}

/** One thing AI was given, with an icon before it and a note under it. */
function Line({
  icon,
  note,
  children,
}: {
  icon: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListItem>
      <Row spacing="1u" alignY="start">
        <Box display="flex" flexSize="fixed" paddingTop="0.25u">
          {icon}
        </Box>
        <Rows spacing="0">
          <Text size="small" breakBehavior="anywhere">
            {children}
          </Text>
          {note ? (
            <Text size="xsmall" tone="subtle">
              {note}
            </Text>
          ) : null}
        </Rows>
      </Row>
    </ListItem>
  );
}
