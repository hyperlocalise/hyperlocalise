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
import { useId, useState, type FormEvent, type Ref } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { compareMatrixMessages } from "./compare-matrix.messages";
import styles from "./compare-matrix.module.css";

const LONGEST_QUESTION = 200;

/** Where a visitor asks for a feature in their own words. */
export function AskBox({
  ref,
  className,
  onAsk,
}: {
  ref?: Ref<HTMLFormElement>;
  className?: string;
  /** `from` is the place of the typed words, where their flight begins. */
  onAsk: (question: string, from: DOMRect) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const [question, setQuestion] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.querySelector("input");
    const asked = question.trim();
    if (!input) {
      return;
    }
    if (!asked) {
      input.focus();
      return;
    }
    const from = input.getBoundingClientRect();
    if (window.matchMedia("(pointer: coarse)").matches) {
      // Puts the on-screen keyboard away, so that the answer can be seen.
      input.blur();
    }
    onAsk(asked, from);
    setQuestion("");
  };

  return (
    <form ref={ref} className={cn(styles.ask, className)} onSubmit={submit}>
      <label className="sr-only" htmlFor={id}>
        {intl.formatMessage(compareMatrixMessages.askLabel)}
      </label>
      <input
        autoComplete="off"
        dir="auto"
        enterKeyHint="search"
        id={id}
        maxLength={LONGEST_QUESTION}
        onChange={(event) => setQuestion(event.target.value)}
        placeholder={intl.formatMessage(compareMatrixMessages.askPlaceholder)}
        type="text"
        value={question}
      />
      <Button shape="pill" size="lg" type="submit">
        {intl.formatMessage(compareMatrixMessages.ask)}
        <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" weight="bold" />
      </Button>
    </form>
  );
}
