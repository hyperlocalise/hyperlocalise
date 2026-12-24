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
import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { mockValidateFormat } from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  completionKey,
  createCompletionPlugin,
  EMPTY,
  type CompletionState,
  type VariantId,
} from "./completion-plugin";
import { createDemoState, INTELLIGENCE, SEGMENTS } from "./demo-content";
import "./picker.css";
import { buildVocabulary } from "./suggest";
import { LIST_ID, ListVariant, StripVariant } from "./variants";

const VARIANTS: { id: VariantId; name: string }[] = [
  { id: "inline", name: "Inline" },
  { id: "list", name: "List" },
  { id: "strip", name: "Word bar" },
];
const ANNOUNCE_AFTER_MS = 600;

/** The string a field belongs to: the first one whose source is shown around the field. */
function vocabularyFor(field: HTMLElement) {
  for (let node = field.parentElement; node; node = node.parentElement) {
    const segment = SEGMENTS.find((item) => node.textContent?.includes(item.sourceText));
    if (segment)
      return buildVocabulary(segment.sourceText, segment.targetLocale, INTELLIGENCE[segment.id]);
  }
  return null;
}

function Stage({ variant }: { variant: VariantId }) {
  const root = useRef<HTMLDivElement>(null);
  const [initialState] = useState(createDemoState);
  const [active, setActive] = useState<{ view: EditorView; state: CompletionState } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // Adds the completion to the editor's own field from outside, so its code stays as it is.
  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const attach = () => {
      for (const field of container.querySelectorAll<HTMLElement>(".tiptap[role='textbox']")) {
        const editor = (field as HTMLElement & { editor?: Editor }).editor;
        if (!editor || editor.isDestroyed || field.closest("[data-cat-comment-input]")) continue;
        if (completionKey.get(editor.state)) continue;
        editor.registerPlugin(
          createCompletionPlugin({
            variant,
            getVocabulary: () => vocabularyFor(field),
            onChange: (view, state) => setActive({ view, state }),
          }),
          (plugin, plugins) => [plugin, ...plugins],
        );
        editor.commands.focus("end");
        // Also shows the suggestion when the browser keeps the focus elsewhere.
        editor.view.dispatch(editor.state.tr.setMeta(completionKey, { type: "refresh" }));
      }
    };
    attach();
    const observer = new MutationObserver(attach);
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [variant]);

  useEffect(() => {
    if (!active || active.view.isDestroyed) return;
    const { dom } = active.view;
    const { suggestions, index } = active.state;
    const word = suggestions[Math.max(index, 0)];
    dom.setAttribute("aria-autocomplete", variant === "inline" ? "inline" : "list");
    if (variant === "list" && word) {
      dom.setAttribute("aria-controls", LIST_ID);
      dom.setAttribute("aria-activedescendant", `${LIST_ID}-${index}`);
    } else {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    }
    const timer = setTimeout(
      () => setAnnouncement(word && variant !== "list" ? `${word.text}, Tab to insert` : ""),
      ANNOUNCE_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [active, variant]);

  const view = active && !active.view.isDestroyed ? active.view : null;
  const state = active?.state ?? EMPTY;
  return (
    <div ref={root} className="h-svh bg-background text-foreground">
      <ContentEditorWorkspaceContainer
        layoutPreset="sidebars"
        initialState={initialState}
        services={{ validateFormat: mockValidateFormat }}
        review={{ onApprove: async () => {} }}
      />
      {view && variant === "list" ? <ListVariant view={view} state={state} /> : null}
      {view && variant === "strip" ? <StripVariant view={view} state={state} /> : null}
      <VisuallyHidden>
        <span role="status">{announcement}</span>
      </VisuallyHidden>
    </div>
  );
}

function initialVariant() {
  const requested = Number(new URLSearchParams(location.search).get("v"));
  return requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0;
}

export function WordCompletionPrototype() {
  const [current, setCurrent] = useState(initialVariant);
  const [ready, setReady] = useState(false);
  const picker = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const item = picker.current?.querySelector<HTMLElement>("[data-active]");
      if (item) setHighlight({ left: item.offsetLeft, width: item.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current]);

  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
  }, []);

  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set("v", String(current + 1));
    try {
      history.replaceState(null, "", url);
    } catch {
      // A sandboxed page may not change its address; the picker works without it.
    }
  }, [current]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const number = Number.parseInt(event.key, 10);
      const total = VARIANTS.length;
      if (number >= 1 && number <= total) setCurrent(number - 1);
      else if (event.key === "ArrowRight") setCurrent((value) => (value + 1) % total);
      else if (event.key === "ArrowLeft") setCurrent((value) => (value - 1 + total) % total);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Stage key={current} variant={VARIANTS[current].id} />
      <nav
        ref={picker}
        className="proto-picker"
        aria-label="Prototype variants"
        data-ready={ready ? "" : undefined}
      >
        <span
          className="proto-picker-highlight"
          aria-hidden="true"
          style={{ width: highlight.width, transform: `translateX(${highlight.left}px)` }}
        />
        {VARIANTS.map((variant, index) => (
          <button
            key={variant.id}
            type="button"
            className="proto-picker-item"
            data-active={index === current ? "" : undefined}
            aria-current={index === current ? "true" : undefined}
            onClick={() => setCurrent(index)}
          >
            {variant.name}
          </button>
        ))}
      </nav>
    </>
  );
}
