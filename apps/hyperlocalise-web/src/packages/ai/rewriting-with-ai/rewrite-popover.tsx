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
import { contentLang } from "@/lib/i18n/content-language";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { TranslateIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Language } from "@/components/ui/language";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import { serializeMarkdownRange, serializeMarkdownSelectionContext } from "./selection-markdown";
import { replaceMarkdownSelection } from "./replace-selection";
import { markdownSelectionAiMessages as messages } from "./rewriting-with-ai.messages";
import type {
  MarkdownSelectionAiConfig,
  MarkdownSelectionAiResult,
} from "./rewriting-with-ai.types";

const ACTIONS = [
  {
    key: "rewrite",
    instruction:
      "Rewrite the selected passage for natural phrasing and clarity, preserving its meaning, voice, and Markdown formatting.",
  },
  {
    key: "retranslate",
    instruction:
      "Retranslate only the corresponding selected passage from the original into the target locale. Preserve Markdown formatting, links, inline code, names, and placeholders. Use the original reference to recover the meaning. If the corresponding original passage is unavailable, explain this limitation rather than inventing a translation.",
  },
  {
    key: "grammar",
    instruction:
      "Fix spelling, grammar, and punctuation in the selected passage without changing its meaning, tone, or Markdown formatting.",
  },
  {
    key: "shorten",
    instruction:
      "Shorten the selected passage while preserving its meaning, important details, and Markdown formatting.",
  },
  {
    key: "formal",
    instruction:
      "Make the selected passage more formal, appropriate to the target locale, while preserving Markdown formatting.",
  },
  {
    key: "glossary",
    instruction:
      "Align the selected passage with the supplied project glossary. Preserve Markdown formatting. Do not invent glossary rules; explain if no relevant guidance is available.",
  },
] as const;

const MAX_SELECTION_LENGTH = 12_000;
const MAX_CONTEXT_LENGTH = 16_384;
type SelectionSnapshot = { from: number; to: number; text: string; doc: Editor["state"]["doc"] };

/**
 * Asks AI to change the text selected in an editor, and replaces it once someone agrees. To translate
 * a whole document, use `DocumentTranslateDialog`.
 */
