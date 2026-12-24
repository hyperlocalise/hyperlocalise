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
import { useEffect, useId, useMemo, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Extension, type Extensions, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { cn } from "@/lib/primitives/cn";

import { inferSupportedDocumentTranslationFileFormat } from "@/lib/translation/file-formats";

import {
  canUseMarkdownCatEditor,
  isStructuralMarkdownMarkupToken,
  markdownDisplayDocFromModel,
  markdownDisplayModel,
  persistMarkdownCatTarget,
  serializeMarkdownEditorDoc,
  shouldUseMarkdownCatDisplay,
  sourceHeadingIdLiteral,
} from "@/components/content-editor/message-format/content-editor-markdown-display";
import {
  stripInternalMarkupSentinels,
  stripLeakedInternalMarkupFromStoredMessage,
} from "@/components/content-editor/message-format/content-editor-internal-markup";
import {
  joinOfficeTarget,
  officeRunDisplayLines,
  officeRunDocFromLines,
  officeRunLayout,
  serializeOfficeRunDoc,
  splitOfficeTarget,
  type OfficeRunLayout,
} from "@/components/content-editor/message-format/content-editor-office-runs";
import {
  formatMarkdownMarkupForDisplay,
  recoverMarkdownMarkupTokens,
} from "@/components/content-editor/message-format/content-editor-markdown-markup";
import {
  analyzeCatMessageFormat,
  contentEditorMessageTokenSignature,
  compareCatMessageFormats,
  missingCatMessageTokensFromAnalysis,
  type ContentEditorIcuBlockSummary,
  type ContentEditorMessageAnalysis,
  type ContentEditorMessageToken,
} from "@/components/content-editor/message-format/content-editor-message-format";
import {
  contentEditorMessageTokenMissingClass,
  contentEditorMessageTokenToneClass,
  type ContentEditorMessageTokenVisualKind,
} from "@/components/content-editor/message-format/content-editor-message-token-styles";
import { glossaryTermRanges } from "@/components/content-editor/intelligence/content-editor-glossary-checks";
import { ContentEditorCharacterMeter } from "@/components/content-editor/segment/content-editor-character-meter";
import {
  markContentEditorTargetInsertFocused,
  registerContentEditorTargetInsert,
} from "@/components/content-editor/editor/content-editor-target-insert";
import { contentEditorTargetEditorMessages } from "@/components/content-editor/shared/content-editor.messages";
import { createWordCompletionExtension } from "@/components/content-editor/editor/word-completion/word-completion-extension";
import { WordCompletionList } from "@/components/content-editor/editor/word-completion/word-completion-list";
import {
  useWordVocabulary,
  type WordCompletionSource,
} from "@/components/content-editor/editor/word-completion/use-word-completion-source";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const TEXT_BLOCK_SEPARATOR = "\n";
const TEXT_LEAF_TEXT = "\n";

type TextOffsetRange = {
  offsetStart: number;
  offsetEnd: number;
  posStart: number;
};

function documentSearchText(doc: ProseMirrorNode) {
  return doc.textBetween(0, doc.content.size, TEXT_BLOCK_SEPARATOR, TEXT_LEAF_TEXT);
}

/**
 * Map offsets in `documentSearchText` back to document positions.
 * `textBetween` inserts the block separator before every textblock after the
 * first, including empty paragraphs, so a blank line contributes two newlines.
 */
export function contentEditorTextOffsetRanges(doc: ProseMirrorNode): TextOffsetRange[] {
  const textRanges: TextOffsetRange[] = [];
  let offset = 0;
  let seenSeparatorBlock = false;

  doc.descendants((node, pos) => {
    const leafText = node.isLeaf && !node.isText ? TEXT_LEAF_TEXT : "";
    const isSeparatorBlock =
      node.isBlock && ((node.isLeaf && leafText.length > 0) || node.isTextblock);

    if (isSeparatorBlock) {
      if (seenSeparatorBlock) {
        offset += TEXT_BLOCK_SEPARATOR.length;
      } else {
        seenSeparatorBlock = true;
      }
    }

    if (node.isText && node.text) {
      textRanges.push({
        offsetStart: offset,
        offsetEnd: offset + node.text.length,
        posStart: pos,
      });
      offset += node.text.length;
      return;
    }

    if (leafText) {
      offset += leafText.length;
    }
  });

  return textRanges;
}

function textDocFromValue(value: string) {
  const lines = value.split("\n");
  return {
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      content: line ? [{ type: "text", text: line }] : undefined,
    })),
  };
}

