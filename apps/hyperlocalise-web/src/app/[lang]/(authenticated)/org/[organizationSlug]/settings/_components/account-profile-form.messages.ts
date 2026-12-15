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
import { defineMessages } from "react-intl";

export const accountProfileFormMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Profile",
    id: "dwrrquikgT",
    description: "Section heading for the signed-in user profile on account settings",
  },
  editField: {
    defaultMessage: "Edit {label}",
    id: "T3TNO8W8D4",
    description: "Accessible label for editing a profile field",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "hZLHh9XzDt",
    description: "Cancel editing a profile field",
  },
  save: {
    defaultMessage: "Save",
    id: "yXcy17fDy0",
    description: "Save a profile field",
  },
  firstNameDescription: {
    defaultMessage: "Your given name in the workspace.",
    id: "1QHl/AyXPM",
    description: "Description for first name on account settings",
  },
  lastNameDescription: {
    defaultMessage: "Your family name in the workspace.",
    id: "Y2dwhWMErY",
    description: "Description for last name on account settings",
  },
  emailDescription: {
    defaultMessage: "The email associated with your account.",
    id: "HW2HE0pZHe",
    description: "Description for email on account settings",
  },
  firstName: {
    defaultMessage: "First name",
    id: "bTrlcQgKy7",
    description: "Label for the first name field on account settings",
  },
  lastName: {
    defaultMessage: "Last name",
    id: "1vue8PV3d2",
    description: "Label for the last name field on account settings",
  },
  email: {
    defaultMessage: "Email",
    id: "2ynzQ185js",
    description: "Label for the readonly user email field on account settings",
  },
  firstNameRequired: {
    defaultMessage: "First name is required.",
    id: "QBLs7J0ZVO",
    description: "Validation when first name is empty on account settings",
  },
  saveError: {
    defaultMessage: "Could not save your name.",
    id: "ywy4KPnDer",
    description: "Toast when account name fails to save",
  },
});
