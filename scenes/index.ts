// Written by the scene library on every scene change. Do not edit by hand.
import type { ComponentType } from "react";
import Scene0 from "./lower-third";
import Scene1 from "./title-card";

// Each scene has its own props type.
export const sceneComponents: Record<string, ComponentType<any>> = {
  "lower-third": Scene0,
  "title-card": Scene1,
};
