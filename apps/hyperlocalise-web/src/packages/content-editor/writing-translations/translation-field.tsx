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
import { useEffect, useId, useImperativeHandle, useMemo, useRef, type RefObject } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Extension, type Extensions, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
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
  sourceHeadingIdLiteral,
} from "@/packages/strings/showing-messages/markdown-display";
import { stripLeakedInternalMarkupFromStoredMessage } from "@/packages/strings/showing-messages/internal-markup";
import {
  joinOfficeTarget,
  officeRunDocFromLines,
  officeRunLayout,
  serializeOfficeRunDoc,
  splitOfficeTarget,
  type OfficeRunLayout,
} from "@/packages/strings/showing-messages/office-runs";
import { recoverMarkdownMarkupTokens } from "@/packages/strings/showing-messages/markdown-markup";
import {
  analyzeCatMessageFormat,
  contentEditorMessageTokenSignature,
  compareCatMessageFormats,
  missingCatMessageTokensFromAnalysis,
  type ContentEditorMessageAnalysis,
  type ContentEditorMessageToken,
} from "@/packages/strings/showing-messages/message-format";
import { messageChipTones } from "@/components/ui/message-chip";
import {
  highlightRangesForTokens,
  qaHighlightClassName,
} from "@/packages/strings/showing-messages/message-preview";
import {
  messageChips,
  unmatchedChips,
  type MessageTextChip,
} from "@/packages/strings/showing-messages/message-chips";
import { hiddenCharacterMessages } from "@/packages/strings/showing-messages/hidden-characters.messages";
import {
  hiddenCharacterRanges,
  type HiddenCharacterKind,
} from "@/packages/strings/showing-messages/hidden-characters";
import { searchMatchClassName, useSearchMatcher } from "@/components/ui/search-match";
import type { SearchMatcher } from "@/components/ui/search-match-ranges";
import { useShowSpaces } from "@/packages/strings/showing-messages/hidden-character-marks";
import {
  CharactersLeft,
  ContentEditorCharacterMeter,
} from "@/packages/strings/describing-strings/character-meter";
import { stringLength } from "@/packages/strings/describing-strings/length-limit";
import { overLimitMarkClassName } from "@/packages/strings/showing-messages/over-limit-mark";
import { countRunes } from "@/lib/qa/count-runes";
import {
  lastCharactersStart,
  translationLength,
} from "@/packages/strings/describing-strings/translation-length";
import {
  markContentEditorTargetInsertFocused,
  registerContentEditorTargetInsert,
} from "@/packages/content-editor/inserting-characters/target-insert";
import type { InsertSpokenText } from "@/packages/content-editor/dictating-translations/dictation";
import { fitSpokenText } from "@/packages/content-editor/dictating-translations/spoken-text";
import { contentEditorTargetEditorMessages } from "./translation-field.messages";
import { createWordCompletionExtension } from "@/packages/content-editor/writing-translations/completing-words/word-completion-extension";
import { createLetterCaseExtension } from "@/packages/content-editor/writing-translations/changing-case/letter-case-extension";
import {
  createInsertTagsExtension,
  runTagCommand,
  type TagContext,
} from "@/packages/content-editor/writing-translations/inserting-tags/insert-tags-extension";
import {
  insertablePieces,
  missingTags,
  tagRanges,
} from "@/packages/content-editor/writing-translations/inserting-tags/source-pieces";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { WordCompletionList } from "@/packages/content-editor/writing-translations/completing-words/word-completion-list";
import { useWordVocabulary } from "./word-completion-source";
import { type WordCompletionSource } from "./word-completion-source";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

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

function chipClassName(chip: MessageTextChip, isUnmatched: boolean) {
  return cn(
    "cat-mf-token",
    chip.markup && "cat-mf-markup-chip",
    messageChipTones[isUnmatched ? "problem" : chip.kind],
  );
}

function decorationRangesForToken(
  textRanges: Array<{ offsetStart: number; offsetEnd: number; posStart: number }>,
  token: { start: number; end: number },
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
                  decorationRangesForToken(textRanges, range).map(({ from, to }) =>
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

/** Marks the letters after the character limit, up to the end of the text. */
function createOverLimitExtension(
  getLimit: () => { maxLength: number | undefined; uncounted: number },
) {
  return Extension.create({
    name: "contentEditorOverLimit",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("contentEditorOverLimit"),
          props: {
            decorations({ doc }) {
              const { maxLength, uncounted } = getLimit();
              const text = documentSearchText(doc);
              // The code of a plural is longer than what people see, so its last letters say nothing.
              if (!maxLength || translationLength(text) !== countRunes(text)) {
                return DecorationSet.empty;
              }
              const over = countRunes(text) + uncounted - maxLength;
              if (over <= 0) {
                return DecorationSet.empty;
              }
              const range = { start: lastCharactersStart(text, over), end: text.length };
              return DecorationSet.create(
                doc,
                decorationRangesForToken(contentEditorTextOffsetRanges(doc), range).map(
                  ({ from, to }) =>
                    Decoration.inline(from, to, {
                      class: overLimitMarkClassName,
                      "data-over-limit": "",
                    }),
                ),
              );
            },
          },
        }),
      ];
    },
  });
}

