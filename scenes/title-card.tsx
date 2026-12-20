import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Props = { title: string; subtitle: string; background: string; color: string };

/** A full-screen title that springs in, with an optional subtitle. */
export default function TitleCard({ title, subtitle, background, color }: Props) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const exit = interpolate(frame, [durationInFrames - fps / 2, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{ background, color, justifyContent: "center", alignItems: "center", fontFamily: "Inter, Helvetica, sans-serif", opacity: exit }}
    >
      <div style={{ fontSize: 120, fontWeight: 800, transform: `translateY(${(1 - enter) * 60}px)`, opacity: enter }}>{title}</div>
      {subtitle ? (
        <div style={{ fontSize: 48, marginTop: 24, opacity: interpolate(frame, [fps / 3, fps], [0, 0.8], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
          {subtitle}
        </div>
      ) : null}
    </AbsoluteFill>
  );
}
