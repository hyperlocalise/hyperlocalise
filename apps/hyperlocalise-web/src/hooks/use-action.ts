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
import { useEffect, useRef, useState } from "react";

type ActionOptions<Input, Result> = {
  onStart?: () => void;
  run: (input: Input) => Promise<Result>;
  /** The action stays pending until this is over, so it can fetch a list again. */
  onDone?: (result: Result, input: Input) => void | Promise<void>;
  onFail?: (input: Input, error: unknown) => void;
};

/**
 * Runs something the caller was given, such as a package's `onSave`, with the state its button
 * needs. When it is started again before it is over, both run and the state follows the last one.
 */
export function useAction<Input, Result = unknown>(options: ActionOptions<Input, Result>) {
  const [current, setCurrent] = useState<{ input: Input } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // What happens at the end uses what is on screen then, not what was there at the start.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const start = (input: Input) => {
    const call = { input };
    setCurrent(call);
    setError(null);
    optionsRef.current.onStart?.();
    void runAction(() => optionsRef.current, input, setError).then(() =>
      setCurrent((latest) => (latest === call ? null : latest)),
    );
  };

  return {
    start,
    isPending: current !== null,
    input: current?.input,
    /** Why the last one failed, until it starts again. */
    error,
    clearError: () => setError(null),
  };
}

async function runAction<Input, Result>(
  options: () => ActionOptions<Input, Result>,
  input: Input,
  setError: (error: Error) => void,
) {
  try {
    const result = await options().run(input);
    await options().onDone?.(result, input);
  } catch (error) {
    setError(error instanceof Error ? error : new Error(String(error)));
    options().onFail?.(input, error);
  }
}
