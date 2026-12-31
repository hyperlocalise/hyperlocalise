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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import type { GlossaryLinkRenderer } from "@/packages/content-editor/using-glossaries/glossary-concept-card";

/** The link from a concept in the editor to its glossary or its own page. */
export const renderGlossaryLink: GlossaryLinkRenderer = ({ href, className, children }) => (
  <OrgNavLink href={href} className={className}>
    {children}
  </OrgNavLink>
);
