import { useEffect, useRef, useState } from "preact/hooks";

import type { Box, Screenshot } from "../capture/types";
import { boxInPercent, type CoveredImage } from "../page/screenshot";

const MIN_COVER_SIDE = 4;

/** Shows the covered screenshot. Dragging over it covers more. */
export function ScreenshotView({
  screenshot,
  image,
  marks,
  onCover,
}: {
  screenshot: Screenshot;
  image: CoveredImage | null;
  marks: { id: number; boxes: Box[] }[];
  onCover: (box: Box) => void;
}) {
  const paper = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState("");
  const [drag, setDrag] = useState<{ from: Box; box: Box } | null>(null);
  const { area } = screenshot;

  useEffect(() => {
    if (!image) return undefined;
    const next = URL.createObjectURL(image.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);

  const pointOf = (event: PointerEvent): Box => {
    const rect = paper.current!.getBoundingClientRect();
    return {
      x: area.x + ((event.clientX - rect.x) / rect.width) * area.width,
      y: area.y + ((event.clientY - rect.y) / rect.height) * area.height,
      width: 0,
      height: 0,
    };
  };
  const dragged = drag && boxInPercent([drag.box], area);
  const style = (box: { left: number; top: number; width: number; height: number }) => ({
    left: `${box.left}%`,
    top: `${box.top}%`,
    width: `${box.width}%`,
    height: `${box.height}%`,
  });

  return (
    <div class="stage-view">
      <div
        ref={paper}
        class="paper coverable"
        style={{ maxWidth: `${area.width}px` }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          const from = pointOf(event);
          setDrag({ from, box: from });
        }}
        onPointerMove={(event) => {
          if (!drag) return;
          const to = pointOf(event);
          setDrag({
            from: drag.from,
            box: {
              x: Math.min(drag.from.x, to.x),
              y: Math.min(drag.from.y, to.y),
              width: Math.abs(to.x - drag.from.x),
              height: Math.abs(to.y - drag.from.y),
            },
          });
        }}
        onPointerUp={() => {
          if (drag && drag.box.width >= MIN_COVER_SIDE && drag.box.height >= MIN_COVER_SIDE) {
            onCover(drag.box);
          }
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {url && <img src={url} alt="Screenshot as it will be sent" draggable={false} />}
        {marks.map(({ id, boxes }) => {
          const box = boxInPercent(boxes, area);
          return box && <div key={id} class="mark" style={style(box)} />;
        })}
        {dragged && <div class="dragged" style={style(dragged)} />}
      </div>
    </div>
  );
}
