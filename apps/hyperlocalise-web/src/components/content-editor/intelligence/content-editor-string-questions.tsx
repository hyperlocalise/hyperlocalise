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
import { useId, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { ChatCircleDotsIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueStatusIcon } from "@/components/issue-status-icon/issue-status-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { RelativeTime } from "@/components/ui/relative-time";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPanelTitle } from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type {
  CatSegmentQuestion,
  CatSegmentQuestionsResponse,
} from "@/lib/go-svc/go-svc-cat-questions.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { MarkdownContent } from "@/packages/editing-markdown/markdown-content";

import { useDetailsHeadingTag } from "./content-editor-details-sections";
import {
  useContentEditorStringQuestions,
  type ContentEditorStringQuestions,
} from "./content-editor-string-questions-context";
import { contentEditorStringQuestionsMessages as messages } from "./content-editor-string-questions.messages";

/** Bytes, as go-svc counts them (segmentQuestionMaxBytes); this many characters always fit. */
const QUESTION_MAX_LENGTH = 4000;

const questionsKey = (questions: ContentEditorStringQuestions, segmentId: string) => [
  "content-editor-string-questions",
  ...questions.scope,
  segmentId,
];

/** What this person asked about the string, the answers, and a way to ask. */
export function ContentEditorStringQuestionsSection({ segmentId }: { segmentId?: string }) {
  const questions = useContentEditorStringQuestions();
  if (!questions || !segmentId) {
    return null;
  }
  // A half-written question is about the string it was started on.
  return <StringQuestions key={segmentId} questions={questions} segmentId={segmentId} />;
}

function StringQuestions({
  questions,
  segmentId,
}: {
  questions: ContentEditorStringQuestions;
  segmentId: string;
}) {
  const headingTag = useDetailsHeadingTag();
  const queryClient = useQueryClient();
  const queryKey = questionsKey(questions, segmentId);
  const [isAsking, setIsAsking] = useState(false);
  // The team answers while the translator works on, so coming back to the string looks again.
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => questions.load(segmentId, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: (count, error) => !isUnavailable(error) && count < 2,
  });
  const ask = useMutation({
    mutationFn: (text: string) => questions.ask(segmentId, text),
    onSuccess: async (question) => {
      // A load that started before the question was saved must not take it away again.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<CatSegmentQuestionsResponse>(queryKey, (current) => ({
        canAsk: true,
        questions: [question, ...(current?.questions ?? [])],
      }));
      setIsAsking(false);
    },
  });

  const asked = query.data?.questions ?? [];
  if (isUnavailable(query.error) || (query.data && !query.data.canAsk && asked.length === 0)) {
    return null;
  }

  return (
    <Rows spacing="1u">
      <StatusPanelTitle tagName={headingTag} strong>
        <FormattedMessage {...messages.title} />
      </StatusPanelTitle>
      {query.isPending ? (
        <Box role="status">
          <VisuallyHidden>
            <FormattedMessage {...messages.loading} />
          </VisuallyHidden>
          <Skeleton height={4} width="60%" />
        </Box>
      ) : null}
      {query.isError && !query.data ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text size="small" tone="critical" role="alert">
            <FormattedMessage {...messages.loadFailed} />
          </Text>
          <Button variant="outline" size="xs" onClick={() => void query.refetch()}>
            <FormattedMessage {...messages.tryAgain} />
          </Button>
        </Row>
      ) : null}
      {asked.length > 0 ? (
        <List spacing="1u">
          {asked.map((question) => (
            <Question key={question.id} question={question} />
          ))}
        </List>
      ) : null}
      {query.data && asked.length === 0 && !isAsking ? (
        <Text size="small" lineHeight="relaxed" tone="subtle">
          <FormattedMessage {...messages.hint} />
        </Text>
      ) : null}
      {query.data?.canAsk ? (
        isAsking ? (
          <QuestionForm
            isPending={ask.isPending}
            isFailed={ask.isError}
            onSend={(text) => ask.mutate(text)}
            onChange={() => ask.reset()}
            onCancel={() => {
              ask.reset();
              setIsAsking(false);
            }}
          />
        ) : (
          <Row spacing="0">
            <Button variant="outline" size="xs" onClick={() => setIsAsking(true)}>
              <ChatCircleDotsIcon />
              <FormattedMessage {...messages.ask} />
            </Button>
          </Row>
        )
      ) : null}
    </Rows>
  );
}

/** The string has no questions of its own, such as an image, or the service is older than this. */
function isUnavailable(error: unknown) {
  return error instanceof GoSvcClientError && error.status === 404;
}