function createOfficeRunKeyboardExtension(isActive: () => boolean) {
  return Extension.create({
    name: "contentEditorOfficeRunKeyboard",
    addKeyboardShortcuts() {
      return {
        Enter: ({ editor }) => {
          if (!isActive()) {
            return false;
          }
          const { state } = editor;
          const { $from } = state.selection;
          if (!$from.parent.isTextblock) {
            return false;
          }
          const paragraphIndex = $from.index(0);
          if (paragraphIndex >= state.doc.childCount - 1) {
            return false;
          }
          let pos = 0;
          for (let index = 0; index <= paragraphIndex; index += 1) {
            pos += state.doc.child(index).nodeSize;
          }
          editor.commands.setTextSelection(pos + 1);
          return true;
        },
        Backspace: ({ editor }) => {
          if (!isActive()) {
            return false;
          }
          const { $from } = editor.state.selection;
          if ($from.parentOffset !== 0) {
            return false;
          }
          return $from.index(0) > 0;
        },
      };
    },
  });
}

function editorText(editor: NonNullable<ReturnType<typeof useEditor>>) {
  return editor.getText({ blockSeparator: "\n" });
}

function tokenVisualKind(token: ContentEditorMessageToken): ContentEditorMessageTokenVisualKind {
  switch (token.kind) {
    case "icu":
      return "icu";
    case "pound":
      return "pound";
    case "tag":
      return "tag";
    case "markup":
      return "markup";
    default:
      return "placeholder";
  }
}

function tokenClassName(token: ContentEditorMessageToken) {
  const kind = tokenVisualKind(token);
  return cn("cat-mf-token", `cat-mf-${kind}`, contentEditorMessageTokenToneClass(kind));
}

function decorationRangesForToken(
  textRanges: Array<{ offsetStart: number; offsetEnd: number; posStart: number }>,
  token: ContentEditorMessageToken,
) {
  return textRanges.flatMap((range) => {
    const start = Math.max(token.start, range.offsetStart);
    const end = Math.min(token.end, range.offsetEnd);
    if (start >= end) {
      return [];
    }

    return [
      {
        from: range.posStart + (start - range.offsetStart),
        to: range.posStart + (end - range.offsetStart),
      },
    ];
  });
}

function createQaHighlightExtension(
  getHighlight: () => { tokens: string[]; status: "warn" | "fail"; wholeTerm: boolean },
) {
  return Extension.create({
    name: "contentEditorQaHighlights",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("contentEditorQaHighlights"),
          props: {
            decorations(state) {
              const { tokens, status, wholeTerm } = getHighlight();
              if (tokens.length === 0) {
                return DecorationSet.empty;
              }

              const textRanges = contentEditorTextOffsetRanges(state.doc);
              const text = documentSearchText(state.doc);
              const decorations = highlightRangesForTokens(text, tokens, wholeTerm).flatMap(
                (range) =>
                  decorationRangesForToken(textRanges, {
                    id: `qa-${range.start}`,
                    kind: "argument",
                    name: "qa",
                    literal: "",
                    start: range.start,
                    end: range.end,
                  }).map(({ from, to }) =>
                    Decoration.inline(from, to, {
                      class: qaHighlightClassName(status),
                      "data-qa-highlight": "true",
                    }),
                  ),
              );

              return DecorationSet.create(state.doc, decorations);
            },
          },
        }),
      ];
    },
  });
}

