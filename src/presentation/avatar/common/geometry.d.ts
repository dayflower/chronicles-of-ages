export interface AvatarPath {
  name: string;
  holes?: unknown[]; // cut out with the even-odd rule
}
export function data(path: AvatarPath): string;