function questionStatus(question: CatSegmentQuestion): {
  badge: "success" | "warning" | "secondary";
  message: (typeof messages)[keyof typeof messages];
} {
  switch (question.status) {
    case "resolved":
      return { badge: "success", message: messages.statusResolved };
    case "wont_fix":
      return { badge: "secondary", message: messages.statusClosed };
    default:
      return question.answers.length > 0
        ? { badge: "success", message: messages.statusAnswered }
        : { badge: "warning", message: messages.statusWaiting };
  }
}

/**
 * One query as a card with the icon and number Queries shows it with, and its answers under it.
 * An answer starts with what it says and ends with who said it, so it doesn't read as a comment.
 */
function Question({ question }: { question: CatSegmentQuestion }) {
  const status = questionStatus(question);
  return (
    <ListItem>
      <Box border="standard" borderRadius="medium" background="surface" padding="1.5u">
        <Rows spacing="1.5u">
          <Rows spacing="0.5u">
            <Row
              spacing="1u"
              alignY="center"
              alignX="spaceBetween"
              wrap="wrap"
              constrainChildren={false}
            >
              <Box display="flex" alignY="center" spacing="0.5u">
                <IssueStatusIcon status={question.status} />
                <Text tagName="span" font="mono" size="xsmall" numeric="tabular">
                  {question.identifier}
                </Text>
              </Box>
              <Badge variant={status.badge}>
                <FormattedMessage {...status.message} />
              </Badge>
            </Row>
            <Text size="small" weight="medium" breakBehavior="anywhere" preserveWhitespace>
              {question.text}
            </Text>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.createdAt}
                values={{ time: <RelativeTime value={question.createdAt} /> }}
              />
            </Text>
          </Rows>
          {question.answers.map((answer) => (
            <Rows key={answer.id} spacing="1.5u">
              <Separator />
              <Rows spacing="0.5u">
                <Text size="xsmall" weight="medium">
                  <FormattedMessage {...messages.answer} />
                </Text>
                <AnswerText text={answer.text} />
                <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
                  {answer.fromAgent ? (
                    <UnicornIcon className="size-3.5 shrink-0" aria-hidden />
                  ) : null}
                  <Text tagName="span" size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.answeredBy}
                      values={{
                        name: answer.author ?? <FormattedMessage {...messages.unknownAuthor} />,
                        time: <RelativeTime value={answer.createdAt} />,
                      }}
                    />
                  </Text>
                </Row>
              </Rows>
            </Rows>
          ))}
        </Rows>
      </Box>
    </ListItem>
  );
}

function AnswerText({ text }: { text: string }) {
  return (
    <MarkdownContent
      value={text}
      contentClassName="wrap-anywhere px-0 py-0 text-sm leading-relaxed text-foreground"
    />
  );
}

function QuestionForm({
  isPending,
  isFailed,
  onSend,
  onChange,
  onCancel,
}: {
  isPending: boolean;
  isFailed: boolean;
  onSend: (text: string) => void;
  /** The text changed, so what went wrong with the last try no longer applies. */
  onChange: () => void;
  onCancel: () => void;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const hintId = useId();
  const [text, setText] = useState("");
  const isEmpty = text.trim() === "";

  function submit() {
    if (!isEmpty && !isPending) {
      onSend(text.trim());
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Rows spacing="1u">
        <VisuallyHidden>
          <label htmlFor={fieldId}>
            <FormattedMessage {...messages.questionLabel} />
          </label>
        </VisuallyHidden>
        <Textarea
          id={fieldId}
          value={text}
          autoFocus
          rows={3}
          maxLength={QUESTION_MAX_LENGTH}
          placeholder={intl.formatMessage(messages.questionPlaceholder)}
          aria-describedby={hintId}
          minHeight="medium"
          maxHeight="large"
          readOnly={isPending}
          onChange={(event) => {
            setText(event.target.value);
            if (isFailed) onChange();
          }}
          onKeyDown={(event) => {
            // Keep the editor's own shortcuts from acting on this field's keys.
            event.stopPropagation();
            if (isComposing(event)) return;
            if (event.key === "Escape" && !isPending) {
              event.preventDefault();
              onCancel();
            }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <Text id={hintId} size="xxsmall" tone="subtlest">
          <FormattedMessage {...messages.sendHint} />
        </Text>
        {isFailed ? (
          <Text size="xsmall" tone="critical" role="alert">
            <FormattedMessage {...messages.sendFailed} />
          </Text>
        ) : null}
        <Row spacing="1u" alignY="center">
          <Button type="submit" size="xs" pending={isPending} disabled={isEmpty}>
            <FormattedMessage {...messages.send} />
          </Button>
          <Button type="button" variant="quiet" size="xs" disabled={isPending} onClick={onCancel}>
            <FormattedMessage {...messages.cancel} />
          </Button>
        </Row>
      </Rows>
    </form>
  );
}