function createCatMessageFormatExtension(
  getPlaceholderPatterns: () => readonly string[] | undefined,
) {
  return Extension.create({
    name: "contentEditorMessageFormatDecorations",
    addProseMirrorPlugins() {
      let previousDocument: unknown;
      let previousPatterns: readonly string[] | undefined;
      let previousDecorations = DecorationSet.empty;
      return [
        new Plugin({
          key: new PluginKey("contentEditorMessageFormatDecorations"),
          props: {
            decorations(state) {
              const placeholderPatterns = getPlaceholderPatterns();
              if (state.doc === previousDocument && placeholderPatterns === previousPatterns) {
                return previousDecorations;
              }
              const textRanges = contentEditorTextOffsetRanges(state.doc);
              const text = documentSearchText(state.doc);
              const analysis = analyzeCatMessageFormat(text, { placeholderPatterns });
              const decorations: Decoration[] = [];

              analysis.tokens.forEach((token) => {
                decorationRangesForToken(textRanges, token).forEach(({ from, to }) => {
                  if (token.kind === "markup") {
                    decorations.push(
                      Decoration.inline(from, to, {
                        class: cn(tokenClassName(token), "cat-mf-markup-chip"),
                        "data-cat-label": token.displayLabel ?? token.name,
                      }),
                    );
                    return;
                  }
                  decorations.push(Decoration.inline(from, to, { class: tokenClassName(token) }));
                });
              });

              if (analysis.parseError) {
                decorationRangesForToken(textRanges, {
                  id: "parse-error",
                  kind: "argument",
                  name: "parse-error",
                  literal: "",
                  start: analysis.parseError.start,
                  end: analysis.parseError.end,
                }).forEach(({ from, to }) => {
                  decorations.push(
                    Decoration.inline(from, to, {
                      class: cn("cat-mf-error", contentEditorMessageTokenToneClass("error")),
                    }),
                  );
                });
              }

              previousDocument = state.doc;
              previousPatterns = placeholderPatterns;
              previousDecorations = DecorationSet.create(state.doc, decorations);
              return previousDecorations;
            },
          },
        }),
      ];
    },
  });
}

/**
 * ⌘/Ctrl+Enter is the approve shortcut. StarterKit's hard break also binds it,
 * so without this the editor adds a line break before approve reads the text.
 * Claiming the key here stops the break; the approve hotkey still sees the event.
 */
const approveShortcutKeyboardExtension = Extension.create({
  name: "contentEditorApproveShortcut",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => true,
    };
  },
});

const officeRunKeyboardRef = { current: () => false };

const contentEditorTargetEditorExtensions = [
  // Only text and links are saved. Any other formatting would swallow the characters that make it
  // while people type, such as the asterisks of `*|FNAME|*` or the dash of "- item".
  StarterKit.configure({
    blockquote: false,
    bold: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    italic: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: false,
      HTMLAttributes: { class: "text-primary underline", target: null },
    },
  }),
  createOfficeRunKeyboardExtension(() => officeRunKeyboardRef.current()),
  approveShortcutKeyboardExtension,
] as unknown as Extensions;

function tokenLabel(token: ContentEditorMessageToken) {
  if (token.kind === "icu") {
    return `{${token.name}, ${token.type}}`;
  }

  if (token.kind === "tag") {
    return `<${token.name}>`;
  }

  if (token.kind === "markup") {
    return token.displayLabel ?? token.name;
  }

  return token.literal || `{${token.name}}`;
}

function presentTokenSignatures(analysis: ContentEditorMessageAnalysis) {
  return new Set(analysis.tokens.map((token) => contentEditorMessageTokenSignature(token)));
}

function highlightRangesForTokens(text: string, tokens: string[], wholeTerm = false) {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const token of tokens) {
    if (!token) {
      continue;
    }
    if (wholeTerm) {
      ranges.push(...glossaryTermRanges(text, token));
      continue;
    }
    let from = 0;
    while (from < text.length) {
      const index = text.indexOf(token, from);
      if (index < 0) {
        break;
      }
      ranges.push({ start: index, end: index + token.length });
      from = index + token.length;
    }
  }
  return ranges.toSorted((first, second) => first.start - second.start);
}

/**
 * How preview text marks its highlighted terms: a QA issue's terms as a warning or a failure, or
 * the string's glossary terms in its source.
 */
export type ContentEditorPreviewHighlightStatus = "warn" | "fail" | "glossary";

function qaHighlightClassName(status: "warn" | "fail" = "warn") {
  return cn(
    "box-decoration-clone rounded-sm",
    status === "fail" ? "bg-destructive-muted" : "bg-warning-muted",
  );
}

