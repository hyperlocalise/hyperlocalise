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
import { useIntl } from "react-intl";

import type { ContentEditorPresencePerson } from "./content-editor-presence-store";
import { contentEditorPresenceMessages as messages } from "./content-editor-presence.messages";

export function usePresenceNames() {
  const intl = useIntl();
  const nameOf = (person: ContentEditorPresencePerson) =>
    person.name || intl.formatMessage(messages.unnamed);
  return {
    nameOf,
    /** "Ada, Grace, and Linh", as the language writes a list. */
    namesOf: (people: readonly ContentEditorPresencePerson[]) =>
      intl.formatList(people.map(nameOf), { type: "conjunction" }),
  };
}
