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
import type { ReactNode } from "react";

import { Text } from "@/components/ui/typography";

const hideBelowClassNames = {
  small: "max-sm:sr-only",
  large: "max-lg:sr-only",
} as const;

/**
 * The text of a button in the bottom bar. In a narrow window only its icon shows, so that every
 * button fits, and screen readers still read the text.
 */
export function FooterLabel({
  hideBelow,
  children,
}: {
  hideBelow: keyof typeof hideBelowClassNames;
  children: ReactNode;
}) {
  return (
    <Text tagName="span" size="inherit" className={hideBelowClassNames[hideBelow]}>
      {children}
    </Text>
  );
}