function renderHighlightedPlainText(
  text: string,
  tokens: string[],
  status: ContentEditorPreviewHighlightStatus,
  keyPrefix: string,
  wholeTerm: boolean,
) {
  const ranges = highlightRangesForTokens(text, tokens, wholeTerm);
  if (ranges.length === 0) {
    return text;
  }

  const parts: Array<{ key: string; text: string; highlighted: boolean }> = [];
  let cursor = 0;
  ranges.forEach((range, index) => {
    if (range.start < cursor) {
      return;
    }
    if (cursor < range.start) {
      parts.push({
        key: `${keyPrefix}-text-${cursor}`,
        text: text.slice(cursor, range.start),
        highlighted: false,
      });
    }
    parts.push({
      key: `${keyPrefix}-mark-${index}`,
      text: text.slice(range.start, range.end),
      highlighted: true,
    });
    cursor = range.end;
  });
  if (cursor < text.length) {
    parts.push({
      key: `${keyPrefix}-text-${cursor}`,
      text: text.slice(cursor),
      highlighted: false,
    });
  }

  return parts.map((part) =>
    part.highlighted ? (
      status === "glossary" ? (
        <mark
          key={part.key}
          data-glossary-term="true"
          className="box-decoration-clone rounded-sm bg-info-muted text-inherit"
        >
          {part.text}
        </mark>
      ) : (
        <mark key={part.key} data-qa-highlight="true" className={qaHighlightClassName(status)}>
          {part.text}
        </mark>
      )
    ) : (
      <Text tagName="span" size="inherit" key={part.key}>
        {part.text}
      </Text>
    ),
  );
}

/** Markup shows as a short chip, so hovering it gives the tag as written. */
function ContentEditorMessageTokenChip({
  token,
  text,
}: {
  token: ContentEditorMessageToken;
  text: string;
}) {
  const chip = (
    <span
      className={cn(
        "rounded-md border px-1 py-0.5 font-mono text-[0.9em] in-data-[density=compact]:text-xs",
        contentEditorMessageTokenToneClass(tokenVisualKind(token)),
      )}
    >
      {text}
    </span>
  );
  if (token.kind !== "markup") return chip;
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <TooltipContent>{token.literal}</TooltipContent>
    </Tooltip>
  );
}

function ContentEditorMessageFormatParts({
  message,
  companionMessage,
  placeholderPatterns,
  highlightTokens,
  highlightStatus,
  highlightWholeTerm,
}: {
  message: string;
  companionMessage?: string;
  placeholderPatterns?: readonly string[];
  highlightTokens: string[];
  highlightStatus: ContentEditorPreviewHighlightStatus;
  highlightWholeTerm: boolean;
}) {
  const analysis = analyzeCatMessageFormat(message, { placeholderPatterns });
  const displayMessage = analysis.message;
  const ranges = analysis.tokens
    .filter(
      (token) =>
        token.kind !== "pound" &&
        !isStructuralMarkdownMarkupToken(token, message, companionMessage),
    )
    .toSorted((first, second) => first.start - second.start)
    .reduce<ContentEditorMessageToken[]>((items, token) => {
      const previous = items.at(-1);
      if (previous && token.start < previous.end) {
        return items;
      }
      return [...items, token];
    }, []);

  if (ranges.length === 0) {
    return renderHighlightedPlainText(
      displayMessage,
      highlightTokens,
      highlightStatus,
      "plain",
      highlightWholeTerm,
    );
  }

  let cursor = 0;
  const parts: Array<{ text: string; token?: ContentEditorMessageToken; key: string }> = [];
  ranges.forEach((token) => {
    if (cursor < token.start) {
      parts.push({ key: `text-${cursor}`, text: displayMessage.slice(cursor, token.start) });
    }
    parts.push({
      key: token.id,
      text:
        token.kind === "markup"
          ? (token.displayLabel ?? token.name)
          : displayMessage.slice(token.start, token.end),
      token,
    });
    cursor = token.end;
  });

  if (cursor < displayMessage.length) {
    parts.push({ key: `text-${cursor}`, text: displayMessage.slice(cursor) });
  }

  return parts.map((part) =>
    part.token ? (
      <ContentEditorMessageTokenChip key={part.key} token={part.token} text={part.text} />
    ) : (
      <Text tagName="span" size="inherit" key={part.key}>
        {renderHighlightedPlainText(
          part.text,
          highlightTokens,
          highlightStatus,
          part.key,
          highlightWholeTerm,
        )}
      </Text>
    ),
  );
}

