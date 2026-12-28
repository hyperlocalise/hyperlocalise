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
import type { ComponentType, ReactNode } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { DoneIcon, QaIcon, QueriesIcon, TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  getCatShortcutHotkey,
  type ContentEditorShortcutId,
} from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";

import type { FirstStringsStep } from "./first-strings-store";
import { firstStringsMessages as messages } from "./first-strings.messages";

const STEPS: Record<
  FirstStringsStep,
  {
    icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
    label: MessageDescriptor;
    shortcut?: ContentEditorShortcutId;
  }
> = {
  "memory-match": {
    icon: TranslationMemoriesIcon,
    label: messages.memoryMatch,
    shortcut: "useSuggestion1",
  },
  "qa-check": { icon: QaIcon, label: messages.qaCheck },
  draft: { icon: FloppyDiskIcon, label: messages.draft, shortcut: "saveDraft" },
  query: { icon: QueriesIcon, label: messages.query },
};

/**
 * A slim bar above the editor for someone's first visits: a few real actions, ticked when they
 * have happened. The next one is tinted. On a phone, only the next one shows.
 */
export function FirstStringsBar({
  steps,
  doneSteps,
  onHide,
  onShowStep,
}: {
  steps: readonly FirstStringsStep[];
  doneSteps: readonly FirstStringsStep[];
  onHide: () => void;
  /** Opens the place where a step is done. Steps left out here are not buttons. */
  onShowStep: Partial<Record<FirstStringsStep, () => void>>;
}) {
  const intl = useIntl();
  const next = steps.find((step) => !doneSteps.includes(step));
  const progress = intl.formatMessage(messages.progress, {
    done: doneSteps.length,
    total: steps.length,
  });

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.title)}
      display="flex"
      flexSize="fixed"
      alignY="center"
      spacing="1u"
      paddingX="1.5u"
      paddingY="0.5u"
      border="bottom"
      background="canvas"
    >
      <Row spacing="1u" width="auto">
        <Text size="small" weight="medium">
          <FormattedMessage {...messages.title} />
        </Text>
        <Text size="small" tone="subtle" numeric="tabular" role="status">
          {progress}
        </Text>
      </Row>
      <Row
        tagName="ul"
        role="list"
        spacing="1u"
        spacingY="0.5u"
        width="auto"
        wrap="wrap"
        constrainChildren={false}
      >
        {steps.map((step) => (
          <Box
            key={step}
            tagName="li"
            flexSize="fixed"
            hideBelow={step === next ? undefined : "medium"}
          >
            <Step
              step={step}
              state={doneSteps.includes(step) ? "done" : step === next ? "next" : "later"}
              onShow={onShowStep[step]}
            />
          </Box>
        ))}
      </Row>
      <Box pushToEnd flexSize="fixed">
        <Button type="button" variant="quiet" size="compact" onClick={onHide}>
          <FormattedMessage {...(next ? messages.hide : messages.close)} />
        </Button>
      </Box>
    </Box>
  );
}

/** Looks like the button beside it, for a step that is done or has no place to open. */
function StepBox({ isNext = false, children }: { isNext?: boolean; children: ReactNode }) {
  return (
    <Box
      display="flex"
      alignY="center"
      spacing="0.5u"
      minHeight="control"
      paddingX="1u"
      border="standard"
      borderRadius="medium"
      borderTone={isNext ? "primary" : "standard"}
      background={isNext ? "primary" : "transparent"}
    >
      {children}
    </Box>
  );
}

function Step({
  step,
  state,
  onShow,
}: {
  step: FirstStringsStep;
  state: "done" | "next" | "later";
  onShow?: () => void;
}) {
  const { icon: Icon, label, shortcut } = STEPS[step];
  const isNext = state === "next";
  const keys = shortcut ? <Shortcut keys={getCatShortcutHotkey(shortcut)} /> : null;

  if (state === "done") {
    return (
      <StepBox>
        <DoneIcon className="size-4 text-success" aria-hidden />
        <Text size="small" weight="medium">
          <FormattedMessage {...label} />
        </Text>
        <Text size="small" weight="medium" tone="positive">
          <FormattedMessage {...messages.done} />
        </Text>
      </StepBox>
    );
  }
  if (!onShow) {
    return (
      <StepBox isNext={isNext}>
        <Icon className={cn("size-4", isNext && "text-primary")} aria-hidden />
        <Text size="small" weight="medium" tone={isNext ? "primary" : "content"}>
          <FormattedMessage {...label} />
        </Text>
        {keys}
      </StepBox>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-active={isNext ? "" : undefined}
      onClick={onShow}
    >
      <Icon data-icon="inline-start" aria-hidden />
      <FormattedMessage {...label} />
      {keys}
    </Button>
  );
}
