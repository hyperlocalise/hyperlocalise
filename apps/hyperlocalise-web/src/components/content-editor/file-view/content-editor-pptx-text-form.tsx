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
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { createRoot } from "react-dom/client";

import type { PptxSlideText } from "@/components/content-editor/file-view/content-editor-pptx-text";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";

export type ContentEditorPptxTextFormHandle = {
  /** Text that differs from the file, by unit id. */
  getEdits: () => Record<string, string>;
  dispose: () => void;
};

/** The attribute that carries a field's unit id, so a field can be found by its paragraph. */
export const PPTX_UNIT_ID_ATTRIBUTE = "data-pptx-unit-id";

export function PptxTextForm({
  slides,
  readOnly,
  onChange,
  onFocusSlide,
}: {
  slides: readonly PptxSlideText[];
  readOnly: boolean;
  onChange: (unitId: string, text: string) => void;
  /** Called with the slide's part name when one of its fields takes focus. */
  onFocusSlide?: (partName: string) => void;
}) {
  return (
    <Box
      tagName="ol"
      display="flex"
      height="full"
      flexDirection="column"
      spacing="2u"
      overflow="scrollY"
      padding="1.5u"
    >
      {slides.map((slide, index) => (
        <Row tagName="li" key={slide.partName} spacing="1.5u" width="auto">
          <Column
            tagName="span"
            width="1.5rem"
            textAlign="end"
            textSize="xsmall"
            textWeight="medium"
            textTone="subtle"
            textNumeric="tabular"
          >
            <Box tagName="span" display="block" paddingTop="1u">
              {index + 1}
            </Box>
          </Column>
          <Box
            display="flex"
            minWidth="0"
            minHeight="control"
            flexSize="grow"
            flexDirection="column"
            spacing="1u"
            border="start"
            paddingStart="1.5u"
          >
            {slide.units.map((unit) => (
              // The text as stored in the file names the field and shows again once it is cleared.
              // A read-only field keeps the size of an editable one and its text can be selected.
              <Textarea
                key={unit.id}
                aria-label={unit.text}
                placeholder={unit.text}
                defaultValue={unit.text}
                readOnly={readOnly}
                minHeight="line"
                onChange={(event) => onChange(unit.id, event.target.value)}
                onFocus={() => onFocusSlide?.(slide.partName)}
                {...{ [PPTX_UNIT_ID_ATTRIBUTE]: unit.id }}
              />
            ))}
          </Box>
        </Row>
      ))}
    </Box>
  );
}

/** The field values that differ from the file, by unit id. */
export function changedPptxUnits(
  slides: readonly PptxSlideText[],
  values: ReadonlyMap<string, string>,
): Record<string, string> {
  const edits: Record<string, string> = {};
  for (const unit of slides.flatMap((slide) => slide.units)) {
    const text = values.get(unit.id);
    if (text !== undefined && text !== unit.text) {
      edits[unit.id] = text;
    }
  }
  return edits;
}

/**
 * Shows a deck as one numbered group per slide with a field per paragraph, so every edit maps
 * to exactly one paragraph of the file. A line break in a field is a line break in the
 * paragraph. A read-only form lists the same fields, so two panes line up field for field.
 */
export function mountPptxTextForm(
  container: HTMLElement,
  slides: readonly PptxSlideText[],
  options: { readOnly: boolean },
): ContentEditorPptxTextFormHandle {
  const values = new Map<string, string>();
  const root = createRoot(container);
  root.render(
    <PptxTextForm
      slides={slides}
      readOnly={options.readOnly}
      onChange={(unitId, text) => values.set(unitId, text)}
    />,
  );

  return {
    getEdits: () => changedPptxUnits(slides, values),
    // The pane disposes editors while React commits, when a root cannot unmount synchronously.
    dispose: () => queueMicrotask(() => root.unmount()),
  };
}
