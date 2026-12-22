/**
 * A drag handle between two panels. Dragging changes `size` by the pointer
 * movement times `direction` (1: right/down grows the panel, -1: left/up grows it).
 */
import { useRef } from "react";

interface SplitterProps {
  orientation: "vertical" | "horizontal";
  size: number;
  direction: 1 | -1;
  onResize: (size: number) => void;
  label: string;
}

export function Splitter({ orientation, size, direction, onResize, label }: SplitterProps) {
  const start = useRef<{ pointer: number; size: number } | null>(null);
  const position = (event: React.PointerEvent) => (orientation === "vertical" ? event.clientX : event.clientY);

  return (
    <div
      className={`splitter ${orientation}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={size}
      data-testid={`splitter-${label}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { pointer: position(event), size };
        document.body.classList.add(orientation === "vertical" ? "resizing-x" : "resizing-y");
      }}
      onPointerMove={(event) => {
        if (!start.current) return;
        onResize(start.current.size + (position(event) - start.current.pointer) * direction);
      }}
      onPointerUp={() => {
        start.current = null;
        document.body.classList.remove("resizing-x", "resizing-y");
      }}
      onLostPointerCapture={() => {
        start.current = null;
        document.body.classList.remove("resizing-x", "resizing-y");
      }}
    />
  );
}
