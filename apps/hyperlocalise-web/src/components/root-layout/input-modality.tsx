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
import { useEffect } from "react";

/**
 * Marks the document while the keyboard was used last, so that `globals.css` can show the result of
 * a shortcut or a link opened with Enter at once, without a view transition. Mount once.
 */
export function InputModality() {
  useEffect(() => {
    const { dataset } = document.documentElement;
    const onKeyDown = () => {
      dataset.inputModality = "keyboard";
    };
    const onPointerDown = () => {
      delete dataset.inputModality;
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      delete dataset.inputModality;
    };
  }, []);
  return null;
}
