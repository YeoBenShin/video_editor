import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Props = { name: string; role: string; accent: string };

/** A name and role bar that slides in at the bottom left, over the video. */
export default function LowerThird({ name, role, accent }: Props) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 18 } });
  const out = interpolate(frame, [durationInFrames - fps / 3, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", padding: "0 0 140px 100px", fontFamily: "Inter, Helvetica, sans-serif" }}>
      <div style={{ transform: `translateX(${(slide - 1) * 700}px)`, opacity: out, display: "flex" }}>
        <div style={{ width: 12, background: accent }} />
        <div style={{ background: "rgba(10,10,10,0.85)", padding: "20px 36px" }}>
          <div style={{ color: "white", fontSize: 56, fontWeight: 700 }}>{name}</div>
          <div style={{ color: accent, fontSize: 34, marginTop: 4 }}>{role}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
