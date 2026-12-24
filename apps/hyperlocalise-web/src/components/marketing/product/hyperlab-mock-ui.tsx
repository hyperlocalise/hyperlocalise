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
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LAVENDER_MESH_GRADIENT_SRC } from "@/components/marketing/hero-frame-mesh-stage";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { hyperlabMockMessages } from "./hyperlab-mock-ui.messages";
import {
  MarketingMockShell,
  type MarketingMockMeshPosition,
  type MarketingMockVariant,
} from "./marketing-mock-shell";
import { MarketingMockUseCaseSelector } from "./marketing-mock-use-case-selector";

type SceneId = "flags" | "experiments" | "audiences";

export type HyperlabSceneId = SceneId;

const SCENE_HOLD_MS = 3200;
const ROLLOUT_STEP_MS = 700;

function MockNav({ active }: { active: SceneId }) {
  const tabs = useMemo(
    () =>
      [
        ["overview", hyperlabMockMessages.navOverview, false],
        ["experiments", hyperlabMockMessages.navExperiments, active === "experiments"],
        ["audiences", hyperlabMockMessages.navAudiences, active === "audiences"],
        ["flags", hyperlabMockMessages.navFlags, active === "flags"],
        ["keys", hyperlabMockMessages.navKeys, false],
      ] as const,
    [active],
  );

  return (
    <Box
      display="flex"
      flexWrap="wrap"
      spacing="0.5u"
      border="bottom"
      borderTone="faint"
      paddingX="2u"
      paddingY="1u"
    >
      {tabs.map(([id, message, isActive]) => (
        <span
          key={id}
          className={cn(
            "rounded-sm px-2.5 py-1 text-xs",
            isActive ? "font-medium text-foreground" : "text-muted-foreground/70",
          )}
        >
          <FormattedMessage {...message} />
        </span>
      ))}
    </Box>
  );
}