export function RewritePopover({
  editor,
  config,
  open,
  onOpenChange,
}: {
  editor: Editor;
  config: MarkdownSelectionAiConfig;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const cost = useSmallAiCost("passage");
  const [action, setAction] = useState<(typeof ACTIONS)[number] | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<MarkdownSelectionAiResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const selection = useRef<SelectionSnapshot | null>(null);
  const requestVersion = useRef(0);

  useEffect(
    () => () => {
      requestVersion.current += 1;
    },
    [],
  );

  function changeOpen(next: boolean) {
    requestVersion.current += 1;
    setAction(null);
    setPending(false);
    setResult(null);
    setError(null);
    setRefused(false);
    if (next) {
      const { from, to } = editor.state.selection;
      selection.current = {
        from,
        to,
        doc: editor.state.doc,
        text: serializeMarkdownRange(editor, from, to),
      };
    }
    onOpenChange(next);
  }

  async function ask(chosenAction: (typeof ACTIONS)[number]) {
    setAction(chosenAction);
    const snapshot = selection.current;
    if (!snapshot || !snapshot.text.trim() || snapshot.text.length > MAX_SELECTION_LENGTH) {
      setError(intl.formatMessage(messages.tooLong));
      return;
    }
    if (!editor.state.doc.eq(snapshot.doc)) {
      setError(intl.formatMessage(messages.stale));
      return;
    }
    const version = ++requestVersion.current;
    setPending(true);
    setResult(null);
    setError(null);
    setRefused(false);
    try {
      const response = await config.request({
        selectedText: snapshot.text,
        instruction: chosenAction.instruction,
        rewrite: chosenAction.key !== "retranslate",
        documentContext: serializeMarkdownSelectionContext(
          editor,
          snapshot.from,
          snapshot.to,
          snapshot.text,
          MAX_CONTEXT_LENGTH,
        ),
      });
      if (requestVersion.current !== version) return;
      if (!response.suggestion.trim()) throw new Error("empty_suggestion");
      setResult(response);
    } catch (cause) {
      if (requestVersion.current === version) {
        const refusal = config.getErrorMessage?.(cause) ?? null;
        setRefused(refusal !== null);
        setError(refusal ?? intl.formatMessage(messages.failed));
      }
    } finally {
      if (requestVersion.current === version) setPending(false);
    }
  }

  function apply() {
    const snapshot = selection.current;
    if (!snapshot || !result || !editor.isEditable || !editor.state.doc.eq(snapshot.doc)) {
      setError(intl.formatMessage(messages.stale));
      return;
    }
    // Parse Markdown marks into the existing blocks; HTML tags stay literal.
    replaceMarkdownSelection(editor, snapshot.from, snapshot.to, result.suggestion);
    changeOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" onMouseDown={(event) => event.preventDefault()} />
        }
      >
        <UnicornIcon data-icon="inline-start" aria-hidden />
        {intl.formatMessage(messages.ask)}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        width={action ? "lg" : "sm"}
        padding={action ? "2u" : "0.5u"}
        spacing={action ? "1.5u" : "0"}
        overflow="auto"
        data-markdown-bubble-menu=""
      >
        {!action ? (
          <>
            <PopoverTitle visuallyHidden>{intl.formatMessage(messages.ask)}</PopoverTitle>
            {ACTIONS.map((item) => (
              <Button
                key={item.key}
                variant="ghost"

                width="full"
                align="start"
                disabled={isOutOfCredit(cost)}
                onClick={() => void ask(item)}
              >
                {item.key === "retranslate" ? (
                  <TranslateIcon data-icon="inline-start" aria-hidden />
                ) : (
                  <UnicornIcon data-icon="inline-start" aria-hidden />
                )}
                {intl.formatMessage(messages[item.key])}
              </Button>
            ))}
            {cost ? (
              <Box paddingX="1.5u" paddingY="1u">
                <Text tagName="div" size="xsmall" tone="subtle">
                  {aiCostHint(cost)}
                  <NoAiCredit cost={cost} />
                </Text>
              </Box>
            ) : null}
          </>
        ) : (
          <>
            <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
              <PopoverTitle>{intl.formatMessage(messages[action.key])}</PopoverTitle>
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.languages}
                  values={{
                    source: <Language locale={config.sourceLocale} show="code" />,
                    target: <Language locale={config.targetLocale} show="code" />,
                  }}
                />
              </Text>
            </Row>
            {pending ? (
              <Box
                role="status"
                display="flex"
                alignY="center"
                spacing="1u"
                paddingY="2u"
                textTone="subtle"
              >
                <Spinner aria-hidden role="presentation" />
                {intl.formatMessage(messages.working)}
              </Box>
            ) : result ? (
              <Rows spacing="1.5u">
                <Text
                  size="small"
                  lineHeight="loose"
                  preserveWhitespace
                  dir="auto"
                  lang={contentLang(config.targetLocale)}
                >
                  {result.suggestion}
                </Text>
                {result.reasoning ? (
                  <Text lineHeight="loose" size="xsmall" tone="subtle" dir="auto" lang="">
                    {result.reasoning}
                  </Text>
                ) : null}
              </Rows>
            ) : null}
            {error ? (
              <Text role="alert" size="small" tone="critical">
                {error}
              </Text>
            ) : null}
            <Row spacing="1u" alignX="end" alignY="center" width="auto">
              <Button variant="ghost" size="sm" onClick={() => changeOpen(false)}>
                {intl.formatMessage(messages.dismiss)}
              </Button>
              {error && !result && !refused ? (
                <Button variant="outline" size="sm" onClick={() => void ask(action)}>
                  {intl.formatMessage(messages.retry)}
                </Button>
              ) : null}
              {result ? (
                <Button size="sm" onClick={apply} disabled={Boolean(error)}>
                  {intl.formatMessage(messages.apply)}
                </Button>
              ) : null}
            </Row>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
