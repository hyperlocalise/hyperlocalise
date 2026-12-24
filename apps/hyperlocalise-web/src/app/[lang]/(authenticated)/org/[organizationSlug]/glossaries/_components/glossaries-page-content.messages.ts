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

export const glossariesPageContentMessages = defineMessages({
  loadProjectsFailed: {
    defaultMessage: "Couldn't load projects",
    id: "KPqpLJEjis",
    description: "Fallback error when projects fail to load on the glossaries page",
  },
  loadCredentialsFailed: {
    defaultMessage: "Couldn't load provider credentials ({status})",
    id: "dYF7V5YhzE",
    description: "Error when TMS provider credentials fail to load",
  },
  loadProviderGlossariesFailed: {
    defaultMessage: "Couldn't load provider glossaries ({status})",
    id: "qh8xzAQPo9",
    description: "Error when live provider glossaries fail to load",
  },
  loadGlossariesFailed: {
    defaultMessage: "Couldn't load glossaries ({status})",
    id: "o6QSV8bbBt",
    description: "Error when workspace glossaries fail to load",
  },
  createGlossaryFailed: {
    defaultMessage: "Couldn't create the glossary",
    id: "eBejP9cYfu",
    description: "Fallback error when creating a glossary fails",
  },
  glossaryCreated: {
    defaultMessage: "Glossary created",
    id: "8pfmpD7Pez",
    description: "Toast after a glossary is created successfully",
  },
  nameRequired: {
    defaultMessage: "Glossary name is required.",
    id: "WO7W6p2kV8",
    description: "Validation error when the create glossary name field is empty",
  },
  targetLocaleRequired: {
    defaultMessage: "Select one target locale.",
    id: "e6smNOOIBO",
    description: "Validation error when no target locale is selected for a new glossary",
  },
});
