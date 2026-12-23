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
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BrainIcon,
  CheckCircleIcon,
  BookOpenIcon,
  TranslateIcon,
  UserCircleCheckIcon,
  GlobeIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";

import { knowledgeMockMessages } from "./knowledge-mock-ui.messages";

import Image from "next/image";
import { LAVENDER_MESH_GRADIENT_SRC } from "@/components/marketing/hero-frame-mesh-stage";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

const STEP_PAUSE_MS = 1400;
const DROP_MS = 260;
const EAT_HOLD_MS = 150;
const UPDATED_FLASH_MS = 900;
const RESET_PAUSE_MS = 600;

type MemoryItem = {
  id: string;
  titleKey: keyof typeof knowledgeMockMessages;
  tagKey: keyof typeof knowledgeMockMessages;
  timestampKey: keyof typeof knowledgeMockMessages;
  tagIcon: React.ReactNode;
  isNewest?: boolean;
};

type Stage = {
  number: number;
  titleKey: keyof typeof knowledgeMockMessages;
  descKey: keyof typeof knowledgeMockMessages;
};

const STAGES: Stage[] = [
  { number: 1, titleKey: "stage1Title", descKey: "stage1Desc" },
  { number: 2, titleKey: "stage2Title", descKey: "stage2Desc" },
  { number: 3, titleKey: "stage3Title", descKey: "stage3Desc" },
  { number: 4, titleKey: "stage4Title", descKey: "stage4Desc" },
];

const ALL_ITEMS: MemoryItem[] = [
  {
    id: "glossary",
    titleKey: "memoryItem0Title",
    tagKey: "tagGlossary",
    timestampKey: "tsLastWeek",
    tagIcon: <BookOpenIcon className="size-3" />,
  },
  {
    id: "markets",
    titleKey: "memoryItem1Title",
    tagKey: "tagMarkets",
    timestampKey: "tsYesterday",
    tagIcon: <GlobeIcon className="size-3" />,
  },
  {
    id: "reviewers",
    titleKey: "memoryItem2Title",
    tagKey: "tagReviewers",
    timestampKey: "ts3hAgo",
    tagIcon: <UserCircleCheckIcon className="size-3" />,
  },
  {
    id: "translations",
    titleKey: "memoryItem3Title",
    tagKey: "tagTranslations",
    timestampKey: "tsJustNow",
    tagIcon: <TranslateIcon className="size-3" />,
  },
];

function MemoryItemRow({ item }: { item: MemoryItem }) {
  return (
    <Row spacing="1.5u" alignY="start" width="auto">
      <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-primary/80" />
      <Rows spacing="0.5u" minWidth="0">
        <Text lineClamp={1} size="small" weight="medium" tone="content">
          <FormattedMessage {...knowledgeMockMessages[item.titleKey]} />
        </Text>
        <Row spacing="0.75u" alignY="center">
          <span className="flex items-center gap-1 rounded-full border border-border-faint bg-muted-faint px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {item.tagIcon}
            <FormattedMessage {...knowledgeMockMessages[item.tagKey]} />
          </span>
          <span className="text-[10px] text-muted-foreground/50">·</span>
          <span className="text-[10px] text-muted-foreground/50">
            <FormattedMessage {...knowledgeMockMessages[item.timestampKey]} />
          </span>
        </Row>
      </Rows>
    </Row>
  );
}

