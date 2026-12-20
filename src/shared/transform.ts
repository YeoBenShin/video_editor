/**
 * Turns a clip transform into plain CSS for the clip's full-frame wrapper, so
 * the Remotion Player and the renderer draw it the same way.
 */
import { IDENTITY_TRANSFORM, type ClipTransform } from "./project";

export interface TransformStyle {
  transform?: string;
  transformOrigin?: string;
  opacity?: number;
}

export function isIdentityTransform(transform: ClipTransform): boolean {
  return (
    transform.x === IDENTITY_TRANSFORM.x &&
    transform.y === IDENTITY_TRANSFORM.y &&
    transform.scale === IDENTITY_TRANSFORM.scale &&
    transform.opacity === IDENTITY_TRANSFORM.opacity
  );
}

/** CSS for a transform: translate in composition pixels, then scale about the frame centre. Empty for identity. */
export function transformStyle(transform: ClipTransform): TransformStyle {
  const style: TransformStyle = {};
  const moved = transform.x !== 0 || transform.y !== 0 || transform.scale !== 1;
  if (moved) {
    style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`;
    style.transformOrigin = "50% 50%";
  }
  if (transform.opacity !== 1) style.opacity = transform.opacity;
  return style;
}
