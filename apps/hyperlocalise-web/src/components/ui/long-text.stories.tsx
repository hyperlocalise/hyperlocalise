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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Alert, AlertDescription, AlertTitle } from "./alert";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./card";
import { Checkbox } from "./checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field";
import { Input } from "./input";
import { Item, ItemContent, ItemDescription, ItemTitle } from "./item";
import { Label } from "./label";
import { Marker, MarkerContent } from "./marker";
import { Message, MessageContent, MessageHeader } from "./message";

/** A long compound word, a sentence, and an address with nowhere to break. */
const WORD = "Übersetzungsqualitätssicherungsberichterstattung";
const SENTENCE =
  "Die Übersetzungen für diese Sprache werden erst veröffentlicht, wenn alle Prüfungen abgeschlossen sind.";
const ADDRESS = "bartholomew.fitzgerald@northwind-industries-holdings.example.com";

const meta = {
  title: "UI/Long Text",
  parameters: {
    docs: {
      description: {
        component: "Components in a phone-width column with translated text that is hard to fit.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const PhoneWidth: Story = {
  render: () => (
    <div className="flex w-80 flex-col gap-6 p-4">
      <Alert data-testid="alert">
        <AlertTitle>{WORD}</AlertTitle>
        <AlertDescription>
          {SENTENCE} {ADDRESS}
        </AlertDescription>
      </Alert>
      <Card data-testid="card">
        <CardHeader>
          <CardTitle>{WORD}</CardTitle>
          <CardDescription>{SENTENCE}</CardDescription>
        </CardHeader>
        <CardContent>{SENTENCE}</CardContent>
      </Card>
      <Empty data-testid="empty">
        <EmptyHeader>
          <EmptyTitle>{WORD}</EmptyTitle>
          <EmptyDescription>{SENTENCE}</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Field data-testid="field" data-invalid>
        <FieldLabel htmlFor="long-text-field">{SENTENCE}</FieldLabel>
        <Input id="long-text-field" aria-invalid defaultValue={ADDRESS} />
        <FieldDescription>{SENTENCE}</FieldDescription>
        <FieldError>{SENTENCE}</FieldError>
      </Field>
      <Item data-testid="item" variant="outline">
        <ItemContent>
          <ItemTitle>{WORD}</ItemTitle>
          <ItemDescription>{SENTENCE}</ItemDescription>
        </ItemContent>
      </Item>
      <Label data-testid="label">
        <Checkbox />
        {SENTENCE}
      </Label>
      <Marker data-testid="marker" variant="separator">
        <MarkerContent>{WORD}</MarkerContent>
      </Marker>
      <Message data-testid="message">
        <MessageContent>
          <MessageHeader>{WORD}</MessageHeader>
          <div>
            {SENTENCE} {ADDRESS}
          </div>
        </MessageContent>
      </Message>
      <div data-testid="actions" className="flex flex-wrap gap-2">
        {/* Buttons and badges stay on one line, so the row around them wraps. */}
        <Button>Übersetzungen veröffentlichen</Button>
        <Button variant="outline">Zur Überprüfung senden</Button>
        <Badge>Demnächst verfügbar</Badge>
      </div>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    // The fallback font has other widths.
    await document.fonts.ready;
    const overflowing = Array.from(canvasElement.querySelectorAll("[data-testid]"))
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => element.getAttribute("data-testid"));
    await expect(overflowing).toEqual([]);
    await expect(canvas.getByRole("checkbox").getBoundingClientRect().width).toBe(16);
  },
};