function MemoryPanel({
  items,
  eatenUpTo,
  headerY,
  showUpdated,
  cardTops,
  panelHeight,
  headerCardHeight,
  risingIndex,
}: {
  items: MemoryItem[];
  eatenUpTo: number;
  headerY: number;
  showUpdated: boolean;
  cardTops: number[];
  panelHeight: number;
  headerCardHeight: number;
  risingIndex: number;
}) {
  return (
    <div
      className="relative w-full overflow-hidden"
      style={{ height: panelHeight > 0 ? panelHeight : undefined }}
    >
      {items.map((item, i) => {
        if (i < eatenUpTo) return null;

        const cardStep = cardTops.length > 1 ? cardTops[1]! - cardTops[0]! : 0;
        const shiftUp = (eatenUpTo * cardStep) / 2;
        const riseAmount = i === risingIndex ? -(cardStep / 2) : 0;

        return (
          <motion.div
            key={item.id}
            className="absolute overflow-hidden z-0"
            style={{
              top: cardTops[i] ?? 0,
              left: i === risingIndex ? 40 : 16,
              right: i === risingIndex ? 40 : 16,
            }}
            animate={{ y: -shiftUp + riseAmount }}
            transition={{ duration: DROP_MS / 1000, ease: [0.25, 0.46, 0.45, 0.94] }}
          >
            <AnimatePresence>
              {i >= eatenUpTo && (
                <motion.div
                  initial={false}
                  animate={{
                    height: i === risingIndex ? headerCardHeight : "auto",
                    paddingTop: i === risingIndex ? 16 : 12,
                    paddingBottom: i === risingIndex ? 16 : 12,
                  }}
                  exit={{
                    opacity: 0,
                    height: headerCardHeight,
                    paddingTop: 16,
                    paddingBottom: 16,
                    transition: { duration: 0.5, ease: "easeInOut" },
                  }}
                  className={cn(
                    "overflow-hidden rounded-xl border px-4 shadow-resting",
                    item.isNewest
                      ? "border-primary-border bg-primary-muted backdrop-blur-sm"
                      : "border-border-faint bg-background/60 backdrop-blur-sm",
                  )}
                >
                  <MemoryItemRow item={item} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}

      <motion.div
        className="absolute inset-x-0 top-0 z-30 bg-transparent"
        animate={{ height: 16 + headerY }}
        transition={{ duration: DROP_MS / 1000, ease: "easeInOut" }}
      />
      <motion.div
        className={cn(
          "absolute inset-x-10 top-2 z-40 rounded-xl border bg-background px-4 py-4 shadow-floating transition-colors duration-200",
          showUpdated ? "border-primary-border" : "border-border",
        )}
        animate={{ y: headerY }}
        transition={{ duration: DROP_MS / 1000, ease: "easeInOut" }}
      >
        <Row spacing="0" alignX="spaceBetween" alignY="center" width="auto">
          <Row spacing="1.25u" alignY="center" width="auto" minWidth="0">
            <BrainIcon className="size-4 text-primary" />
            <Text tagName="span" lineClamp={1} size="small" weight="semibold" tone="content">
              <FormattedMessage {...knowledgeMockMessages.memoryLayerTitle} />
            </Text>
          </Row>
          <AnimatePresence>
            {showUpdated && (
              <motion.span
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="text-xs font-medium text-primary"
              >
                <FormattedMessage {...knowledgeMockMessages.updated} />
              </motion.span>
            )}
          </AnimatePresence>
        </Row>
      </motion.div>
    </div>
  );
}

function MeasureClone({
  items,
  measureRef,
}: {
  items: MemoryItem[];
  measureRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={measureRef}
      aria-hidden
      className="pointer-events-none invisible absolute inset-x-4 top-4 flex flex-col gap-3"
    >
      <Box borderRadius="panel" border="standard" background="canvas" paddingX="2u" paddingY="1.5u">
        <Row spacing="1.25u" alignY="center">
          <div className="size-4" />
          <Text tagName="span" size="small" weight="semibold">
            measure
          </Text>
        </Row>
      </Box>
      {items.map((item) => (
        <Box
          key={item.id}
          borderRadius="panel"
          border="standard"
          background="canvas"
          paddingX="2u"
          paddingY="1.5u"
        >
          <MemoryItemRow item={item} />
        </Box>
      ))}
    </div>
  );
}

function StagePanel({ activeStageIndex }: { activeStageIndex: number }) {
  return (
    <Box
      display="flex"
      height="full"
      flexDirection="column"
      alignX="spaceBetween"
      paddingX="3u"
      paddingY="2.5u"
    >
      <Rows spacing="3u">
        <Rows spacing="1u">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            <FormattedMessage {...knowledgeMockMessages.eyebrow} />
          </p>
          <h3 className="font-heading text-xl font-semibold leading-snug tracking-normal text-foreground sm:text-2xl">
            <FormattedMessage {...knowledgeMockMessages.headline} />
          </h3>
        </Rows>
        <Rows spacing="0.5u">
          {STAGES.map((stage, i) => {
            const isActive = i === activeStageIndex;
            return (
              <Row key={stage.number} spacing="1.5u" alignY="start" width="auto">
                <Rows spacing="0" alignX="center">
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors duration-300",
                      isActive
                        ? "border-primary-border bg-primary-muted text-primary"
                        : "border-border-faint bg-muted-faint text-muted-foreground dark:border-foreground/30 dark:bg-background/40 dark:text-foreground/60",
                    )}
                  >
                    {stage.number}
                  </span>
                  {i < STAGES.length - 1 && <span className="mt-0.5 h-4 w-px bg-border-faint" />}
                </Rows>
                <Box paddingBottom="1.5u">
                  <p
                    className={cn(
                      "text-xs font-semibold leading-snug transition-colors duration-300",
                      isActive
                        ? "text-foreground"
                        : "text-muted-foreground dark:text-foreground/70",
                    )}
                  >
                    <FormattedMessage {...knowledgeMockMessages[stage.titleKey]} />
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-xs leading-relaxed transition-colors duration-300",
                      isActive
                        ? "text-muted-foreground"
                        : "text-muted-foreground/40 dark:text-foreground/50",
                    )}
                  >
                    <FormattedMessage {...knowledgeMockMessages[stage.descKey]} />
                  </p>
                </Box>
              </Row>
            );
          })}
        </Rows>
      </Rows>
      <div className="mt-4 flex items-center">
        <Button
          size="lg"
          render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
          className="cursor-pointer rounded-sm"
        >
          <FormattedMessage {...knowledgeMockMessages.requestDemo} />
        </Button>
      </div>
    </Box>
  );
}

export function KnowledgeMockUI() {
  const shouldReduceMotion = useReducedMotion();
  const measureRef = useRef<HTMLDivElement>(null);

  const [cardTops, setCardTops] = useState<number[]>([]);
  const [panelHeight, setPanelHeight] = useState(0);
  const [headerCardHeight, setHeaderCardHeight] = useState(0);
  const [risingIndex, setRisingIndex] = useState(-1);

  const [eatenUpTo, setEatenUpTo] = useState(0);
  const [headerY, setHeaderY] = useState(0);
  const [showUpdated, setShowUpdated] = useState(false);
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  const [loopKey, setLoopKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      if (!measureRef.current) return;
      const parent = measureRef.current;
      const parentRect = parent.getBoundingClientRect();
      const children = Array.from(parent.children) as HTMLElement[];

      const headerEl = children[0];
      if (headerEl) {
        setHeaderCardHeight(headerEl.getBoundingClientRect().height);
      }
      const tops = children.slice(1).map((el) => {
        return el.getBoundingClientRect().top - parentRect.top + 16; // +16 for top-4 offset
      });

      const lastChild = children[children.length - 1];
      const totalHeight = lastChild
        ? lastChild.getBoundingClientRect().bottom - parentRect.top + 20
        : 300;

      setCardTops(tops);
      setPanelHeight(totalHeight);
    }, 100);

    return () => clearTimeout(t);
  }, [loopKey]);

  useEffect(() => {
    if (shouldReduceMotion || cardTops.length === 0) return;

    let step = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const runStep = () => {
      if (step >= ALL_ITEMS.length) {
        const t = setTimeout(() => {
          setEatenUpTo(0);
          setHeaderY(0);
          setActiveStageIndex(0);
          setRisingIndex(-1);
          setLoopKey((k) => k + 1);
        }, RESET_PAUSE_MS);
        timers.push(t);
        return;
      }

      const cardStep = cardTops.length > 1 ? cardTops[1]! - cardTops[0]! : 0;
      setHeaderY((prev) => prev + cardStep / 2);
      setRisingIndex(step);

      const eatT = setTimeout(() => {
        setEatenUpTo(step + 1);
        setShowUpdated(true);
        setTimeout(() => setRisingIndex(-1), 300);
        setActiveStageIndex(step % STAGES.length);
        step += 1;

        const flashT = setTimeout(() => setShowUpdated(false), UPDATED_FLASH_MS);
        timers.push(flashT);

        const nextT = setTimeout(runStep, STEP_PAUSE_MS);
        timers.push(nextT);
      }, DROP_MS + EAT_HOLD_MS);

      timers.push(eatT);
    };

    const startT = setTimeout(runStep, STEP_PAUSE_MS);
    timers.push(startT);

    return () => timers.forEach(clearTimeout);
  }, [shouldReduceMotion, cardTops, loopKey]);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-floating">
      <div className="grid min-h-[22rem] md:grid-cols-[1.4fr_1fr]">
        <div className="relative overflow-hidden border-b border-border-faint md:border-b-0 md:border-e">
          <Image
            src={LAVENDER_MESH_GRADIENT_SRC}
            alt=""
            aria-hidden
            fill
            className="pointer-events-none object-cover object-center"
          />
          <div className="relative z-10 m-2 sm:m-10 md:m-20">
            <MeasureClone items={ALL_ITEMS} measureRef={measureRef} />
            {panelHeight > 0 && (
              <MemoryPanel
                key={loopKey}
                items={ALL_ITEMS}
                eatenUpTo={eatenUpTo}
                headerY={headerY}
                showUpdated={showUpdated}
                cardTops={cardTops}
                panelHeight={panelHeight}
                headerCardHeight={headerCardHeight}
                risingIndex={risingIndex}
              />
            )}
          </div>
        </div>
        <Box position="relative" overflow="hidden">
          <StagePanel activeStageIndex={activeStageIndex} />
        </Box>
      </div>
    </div>
  );
}