function createCatMessageFormatExtension(
  getContext: () => { source: string; placeholderPatterns: readonly string[] | undefined },
) {
  return Extension.create({
    name: "contentEditorMessageFormatDecorations",
    addProseMirrorPlugins() {
      let previousDocument: unknown;
      let previousSource: string | undefined;
      let previousPatterns: readonly string[] | undefined;
      let previousDecorations = DecorationSet.empty;
      return [
        new Plugin({
          key: new PluginKey("contentEditorMessageFormatDecorations"),
          props: {
            decorations(state) {
              const { source, placeholderPatterns } = getContext();
              if (
                state.doc === previousDocument &&
                source === previousSource &&
                placeholderPatterns === previousPatterns
              ) {
                return previousDecorations;
              }
              const textRanges = contentEditorTextOffsetRanges(state.doc);
              const text = documentSearchText(state.doc);
              const message = messageChips(text, { placeholderPatterns });
              const unmatched = source.trim()
                ? unmatchedChips(message, messageChips(source, { placeholderPatterns }))
                : new Set<MessageTextChip>();
              const decorations = message.chips.flatMap((chip) =>
                decorationRangesForToken(textRanges, chip).map(({ from, to }) =>
                  Decoration.inline(from, to, {
                    class: chipClassName(chip, unmatched.has(chip)),
                    ...(chip.markup ? { "data-cat-label": chip.label } : {}),
                  }),
                ),
              );

              // A mistake in the message syntax, such as a brace that is never closed.
              const { parseError } = message;
              if (
                parseError &&
                !message.chips.some(
                  (chip) => chip.start < parseError.end && parseError.start < chip.end,
                )
              ) {
                decorationRangesForToken(textRanges, parseError).forEach(({ from, to }) => {
                  decorations.push(
                    Decoration.inline(from, to, {
                      class: cn("cat-mf-error rounded-md", messageChipTones.problem),
                    }),
                  );
                });
              }

              previousDocument = state.doc;
              previousSource = source;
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

/** For a line break inside a paragraph, which Shift+Enter makes. It has no text to mark. */
function lineBreakMark(view: EditorView) {
  const mark = view.dom.ownerDocument.createElement("span");
  mark.dataset.hiddenCharacter = "lineBreak";
  return mark;
}

/**
 * Marks the characters that people can't see, such as non-breaking spaces. `globals.css` draws the
 * marks over the text, so they move nothing and are never part of the translation.
 */
function createHiddenCharactersExtension(
  getContext: () => {
    showSpaces: boolean;
    locale: string;
    nameOf: (kind: HiddenCharacterKind) => string;
  },
) {
  return Extension.create({
    name: "contentEditorHiddenCharacters",
    addProseMirrorPlugins() {
      let previousDocument: ProseMirrorNode | undefined;
      let previousShowSpaces: boolean | undefined;
      let previousDecorations = DecorationSet.empty;
      return [
        new Plugin({
          key: new PluginKey("contentEditorHiddenCharacters"),
          props: {
            decorations({ doc }) {
              const { showSpaces, locale, nameOf } = getContext();
              if (doc === previousDocument && showSpaces === previousShowSpaces) {
                return previousDecorations;
              }
              const decorations: Decoration[] = [];
              doc.descendants((node, pos) => {
                hiddenCharacterRanges(node.text ?? "", { showSpaces, locale }).forEach(
                  ({ start, end, kind }) => {
                    decorations.push(
                      Decoration.inline(pos + start, pos + end, {
                        "data-hidden-character": kind,
                        title: nameOf(kind),
                      }),
                    );
                  },
                );
                if (showSpaces && node.type.name === "hardBreak") {
                  decorations.push(Decoration.widget(pos, lineBreakMark, { side: -1 }));
                }
              });
              if (showSpaces) {
                // Each line is a paragraph, and the last one doesn't end in a line break.
                doc.forEach((line, pos, index) => {
                  if (index < doc.childCount - 1) {
                    decorations.push(
                      Decoration.node(pos, pos + line.nodeSize, {
                        "data-hidden-line-break": line.childCount === 0 ? "empty" : "text",
                      }),
                    );
                  }
                });
              }
              previousDocument = doc;
              previousShowSpaces = showSpaces;
              previousDecorations = DecorationSet.create(doc, decorations);
              return previousDecorations;
            },
          },
        }),
      ];
    },
  });
}

/** Marks what the search found, as it is marked in the rows that are not open. */
function createSearchMatchExtension(getMatcher: () => SearchMatcher | null) {
  return Extension.create({
    name: "contentEditorSearchMatches",
    addProseMirrorPlugins() {
      let previousDocument: ProseMirrorNode | undefined;
      let previousMatcher: SearchMatcher | null = null;
      let previousDecorations = DecorationSet.empty;
      return [
        new Plugin({
          key: new PluginKey("contentEditorSearchMatches"),
          props: {
            decorations({ doc }) {
              const matcher = getMatcher();
              if (doc === previousDocument && matcher === previousMatcher) {
                return previousDecorations;
              }
              const decorations: Decoration[] = [];
              if (matcher) {
                doc.descendants((node, pos) => {
                  for (const { start, end } of matcher(node.text ?? "")) {
                    decorations.push(
                      Decoration.inline(pos + start, pos + end, {
                        "data-slot": "search-match",
                        class: searchMatchClassName,
                      }),
                    );
                  }
                });
              }
              previousDocument = doc;
              previousMatcher = matcher;
              previousDecorations = DecorationSet.create(doc, decorations);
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
  spokenTextRef,
  locale,
  onChange,
}: {
  /** The language of the translation. */
  locale: string;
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
  /** Gets what puts dictated text into the field, for a `DictateButton`. */
  spokenTextRef?: RefObject<InsertSpokenText | null>;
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
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const placeholderPatternsRef = useRef(placeholderPatterns);
  placeholderPatternsRef.current = placeholderPatterns;
  const showSpaces = useShowSpaces();
  const searchMatcher = useSearchMatcher();
  const searchMatcherRef = useRef(searchMatcher);
  searchMatcherRef.current = searchMatcher;
  const hiddenCharactersRef = useRef({ showSpaces, locale });
  hiddenCharactersRef.current = { showSpaces, locale };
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
  const characterCount = stringLength(value, messageFormat);
  // The limit also counts what the field doesn't show, such as the address of a Markdown link.
  const shownText = markdownMode
    ? markdownDisplayModel(value, sourceText).visibleText
    : officeRunMode && officeRunLines
      ? officeRunLines.join("\n")
      : null;
  const uncounted = shownText === null ? 0 : characterCount - countRunes(shownText);
  const limitRef = useRef({ maxLength, uncounted });
  limitRef.current = { maxLength, uncounted };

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

  /** The tags, placeholders and numbers of the source that people place in this field. */
  function tagContext(targetText: string): TagContext {
    const source = sourceTextRef.current;
    const options = { placeholderPatterns: placeholderPatternsRef.current };
    return {
      sourceText: source,
      source: insertablePieces(source, options).filter(
        (piece) =>
          piece.kind !== "markup" ||
          !(
            // The field keeps the formatting of Office files in place, and shows links as links.
            officeRunKeyboardRef.current() ||
            isStructuralMarkdownMarkupToken(piece, source, targetText)
          ),
      ),
      targetText,
      options,
      getTextRanges: contentEditorTextOffsetRanges,
    };
  }

  const completionListId = useId();
  const getVocabulary = useWordVocabulary(completion, sourceTokens);

  const editor = useEditor({
    extensions: [
      ...contentEditorTargetEditorExtensions,
      createWordCompletionExtension({ listId: completionListId, getVocabulary }),
      createLetterCaseExtension({
        getOptions: () => ({
          locale: localeRef.current,
          placeholderPatterns: placeholderPatternsRef.current,
        }),
        getTextRanges: contentEditorTextOffsetRanges,
      }),
      createInsertTagsExtension((activeEditor) => tagContext(persistedEditorValue(activeEditor))),
      createCatMessageFormatExtension(() => ({
        source: sourceTextRef.current,
        placeholderPatterns: placeholderPatternsRef.current,
      })),
      createQaHighlightExtension(() => highlightRef.current),
      createOverLimitExtension(() => limitRef.current),
      createHiddenCharactersExtension(() => ({
        ...hiddenCharactersRef.current,
        nameOf: (kind) => intl.formatMessage(hiddenCharacterMessages[kind]),
      })),
      createSearchMatchExtension(() => searchMatcherRef.current),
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
        lang: contentLang(locale),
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
    // Redraw the chips when the source changes, or the file's patterns load or change, and the
    // hidden characters when people show or hide their spaces, the letters after a new limit, and
    // what a new search found.
    if (editor && !editor.isDestroyed) {
      editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
    }
  }, [editor, maxLength, placeholderPatterns, searchMatcher, showSpaces, sourceText, uncounted]);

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

  /** Until somebody puts the cursor in the field, dictated text goes to the end of it. */
  const wasFocusedRef = useRef(false);
  useEffect(() => {
    if (!editor) return;
    wasFocusedRef.current = editor.isFocused;
    const onFocus = () => {
      wasFocusedRef.current = true;
    };
    editor.on("focus", onFocus);
    return () => {
      editor.off("focus", onFocus);
    };
  }, [editor]);

  useImperativeHandle<InsertSpokenText | null, InsertSpokenText | null>(
    spokenTextRef,
    () =>
      editor && !disabled
        ? (spoken, { focus }) => {
            const { doc, selection, tr } = editor.state;
            const { $from, $to } = wasFocusedRef.current ? selection : Selection.atEnd(doc);
            const text = fitSpokenText({
              spoken,
              before: $from.parent.textBetween(0, $from.parentOffset),
              after: $to.parent.textBetween($to.parentOffset, $to.parent.content.size),
              sourceText: sourceTextRef.current,
              locale,
            });
            if (!text) return;
            tr.insertText(text, $from.pos, $to.pos);
            editor.view.dispatch(
              tr.setSelection(Selection.near(tr.doc.resolve($from.pos + text.length), -1)),
            );
            if (focus) editor.view.focus();
          }
        : null,
    [disabled, editor, locale],
  );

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

  function runTags(command: "insertAllTags" | "removeAllTags") {
    if (!editor || disabled) return;
    runTagCommand(editor.view, command, tagContext(persistedEditorValue(editor)));
    editor.view.focus();
  }

  const showsTokens = sourceTokens.length > 0 && !inline && !officeRunMode;
  const tags = showsTokens ? tagContext(value) : null;
  const hasMissingTags = tags !== null && missingTags(tags.source, value, tags.options).length > 0;
  const hasTags = tags !== null && tagRanges(value, tags.options).length > 0;
  const firstMissingToken = sourceTokens.find((token) =>
    missingTokens.some((missingToken) => missingToken.id === token.id),
  );

  // Shown at zero too: a line that appears on the first keystroke would push the row down.
  // A cell of All languages has no room for the line, and only says how much to cut.
  const characterCountLabel = !inline ? (
    <ContentEditorCharacterMeter count={characterCount} maxLength={maxLength} />
  ) : maxLength && characterCount > maxLength ? (
    <CharactersLeft count={characterCount} maxLength={maxLength} />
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
          "[&_.cat-mf-token]:rounded-md [&_.cat-mf-token]:border [&_.cat-mf-token]:mx-px [&_.cat-mf-token]:px-1 [&_.cat-mf-token]:py-px [&_.cat-mf-token]:font-mono [&_.cat-mf-token]:text-xs",
          // Collapse raw HL*PH sentinel glyphs; ::before paints the short MD#n / HT#n / LQ#n chip.
          "[&_.cat-mf-token.cat-mf-markup-chip]:text-[0px] [&_.cat-mf-token.cat-mf-markup-chip]:leading-none",
          "[&_.cat-mf-markup-chip::before]:content-[attr(data-cat-label)] [&_.cat-mf-markup-chip::before]:text-sm",
          "[&_.cat-mf-markup-chip::before]:font-mono [&_.cat-mf-markup-chip::before]:leading-normal",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:text-muted-foreground",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:float-start",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:h-0",
          "[&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none",
          // Only the box is grey. A locked translation stays dark, because people still read it.
          disabled && !bare && "bg-muted-opaque",
        )}
        aria-invalid={parityIssues.length > 0}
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

      {showsTokens ? (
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
                shape="pill"
                font="mono"
                tone={isMissing ? "warning" : isPresent ? "muted" : undefined}
              >
                {tokenLabel(token)}
                {token === firstMissingToken ? (
                  <ContentEditorShortcutHint shortcut="insertNextTag" />
                ) : null}
              </Button>
            );
          })}
          <Button
            variant="ghost"
            size="xs"
            onClick={() => runTags("insertAllTags")}
            disabled={disabled || !hasMissingTags}
            aria-label={intl.formatMessage(contentEditorTargetEditorMessages.insertAllTagsAria)}
          >
            <FormattedMessage {...contentEditorTargetEditorMessages.insertAllTags} />
            <ContentEditorShortcutHint shortcut="insertAllTags" placement="below" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => runTags("removeAllTags")}
            disabled={disabled || !hasTags}
            aria-label={intl.formatMessage(contentEditorTargetEditorMessages.removeAllTagsAria)}
          >
            <FormattedMessage {...contentEditorTargetEditorMessages.removeAllTags} />
            <ContentEditorShortcutHint shortcut="removeAllTags" placement="below" />
          </Button>
        </Row>
      ) : null}
    </div>
  );
}
