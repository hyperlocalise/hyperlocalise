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
import type { Icon } from "@phosphor-icons/react";
import {
  CheckIcon,
  FilmSlateIcon,
  MagnifyingGlassIcon,
  ScalesIcon,
  SealCheckIcon,
} from "@phosphor-icons/react";
import { motion, useInView, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { AppWindow, MockWindow } from "@/components/marketing/use-case/use-case-mock-kit";
import { ForwardIcon } from "@/components/ui/app-icons";
import { cn } from "@/lib/primitives/cn";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Text } from "@/components/ui/typography";

import { alternativeSharedMessages as shared } from "./alternative-shared.copy";
import type { AlternativeStory } from "./alternative-types";

const EASE_OUT = [0.19, 1, 0.22, 1] as const;
const STEP_MS = 850;
const HOLD_MS = 3400;
const CONNECTOR_LENGTH_PX = { x: 48, y: 40 } as const;

const UNLOCKS: { icon: Icon; label: typeof shared.unlockGuidelines }[] = [
  { icon: SealCheckIcon, label: shared.unlockGuidelines },
  { icon: MagnifyingGlassIcon, label: shared.unlockResearch },
  { icon: FilmSlateIcon, label: shared.unlockCreative },
  { icon: ScalesIcon, label: shared.unlockRegulation },
];

/**
 * Drives the hero animation: assets move across one per tick, then the new
 * capabilities light up, then it holds and starts again.
 */
