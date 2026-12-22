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

export const cdnDestinationFormMessages = defineMessages({
  addAwsTitle: {
    defaultMessage: "Add S3 destination",
    id: "I5en1fqwdw",
    description: "Title of the panel that saves an Amazon S3 bucket as a shared destination",
  },
  addCompatibleTitle: {
    defaultMessage: "Connect S3-compatible storage",
    id: "U3/945cqTq",
    description: "Title of the panel that saves a bucket from another S3-compatible service",
  },
  addDescription: {
    defaultMessage: "Save a bucket once and use it for distributions in any project.",
    id: "Fd+ioXphsN",
    description: "Description of the panel that saves a shared S3 destination",
  },
  inlineTitle: {
    defaultMessage: "Connect storage",
    id: "1d7NCrqnSJ",
    description: "Title of the panel that saves an S3 destination while creating a distribution",
  },
  inlineDescription: {
    defaultMessage: "Save a shared workspace destination and select it for {name}.",
    id: "sWfwnkEdFO",
    description: "Description of the storage panel. The name is the new distribution",
  },
  editTitle: {
    defaultMessage: "Edit S3 destination",
    id: "QWhxVfy4Yy",
    description: "Title of the panel that edits a saved S3 destination",
  },
  editDescription: {
    defaultMessage: "We check the bucket and its public URL before saving.",
    id: "F5lmZS88kb",
    description: "Description of the panel that edits a saved S3 destination",
  },
  providerLabel: {
    defaultMessage: "Provider",
    id: "u3ot/CCM2C",
    description: "Label of the storage provider choice",
  },
  providerAws: {
    defaultMessage: "Amazon S3",
    id: "1r6UKIYnUJ",
    description: "Storage provider: Amazon S3",
  },
  providerCompatible: {
    defaultMessage: "S3-compatible storage",
    id: "Fw9hIqKuqg",
    description: "Storage provider: any other service with an S3 API",
  },
  nameLabel: {
    defaultMessage: "Destination name",
    id: "zHhvj3/H8Z",
    description: "Label for the name of a saved S3 destination",
  },
  bucketLabel: {
    defaultMessage: "Bucket",
    id: "ixzg3e0iqs",
    description: "Label for the S3 bucket name",
  },
  regionLabel: {
    defaultMessage: "Region",
    id: "k/sxw/4XSD",
    description: "Label for the S3 region",
  },
  publicBaseUrlLabel: {
    defaultMessage: "Public base URL",
    id: "1M6yXy2tZZ",
    description: "Label for the public address that serves the bucket",
  },
  publicBaseUrlHelp: {
    defaultMessage: "Apps download the manifest and locale files from this HTTPS address.",
    id: "zSWYLZaO2E",
    description: "Help under the public base URL field",
  },
  advanced: {
    defaultMessage: "Advanced settings",
    id: "d7yZL7uR2l",
    description: "Opens the custom endpoint and path-style settings",
  },
  endpointLabel: {
    defaultMessage: "S3 endpoint URL",
    id: "SkmVVwmtp4",
    description: "Label for the custom S3 API endpoint",
  },
  endpointOptionalLabel: {
    defaultMessage: "S3 endpoint URL (optional)",
    id: "h/YKWDGoKl",
    description: "Label for the custom S3 API endpoint when it can be left empty",
  },
  pathStyleLabel: {
    defaultMessage: "Use path-style URLs",
    id: "fO5TDD2nFE",
    description: "Switch for S3 path-style addressing",
  },
  pathStyleHelp: {
    defaultMessage: "Put the bucket name after the host. Many S3-compatible services need this.",
    id: "/glrTvUr5U",
    description: "Help next to the path-style switch",
  },
  credentials: {
    defaultMessage: "Credentials",
    id: "r6fU0UDV7x",
    description: "Heading over the access key fields",
  },
  permissionsHelp: {
    defaultMessage:
      "The keys need to list the bucket and to read, write and delete its objects. We encrypt them.",
    id: "8trqhcKHLJ",
    description: "Which permissions the S3 access keys need",
  },
  accessKeyLabel: {
    defaultMessage: "Access key ID",
    id: "DSDPI1xRiA",
    description: "Label for the S3 access key ID",
  },
  secretKeyLabel: {
    defaultMessage: "Secret access key",
    id: "ozuW6zrSYT",
    description: "Label for the S3 secret access key",
  },
  showSecret: {
    defaultMessage: "Show {field}",
    id: "FNBsMDvwX7",
    description: "Button that reveals what was typed in a secret field",
  },
  hideSecret: {
    defaultMessage: "Hide {field}",
    id: "9q2rnafMXB",
    description: "Button that masks what was typed in a secret field",
  },
  addSessionToken: {
    defaultMessage: "Add session token (optional)",
    id: "3IM4NsgCUz",
    description: "Opens the session token field for temporary credentials",
  },
  sessionTokenLabel: {
    defaultMessage: "Session token",
    id: "0Y3Z/aNFpy",
    description: "Label for the S3 session token",
  },
  sessionTokenHelp: {
    defaultMessage:
      "Temporary credentials expire. Releases fail after that until you replace them.",
    id: "vhUi2U3Y03",
    description: "Warns that a session token makes the credentials temporary",
  },
  savedCredentials: {
    defaultMessage: "Saved access key {suffix}",
    id: "mKisiYjG8c",
    description: "The masked access key a destination uses now, for example ••••MPLE",
  },
  replaceCredentials: {
    defaultMessage: "Replace credentials",
    id: "xfiiSO5LMy",
    description: "Button that opens the fields for new access keys",
  },
  keepCredentials: {
    defaultMessage: "Keep saved credentials",
    id: "pvHukiqxNw",
    description: "Button that closes the fields for new access keys without using them",
  },
  verificationTitle: {
    defaultMessage: "How verification works",
    id: "1d7fY41QfM",
    description: "Title of the note about the bucket check",
  },
  verificationHelp: {
    defaultMessage:
      "We list the bucket, then write and delete a temporary object. We do not publish translations.",
    id: "ivCL4OlXeg",
    description: "Explains the bucket check",
  },
  shared: {
    defaultMessage: "Shared across the workspace",
    id: "bWKBKK2CdB",
    description: "Footer note in the panel that saves an S3 destination",
  },
  returnAfterSaving: {
    defaultMessage: "You return to your distribution after saving.",
    id: "lakVEaG//e",
    description: "Footer note when an S3 destination is added while creating a distribution",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "19rRBK+Rk8",
    description: "Closes an S3 destination form without saving",
  },
  verifyAndConnect: {
    defaultMessage: "Verify and connect",
    id: "Qx0T7YDnni",
    description: "Button that checks and saves a new S3 destination",
  },
  verifyAndSelect: {
    defaultMessage: "Verify and select",
    id: "t98nPdJ6KA",
    description: "Button that checks, saves and selects a new S3 destination for a distribution",
  },
  verifyAndSave: {
    defaultMessage: "Verify and save",
    id: "tByzFWXZNo",
    description: "Button that checks and saves an edited S3 destination",
  },
  verifyAndReplace: {
    defaultMessage: "Verify and replace",
    id: "d7YVWYH4/c",
    description: "Button that checks and saves new access keys",
  },
  retry: {
    defaultMessage: "Try again",
    id: "Y8xXVdMSyc",
    description: "Button that checks an S3 destination again after a failure",
  },
  verifying: {
    defaultMessage: "Verifying…",
    id: "jhlOORJpjA",
    description: "Button label while a bucket is checked",
  },
  testing: {
    defaultMessage: "Testing bucket access…",
    id: "V87AkhLpiF",
    description: "Status while a bucket is checked",
  },
  testingDraft: {
    defaultMessage: "Testing bucket access… Your distribution is still a draft.",
    id: "b8OCeyi7Ld",
    description: "Status while a bucket is checked during the creation of a distribution",
  },
  notVerifiedTitle: {
    defaultMessage: "Could not verify the bucket",
    id: "BmNjVGpj9d",
    description: "Title of the error when a bucket check failed",
  },
  notSavedTitle: {
    defaultMessage: "Not saved",
    id: "tFLJsFTALT",
    description: "Title of the error when an S3 destination was not saved",
  },
  actionFailed: {
    defaultMessage: "That did not work. Check your connection and try again.",
    id: "7/V5ipwe9K",
    description: "Generic error for S3 destination actions",
  },
  reasonInvalidCredentials: {
    defaultMessage:
      "The storage provider does not accept these keys. Check that they are complete and active.",
    id: "5HQx6SiLTk",
    description: "Bucket check failure: wrong, inactive or expired access keys",
  },
  reasonAccessDenied: {
    defaultMessage:
      "The keys do not have enough access to this bucket. Allow listing, writing and deleting objects, then try again.",
    id: "ubt/xnJPmI",
    description: "Bucket check failure: the keys lack permissions",
  },
  reasonBucketNotFound: {
    defaultMessage: "There is no bucket with this name. Check the bucket name and the endpoint.",
    id: "F4ZVZ6ugE3",
    description: "Bucket check failure: no such bucket",
  },
  reasonWrongRegion: {
    defaultMessage: "The bucket is in another region. Check the region.",
    id: "x7N2AwhEzD",
    description: "Bucket check failure: wrong region",
  },
  reasonUnreachable: {
    defaultMessage: "We could not reach the storage service. Check the region and the endpoint.",
    id: "fwbdOSOpZA",
    description: "Bucket check failure: the endpoint did not answer",
  },
  reasonUnknown: {
    defaultMessage:
      "Check the bucket, region and credentials. Allow listing, writing and deleting objects, then try again.",
    id: "f+qLagf3pZ",
    description: "Bucket check failure without a known reason",
  },
  blockedDistributions: {
    defaultMessage: "Affected distributions: {names}",
    id: "je8mERLPGO",
    description: "Names the distributions that kept a destination edit from being saved",
  },
  invalidBucket: {
    defaultMessage:
      "Use 3 to 63 lowercase letters, numbers, dots and hyphens. Start and end with a letter or number.",
    id: "MwsM90JaSV",
    description: "Error under the bucket field",
  },
  invalidRegion: {
    defaultMessage: "Enter a region such as us-east-1.",
    id: "YMYpoVFUnd",
    description: "Error under the region field",
  },
  invalidUrl: {
    defaultMessage: "Enter a public address that starts with https://.",
    id: "tCPyppQAJJ",
    description: "Error under a URL field",
  },
  invalidKeys: {
    defaultMessage: "Keys have at least {count, plural, one {# character} other {# characters}}.",
    id: "zGhsdNRcgL",
    description: "Error under an access key field that is too short",
  },
  nameTaken: {
    defaultMessage:
      "The bucket is fine, but another destination has this name. Choose a different name.",
    id: "6LGbWAKHhh",
    description: "Error when a verified destination could not be saved because its name exists",
  },
  replaceTitle: {
    defaultMessage: "Replace credentials for {name}?",
    id: "g69caBIEVP",
    description: "Title of the dialog that replaces the access keys of an S3 destination",
  },
  replaceDescription: {
    defaultMessage:
      "{count, plural, =0 {Future releases will use the new credentials.} one {# distribution will use the new credentials for future releases.} other {All # distributions will use the new credentials for future releases.}} The current credentials stay in place until verification succeeds.",
    id: "4/AMEu0e7o",
    description: "Explains what replacing the access keys of an S3 destination does",
  },
});
