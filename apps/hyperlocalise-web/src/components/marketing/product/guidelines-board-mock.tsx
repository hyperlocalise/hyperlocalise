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
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";

import { guidelinesBoardMockMessages as messages } from "./guidelines-board-mock.messages";

const TOOL_RESOLVE_MS = 640;
const STEP_MS = 780;
const EASE_OUT = [0.19, 1, 0.22, 1] as const;
const COLLAPSE_GLYPH = "−";
const MENTION_GLYPH = "@";

type SourceId = "drive" | "notion" | "sharepoint";
type ClauseId = "health" | "german" | "ai";
type PlaybackPhase = "idle" | "playing" | "done";

const SOURCE_FILES = [
  {
    id: "drive" as const,
    nameKey: "driveName",
    fileKey: "driveFile",
    metaKey: "driveMeta",
    iconKey: "googledrive" as const,
  },
  {
    id: "notion" as const,
    nameKey: "notionName",
    fileKey: "notionFile",
    metaKey: "notionMeta",
    iconKey: "notion" as const,
  },
  {
    id: "sharepoint" as const,
    nameKey: "sharepointName",
    fileKey: "sharepointFile",
    metaKey: "sharepointMeta",
    logoSrc: "/images/sharepoint-logo.svg",
  },
] as const;

const PDF_CLAUSES = [
  { id: "health" as const, titleKey: "clauseHealthTitle", bodyKey: "clauseHealthBody" },
  { id: "german" as const, titleKey: "clauseGermanTitle", bodyKey: "clauseGermanBody" },
  { id: "ai" as const, titleKey: "clauseAiTitle", bodyKey: "clauseAiBody" },
] as const;

const FLAGS = [
  { id: "german" as const, titleKey: "flagGermanTitle", bodyKey: "flagGermanBody" },
  { id: "health" as const, titleKey: "flagHealthTitle", bodyKey: "flagHealthBody" },
  { id: "ai" as const, titleKey: "flagAiTitle", bodyKey: "flagAiBody" },
] as const;

function SourceFileButton({
  file,
  selected,
  onSelect,
}: {
  file: (typeof SOURCE_FILES)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  const intl = useIntl();

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors",
        selected
          ? "border-primary-border bg-primary-muted"
          : "border-border-faint bg-background hover:border-border hover:bg-muted/40",
      )}
    >
      <IntegrationLogoMark
        name={intl.formatMessage(messages[file.nameKey])}
        iconKey={"iconKey" in file ? file.iconKey : undefined}
        logoSrc={"logoSrc" in file ? file.logoSrc : undefined}
        size="sm"
      />
      <Box tagName="span" minWidth="0" flexSize="grow">
        <Text
          tagName="span"
          display="block"
          lineClamp={1}
          size="small"
          weight="medium"
          tone="content"
        >
          <FormattedMessage {...messages[file.fileKey]} />
        </Text>
        <span className="block truncate text-[11px] text-muted-foreground">
          <FormattedMessage {...messages[file.metaKey]} />
        </span>
      </Box>
    </button>
  );
}

function ClaimsPdf({ highlightedClause }: { highlightedClause: ClauseId | null }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border-faint bg-[#f7f4ee] text-[#1d1a16] shadow-resting">
      <div className="flex items-center justify-between border-b border-[#d9d2c3] px-4 py-2.5">
        <Row spacing="1u" alignY="center" width="auto">
          <FileIcon className="size-4 text-[#8a3b2a]" />
          <p className="text-xs font-semibold tracking-wide uppercase">
            <FormattedMessage {...messages.pdfTitle} />
          </p>
        </Row>
        <p className="text-[10px] text-[#6f675c]">
          <FormattedMessage {...messages.pdfMeta} />
        </p>
      </div>
      <Box padding="2u" display="flex" flexDirection="column" spacing="1.5u">
        <p className="text-[11px] leading-5 text-[#5c564c]">
          <FormattedMessage {...messages.pdfIntro} />
        </p>
        {PDF_CLAUSES.map((clause) => {
          const isHighlighted = highlightedClause === clause.id;
          return (
            <div
              key={clause.id}
              id={`guideline-clause-${clause.id}`}
              aria-current={isHighlighted ? "true" : undefined}
              className={cn(
                "rounded-md border px-3 py-2.5 transition-colors",
                isHighlighted ? "border-[#c45c3e] bg-[#f3d7cc]" : "border-[#e4ddd0] bg-white/70",
              )}
            >
              <p className="text-[10px] font-semibold tracking-wide uppercase text-[#8a3b2a]">
                <FormattedMessage {...messages[clause.titleKey]} />
              </p>
              <p className="mt-1 text-xs leading-5">
                <FormattedMessage {...messages[clause.bodyKey]} />
              </p>
            </div>
          );
        })}
      </Box>
    </div>
  );
}

