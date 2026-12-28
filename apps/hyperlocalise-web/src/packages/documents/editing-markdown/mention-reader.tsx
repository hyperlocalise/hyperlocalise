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
import { createContext, useContext, type ReactNode } from "react";

const MentionReaderContext = createContext<string | null>(null);

/** Says who reads the texts inside, so that a mention of them stands out from the others. */
export function MentionReaderProvider({
  userId,
  children,
}: {
  userId: string | null | undefined;
  children: ReactNode;
}) {
  return (
    <MentionReaderContext.Provider value={userId ?? null}>{children}</MentionReaderContext.Provider>
  );
}

/** The user id of the person who reads, or null where it is not known. */
export function useMentionReader() {
  return useContext(MentionReaderContext);
}
