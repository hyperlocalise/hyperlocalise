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

import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";

/** A `Section` of `SettingsItem` rows, which bring their own lines and padding. */
export function SettingsSection({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** What people can do with the whole section, or a badge that says what state it is in. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title={title} description={description} actions={actions}>
      <Rows spacing="0">{children}</Rows>
    </Section>
  );
}
