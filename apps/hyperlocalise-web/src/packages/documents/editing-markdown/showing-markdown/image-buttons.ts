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
import { useEffect, useMemo, type RefObject } from "react";
import type { Editor, Extensions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";

import { markdownBaseExtensions } from "./markdown-extensions";

/** A picture that someone opened from the text. */
export type OpenedImage = { src: string; alt: string };

/**
 * The extensions of the reading view, with each picture as a button. The label is read when a
 * picture is drawn, so a new language does not make a new view.
 */
export function useImageButtonExtensions(
  enabled: boolean,
  getLabel: (alt: string) => string,
): Extensions {
  return useMemo(() => {
    if (!enabled) {
      return markdownBaseExtensions;
    }
    const ImageButton = Image.extend({
      renderHTML({ node, HTMLAttributes }) {
        return [
          "img",
          {
            ...HTMLAttributes,
            role: "button",
            tabindex: "0",
            "aria-haspopup": "dialog",
            "aria-label": getLabel(typeof node.attrs.alt === "string" ? node.attrs.alt : ""),
          },
        ];
      },
    }).configure({ inline: false, allowBase64: false });
    // The empty line after an image is for typing there, which nobody does here.
    const WithoutLastLine = StarterKit.configure({ trailingNode: false });
    return markdownBaseExtensions.map((extension) => {
      if (extension.name === ImageButton.name) return ImageButton;
      return extension.name === WithoutLastLine.name ? WithoutLastLine : extension;
    }) as Extensions;
  }, [enabled, getLabel]);
}

/** Opens the picture someone clicks, or presses Enter or Space on. */
export function useImageButtons(
  wrapperRef: RefObject<HTMLElement | null>,
  editor: Editor | null,
  onOpen: ((image: OpenedImage) => void) | null,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!editor || !wrapper || !onOpen) {
      return;
    }
    const open = (event: MouseEvent | KeyboardEvent) => {
      if (!(event.target instanceof HTMLImageElement)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onOpen({ src: event.target.currentSrc || event.target.src, alt: event.target.alt });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        open(event);
      }
    };
    wrapper.addEventListener("click", open, true);
    wrapper.addEventListener("keydown", onKeyDown, true);
    return () => {
      wrapper.removeEventListener("click", open, true);
      wrapper.removeEventListener("keydown", onKeyDown, true);
    };
  }, [editor, onOpen, wrapperRef]);
}
