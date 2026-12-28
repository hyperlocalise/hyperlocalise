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
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircleIcon, BookOpenIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import Image from "next/image";
import { FormattedMessage, useIntl } from "react-intl";

import { AppWindow, StatusChip } from "@/components/marketing/use-case/use-case-mock-kit";
import type { MockStatus } from "@/components/marketing/use-case/use-case-story-types";
import { BackIcon, ForwardIcon } from "@/components/ui/app-icons";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { integrationSyncVisualMessages as messages } from "./integration-sync-visual.messages";

const EASE_OUT = [0.19, 1, 0.22, 1] as const;
const TICK_MS = 900;
/** Progress a locale gains per tick: three ticks from queued to done. */
const PROGRESS_STEP = 34;
const REVIEW_THRESHOLD = 68;
/** Sample target locales. Codes, not copy: names come from Intl.DisplayNames. */
const SAMPLE_LOCALES = ["fr-FR", "de-DE", "ja-JP", "es-ES", "pt-BR"] as const;
const IMPORT_TICKS = 3;
const LAST_DONE_TICK = SAMPLE_LOCALES.length - 1 + Math.ceil(100 / PROGRESS_STEP);
const PUSH_TICKS = 3;
const LOOP_TICKS = LAST_DONE_TICK + PUSH_TICKS + 1;
/** Mid-loop frame shown when motion is reduced: a mix of statuses. */
const REDUCED_MOTION_TICK = 3;

function progressFor(localeIndex: number, tick: number) {
  return Math.min(100, Math.max(0, (tick - localeIndex) * PROGRESS_STEP));
}

function statusFor(progress: number): MockStatus {
  if (progress >= 100) return "done";
  if (progress >= REVIEW_THRESHOLD) return "warn";
  if (progress > 0) return "running";
  return "todo";
}

function useLoopTick(active: boolean, reduceMotion: boolean) {
  const [tick, setTick] = useState(reduceMotion ? REDUCED_MOTION_TICK : 0);

  useEffect(() => {
    if (reduceMotion) {
      setTick(REDUCED_MOTION_TICK);
      return;
    }
    if (!active) return;

    const timer = window.setInterval(() => {
      setTick((current) => (current + 1) % LOOP_TICKS);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [active, reduceMotion]);

  return tick;
}

function useLocaleName() {
  const intl = useIntl();

  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([intl.locale], { type: "language" });
    } catch {
      names = null;
    }
    /** Language only ("French", not "French (France)"): the code column already shows the region. */
    return (code: string) => {
      const language = code.split("-")[0] ?? code;
      try {
        return names?.of(language) ?? code;
      } catch {
        return code;
      }
    };
  }, [intl.locale]);
}

function Endpoint({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-black/[0.07] bg-background/90 px-3 py-2 shadow-raised backdrop-blur-xl dark:border-white/10">
      {children}
      <span className="hidden truncate text-sm font-semibold tracking-[-0.01em] sm:inline">
        {label}
      </span>
    </div>
  );
}

