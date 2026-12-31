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
import { useCallback, useRef } from "react";

type TextField = HTMLInputElement | HTMLTextAreaElement;

const NOT_TEXT = new Set(["button", "checkbox", "file", "hidden", "radio", "range", "submit"]);

/** Whether losing its text loses something. A search doesn't. */
function isTextField(target: EventTarget | null): target is TextField {
  if (target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    !NOT_TEXT.has(target.type) &&
    target.type !== "search" &&
    target.role !== "combobox"
  );
}

/**
 * Says whether people typed something in a form that isn't as it was before, without the form
 * telling its fields apart. `ref` goes on the form, and starts again when the form is new.
 */
export function useTypedText() {
  const before = useRef(new Map<TextField, string>());

  const ref = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    before.current = new Map();
    // React's own event of this name comes after the change.
    const remember = ({ target }: Event) => {
      if (isTextField(target) && !before.current.has(target)) {
        before.current.set(target, target.value);
      }
    };
    form.addEventListener("beforeinput", remember, true);
    return () => form.removeEventListener("beforeinput", remember, true);
  }, []);

  const hasTypedText = useCallback(
    () => [...before.current].some(([field, text]) => field.value !== text),
    [],
  );

  return { ref, hasTypedText };
}
