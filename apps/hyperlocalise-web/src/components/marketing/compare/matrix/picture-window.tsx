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
import Image from "next/image";

import styles from "./compare-matrix.module.css";

/**
 * Keeps one craft landscape still behind everything inside it, so that a see-through column looks
 * like a window onto it while the page moves.
 */
export function PictureWindow({ children, priority }: { children: ReactNode; priority?: boolean }) {
  return (
    <div className={styles.window}>
      <div aria-hidden className={styles.picture}>
        <Image
          alt=""
          className="object-cover"
          fill
          priority={priority}
          sizes="100vw"
          src="/images/scenes/lacquer-vietnam.webp"
        />
      </div>
      {children}
    </div>
  );
}
