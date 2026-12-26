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

export const choosingContentMessages = defineMessages({
  sourceLocale: {
    defaultMessage: "Source language",
    id: "T48qd6jrTA",
    description: "Label of the dropdown that picks the language the original copy is written in",
  },
  chooseSourceLocale: {
    defaultMessage: "Choose a source language",
    id: "GQ8E4+AeD7",
    description: "Placeholder of the source language dropdown",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "IgMElkDQIO",
    description: "Stands beside a list's name, such as Folders, while the list loads",
  },
  search: {
    defaultMessage: "Search",
    id: "ry+0w5C2Eb",
    description: "Placeholder of the search field in a picker of marketing content",
  },
  noItemsFound: {
    defaultMessage: "No items found.",
    id: "TfXxW6ydhV",
    description: "Shown when a search in a picker of marketing content matches nothing",
  },
  noneYet: {
    defaultMessage: "None yet.",
    id: "0photjGYAH",
    description: "Shown under a group of marketing content that has no items",
  },
  connectHubspotFirst: {
    defaultMessage: "Connect HubSpot in Integrations before choosing content.",
    id: "kNIuWia7Ls",
    description: "Shown in place of the HubSpot content tree when HubSpot is not connected",
  },
  hubspotContentReconnect: {
    defaultMessage: "HubSpot refused the connection. Reconnect HubSpot in Integrations.",
    id: "1EwyrKcDo8",
    description: "In place of the HubSpot content tree when the connection expired",
  },
  hubspotContentLoadError: {
    defaultMessage: "Couldn't load HubSpot content.",
    id: "p/P6WSpRV4",
    description: "Error in place of the HubSpot content tree",
  },
  connection: {
    defaultMessage: "Connection",
    id: "5CLzXMtE5+",
    description: "Label of the dropdown that picks a saved connection to a content system",
  },
  loadingActions: {
    defaultMessage: "Loading actions…",
    id: "bAsyeaFLXa",
    description: "Shown while the messages inside a Customer.io campaign load",
  },
  actionsLoadError: {
    defaultMessage: "Couldn't load message actions.",
    id: "+2QS2BeGrU",
    description: "Error in place of the messages inside a Customer.io campaign",
  },
  noActions: {
    defaultMessage:
      "No localizable actions. Selecting this item will not import any file until a default-language email, in-app, push, SMS, Slack, Twilio, or WhatsApp action exists.",
    id: "hC9Y6rItNK",
    description: "Shown when a Customer.io campaign has no messages that can be translated",
  },
  dragAndDrop: {
    defaultMessage: "Drag-and-drop",
    id: "TSmyUe7iG2",
    description:
      "Says why a Mailchimp template cannot be imported: it was made in the drag-and-drop editor",
  },
  connectMailchimpFirst: {
    defaultMessage: "Connect Mailchimp in Integrations before choosing content.",
    id: "zZ6GS8j+xd",
    description: "Shown in place of the Mailchimp content tree when Mailchimp is not connected",
  },
  mailchimpContentLoadError: {
    defaultMessage: "Couldn't load Mailchimp content.",
    id: "8zWKoxQZ/R",
    description: "Error in place of the Mailchimp content tree",
  },
  selectedCount: {
    defaultMessage: "{count, number} selected",
    id: "5ZfUhnjvRK",
    description: "How many items of a group of marketing content are ticked",
  },
  selectItem: {
    defaultMessage: "Select {name}",
    id: "P29DSZAjUI",
    description: "Screen reader name of the checkbox beside one item of marketing content",
  },
  collapseItem: {
    defaultMessage: "Collapse {name}",
    id: "AaKhNUwIjM",
    description:
      "Screen reader name of the button that hides the items of a group. {name} is the group.",
  },
  expandItem: {
    defaultMessage: "Expand {name}",
    id: "VSpBl8itDc",
    description:
      "Screen reader name of the button that shows the items of a group. {name} is the group.",
  },
  defaultLanguageAction: {
    defaultMessage: "{type} · Default",
    id: "W6iXjKufaO",
    description: "Beside a Customer.io message: its type, and that it is in the default language",
  },
  hiddenVariants: {
    defaultMessage:
      "{count, plural, one {# translated variant hidden.} other {# translated variants hidden.}}",
    id: "djyh/pQj6Q",
    description: "Says how many translations of Customer.io messages are not listed",
  },
  broadcastsLoadError: {
    defaultMessage: "Couldn't load broadcasts.",
    id: "MtijHDtT4W",
    description: "Error in place of the Customer.io broadcasts",
  },
  campaignsLoadError: {
    defaultMessage: "Couldn't load campaigns.",
    id: "n19++o+ewt",
    description: "Error in place of the Customer.io campaigns",
  },
  newslettersLoadError: {
    defaultMessage: "Couldn't load newsletters.",
    id: "b8qprUcmpU",
    description: "Error in place of the Customer.io newsletters",
  },
  transactionalLoadError: {
    defaultMessage: "Couldn't load transactional messages.",
    id: "exWjHiTTIu",
    description: "Error in place of the Customer.io transactional messages",
  },
  noMailchimpCampaigns: {
    defaultMessage: "No importable campaigns found.",
    id: "XdeYllasff",
    description: "Shown when Mailchimp has no campaigns that can be imported",
  },
  noMailchimpTemplates: {
    defaultMessage: "No importable templates found.",
    id: "sc6Lw3k/N5",
    description: "Shown when Mailchimp has no templates that can be imported",
  },
  groupBroadcasts: {
    defaultMessage: "Broadcasts",
    id: "BnqbUFkzUs",
    description: "Group of Customer.io broadcasts in a content tree",
  },
  groupCampaigns: {
    defaultMessage: "Campaigns",
    id: "FZQnAPxFAi",
    description: "Group of marketing campaigns in a content tree",
  },
  groupNewsletters: {
    defaultMessage: "Newsletters",
    id: "+fMxDOP7jb",
    description: "Group of Customer.io newsletters in a content tree",
  },
  groupTransactional: {
    defaultMessage: "Transactional",
    id: "uAcj/jU/JY",
    description: "Group of Customer.io transactional messages in a content tree",
  },
  groupEmails: {
    defaultMessage: "Emails",
    id: "RdCu21oBlr",
    description: "Group of HubSpot emails in a content tree",
  },
  groupBlogPosts: {
    defaultMessage: "Blog posts",
    id: "RXK64qHpWo",
    description: "Group of HubSpot blog posts in a content tree",
  },
  groupForms: {
    defaultMessage: "Forms",
    id: "/fpLDXt48Y",
    description: "Group of HubSpot forms in a content tree",
  },
  groupTemplates: {
    defaultMessage: "Templates",
    id: "KWLOG1feIp",
    description: "Group of Mailchimp templates in a content tree",
  },
  translations: {
    defaultMessage: "Translations",
    id: "ohjI/3FKeG",
    description:
      "Names the list that shows which language of a content system each project language goes to",
  },
  whatComesIn: {
    defaultMessage: "What comes in",
    id: "xOakxjFRvq",
    description:
      "Title above the settings that say which content an automation brings into the project",
  },
  languagesTitle: {
    defaultMessage: "Languages",
    id: "hQBlzx6vL3",
    description: "Title above the source language and the matched languages of an automation tool",
  },
  whenTranslationExists: {
    defaultMessage: "When a translation exists",
    id: "n6ncJ73hcQ",
    description:
      "Title above the settings that say whether a translation that is already there is replaced",
  },
  sendingBack: {
    defaultMessage: "Sending back",
    id: "ESMSJNArQ7",
    description: "Names the checkboxes about writing translations into the connected service",
  },
  drafts: {
    defaultMessage: "Drafts",
    id: "Fip2Do3KTV",
    description: "Names the checkbox that also brings in content that is not published yet",
  },
  existingTranslations: {
    defaultMessage: "Existing translations",
    id: "RbjwqJDGlo",
    description: "Names what happens to translations that a connected tool already has",
  },
  policySeedEmpty: {
    defaultMessage: "Only empty languages",
    id: "i5DLXs4qms",
    description: "Choice about existing translations: import them only where the project has none",
  },
  policyRefreshImported: {
    defaultMessage: "Refresh imported languages",
    id: "8hxXGhmzMy",
    description:
      "Choice about existing translations: also update the ones that came from the connected tool",
  },
  policyOverwriteAll: {
    defaultMessage: "Overwrite all languages",
    id: "RnUxavgBSo",
    description: "Choice about existing translations: replace what the project has",
  },
});
