"use client";

import { defineMessages } from "react-intl";

export const customFieldsMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load the custom fields",
    id: "QcI0pi3GkF",
    description: "Shown when the workspace's own fields did not load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save {name}",
    id: "4Co6BvnovD",
    description: "Shown when the value of a custom field was not saved. {name} is the field",
  },
});
