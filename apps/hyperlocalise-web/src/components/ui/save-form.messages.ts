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
import { defineMessages } from "react-intl";

export const saveFormMessages = defineMessages({
  bar: {
    defaultMessage: "Unsaved changes",
    id: "CJ94o/uwLy",
    description: "Screen reader name of the bar at the bottom of a long form, with Save changes",
  },
  count: {
    defaultMessage: "{count, plural, one {# unsaved change} other {# unsaved changes}}",
    id: "CqgaPuJeAG",
    description: "In the bar at the bottom of a long form, such as the settings of a sync",
  },
  discard: {
    defaultMessage: "Discard",
    id: "ZCd1jPYG81",
    description: "Button beside Save changes that puts back everything that was changed in a form",
  },
  saveChanges: {
    defaultMessage: "Save changes",
    id: "0DWkbaknYE",
    description: "Button that saves everything that was changed in a long form",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "6P5OiqB/K+",
    description: "On the Save changes button while the changes of a form are saved",
  },
  discardTitle: {
    defaultMessage: "{count, plural, one {Discard your change?} other {Discard # changes?}}",
    id: "Ss8pggQ8Ri",
    description: "Question after a press on Discard in the bar of a long form",
  },
  discardDescription: {
    defaultMessage: "The form goes back to what was last saved.",
    id: "TAGzeg/jx6",
    description: "Explains what Discard does in a long form",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "oY1ubgKPsa",
    description: "Button that goes back to a long form without discarding its changes",
  },
  shortcuts: {
    defaultMessage: "This form",
    id: "FOCUhJpVWH",
    description: "Title above the keyboard shortcuts of a long form, in the list of shortcuts",
  },
});
