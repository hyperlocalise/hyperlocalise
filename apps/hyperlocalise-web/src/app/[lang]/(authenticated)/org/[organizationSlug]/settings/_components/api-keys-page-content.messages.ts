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

export const apiKeysPageContentMessages = defineMessages({
  pageDescriptionWithHyperlab: {
    defaultMessage: "Manage personal access tokens and workspace keys for Hyperlab.",
    id: "DckHy9vSgO",
    description: "API keys settings description in workspaces with Hyperlab",
  },
  createTokenButton: {
    defaultMessage: "Create token",
    id: "Fk42v0zecP",
    description: "Creates a personal access token, next to the button for a Hyperlab key",
  },
  viewAll: {
    defaultMessage: "All keys",
    id: "8EW8PQnBir",
    description: "API keys view with every kind of key",
  },
  viewTokens: {
    defaultMessage: "Personal access tokens",
    id: "97dHSzH8CV",
    description: "API keys view with personal access tokens only",
  },
  viewHyperlab: {
    defaultMessage: "Hyperlab keys",
    id: "hmci01JsOM",
    description: "API keys view with Hyperlab keys only",
  },
  permissionsLabel: {
    defaultMessage: "Permissions",
    id: "TnIYP+cqC4",
    description: "Heading for API key scopes",
  },
  permissionsHelp: {
    defaultMessage:
      "Choose the permissions this key needs. Available permissions are limited by your role.",
    id: "22jS+NfVfD",
    description: "Guidance for selecting API key scopes",
  },
  edit: { defaultMessage: "Edit", id: "x/vkxMV/Vq", description: "Action to edit an API key" },
  editTitle: {
    defaultMessage: "Edit API key permissions",
    id: "ZWR/fWAsY9",
    description: "Title of the permission editor",
  },
  editDescription: {
    defaultMessage: "Changes apply immediately to requests using this key.",
    id: "PeGLZAAOWE",
    description: "Explains when permission changes take effect",
  },
  save: {
    defaultMessage: "Save changes",
    id: "+G/1td2sKB",
    description: "Submit permission changes",
  },
  saving: {
    defaultMessage: "Saving...",
    id: "jPCdUY5rUE",
    description: "Permission update in progress",
  },
  updated: {
    defaultMessage: "Permissions updated",
    id: "zLZYhA0LiE",
    description: "Confirmation after updating permissions",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the API key permissions",
    id: "yYi8XAoIT2",
    description: "Error when updating permissions fails",
  },
  resource: {
    defaultMessage: "Resource",
    id: "/ta9XWp7ot",
    description: "Resource column in permission selector",
  },
  read: { defaultMessage: "Read", id: "icNctPiVts", description: "Read permission column" },
  write: { defaultMessage: "Write", id: "ZjtUnX8kZC", description: "Write permission column" },
  jobs: {
    defaultMessage: "Jobs",
    id: "KM8Z3BpQGY",
    description: "Jobs resource in permission selector",
  },
  files: {
    defaultMessage: "Files",
    id: "5YXQu9l1CB",
    description: "Files resource in permission selector",
  },
  memories: {
    defaultMessage: "Translation memories",
    id: "rMv6d25qGe",
    description: "Translation memories resource in permission selector",
  },
  reports: {
    defaultMessage: "Reports",
    id: "AWOgw3sak3",
    description: "Reports resource in permission selector",
  },
  neverUsed: {
    defaultMessage: "Never",
    id: "RcUcWXknuU",
    description: "Shown when an API key has never been used",
  },
  loadFailed: {
    defaultMessage: "Couldn't load API keys",
    id: "KoaEK4iOaK",
    description: "Error when the API keys list request fails",
  },
  createFailed: {
    defaultMessage: "Couldn't create the API key",
    id: "IKw7xGEcKI",
    description: "Error when creating an API key fails",
  },
  revokeFailed: {
    defaultMessage: "Couldn't revoke the API key",
    id: "yG+LknAna6",
    description: "Error when revoking an API key fails",
  },
  revokedToast: {
    defaultMessage: "API key revoked",
    id: "4Nb8hxfYt5",
    description: "Success toast after revoking an API key",
  },
  copiedToast: {
    defaultMessage: "API key copied to clipboard",
    id: "bXM2sr8gtz",
    description: "Success toast after copying a newly created API key",
  },
  copyFailedToast: {
    defaultMessage: "Couldn't copy this to the clipboard",
    id: "NQNZf8rZTL",
    description: "Error toast when clipboard copy fails",
  },
  pageTitle: {
    defaultMessage: "API keys",
    id: "9QLXCOIwOa",
    description: "API keys settings page heading",
  },
  pageDescription: {
    defaultMessage: "Manage credentials for accessing the Hyperlocalise API.",
    id: "oyd1YGb79Q",
    description: "Short introduction on the API keys settings page",
  },
  activeKeysTitle: {
    defaultMessage: "Active keys",
    id: "D64YFvi5Oa",
    description: "Heading above the active API keys table",
  },
  tableNote: {
    defaultMessage: "Edit a key to update its permissions. Revoke a key to remove its access.",
    id: "rR+u/FW398",
    description: "Hint below the active API keys table",
  },
  createButton: {
    defaultMessage: "Create key",
    id: "9SXdzrmkEv",
    description: "Button to open the create API key dialog",
  },
  sectionAriaLabel: {
    defaultMessage: "API keys",
    id: "P8buB19/yY",
    description: "Accessible label for the API keys list section",
  },
  loading: {
    defaultMessage: "Loading API keys...",
    id: "ZC65JlwD3i",
    description: "Loading state while fetching API keys",
  },
  loadErrorTitle: {
    defaultMessage: "Couldn't load API keys.",
    id: "kcK0S5F6Ea",
    description: "Error title when the API keys list fails to load",
  },
  loadErrorFallback: {
    defaultMessage: "Refresh the page to try again.",
    id: "Bh7oPsMHrP",
    description: "Fallback error guidance when loading API keys fails",
  },
  emptyTitle: {
    defaultMessage: "No API keys yet",
    id: "K0Maj++lc6",
    description: "Empty state title when the workspace has no API keys",
  },
  emptyDescription: {
    defaultMessage:
      "Create a key to authenticate scripts, CI jobs, and integrations against this workspace.",
    id: "V/CBn2NY6n",
    description: "Empty state description for the API keys list",
  },
  maskedKeyPrefix: {
    defaultMessage: "{prefix}••••••••",
    id: "CWXh32oIoB",
    description: "Masked API key prefix shown in the keys list",
  },
  permissions: {
    defaultMessage: "Permissions: {permissions}",
    id: "VUwFgX4OmD",
    description: "API key row showing granted permissions",
  },
  createdAt: {
    defaultMessage: "Created {date}",
    id: "NX9i6pdgvw",
    description: "API key row showing creation timestamp",
  },
  lastUsed: {
    defaultMessage: "Last used {date}",
    id: "60PQQ7C+fN",
    description: "API key row showing last-used timestamp",
  },
  revoke: {
    defaultMessage: "Revoke",
    id: "6RuyJHJCyu",
    description: "Button to open the revoke API key confirmation dialog",
  },
  createDialogTitle: {
    defaultMessage: "Create API key",
    id: "IJDgzVk+ER",
    description: "Title of the create API key dialog before the key is generated",
  },
  createdKeyName: {
    defaultMessage: "New API key",
    id: "fpQQ6gwfNt",
    description: "Name for screen readers of the read-only field that shows a new API key once",
  },
  createdDialogTitle: {
    defaultMessage: "API key created",
    id: "0+lekb0oBh",
    description: "Title of the create API key dialog after the key is generated",
  },
  createDialogDescription: {
    defaultMessage: "Give your key a name so you can identify it later.",
    id: "ScpiJIZOJM",
    description: "Description in the create API key dialog before generation",
  },
  createdDialogDescription: {
    defaultMessage: "Copy this key now. You will not be able to see it again.",
    id: "HZrRUnuo70",
    description: "Warning shown after an API key is created",
  },
  copied: {
    defaultMessage: "Copied",
    id: "++VvL4EEbo",
    description: "Copy button label after the API key was copied",
  },
  copy: {
    defaultMessage: "Copy",
    id: "5eoi21fmqC",
    description: "Button to copy the newly created API key",
  },
  keyNameLabel: {
    defaultMessage: "Key name",
    id: "ZuaK6pQTdl",
    description: "Label for the API key name field",
  },
  keyNamePlaceholder: {
    defaultMessage: "e.g. Production CI",
    id: "9uVn8mc+mK",
    description: "Placeholder for the API key name field",
  },
  done: {
    defaultMessage: "Done",
    id: "jh2RfUdWl3",
    description: "Button to close the create API key dialog after copying the key",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "whnz/Xptx4",
    description: "Cancel button in API key dialogs",
  },
  creating: {
    defaultMessage: "Creating...",
    id: "d4ixdVNgC5",
    description: "Create API key button label while the request is pending",
  },
  createKey: {
    defaultMessage: "Create key",
    id: "pwrS5bq0q7",
    description: "Submit button to create an API key",
  },
  revokeDialogTitle: {
    defaultMessage: "Revoke API key",
    id: "DSm/l7fomX",
    description: "Title of the revoke API key confirmation dialog",
  },
  revokeDialogDescription: {
    defaultMessage:
      "This key will immediately lose access to the workspace API. Any integrations using it will stop working.",
    id: "sishbO9DCq",
    description: "Description in the revoke API key confirmation dialog",
  },
  revoking: {
    defaultMessage: "Revoking...",
    id: "zMB0hQFeRq",
    description: "Revoke API key button label while the request is pending",
  },
  revokeKey: {
    defaultMessage: "Revoke key",
    id: "S2pzZyn+jp",
    description: "Confirm button to revoke an API key",
  },
});
