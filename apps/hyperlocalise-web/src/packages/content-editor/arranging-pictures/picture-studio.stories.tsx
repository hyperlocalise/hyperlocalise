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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Title } from "@/components/ui/typography";
import { SAMPLE_IMAGE_TARGET } from "@/packages/content-editor/showing-files/media-samples.fixture";
import { NextStep, PictureStudio, StageFit, StageZoom } from "./picture-studio";

function Sample({ texts }: { texts: number }) {
  const [zoom, setZoom] = useState(100);
  return (
    <div className="flex h-dvh flex-col">
      <PictureStudio
        bar={
          <Title tagName="h2" typographyRole="group-title">
            Poster
          </Title>
        }
        stage={
          <StageFit ratio={1.6} zoom={zoom}>
            <img src={SAMPLE_IMAGE_TARGET} alt="Poster" className="size-full" />
          </StageFit>
        }
        tools={
          <Box pushToEnd>
            <StageZoom zoom={zoom} onZoomChange={setZoom} />
          </Box>
        }
        panelLabel="Text layers"
        panel={
          <>
            <Box flexSize="fill" overflow="scrollY">
              {Array.from({ length: texts }, (_, index) => (
                <Box key={index} padding="2u" border="bottom" borderTone="faint">
                  <Button size="xs" variant="ghost">
                    Text {index + 1}
                  </Button>
                </Box>
              ))}
            </Box>
            <NextStep hint="Saved, but not in the image yet.">
              <Button>Update image</Button>
            </NextStep>
          </>
        }
      />
    </div>
  );
}

const meta = {
  title: "Packages/Content editor/Arranging pictures/Picture Studio",
  component: Sample,
  parameters: { layout: "fullscreen" },
  args: { texts: 3 },
} satisfies Meta<typeof Sample>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Only the words scroll. The picture and the next step stay where they are. */
export const ManyTexts: Story = { args: { texts: 40 } };

/** The button between the two zoom buttons fits the picture again. */
export const Zoom: Story = {
  play: async ({ canvas }) => {
    const picture = canvas.getByRole("img", { name: "Poster" });
    const fits = picture.getBoundingClientRect().width;
    await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    await expect(picture.getBoundingClientRect().width / fits).toBeCloseTo(1.5, 1);
    await userEvent.click(canvas.getByRole("button", { name: /^Fit the picture. Zoom is 150/ }));
    await expect(picture.getBoundingClientRect().width).toBeCloseTo(fits, 0);
  },
};
