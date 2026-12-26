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
import { CopyButton } from "@/components/ui/copy-button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Text } from "@/components/ui/typography";
import type { ComponentProps, ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";

interface SnippetContextType {
  code: string;
}

const SnippetContext = createContext<SnippetContextType>({
  code: "",
});

export type SnippetProps = ComponentProps<typeof InputGroup> & {
  code: string;
};

export const Snippet = ({ code, children, ...props }: SnippetProps) => {
  const contextValue = useMemo(() => ({ code }), [code]);

  return (
    <SnippetContext.Provider value={contextValue}>
      <InputGroup {...props}>{children}</InputGroup>
    </SnippetContext.Provider>
  );
};

export type SnippetAddonProps = ComponentProps<typeof InputGroupAddon>;

export const SnippetAddon = (props: SnippetAddonProps) => <InputGroupAddon {...props} />;

/** Before the code, and not copied with it, such as `$`. */
export const SnippetText = ({ children }: { children: ReactNode }) => (
  <InputGroupAddon>
    <Text tagName="span" font="mono" size="small" tone="subtle">
      {children}
    </Text>
  </InputGroupAddon>
);

export type SnippetInputProps = Omit<ComponentProps<typeof InputGroupInput>, "readOnly" | "value">;

export const SnippetInput = (props: SnippetInputProps) => {
  const { code } = useContext(SnippetContext);

  return <InputGroupInput font="mono" readOnly value={code} {...props} />;
};

/** Copies the snippet's code. `label` names what is copied. */
export const SnippetCopyButton = ({ label }: { label?: string }) => {
  const { code } = useContext(SnippetContext);
  return <CopyButton value={code} label={label} />;
};
