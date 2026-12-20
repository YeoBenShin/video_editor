/** Named colour looks. Each preset is a full set of colour adjustments. */
import { NEUTRAL_COLOR, type ColorAdjustments } from "./project";

export const COLOR_PRESETS = {
  none: {},
  warm: { temperature: 35, saturation: 1.1 },
  cool: { temperature: -35, saturation: 1.05 },
  vivid: { saturation: 1.45, contrast: 1.15 },
  muted: { saturation: 0.65, contrast: 0.95 },
  black_and_white: { saturation: 0, contrast: 1.2 },
  cinematic: { contrast: 1.2, saturation: 0.85, temperature: -10, exposure: -0.2 },
  teal_orange: { contrast: 1.15, saturation: 1.2, temperature: 20, hue: -8 },
  vintage: { contrast: 0.85, saturation: 0.7, temperature: 40, brightness: 1.05 },
  bright: { exposure: 0.4, contrast: 1.05 },
  dark_moody: { exposure: -0.5, contrast: 1.3, saturation: 0.8 },
} satisfies Record<string, Partial<ColorAdjustments>>;

export type ColorPresetName = keyof typeof COLOR_PRESETS;

export const COLOR_PRESET_NAMES = Object.keys(COLOR_PRESETS) as [ColorPresetName, ...ColorPresetName[]];

export function colorPreset(name: ColorPresetName): ColorAdjustments {
  return { ...NEUTRAL_COLOR, ...COLOR_PRESETS[name] };
}