export function ContentEditorMessagePreview({
  message,
  companionMessage,
  className,
  placeholderPatterns,
  highlightTokens = [],
  highlightStatus = "warn",
  highlightWholeTerm = false,
}: {
  message: string;
  companionMessage?: string;
  className?: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  highlightTokens?: string[];
  highlightStatus?: ContentEditorPreviewHighlightStatus;
  highlightWholeTerm?: boolean;
}) {
  const markdown = useMemo(() => {
    if (!shouldUseMarkdownCatDisplay(message, companionMessage)) {
      return null;
    }
    return markdownDisplayModel(message, companionMessage);
  }, [companionMessage, message]);
  const displayMessage = useMemo(
    () => formatMarkdownMarkupForDisplay(message, companionMessage),
    [companionMessage, message],
  );

  const officeLines = useMemo(() => officeRunDisplayLines(message), [message]);

  if (officeLines) {
    return (
      <span className={cn("block whitespace-pre-wrap", className)}>
        {officeLines.map((line, index) => (
          <Text tagName="span" key={index} display="block" size="inherit">
            {renderHighlightedPlainText(
              line,
              highlightTokens,
              highlightStatus,
              `office-run-${index}`,
              highlightWholeTerm,
            )}
          </Text>
        ))}
      </span>
    );
  }

  if (markdown) {
    return (
      <span className={className}>
        {markdown.spans.map((span, index) =>
          span.type === "link" ? (
            <Tooltip key={`link-${index}`}>
              <TooltipTrigger
                render={
                  <a
                    href={span.href || undefined}
                    className="text-primary underline"
                    onClick={(event) => event.preventDefault()}
                  />
                }
              >
                <ContentEditorMessageFormatParts
                  message={span.label}
                  companionMessage={companionMessage}
                  placeholderPatterns={placeholderPatterns}
                  highlightTokens={highlightTokens}
                  highlightStatus={highlightStatus}
                  highlightWholeTerm={highlightWholeTerm}
                />
              </TooltipTrigger>
              <TooltipContent>{span.href}</TooltipContent>
            </Tooltip>
          ) : (
            <Text tagName="span" size="inherit" key={`text-${index}`}>
              <ContentEditorMessageFormatParts
                message={span.text}
                companionMessage={companionMessage}
                placeholderPatterns={placeholderPatterns}
                highlightTokens={highlightTokens}
                highlightStatus={highlightStatus}
                highlightWholeTerm={highlightWholeTerm}
              />
            </Text>
          ),
        )}
      </span>
    );
  }

  return (
    <span className={className}>
      <ContentEditorMessageFormatParts
        message={displayMessage}
        placeholderPatterns={placeholderPatterns}
        highlightTokens={highlightTokens}
        highlightStatus={highlightStatus}
        highlightWholeTerm={highlightWholeTerm}
      />
    </span>
  );
}

export function ContentEditorIcuStructureSummary({
  blocks,
}: {
  blocks: ContentEditorIcuBlockSummary[];
}) {
  if (blocks.length === 0) {
    return null;
  }

  return (
    <Box
      borderRadius="panel"
      border="standard"
      background="muted"
      paddingX="1.5u"
      paddingY="1u"
      display="flex"
      flexDirection="column"
      spacing="1u"
    >
      <Text size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...contentEditorTargetEditorMessages.icuStructure} />
      </Text>
      <List spacing="1u">
        {blocks.map((block) => (
          <Rows tagName="li" key={block.id} spacing="0.5u">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-muted-foreground">
              <FormattedMessage
                {...contentEditorTargetEditorMessages.icuBlockSummary}
                values={{
                  arg: (
                    <span
                      className={cn(
                        "rounded-md border px-1.5 py-0.5 text-foreground",
                        contentEditorMessageTokenToneClass("icu"),
                      )}
                    >
                      {block.arg}
                    </span>
                  ),
                  type: block.type,
                }}
              />
            </div>
            <Row spacing="0.5u" wrap="wrap" constrainChildren={false}>
              {block.options.map((option) => (
                <Box
                  tagName="span"
                  key={option}
                  borderRadius="standard"
                  border="standard"
                  background="canvas"
                  paddingX="1u"
                  paddingY="0.25u"
                  display="flex"
                >
                  <Text tagName="span" font="mono" size="xxsmall" tone="subtlest">
                    {option}
                  </Text>
                </Box>
              ))}
            </Row>
          </Rows>
        ))}
      </List>
    </Box>
  );
}

