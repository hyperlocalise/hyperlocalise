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
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpenTextIcon,
  XIcon,
  ChatCircleIcon,
  FileIcon,
  FileMagnifyingGlassIcon,
  ArrowClockwiseIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Tool, ToolHeader } from "@/packages/chatting-with-ai/tool";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";

import { CONTENT_OPS_MOCK_INNER_CLASSNAME } from "./content-ops-mock-stage.constants";
import { contentOpsMockStageMessages } from "./content-ops-mock-stage.messages";

const TOOL_RESOLVE_MS = 520;
const STEP_MS = 720;
const EASE_OUT = [0.19, 1, 0.22, 1] as const;
const COLLAPSE_GLYPH = "−";
const MENTION_GLYPH = "@";

export type BrandPlaybackPhase = "idle" | "playing" | "done";

export function ContentOpsBrandPanel({
  autoStart = true,
  onPhaseChange,
}: {
  autoStart?: boolean;
  onPhaseChange?: (phase: BrandPlaybackPhase) => void;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const hasAutoStartedRef = useRef(false);
  const playingRef = useRef(false);
  const [phase, setPhase] = useState<BrandPlaybackPhase>("idle");
  const [showTool, setShowTool] = useState(false);
  const [toolResolved, setToolResolved] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const transcriptRef = useRef<HTMLDivElement>(null);

  const prompt = intl.formatMessage(contentOpsMockStageMessages.brandChatPrompt);
  const guidelineSections = [
    {
      title: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineToneTitle),
      body: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineToneBody),
    },
    {
      title: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineCtaTitle),
      body: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineCtaBody),
    },
    {
      title: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineTermsTitle),
      body: intl.formatMessage(contentOpsMockStageMessages.brandGuidelineTermsBody),
    },
  ];

  const clearTimers = () => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  };

  const resetPlayback = () => {
    clearTimers();
    playingRef.current = false;
    setPhase("idle");
    setShowTool(false);
    setToolResolved(false);
    setShowAnswer(false);
    onPhaseChange?.("idle");
  };

  const schedule = (fn: () => void, delay: number) => {
    const timer = setTimeout(fn, delay);
    timersRef.current.push(timer);
  };

  const startPlayback = useCallback(() => {
    if (playingRef.current) {
      return;
    }

    playingRef.current = true;
    clearTimers();
    setPhase("playing");
    setShowTool(false);
    setToolResolved(false);
    setShowAnswer(false);
    onPhaseChange?.("playing");

    let elapsed = shouldReduceMotion ? 0 : 180;

    schedule(() => setShowTool(true), elapsed);
    elapsed += shouldReduceMotion ? 0 : TOOL_RESOLVE_MS;
    schedule(() => setToolResolved(true), elapsed);
    elapsed += shouldReduceMotion ? 0 : STEP_MS;
    schedule(() => {
      setShowAnswer(true);
      setPhase("done");
      playingRef.current = false;
      onPhaseChange?.("done");
    }, elapsed);
  }, [onPhaseChange, shouldReduceMotion]);

  useEffect(() => {
    if (!autoStart) {
      return;
    }

    const timer = setTimeout(
      () => {
        if (hasAutoStartedRef.current) {
          return;
        }

        hasAutoStartedRef.current = true;
        startPlayback();
      },
      shouldReduceMotion ? 0 : 400,
    );

    return () => clearTimeout(timer);
  }, [autoStart, shouldReduceMotion, startPlayback]);

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!transcriptRef.current) {
      return;
    }
    transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [showTool, toolResolved, showAnswer]);

  const isBusy = phase === "playing";

  return (
    <div className={cn(CONTENT_OPS_MOCK_INNER_CLASSNAME, "lg:grid lg:grid-cols-2")}>
      <div className="flex min-h-0 max-h-56 flex-col overflow-y-auto border-b border-border-faint lg:max-h-none lg:border-b-0 lg:border-e">
        <Box
          display="flex"
          flexDirection="column"
          spacing="0.5u"
          border="bottom"
          borderTone="faint"
          paddingX="2.5u"
          paddingY="2u"
        >
          <div className="text-base font-semibold text-foreground">
            <FormattedMessage {...contentOpsMockStageMessages.brandStyleTitle} />
          </div>
          <Text wrapStyle="pretty" size="xsmall" tone="subtle">
            <FormattedMessage {...contentOpsMockStageMessages.brandStyleSubtitle} />
          </Text>
        </Box>

        <div className="space-y-4 p-4">
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {[
              contentOpsMockStageMessages.brandRuleTone,
              contentOpsMockStageMessages.brandRuleCta,
            ].map((rule) => (
              <span
                key={rule.id}
                className="rounded-full border border-primary-border bg-primary-muted px-3 py-1 text-[11px] font-medium text-foreground"
              >
                <FormattedMessage {...rule} />
              </span>
            ))}
          </Row>

          <div className="space-y-4 rounded-xl border border-border-faint bg-muted-faint p-4">
            {guidelineSections.map((section) => (
              <Rows key={section.title} spacing="0.5u">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section.title}
                </h4>
                <Text wrapStyle="pretty" size="small" lineHeight="relaxed" tone="content">
                  {section.body}
                </Text>
              </Rows>
            ))}
          </div>

          <Box
            overflow="hidden"
            borderRadius="panel"
            border="standard"
            borderTone="faint"
            background="canvas"
          >
            <Box
              display="flex"
              alignY="center"
              spacing="1u"
              border="bottom"
              borderTone="faint"
              paddingX="1.5u"
              paddingY="1.25u"
            >
              <FileIcon className="size-4 shrink-0 text-primary" />
              <Column alignY="center">
                <Text lineClamp={1} size="xsmall" weight="medium" tone="content">
                  <FormattedMessage {...contentOpsMockStageMessages.brandUploadedGuideFilename} />
                </Text>
                <p className="text-[10px] text-muted-foreground">
                  <FormattedMessage {...contentOpsMockStageMessages.brandUploadedGuideSize} />
                </p>
              </Column>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                PDF
              </span>
            </Box>

            <div className="space-y-2 bg-muted-faint p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <FormattedMessage {...contentOpsMockStageMessages.brandUploadedGuideLabel} />
              </p>
              <div className="space-y-2 rounded-lg border border-border-faint bg-background p-3 shadow-resting">
                <div className="h-2 w-2/3 rounded bg-muted" />
                <div className="h-2 w-full rounded bg-muted" />
                <div className="h-2 w-5/6 rounded bg-muted" />
                <p className="pt-1 text-pretty text-xs leading-relaxed text-muted-foreground">
                  <FormattedMessage {...contentOpsMockStageMessages.brandUploadedGuideExcerpt} />
                </p>
                <div className="h-2 w-4/5 rounded bg-muted" />
              </div>
            </div>
          </Box>
        </div>
      </div>

      <div className="flex min-h-96 min-w-0 flex-1 flex-col overflow-hidden p-3 lg:min-h-0 lg:p-4">
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating"
          role="region"
          aria-label={intl.formatMessage(contentOpsMockStageMessages.brandChatTitle)}
        >
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
            <Text
              minWidth="0"
              flexSize="grow"
              lineClamp={1}
              size="small"
              weight="medium"
              tone="content"
            >
              <FormattedMessage {...contentOpsMockStageMessages.brandChatTitle} />
            </Text>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              tabIndex={-1}
              aria-label={intl.formatMessage(contentOpsMockStageMessages.brandCollapseLabel)}
            >
              <span aria-hidden className="text-base leading-none">
                {COLLAPSE_GLYPH}
              </span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              tabIndex={-1}
              aria-label={intl.formatMessage(contentOpsMockStageMessages.brandCloseLabel)}
            >
              <XIcon className="size-3.5" />
            </Button>
          </header>

          <Box
            ref={transcriptRef}
            display="flex"
            minHeight="0"
            flexSize="grow"
            flexDirection="column"
            overflow="scrollY"
          >
            {phase === "idle" ? (
              <Box
                display="flex"
                minHeight="0"
                flexSize="grow"
                flexDirection="column"
                alignY="center"
                alignX="center"
                spacing="2.5u"
                paddingX="2.5u"
                paddingY="4u"
                textAlign="center"
              >
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <ChatCircleIcon className="size-5" />
                </div>
                <div className="max-w-sm space-y-1">
                  <Title tagName="h3" wrapStyle="balance" size="xxsmall" tone="content">
                    <FormattedMessage {...contentOpsMockStageMessages.brandChatEmptyTitle} />
                  </Title>
                  <Text wrapStyle="pretty" size="small" tone="subtle">
                    <FormattedMessage {...contentOpsMockStageMessages.brandChatEmptySubtitle} />
                  </Text>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  shape="pill"
                  className="h-8 gap-1.5 bg-background text-xs font-medium"
                  onClick={startPlayback}
                >
                  <FileMagnifyingGlassIcon className="size-3.5" />
                  <FormattedMessage {...contentOpsMockStageMessages.brandSuggestionCta} />
                </Button>
              </Box>
            ) : (
              <Box display="flex" flexDirection="column" spacing="2u" paddingX="2u" paddingY="2.5u">
                <div className="ms-auto max-w-[90%] rounded-2xl bg-muted px-3.5 py-2.5 text-pretty text-sm leading-6 text-foreground">
                  {prompt}
                </div>

                <div className="space-y-3">
                  <AnimatePresence initial={false}>
                    {showTool ? (
                      <motion.div
                        key="brand-tool"
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: shouldReduceMotion ? 0 : 0.28,
                          ease: EASE_OUT,
                        }}
                        className="rounded-lg border border-border-faint bg-muted-faint px-3 py-2"
                      >
                        <Tool defaultOpen={toolResolved}>
                          <ToolHeader
                            type="dynamic-tool"
                            toolName={intl.formatMessage(contentOpsMockStageMessages.brandToolName)}
                            state={toolResolved ? "output-available" : "input-available"}
                            detail={intl.formatMessage(contentOpsMockStageMessages.brandToolDetail)}
                            input={{
                              query: "brand voice CTA DE",
                            }}
                          />
                        </Tool>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  {showAnswer ? (
                    <motion.div
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.35, ease: EASE_OUT }}
                      className="space-y-4 text-sm leading-6 text-foreground"
                    >
                      <Rows spacing="0.5u">
                        <Text weight="medium" tone="content" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandVerdictLabel} />
                        </Text>
                        <Text wrapStyle="pretty" tone="subtle" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandVerdictBody} />
                        </Text>
                      </Rows>
                      <Rows spacing="0.5u">
                        <Text weight="medium" tone="content" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandGuidelineLabel} />
                        </Text>
                        <Text wrapStyle="pretty" tone="subtle" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandGuidelineBody} />
                        </Text>
                      </Rows>
                      <Rows spacing="0.5u">
                        <Text weight="medium" tone="content" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandSuggestLabel} />
                        </Text>
                        <Text wrapStyle="pretty" tone="subtle" size="inherit">
                          <FormattedMessage {...contentOpsMockStageMessages.brandSuggestBody} />
                        </Text>
                      </Rows>
                    </motion.div>
                  ) : null}
                </div>
              </Box>
            )}
          </Box>

          <form
            className="shrink-0 border-t border-border bg-background p-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (phase === "done") {
                resetPlayback();
              }

              startPlayback();
            }}
          >
            <Box
              overflow="hidden"
              borderRadius="panel"
              border="standard"
              background="faint"
              shadow="resting"
            >
              <Box display="flex" flexWrap="wrap" spacing="0.75u" paddingX="1.5u" paddingTop="1.5u">
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[0.7rem] text-muted-foreground">
                  {MENTION_GLYPH}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[0.7rem] text-foreground">
                  <BookOpenTextIcon className="size-3" />
                  <FormattedMessage {...contentOpsMockStageMessages.brandContextPill} />
                </span>
              </Box>
              <Box display="flex" alignY="end" spacing="1u" paddingX="1.5u" paddingY="1.5u">
                <Text minWidth="0" flexSize="grow" wrapStyle="pretty" size="small" tone="content">
                  {phase === "idle" ? (
                    prompt
                  ) : (
                    <Text tagName="span" tone="subtle" size="inherit">
                      <FormattedMessage {...contentOpsMockStageMessages.brandComposerPlaceholder} />
                    </Text>
                  )}
                </Text>
                {phase === "done" ? (
                  <Button type="submit" size="sm" variant="secondary" shape="pill">
                    <ArrowClockwiseIcon data-icon="inline-start" className="size-3.5" />
                    <FormattedMessage {...contentOpsMockStageMessages.brandReplay} />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="sm"
                    shape="pill"
                    disabled={isBusy}
                    aria-label={intl.formatMessage(contentOpsMockStageMessages.brandSend)}
                  >
                    <PaperPlaneTiltIcon data-icon="inline-start" className="size-3.5" />
                    <FormattedMessage {...contentOpsMockStageMessages.brandSend} />
                  </Button>
                )}
              </Box>
            </Box>
          </form>
        </div>
      </div>
    </div>
  );
}