export function HyperlabFlagsPanel() {
  const intl = useIntl();

  const flags = useMemo(
    () => [
      {
        key: intl.formatMessage(hyperlabMockMessages.flagCheckoutCta),
        kind: intl.formatMessage(hyperlabMockMessages.kindExperiment),
        tone: "experiment" as const,
      },
      {
        key: intl.formatMessage(hyperlabMockMessages.flagThemePalette),
        kind: intl.formatMessage(hyperlabMockMessages.kindConfig),
        tone: "config" as const,
      },
      {
        key: intl.formatMessage(hyperlabMockMessages.flagOnboardingFlow),
        kind: intl.formatMessage(hyperlabMockMessages.kindExperiment),
        tone: "experiment" as const,
      },
    ],
    [intl],
  );

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-xl border border-border-faint bg-background/90 shadow-raised backdrop-blur-sm">
      <Box border="bottom" borderTone="faint" paddingX="2u" paddingY="1.5u">
        <Text tagName="div" size="small" weight="semibold" tone="content">
          <FormattedMessage {...hyperlabMockMessages.flagsPanelTitle} />
        </Text>
        <Text tagName="div" size="xsmall" tone="subtle">
          <FormattedMessage {...hyperlabMockMessages.flagsPanelSubtitle} />
        </Text>
      </Box>

      <MockNav active="flags" />

      <div className="space-y-2 p-4">
        {flags.map((flag, index) => (
          <motion.div
            key={flag.key}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.08, duration: 0.25 }}
            className="flex items-center justify-between gap-3 rounded-lg border border-border-faint bg-background/80 px-3 py-2.5"
          >
            <Text tagName="span" size="xsmall" tone="content">
              {flag.key}
            </Text>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-medium",
                flag.tone === "experiment"
                  ? "bg-primary-muted text-primary"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {flag.kind}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function HyperlabExperimentsPanel({ rolloutPercent }: { rolloutPercent: number }) {
  const intl = useIntl();

  const variants = useMemo(
    () => [
      {
        label: intl.formatMessage(hyperlabMockMessages.variantControl),
        percent: 100 - rolloutPercent,
      },
      {
        label: intl.formatMessage(hyperlabMockMessages.variantTreatment),
        percent: rolloutPercent,
      },
    ],
    [intl, rolloutPercent],
  );

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-xl border border-border-faint bg-background/90 shadow-raised backdrop-blur-sm">
      <Box
        display="flex"
        alignY="start"
        alignX="spaceBetween"
        spacing="1.5u"
        border="bottom"
        borderTone="faint"
        paddingX="2u"
        paddingY="1.5u"
      >
        <div>
          <Text tagName="div" size="small" weight="semibold" tone="content">
            <FormattedMessage {...hyperlabMockMessages.experimentsPanelTitle} />
          </Text>
          <Text tagName="div" size="xsmall" tone="subtle">
            <FormattedMessage {...hyperlabMockMessages.experimentsPanelSubtitle} />
          </Text>
        </div>
        <span className="rounded-full bg-success-muted px-2.5 py-1 text-[10px] font-medium text-success">
          <FormattedMessage {...hyperlabMockMessages.statusActive} />
        </span>
      </Box>

      <MockNav active="experiments" />

      <Box padding="2u" display="flex" flexDirection="column" spacing="2u">
        <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          <FormattedMessage {...hyperlabMockMessages.rolloutLabel} />
        </div>

        {variants.map((variant) => (
          <div key={variant.label} className="space-y-1.5">
            <Row spacing="0" alignX="spaceBetween" alignY="center" textSize="xsmall">
              <Text tagName="span" tone="content" size="inherit">
                {variant.label}
              </Text>
              <Text tagName="span" tone="subtle" size="inherit">
                {variant.percent}%
              </Text>
            </Row>
            <div className="h-1.5 overflow-hidden rounded-full bg-border/50">
              <motion.div
                className="h-full rounded-full bg-primary-solid/70"
                initial={false}
                animate={{ width: `${variant.percent}%` }}
                transition={{ duration: 0.4, ease: "easeOut" }}
              />
            </div>
          </div>
        ))}
      </Box>
    </div>
  );
}

export function HyperlabAudiencesPanel({ showEvaluate }: { showEvaluate: boolean }) {
  const intl = useIntl();

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-xl border border-border-faint bg-background/90 shadow-raised backdrop-blur-sm">
      <Box border="bottom" borderTone="faint" paddingX="2u" paddingY="1.5u">
        <Text tagName="div" size="small" weight="semibold" tone="content">
          <FormattedMessage {...hyperlabMockMessages.audiencesPanelTitle} />
        </Text>
        <Text tagName="div" size="xsmall" tone="subtle">
          <FormattedMessage {...hyperlabMockMessages.audiencesPanelSubtitle} />
        </Text>
      </Box>

      <MockNav active="audiences" />

      <div className="space-y-4 p-4">
        <div className="flex flex-col gap-2 rounded-lg border border-primary-border bg-primary-muted px-3 py-2.5">
          <Text tagName="div" size="small" weight="medium" tone="content">
            <FormattedMessage {...hyperlabMockMessages.audienceProUsers} />
          </Text>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="rounded border border-border-faint bg-background px-1.5 py-0.5">
              {intl.formatMessage(hyperlabMockMessages.criterionAttribute)}
            </span>
            <span>{intl.formatMessage(hyperlabMockMessages.criterionMatch)}</span>
            <span className="rounded border border-primary-border bg-primary-muted px-1.5 py-0.5 text-primary">
              {intl.formatMessage(hyperlabMockMessages.criterionValue)}
            </span>
          </div>
        </div>

        <AnimatePresence>
          {showEvaluate ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.28 }}
              className="rounded-lg border border-border-faint bg-muted-faint p-3"
            >
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <FormattedMessage {...hyperlabMockMessages.evaluateTitle} />
              </div>
              <Text size="small" tone="content">
                <FormattedMessage {...hyperlabMockMessages.evaluateResult} />
              </Text>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function HyperlabMockUI({
  priority = false,
  pauseAutoplay = false,
  renderCta,
  variant = "full",
  aside,
  meshPosition = "left",
  showMesh = true,
  className,
}: {
  priority?: boolean;
  pauseAutoplay?: boolean;
  renderCta?: () => ReactNode;
  variant?: MarketingMockVariant;
  aside?: ReactNode;
  meshPosition?: MarketingMockMeshPosition;
  showMesh?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion();

  const useCases = useMemo(
    () => [
      {
        id: "flags",
        title: intl.formatMessage(hyperlabMockMessages.useCaseFlagsTitle),
        description: intl.formatMessage(hyperlabMockMessages.useCaseFlagsDescription),
      },
      {
        id: "experiments",
        title: intl.formatMessage(hyperlabMockMessages.useCaseExperimentsTitle),
        description: intl.formatMessage(hyperlabMockMessages.useCaseExperimentsDescription),
      },
      {
        id: "audiences",
        title: intl.formatMessage(hyperlabMockMessages.useCaseAudiencesTitle),
        description: intl.formatMessage(hyperlabMockMessages.useCaseAudiencesDescription),
      },
    ],
    [intl],
  );

  const sceneByUseCase: Record<string, SceneId> = {
    flags: "flags",
    experiments: "experiments",
    audiences: "audiences",
  };

  const [activeIndex, setActiveIndex] = useState(0);
  const [rolloutPercent, setRolloutPercent] = useState(30);
  const [showEvaluate, setShowEvaluate] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const activeUseCase = useCases[activeIndex]!;
  const activeScene = sceneByUseCase[activeUseCase.id] ?? "flags";

  useEffect(() => {
    if (isPaused || pauseAutoplay || shouldReduceMotion) {
      return;
    }

    if (activeScene === "experiments" && rolloutPercent < 50) {
      const timer = setTimeout(() => setRolloutPercent((value) => value + 10), ROLLOUT_STEP_MS);
      return () => clearTimeout(timer);
    }

    if (activeScene === "audiences" && !showEvaluate) {
      const timer = setTimeout(() => setShowEvaluate(true), ROLLOUT_STEP_MS);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(() => {
      setActiveIndex((index) => (index + 1) % useCases.length);
      setRolloutPercent(30);
      setShowEvaluate(false);
    }, SCENE_HOLD_MS);

    return () => clearTimeout(timer);
  }, [
    activeScene,
    rolloutPercent,
    showEvaluate,
    isPaused,
    pauseAutoplay,
    shouldReduceMotion,
    useCases.length,
  ]);

  function handleSelect(id: string) {
    const index = useCases.findIndex((useCase) => useCase.id === id);
    if (index === -1) {
      return;
    }

    setIsPaused(true);
    setActiveIndex(index);
    setRolloutPercent(30);
    setShowEvaluate(false);
    setTimeout(() => setIsPaused(false), 500);
  }

  const visual = (
    <AnimatePresence mode="wait">
      <motion.div
        key={activeUseCase.id}
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 12 }}
        transition={{ duration: 0.32, ease: [0.19, 1, 0.22, 1] }}
        className="w-full"
      >
        {activeScene === "flags" ? <HyperlabFlagsPanel /> : null}
        {activeScene === "experiments" ? (
          <HyperlabExperimentsPanel rolloutPercent={rolloutPercent} />
        ) : null}
        {activeScene === "audiences" ? (
          <HyperlabAudiencesPanel showEvaluate={showEvaluate} />
        ) : null}
      </motion.div>
    </AnimatePresence>
  );

  const sidebar =
    variant === "full" ? (
      <MarketingMockUseCaseSelector
        eyebrow={hyperlabMockMessages.eyebrow}
        headline={hyperlabMockMessages.headline}
        useCases={useCases}
        activeId={activeUseCase.id}
        onSelect={handleSelect}
        cta={
          renderCta === undefined ? (
            <Button
              variant="outline"
              size="lg"
              render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
              className="cursor-pointer rounded-sm"
            >
              <FormattedMessage {...hyperlabMockMessages.requestDemo} />
            </Button>
          ) : (
            renderCta()
          )
        }
      />
    ) : undefined;

  return (
    <MarketingMockShell
      visual={visual}
      sidebar={sidebar}
      aside={aside}
      meshSrc={LAVENDER_MESH_GRADIENT_SRC}
      priority={priority}
      variant={variant}
      meshPosition={meshPosition}
      showMesh={showMesh}
      className={className}
    />
  );
}