export function ContentEditorTargetEditor({
  sourceText,
  sourcePath,
  value,
  maxLength,
  disabled = false,
  compact = false,
  bare = false,
  inline = false,
  autoFocus = false,
  ariaLabel,
  highlightTokens,
  highlightStatus = "warn",
  highlightWholeTerm = false,
  messageFormat,
  placeholderPatterns,
  completion,
  onChange,
}: {
  sourceText: string;
  sourcePath?: string;
  value: string;
  maxLength?: number;
  messageFormat?: MessageFormat | null;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: readonly string[];
  disabled?: boolean;
  compact?: boolean;
  /**
   * Edits in the grid cell itself: the cell's text size and line height, no box, no count
   * and no token chips, so the row keeps its height (Compact rows).
   */
  bare?: boolean;
  inline?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  highlightTokens?: string[];
  highlightStatus?: "warn" | "fail";
  highlightWholeTerm?: boolean;
  /** Offers words that finish the one being typed. */
  completion?: WordCompletionSource;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const valueRef = useRef(value);
  valueRef.current = value;
  const markdownMode =
    inferSupportedDocumentTranslationFileFormat(sourcePath ?? "") !== "txt" &&
    canUseMarkdownCatEditor(value, sourceText);
  const headingLiteral = useMemo(
    () => sourceHeadingIdLiteral(sourceText, value),
    [sourceText, value],
  );
  const sourceTextRef = useRef(sourceText);
  sourceTextRef.current = sourceText;
  const headingLiteralRef = useRef(headingLiteral);
  headingLiteralRef.current = headingLiteral;
  const markdownModeRef = useRef(markdownMode);
  markdownModeRef.current = markdownMode;
  const highlightRef = useRef({
    tokens: highlightTokens ?? [],
    status: highlightStatus,
    wholeTerm: highlightWholeTerm,
  });
  highlightRef.current = {
    tokens: highlightTokens ?? [],
    status: highlightStatus,
    wholeTerm: highlightWholeTerm,
  };
  const placeholderPatternsRef = useRef(placeholderPatterns);
  placeholderPatternsRef.current = placeholderPatterns;
  const sourceAnalysis = useMemo(
    () => analyzeCatMessageFormat(sourceText, { messageFormat, placeholderPatterns }),
    [messageFormat, placeholderPatterns, sourceText],
  );
  const targetAnalysis = useMemo(
    () =>
      // A link with its own address is saved as Markdown, and still counts as the source's link.
      analyzeCatMessageFormat(recoverMarkdownMarkupTokens(sourceText, value) ?? value, {
        messageFormat,
        placeholderPatterns,
      }),
    [messageFormat, placeholderPatterns, sourceText, value],
  );
  const parityIssues = useMemo(
    () => compareCatMessageFormats(sourceAnalysis, targetAnalysis),
    [sourceAnalysis, targetAnalysis],
  );
  const missingTokens = useMemo(
    () => missingCatMessageTokensFromAnalysis(sourceAnalysis, targetAnalysis),
    [sourceAnalysis, targetAnalysis],
  );
  const targetSignatures = useMemo(() => presentTokenSignatures(targetAnalysis), [targetAnalysis]);
  const officeLayout = useMemo(() => officeRunLayout(sourceText), [sourceText]);
  const officeRunMode = useMemo(() => {
    if (!officeLayout || markdownMode) {
      return false;
    }
    const cleaned = stripLeakedInternalMarkupFromStoredMessage(value);
    if (!cleaned.trim()) {
      return true;
    }
    return splitOfficeTarget(value, officeLayout) !== null;
  }, [officeLayout, markdownMode, value]);
  const officeRunLines = useMemo(() => {
    if (!officeLayout) {
      return null;
    }
    const cleaned = stripLeakedInternalMarkupFromStoredMessage(value);
    if (!cleaned.trim()) {
      return officeLayout.runs.map(() => "");
    }
    return splitOfficeTarget(value, officeLayout);
  }, [officeLayout, value]);
  const officeLayoutRef = useRef<OfficeRunLayout | null>(null);
  officeLayoutRef.current = officeRunMode ? officeLayout : null;
  officeRunKeyboardRef.current = () => officeRunMode;

  const sourceTokens = sourceAnalysis.tokens.filter(
    (token) => token.kind !== "pound" && !isStructuralMarkdownMarkupToken(token, sourceText, value),
  );
  const characterCount = markdownMode
    ? markdownDisplayModel(value, sourceText).visibleText.length
    : stripInternalMarkupSentinels(value).length;
  const isOverMaxLength = maxLength !== undefined && characterCount > maxLength;

  function editorContentFromValue(): JSONContent {
    if (markdownMode) {
      return markdownDisplayDocFromModel(
        markdownDisplayModel(stripLeakedInternalMarkupFromStoredMessage(value), sourceText),
      ) as JSONContent;
    }
    if (officeRunMode && officeRunLines) {
      return officeRunDocFromLines(officeRunLines.map((line) => line.trim())) as JSONContent;
    }
    return textDocFromValue(stripLeakedInternalMarkupFromStoredMessage(value)) as JSONContent;
  }

  function persistedEditorValue(activeEditor: NonNullable<ReturnType<typeof useEditor>>) {
    const layout = officeLayoutRef.current;
    if (layout && officeRunKeyboardRef.current()) {
      return stripLeakedInternalMarkupFromStoredMessage(
        joinOfficeTarget(serializeOfficeRunDoc(activeEditor.state.doc), layout),
      );
    }
    if (!markdownModeRef.current) {
      return stripLeakedInternalMarkupFromStoredMessage(editorText(activeEditor));
    }
    return stripLeakedInternalMarkupFromStoredMessage(
      persistMarkdownCatTarget(
        sourceTextRef.current,
        serializeMarkdownEditorDoc(activeEditor.getJSON()),
        headingLiteralRef.current,
      ),
    );
  }

  const completionListId = useId();
  const getVocabulary = useWordVocabulary(completion, sourceTokens);

  const editor = useEditor({
    extensions: [
      ...contentEditorTargetEditorExtensions,
      createWordCompletionExtension({ listId: completionListId, getVocabulary }),
      createCatMessageFormatExtension(() => placeholderPatternsRef.current),
      createQaHighlightExtension(() => highlightRef.current),
    ],
    content: editorContentFromValue(),
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor: activeEditor }) => {
      const nextValue = persistedEditorValue(activeEditor);
      // Ignore no-op updates (e.g. mount/focus round-trips) so focusing a loaded
      // translation does not mark the segment as an unsaved draft.
      if (nextValue === valueRef.current) {
        return;
      }
      onChange(nextValue);
    },
    editorProps: {
      attributes: {
        class: cn(
          bare
            ? // Wraps like the source beside it; the grid row grows with it.
              "min-h-(--editor-line-height) text-(length:--editor-font-size) leading-(--editor-line-height) text-foreground focus:outline-none"
            : compact
              ? "min-h-8 px-3 py-1.5 text-sm leading-snug text-foreground focus:outline-none"
              : "min-h-36 px-4 py-4 text-lg leading-relaxed text-foreground focus:outline-none md:text-lg",
          "whitespace-pre-wrap break-words",
        ),
        role: "textbox",
        // Follows the translation: right to left for Arabic or Hebrew, as the plural boxes do.
        dir: "auto",
        "aria-label":
          ariaLabel ?? intl.formatMessage(contentEditorTargetEditorMessages.targetTranslationAria),
        "data-placeholder": intl.formatMessage(contentEditorTargetEditorMessages.targetPlaceholder),
        autocapitalize: "off",
        autocomplete: "off",
        autocorrect: "off",
        spellcheck: "false",
      },
    },
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    editor.setEditable(!disabled);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    if (persistedEditorValue(editor) === value) {
      return;
    }

    editor.commands.setContent(editorContentFromValue(), { emitUpdate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what `editorContentFromValue` reads
  }, [editor, markdownMode, officeRunLines, officeRunMode, sourceText, value]);

  useEffect(() => {
    if (autoFocus && editor) editor.commands.focus("end");
  }, [autoFocus, editor]);

  useEffect(() => {
    // Redraw placeholder chips when the file's patterns load or change.
    if (editor && !editor.isDestroyed) {
      editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
    }
  }, [editor, placeholderPatterns]);

  useEffect(() => {
    if (!editor || disabled) {
      return;
    }

    const insert = (text: string) => {
      if (!editor.isEditable) {
        return false;
      }
      editor.chain().focus().insertContent(text).run();
      return true;
    };

    const unregister = registerContentEditorTargetInsert(insert);
    const onFocus = () => markContentEditorTargetInsertFocused(insert);
    editor.on("focus", onFocus);
    return () => {
      editor.off("focus", onFocus);
      unregister();
    };
  }, [disabled, editor]);

  const highlightTokenKey = (highlightTokens ?? []).join("\0");

  useEffect(() => {
    if (!editor) {
      return;
    }

    editor.view.dispatch(editor.state.tr.setMeta("contentEditorQaHighlights", highlightTokenKey));
  }, [editor, highlightStatus, highlightTokenKey, highlightWholeTerm]);

  function insertToken(token: ContentEditorMessageToken) {
    if (!editor || disabled) {
      return;
    }

    editor
      .chain()
      .focus()
      .insertContent(token.literal || tokenLabel(token))
      .run();
  }

  // Shown at zero too: a line that appears on the first keystroke would push the row down.
  const showCharacterCount = !inline;
  const characterCountLabel = showCharacterCount ? (
    <ContentEditorCharacterMeter
      count={characterCount}
      maxLength={maxLength}
      variant={bare ? "inline" : "compact"}
    />
  ) : null;

  return (
    <div className={cn(!compact && "space-y-2")}>
      <div
        className={cn(
          bare
            ? // An outline, so marking the cell as being edited moves nothing.
              // oxlint-disable-next-line hyperlocalise/no-outset-state-indicators -- It marks the open cell, and its text has no padding to hold a line.
              "rounded-xs bg-background outline-1 outline-offset-2 outline-ring/60 focus-within:outline-ring aria-invalid:outline-destructive"
            : compact
              ? "overflow-hidden rounded-lg border border-border bg-background transition-colors"
              : "rounded-2xl border border-border bg-background shadow-resting transition-colors",
          !bare &&
            "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50",
          "[&_.cat-mf-token]:rounded-md [&_.cat-mf-token]:px-1 [&_.cat-mf-token]:py-0.5 [&_.cat-mf-token]:font-mono [&_.cat-mf-token]:text-[0.9em] in-data-[density=compact]:[&_.cat-mf-token]:text-xs",
          // Collapse raw HL*PH sentinel glyphs; ::before paints the short MD#n / HT#n / LQ#n chip.
          "[&_.cat-mf-token.cat-mf-markup-chip]:text-[0px] [&_.cat-mf-token.cat-mf-markup-chip]:leading-none",
          "[&_.cat-mf-markup-chip::before]:content-[attr(data-cat-label)] [&_.cat-mf-markup-chip::before]:text-sm",
          "[&_.cat-mf-markup-chip::before]:font-mono [&_.cat-mf-markup-chip::before]:leading-normal",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:text-muted-foreground",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:float-left",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:h-0",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none",
          disabled && "opacity-60",
        )}
        aria-invalid={parityIssues.length > 0 || isOverMaxLength}
      >
        {editor ? (
          <>
            <EditorContent editor={editor} />
            {completion && !disabled ? (
              <WordCompletionList editor={editor} listId={completionListId} />
            ) : null}
          </>
        ) : (
          <div
            className={cn(
              "text-muted-foreground",
              bare
                ? "min-h-(--editor-line-height)"
                : compact
                  ? "min-h-8 px-3 py-1.5 text-sm"
                  : "min-h-36 px-4 py-4 text-lg",
            )}
          />
        )}
        {compact && characterCountLabel ? (
          <Box
            display="flex"
            alignX="end"
            border="top"
            borderTone="faint"
            paddingX="1.5u"
            paddingY="0.5u"
          >
            {characterCountLabel}
          </Box>
        ) : null}
      </div>

      {!compact && characterCountLabel ? (
        <Box display="flex" alignX="end" paddingX="0.5u">
          {characterCountLabel}
        </Box>
      ) : null}

      {sourceTokens.length > 0 && !inline && !officeRunMode ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Box
            tagName="span"
            paddingEnd="0.5u"
            textSize="xsmall"
            textWeight="medium"
            textTone="subtle"
          >
            <FormattedMessage {...contentEditorTargetEditorMessages.requiredTokens} />
          </Box>
          {sourceTokens.map((token) => {
            const isMissing = missingTokens.some((missingToken) => missingToken.id === token.id);
            const isPresent = targetSignatures.has(contentEditorMessageTokenSignature(token));

            return (
              <Button
                key={token.id}
                variant="outline"
                size="xs"
                onClick={() => insertToken(token)}
                disabled={disabled}
                className={cn(
                  "rounded-full font-mono",
                  isMissing && contentEditorMessageTokenMissingClass,
                  isPresent && !isMissing && "text-muted-foreground",
                )}
              >
                {tokenLabel(token)}
              </Button>
            );
          })}
        </Row>
      ) : null}
    </div>
  );
}