function PagePreview({
  labelKey,
  bodyKey,
}: {
  labelKey: "notionPreviewLabel" | "sharepointPreviewLabel";
  bodyKey: "notionPreviewBody" | "sharepointPreviewBody";
}) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      borderTone="faint"
      background="canvas"
      padding="2u"
    >
      <p className="text-[10px] font-semibold tracking-wide uppercase text-muted-foreground">
        <FormattedMessage {...messages[labelKey]} />
      </p>
      <Text lineHeight="loose" size="small" tone="content">
        <FormattedMessage {...messages[bodyKey]} />
      </Text>
    </Box>
  );
}

function GuidelinesChat({
  phase,
  showTool,
  toolResolved,
  showAnswer,
  activeFlag,
  onSelectFlag,
  onStart,
  onReplay,
}: {
  phase: PlaybackPhase;
  showTool: boolean;
  toolResolved: boolean;
  showAnswer: boolean;
  activeFlag: ClauseId | null;
  onSelectFlag: (id: ClauseId) => void;
  onStart: () => void;
  onReplay: () => void;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const transcriptRef = useRef<HTMLDivElement>(null);
  const prompt = intl.formatMessage(messages.chatPrompt);
  const isBusy = phase === "playing";

  useEffect(() => {
    if (!transcriptRef.current) {
      return;
    }
    transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [showTool, toolResolved, showAnswer, activeFlag]);

  return (
    <div
      className="flex min-h-96 min-w-0 flex-1 flex-col overflow-hidden p-3 lg:min-h-0 lg:p-4"
      role="region"
      aria-label={intl.formatMessage(messages.chatTitle)}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
          <Text
            minWidth="0"
            flexSize="grow"
            lineClamp={1}
            size="small"
            weight="medium"
            tone="content"
          >
            <FormattedMessage {...messages.chatTitle} />
          </Text>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            tabIndex={-1}
            aria-label={intl.formatMessage(messages.chatCollapse)}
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
            aria-label={intl.formatMessage(messages.chatClose)}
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
                  <FormattedMessage {...messages.chatEmptyTitle} />
                </Title>
                <Text wrapStyle="pretty" size="small" tone="subtle">
                  <FormattedMessage {...messages.chatEmptySubtitle} />
                </Text>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                shape="pill"
                className="h-8 gap-1.5 bg-background text-xs font-medium"
                onClick={onStart}
              >
                <FileMagnifyingGlassIcon className="size-3.5" />
                <FormattedMessage {...messages.chatSuggestion} />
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
                      key="guideline-tool"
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
                          toolName={intl.formatMessage(messages.toolName)}
                          state={toolResolved ? "output-available" : "input-available"}
                          detail={intl.formatMessage(messages.toolDetail)}
                          input={{ file: "Brand-claims-policy.pdf" }}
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
                    className="space-y-3 text-sm leading-6 text-foreground"
                  >
                    <Text wrapStyle="pretty" tone="subtle" size="inherit">
                      <FormattedMessage {...messages.replyIntro} />
                    </Text>
                    <div className="space-y-2">
                      {FLAGS.map((flag) => {
                        const selected = activeFlag === flag.id;
                        return (
                          <button
                            key={flag.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onSelectFlag(flag.id)}
                            className={cn(
                              "w-full rounded-lg border px-3 py-2.5 text-start transition-colors",
                              selected
                                ? "border-destructive-border bg-destructive-muted"
                                : "border-border-faint bg-background hover:bg-muted/40",
                            )}
                          >
                            <Text
                              tagName="span"
                              display="block"
                              size="xsmall"
                              weight="semibold"
                              tone="critical"
                            >
                              <FormattedMessage {...messages[flag.titleKey]} />
                            </Text>
                            <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                              <FormattedMessage {...messages[flag.bodyKey]} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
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
              onReplay();
              return;
            }
            onStart();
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
                <FileIcon className="size-3" />
                <FormattedMessage {...messages.contextPill} />
              </span>
            </Box>
            <Box display="flex" alignY="end" spacing="1u" paddingX="1.5u" paddingY="1.5u">
              <Text minWidth="0" flexSize="grow" wrapStyle="pretty" size="small" tone="content">
                {phase === "idle" ? (
                  prompt
                ) : (
                  <Text tagName="span" tone="subtle" size="inherit">
                    <FormattedMessage {...messages.composerPlaceholder} />
                  </Text>
                )}
              </Text>
              {phase === "done" ? (
                <Button type="submit" size="sm" variant="secondary" shape="pill">
                  <ArrowClockwiseIcon data-icon="inline-start" className="size-3.5" />
                  <FormattedMessage {...messages.replay} />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="sm"
                  shape="pill"
                  disabled={isBusy}
                  aria-label={intl.formatMessage(messages.send)}
                >
                  <PaperPlaneTiltIcon data-icon="inline-start" className="size-3.5" />
                  <FormattedMessage {...messages.send} />
                </Button>
              )}
            </Box>
          </Box>
        </form>
      </div>
    </div>
  );
}

export function GuidelinesBoardMock({
  autoStart = true,
  pauseAutoplay = false,
}: {
  autoStart?: boolean;
  pauseAutoplay?: boolean;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const hasAutoStartedRef = useRef(false);
  const playingRef = useRef(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [source, setSource] = useState<SourceId>("drive");
  const [phase, setPhase] = useState<PlaybackPhase>("idle");
  const [showTool, setShowTool] = useState(false);
  const [toolResolved, setToolResolved] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [activeFlag, setActiveFlag] = useState<ClauseId | null>(null);

  const clearTimers = () => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  };

  const startPlayback = useCallback(() => {
    if (playingRef.current) {
      return;
    }

    playingRef.current = true;
    clearTimers();
    setSource("drive");
    setPhase("playing");
    setShowTool(false);
    setToolResolved(false);
    setShowAnswer(false);
    setActiveFlag(null);

    const schedule = (fn: () => void, delay: number) => {
      const timer = setTimeout(fn, delay);
      timersRef.current.push(timer);
    };

    let elapsed = shouldReduceMotion ? 0 : 180;
    schedule(() => setShowTool(true), elapsed);
    elapsed += shouldReduceMotion ? 0 : TOOL_RESOLVE_MS;
    schedule(() => setToolResolved(true), elapsed);
    elapsed += shouldReduceMotion ? 0 : STEP_MS;
    schedule(() => {
      setShowAnswer(true);
      setActiveFlag("german");
      setPhase("done");
      playingRef.current = false;
    }, elapsed);
  }, [shouldReduceMotion]);

  useEffect(() => {
    if (!autoStart || pauseAutoplay) {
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
      shouldReduceMotion ? 0 : 500,
    );

    return () => clearTimeout(timer);
  }, [autoStart, pauseAutoplay, shouldReduceMotion, startPlayback]);

  useEffect(() => () => clearTimers(), []);

  function handleSelectFlag(id: ClauseId) {
    setSource("drive");
    setActiveFlag(id);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <div className="flex min-h-0 max-h-80 flex-col overflow-y-auto border-b border-border-faint lg:max-h-none lg:border-b-0 lg:border-e">
        <Box
          display="flex"
          flexDirection="column"
          spacing="0.5u"
          border="bottom"
          borderTone="faint"
          paddingX="2.5u"
          paddingY="2u"
        >
          <p className="text-base font-semibold text-foreground">
            <FormattedMessage {...messages.boardTitle} />
          </p>
          <Text wrapStyle="pretty" size="xsmall" tone="subtle">
            <FormattedMessage {...messages.boardSubtitle} />
          </Text>
        </Box>
        <div className="space-y-4 p-4">
          <div
            className="space-y-2"
            role="list"
            aria-label={intl.formatMessage(messages.sourceAriaLabel)}
          >
            {SOURCE_FILES.map((file) => (
              <SourceFileButton
                key={file.id}
                file={file}
                selected={source === file.id}
                onSelect={() => setSource(file.id)}
              />
            ))}
          </div>
          {source === "drive" ? (
            <ClaimsPdf highlightedClause={showAnswer ? activeFlag : null} />
          ) : null}
          {source === "notion" ? (
            <PagePreview labelKey="notionPreviewLabel" bodyKey="notionPreviewBody" />
          ) : null}
          {source === "sharepoint" ? (
            <PagePreview labelKey="sharepointPreviewLabel" bodyKey="sharepointPreviewBody" />
          ) : null}
        </div>
      </div>
      <GuidelinesChat
        phase={phase}
        showTool={showTool}
        toolResolved={toolResolved}
        showAnswer={showAnswer}
        activeFlag={activeFlag}
        onSelectFlag={handleSelectFlag}
        onStart={startPlayback}
        onReplay={startPlayback}
      />
    </div>
  );
}
