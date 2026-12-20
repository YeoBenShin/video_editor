import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Props = { title: string; subtitle: string; background: string; color: string };

const TEXT_SHADOW = "0 2px 12px rgba(0,0,0,0.6), 0 1px 3px rgba(0,0,0,0.5)";

/** A centred title that springs in, with an optional subtitle. Draws over the video unless background is set. */
export default function TitleCard({ title, subtitle, background = "transparent", color }: Props) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const exit = interpolate(frame, [durationInFrames - fps / 2, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        background,
        color,
        textShadow: TEXT_SHADOW,
        justifyContent: "center",
        alignItems: "center",
        fontFamily: "Inter, Helvetica, sans-serif",
        opacity: exit,
      }}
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
