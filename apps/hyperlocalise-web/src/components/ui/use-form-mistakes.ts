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
import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/** What the fields of a form tell it, and learn from it. Null outside a `FormDialog` and a `SaveForm`. */
export const FormMistakesContext = createContext<{
  /** Says that an error is showing, until the function it gives is called. */
  countError: () => () => void;
  /** Keeps the form from being sent until the function it gives is called. */
  holdBack: () => () => void;
  /** Whether people pressed the button, so that an empty field is a mistake. */
  hasTried: boolean;
} | null>(null);

/**
 * Keeps the form from being sent while `value` is empty. Gives `message`, which says what to enter,
 * once people pressed the button, and until the field is filled.
 */
export function useRequired(value: string, message: string | undefined) {
  const form = useContext(FormMistakesContext);
  const holdBack = form?.holdBack;
  const isMissing = message !== undefined && value.trim() === "";
  useLayoutEffect(() => (isMissing ? holdBack?.() : undefined), [holdBack, isMissing]);
  return isMissing && form?.hasTried ? message : undefined;
}

/**
 * Whether people pressed the button of the form, so that a choice that isn't made is a mistake.
 * False outside of a form.
 */
export function useHasTried() {
  return useContext(FormMistakesContext)?.hasTried ?? false;
}

/**
 * For a field that shows what is wrong in its own way, not with a `FieldError`: the form counts it
 * and isn't sent until it is right.
 */
export function useMistake(isWrong: boolean) {
  const form = useContext(FormMistakesContext);
  const holdBack = form?.holdBack;
  const countError = form?.countError;
  useLayoutEffect(() => (isWrong ? holdBack?.() : undefined), [holdBack, isWrong]);
  useLayoutEffect(() => (isWrong ? countError?.() : undefined), [countError, isWrong]);
}

/**
 * How many mistakes a form shows, for "2 fields to fix" beside its button. After a press on the
 * button it also moves people to the first one, once, also when the server found it.
 */
export function useFormMistakes(
  formRef: RefObject<HTMLElement | null>,
  { others, isOver }: { /** Shown outside of a `Field`. */ others: number; isOver: boolean },
) {
  const [inFields, setInFields] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const isLooking = useRef(false);
  const heldBack = useRef(0);

  const hasTried = attempts > 0;
  const context = useMemo(
    () => ({
      countError: () => {
        setInFields((count) => count + 1);
        return () => setInFields((count) => count - 1);
      },
      holdBack: () => {
        heldBack.current += 1;
        return () => {
          heldBack.current -= 1;
        };
      },
      hasTried,
    }),
    [hasTried],
  );

  const count = inFields + others;
  useEffect(() => {
    if (!isLooking.current || !isOver || count === 0) return;
    // A choice that is missing counts at once, and a field is marked one render later.
    const first = findFirstMistake(formRef.current);
    if (!first) return;
    isLooking.current = false;
    first.focus();
  }, [attempts, count, isOver, formRef]);

  return {
    context,
    hasTried,
    /** Zero until people press the button, as a field says by itself what is wrong with it. */
    count: hasTried ? count : 0,
    /** Says whether every field that is needed has something in it. */
    submit: () => {
      isLooking.current = true;
      setAttempts((last) => last + 1);
      return heldBack.current === 0;
    },
    /** People went on, so a mistake that shows later must not take the keyboard away. */
    onEdit: () => {
      isLooking.current = false;
    },
    /** The form is new, as its dialog opened again. */
    startAgain: useCallback(() => {
      isLooking.current = false;
      setAttempts(0);
    }, []),
  };
}

function findFirstMistake(form: HTMLElement | null) {
  const controls = form?.querySelectorAll<HTMLElement>("[aria-invalid=true]") ?? [];
  return [...controls].find(
    (control) => control.tabIndex >= 0 && !control.matches(":disabled, [aria-hidden=true]"),
  );
}
