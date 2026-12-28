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
import { createContext, useContext, useEffect } from "react";

/** Says that the person changed the open document. Does nothing outside a presence field. */
export const PresenceEditedContext = createContext<() => void>(() => {});

/** For the editor of a whole document: tells the others once it holds a change of this person's. */
export function useReportPresenceEdited(hasChanges: boolean) {
  const reportEdited = useContext(PresenceEditedContext);
  useEffect(() => {
    if (hasChanges) reportEdited();
  }, [hasChanges, reportEdited]);
}
