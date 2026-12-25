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
import type { ComponentProps } from "react";

import { PageHeader } from "@/components/ui/page-header";

import styles from "./domain-page-header.module.css";

/** The title of a domains page, on the seafoam artwork. */
export function DomainPageHeader(props: ComponentProps<typeof PageHeader>) {
  return (
    <div className={styles.header}>
      <PageHeader {...props} />
    </div>
  );
}
