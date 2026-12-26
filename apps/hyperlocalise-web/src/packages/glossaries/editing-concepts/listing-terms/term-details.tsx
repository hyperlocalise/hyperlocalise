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
import type { ReactNode } from "react";
import { LinkIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";
import { useViewOnly } from "@/components/ui/view-only-fields";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import type { TermDraft } from "../glossary-concept-store";
import { TermMatchingFields } from "./term-matching-fields";

/** The parts of a term that its row has no room for. */
export function TermDetails({
  draft,
  defaults,
  onChange,
  children,
}: {
  draft: TermDraft;
  /** How the glossary matches a term that doesn't say. */
  defaults: { caseSensitive: boolean; includeWordForms: boolean };
  onChange: (patch: Partial<TermDraft>) => void;
  /** What stands below the fields, such as a button to delete the term. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  return (
    <Box display="grid" spacing="2u">
      <Grid
        columns={{
          base: 1,
          small: ["2fr", { min: "14rem", max: "1fr" }],
        }}
        spacing="2u"
      >
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.descriptionLabel} />
          </FieldLabel>
          <Textarea
            rows={3}
            placeholder={intl.formatMessage(messages.termDescriptionPlaceholder)}
            value={draft.description}
            onChange={(event) =>
              onChange({
                description: event.target.value,
              })
            }
          />
        </Field>
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.urlLabel} />
          </FieldLabel>
          <Row spacing="1u" width="auto">
            <Input
              placeholder={intl.formatMessage(messages.termUrlPlaceholder)}
              value={draft.url}
              onChange={(event) =>
                onChange({
                  url: event.target.value,
                })
              }
            />
            {viewOnly && !draft.url ? null : (
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label={intl.formatMessage(messages.openTermUrl)}
                disabled={!draft.url}
                onClick={() => window.open(draft.url, "_blank", "noopener,noreferrer")}
              >
                <LinkIcon />
              </Button>
            )}
          </Row>
        </Field>
      </Grid>
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.pronunciationLabel} />
        </FieldLabel>
        <Input
          placeholder={intl.formatMessage(messages.termPronunciationPlaceholder)}
          value={draft.pronunciation}
          onChange={(event) =>
            onChange({
              pronunciation: event.target.value,
            })
          }
        />
      </Field>
      <TermMatchingFields value={draft} defaults={defaults} onChange={(patch) => onChange(patch)} />
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.noteLabel} />
        </FieldLabel>
        <Textarea
          rows={2}
          placeholder={intl.formatMessage(messages.termNotePlaceholder)}
          value={draft.note}
          onChange={(event) =>
            onChange({
              note: event.target.value,
            })
          }
        />
      </Field>
      {children}
    </Box>
  );
}