function useSwitchPhase(assetCount: number, active: boolean, reduceMotion: boolean) {
  const finalPhase = assetCount + UNLOCKS.length;
  const [phase, setPhase] = useState(reduceMotion ? finalPhase : 0);

  useEffect(() => {
    if (reduceMotion) {
      setPhase(finalPhase);
      return;
    }
    if (!active) {
      return;
    }
    const delay = phase >= finalPhase ? HOLD_MS : phase === 0 ? STEP_MS * 1.5 : STEP_MS;
    const timer = window.setTimeout(
      () => setPhase((current) => (current >= finalPhase ? 0 : current + 1)),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [active, finalPhase, phase, reduceMotion]);

  return phase;
}

function Connector({ moving }: { moving: boolean }) {
  return (
    <div
      aria-hidden
      className="relative mx-auto flex h-10 w-px items-center justify-center sm:h-px sm:w-12 lg:h-10 lg:w-px xl:h-px xl:w-12"
    >
      <span className="absolute inset-0 bg-gradient-to-b from-white/10 via-white/50 to-white/10 sm:bg-gradient-to-r lg:bg-gradient-to-b xl:bg-gradient-to-r" />
      {moving
        ? (["y", "x"] as const).map((axis) =>
            [0, 1, 2].map((dot) => (
              <motion.span
                key={`${axis}-${dot}`}
                className={cn(
                  "absolute size-1.5 rounded-full bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.7)]",
                  axis === "y"
                    ? "top-0 sm:hidden lg:block xl:hidden"
                    : // oxlint-disable-next-line hyperlocalise/start-end-classes -- The dot moves by x from the left.
                      "left-0 hidden sm:block lg:hidden xl:block",
                )}
                initial={{ opacity: 0 }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  [axis]: [0, CONNECTOR_LENGTH_PX[axis]],
                }}
                transition={{ duration: 1.2, repeat: Infinity, delay: dot * 0.4, ease: "linear" }}
              />
            )),
          )
        : null}
      <span className="relative flex size-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white backdrop-blur-md">
        <ForwardIcon
          weight="bold"
          className="size-3.5 rotate-90 sm:rotate-0 lg:rotate-90 xl:rotate-0 rtl:rotate-90 rtl:sm:rotate-180 rtl:lg:rotate-90 rtl:xl:rotate-180"
        />
      </span>
    </div>
  );
}

export function AlternativeSwitchVisual({
  story,
  competitorName,
  logoSrc,
}: {
  story: AlternativeStory;
  competitorName: string;
  logoSrc: string;
}) {
  const intl = useIntl();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduceMotion = useReducedMotion() ?? false;
  const assets = story.switchAssets;
  const phase = useSwitchPhase(assets.length, inView, reduceMotion);
  const moved = Math.min(phase, assets.length);
  const unlocked = Math.max(0, phase - assets.length);
  const isMoving = phase < assets.length && !reduceMotion;
  const progress = Math.round((moved / assets.length) * 100);

  return (
    <Box
      ref={ref}
      role="img"
      aria-label={intl.formatMessage(shared.switchVisualLabel, { competitor: competitorName })}
      position="relative"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-white/10 blur-2xl"
      />
      <div
        aria-hidden
        className="grid items-center gap-3 sm:grid-cols-[minmax(0,0.9fr)_auto_minmax(0,1.1fr)] lg:grid-cols-1 xl:grid-cols-[minmax(0,0.9fr)_auto_minmax(0,1.1fr)]"
      >
        <MockWindow
          className="sm:-rotate-1 lg:me-auto lg:w-[82%] lg:rotate-0 xl:w-auto xl:-rotate-1"
          title={
            <FormattedMessage {...shared.switchFromTitle} values={{ competitor: competitorName }} />
          }
          icon={
            <Image
              src={logoSrc}
              alt=""
              width={14}
              height={14}
              className="size-3.5 rounded-sm object-contain"
            />
          }
        >
          <ul className="flex flex-col gap-1 p-3">
            {assets.map((asset, index) => {
              const isDone = index < moved;
              const isCurrent = index === moved && isMoving;
              return (
                <li
                  key={index}
                  className={cn(
                    "relative flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs transition-[background-color,opacity] duration-500",
                    isCurrent && "bg-primary-muted",
                    isDone && "opacity-45",
                  )}
                >
                  {isCurrent ? (
                    <motion.span
                      className="absolute inset-0 rounded-lg ring-1 ring-primary/40"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: [0, 1, 0.4] }}
                      transition={{ duration: STEP_MS / 1000 }}
                    />
                  ) : null}
                  <Text tagName="span" lineClamp={1} tone="subtle" size="inherit">
                    <FormattedMessage {...asset.label} />
                  </Text>
                  <span className="flex shrink-0 items-center gap-1.5 font-mono font-medium tabular-nums">
                    {asset.value}
                    {isDone ? <CheckIcon weight="bold" className="size-3 text-success" /> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </MockWindow>

        <Connector moving={isMoving} />

        <div className="sm:translate-y-3 lg:ms-auto lg:w-[88%] lg:translate-y-0 xl:w-auto xl:translate-y-3">
          <AppWindow>
            <Box display="flex" flexDirection="column" spacing="1.5u" padding="1.5u">
              <Box display="flex" flexDirection="column" spacing="0.75u" paddingX="0.5u">
                <div className="flex items-center justify-between text-[0.6875rem] font-medium text-muted-foreground">
                  <span>
                    <FormattedMessage
                      {...(progress === 100 ? shared.switchDone : shared.switchProgress)}
                    />
                  </span>
                  <Text tagName="span" font="mono" numeric="tabular" size="inherit">
                    {progress}%
                  </Text>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-primary via-info to-success"
                    initial={false}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.6, ease: EASE_OUT }}
                  />
                </div>
              </Box>

              <List spacing="0.5u">
                {assets.map((asset, index) => {
                  const isIn = index < moved;
                  return (
                    <motion.li
                      key={index}
                      className="flex items-center justify-between gap-3 rounded-lg bg-muted-faint px-2.5 py-2 text-xs"
                      initial={false}
                      animate={isIn ? { opacity: 1, x: 0 } : { opacity: 0, x: -14 }}
                      transition={{ duration: 0.5, ease: EASE_OUT }}
                    >
                      <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-success-solid text-white">
                          <CheckIcon weight="bold" className="size-2.5" />
                        </span>
                        <Text tagName="span" lineClamp={1} size="inherit">
                          <FormattedMessage {...asset.label} />
                        </Text>
                      </Row>
                      <Text
                        tagName="span"
                        flexSize="fixed"
                        font="mono"
                        weight="medium"
                        numeric="tabular"
                        size="inherit"
                      >
                        {asset.value}
                      </Text>
                    </motion.li>
                  );
                })}
              </List>

              <Box
                display="flex"
                flexDirection="column"
                spacing="1u"
                border="top"
                borderTone="faint"
                paddingX="0.5u"
                paddingTop="1.5u"
              >
                <span className="text-[0.6875rem] font-semibold tracking-[0.12em] text-primary uppercase">
                  <FormattedMessage {...shared.switchUnlocked} />
                </span>
                <Grid columns={2} spacing="0.75u">
                  {UNLOCKS.map((unlock, index) => {
                    const UnlockIcon = unlock.icon;
                    const on = index < unlocked;
                    return (
                      <motion.span
                        key={index}
                        className={cn(
                          "flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[0.6875rem] font-medium transition-colors duration-500",
                          on
                            ? "border-primary-border bg-primary-muted text-foreground"
                            : "border-dashed border-border text-muted-foreground/50",
                        )}
                        initial={false}
                        animate={on ? { scale: [0.94, 1.04, 1] } : { scale: 1 }}
                        transition={{ duration: 0.45, ease: EASE_OUT }}
                      >
                        <UnlockIcon
                          weight="duotone"
                          className={cn("size-3.5 shrink-0", on ? "text-primary" : "opacity-50")}
                        />
                        <Text tagName="span" lineClamp={1} size="inherit">
                          <FormattedMessage {...unlock.label} />
                        </Text>
                      </motion.span>
                    );
                  })}
                </Grid>
              </Box>
            </Box>
          </AppWindow>
        </div>
      </div>
    </Box>
  );
}
