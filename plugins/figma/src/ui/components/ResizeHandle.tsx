/**
 * The corner grip that resizes the plugin window. Figma windows have no native resize, so the UI measures the drag and asks the sandbox to resize: live, at most once per animation frame, and once more with `save` when the drag ends, so the size is written to `figma.clientStorage` once per drag rather than on every frame.
 */

import { type JSX, type PointerEvent, useRef } from "react";
import type { WindowSize } from "../../ipc/contract.js";

interface ResizeHandleProps {
  onResize: (size: WindowSize & { save?: boolean }) => void;
}

export const ResizeHandle = ({ onResize }: ResizeHandleProps): JSX.Element => {
  const origin = useRef<{ x: number; y: number } & WindowSize>(undefined);
  const last = useRef<WindowSize>(undefined);
  const frame = useRef(0);

  const onPointerMove = (event: PointerEvent): void => {
    const start = origin.current;
    if (!start) return;
    const size = {
      width: start.width + event.screenX - start.x,
      height: start.height + event.screenY - start.y
    };
    last.current = size;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => onResize(size));
  };

  // Fires after pointerup and on pointercancel alike, so a cancelled drag still keeps the size it reached.
  const onEnd = (): void => {
    origin.current = undefined;
    cancelAnimationFrame(frame.current);
    if (last.current) onResize({ ...last.current, save: true });
    last.current = undefined;
  };

  return (
    <div
      className="resize-handle"
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        origin.current = {
          x: event.screenX,
          y: event.screenY,
          width: window.innerWidth,
          height: window.innerHeight
        };
      }}
      onPointerMove={onPointerMove}
      onLostPointerCapture={onEnd}
    >
      <svg viewBox="0 0 12 12" width="12" height="12">
        <path d="M11 4 4 11M11 8 8 11" stroke="currentColor" />
      </svg>
    </div>
  );
};
