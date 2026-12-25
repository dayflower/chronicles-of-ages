// Types for the part of the engine used here. The .js files are an unmodified copy of
// `engine/` from the gen-avatar repository at e793e6b; change them there and copy again.
import type { AvatarPath } from "./common/geometry.js";

export interface Recipe {
  kind?: "human" | "robot" | "beast" | "blade" | "spirit";
  type?: string;
  seed: string;
  gender?: "male" | "female" | "neutral";
  age?: number;
  overrides?: Record<string, number | boolean>;
}
export function generateAvatar(recipe: Recipe): { paths: AvatarPath[] };