function Connector({
  importing,
  pushing,
  pushesBack,
}: {
  importing: boolean;
  pushing: boolean;
  pushesBack: boolean;
}) {
  return (
    <div className="relative flex min-w-16 flex-1 flex-col items-center gap-1.5 px-1">
      <span
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap text-[0.68rem] font-medium transition-colors",
          importing ? "text-foreground" : "text-foreground/45",
        )}
      >
        <FormattedMessage {...messages.importLabel} />
        <ForwardIcon aria-hidden className="size-3" weight="bold" />
      </span>
      <div className="relative h-px w-full bg-[repeating-linear-gradient(90deg,currentColor_0_4px,transparent_4px_8px)] text-foreground/30">
        <AnimatePresence>
          {importing ? (
            <motion.span
              key="import"
              className="absolute -top-[3px] size-[7px] rounded-full bg-info-solid shadow-[0_0_10px_2px_rgba(14,165,233,0.55)]"
              initial={{ left: "0%", opacity: 0 }}
              animate={{ left: "100%", opacity: [0, 1, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
            />
          ) : null}
          {pushing ? (
            <motion.span
              key="push"
              className="absolute -top-[3px] size-[7px] rounded-full bg-success-solid shadow-[0_0_10px_2px_rgba(16,185,129,0.55)]"
              initial={{ left: "100%", opacity: 0 }}
              animate={{ left: "0%", opacity: [0, 1, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
            />
          ) : null}
        </AnimatePresence>
      </div>
      {pushesBack ? (
        <span
          className={cn(
            "inline-flex items-center gap-1 whitespace-nowrap text-[0.68rem] font-medium transition-colors",
            pushing ? "text-foreground" : "text-foreground/45",
          )}
        >
          <BackIcon aria-hidden className="size-3" weight="bold" />
          <FormattedMessage {...messages.pushLabel} />
        </span>
      ) : null}
    </div>
  );
}

function HyperlocaliseMark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
      <Image
        src="/images/logo/logomark-light-mode.svg"
        alt=""
        width={18}
        height={18}
        className="size-[18px] dark:hidden"
      />
      <Image
        src="/images/logo/logomark-dark-mode.svg"
        alt=""
        width={18}
        height={18}
        className="hidden size-[18px] dark:block"
      />
    </span>
  );
}

/**
 * Integration page hero animation: content comes in from the connected tool, each locale moves
 * from queued through review to done, then approved copy goes back. Built only from the
 * integration's own name, logo and first workflow title so it fits every catalog entry.
 */
export function IntegrationSyncVisual({
  integrationName,
  logo,
  jobTitle,
  pushesBack = true,
}: {
  integrationName: string;
  logo: ReactNode;
  jobTitle: string;
  /** Whether approved translations can go back to the connected tool. */
  pushesBack?: boolean;
}) {
  const reduceMotion = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef, { margin: "-10% 0px" });
  const tick = useLoopTick(inView, reduceMotion);
  const localeName = useLocaleName();

  const importing = !reduceMotion && tick < IMPORT_TICKS;
  const pushed = pushesBack && tick > LAST_DONE_TICK;
  const pushing = !reduceMotion && pushed;

  return (
    <Box
      ref={containerRef}
      display="flex"
      width="full"
      flexDirection="column"
      spacing="2u"
      aria-hidden
    >
      <Row spacing="0" alignY="center">
        <Endpoint label={integrationName}>{logo}</Endpoint>
        <Connector importing={importing} pushing={pushing} pushesBack={pushesBack} />
        <Endpoint label="Hyperlocalise">
          <HyperlocaliseMark />
        </Endpoint>
      </Row>

      <AppWindow>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
            <Rows spacing="0.25u" minWidth="0">
              <p className="truncate text-sm font-semibold tracking-[-0.01em]">{jobTitle}</p>
              <Text size="xsmall" tone="subtle">
                {integrationName} ·{" "}
                <FormattedMessage
                  {...messages.localeCount}
                  values={{ count: SAMPLE_LOCALES.length }}
                />
              </Text>
            </Rows>
            <AnimatePresence mode="wait">
              {pushed ? (
                <motion.span
                  key="pushed"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: EASE_OUT }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-muted px-2 py-0.5 text-[0.68rem] font-medium text-success"
                >
                  <CheckCircleIcon aria-hidden weight="bold" className="size-3" />
                  <FormattedMessage {...messages.pushedTo} values={{ name: integrationName }} />
                </motion.span>
              ) : null}
            </AnimatePresence>
          </Row>

          <ul className="flex flex-col divide-y divide-border-faint">
            {SAMPLE_LOCALES.map((code, index) => {
              const progress = progressFor(index, tick);
              const status = statusFor(progress);

              return (
                <Box
                  tagName="li"
                  key={code}
                  display="flex"
                  alignY="center"
                  spacing="1.5u"
                  paddingY="1u"
                >
                  <span className="w-10 shrink-0 font-mono text-[0.68rem] text-muted-foreground">
                    {code}
                  </span>
                  <span className="w-24 shrink-0 truncate text-xs font-medium">
                    {localeName(code)}
                  </span>
                  <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <motion.span
                      className={cn(
                        "absolute inset-y-0 start-0 rounded-full",
                        status === "done"
                          ? "bg-success-solid"
                          : status === "warn"
                            ? "bg-warning-solid"
                            : "bg-info-solid",
                      )}
                      initial={false}
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: reduceMotion ? 0 : 0.6, ease: EASE_OUT }}
                    />
                  </span>
                  <span className="hidden w-[6.5rem] justify-end sm:flex">
                    <StatusChip status={status} />
                  </span>
                  <span className="flex sm:hidden">
                    <StatusChip status={status} compact />
                  </span>
                </Box>
              );
            })}
          </ul>

          <p className="inline-flex items-center gap-1.5 text-[0.68rem] text-muted-foreground">
            <BookOpenIcon aria-hidden weight="fill" className="size-3 text-purple-700" />
            <FormattedMessage {...messages.glossaryApplied} />
          </p>
        </div>
      </AppWindow>
    </Box>
  );
}
