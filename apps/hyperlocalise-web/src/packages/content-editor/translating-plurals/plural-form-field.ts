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
/**
 * Marks a plural field: a surrounding cell editor lets Tab move between forms, and shortcuts that
 * change the translation work in it.
 */
export const PLURAL_FORM_FIELD_ATTRIBUTE = "data-plural-form-field";

/** True for a text area that holds something else than a translation, such as a comment. */
export function isOutsidePluralFormField(target: EventTarget | null) {
  return target instanceof HTMLTextAreaElement && !target.hasAttribute(PLURAL_FORM_FIELD_ATTRIBUTE);
}
