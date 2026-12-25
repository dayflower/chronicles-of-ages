// What the music of each medium leans towards. These are tendencies: the seed still decides, and may go another way.
export interface Mood {
  triple: number; // chance of three beats in a bar
  pace: number; // added to the tempo
  rhythm: "plain" | "flowing" | "skipping" | "long";
  backing: "roll" | "wave" | "sparse" | "stab" | "block";
  drums: "none" | "light" | "full" | "march";
  reed: OscillatorType;
  register: "deep" | "low" | "middle" | "high";
  wistful: number; // chance of chords that lean on the relative minor
}
const mood = (
  triple: number,
  pace: number,
  rhythm: Mood["rhythm"],
  backing: Mood["backing"],
  drums: Mood["drums"],
  reed: OscillatorType,
  register: Mood["register"],
  wistful: number,
): Mood => ({
  triple,
  pace,
  rhythm,
  backing,
  drums,
  reed,
  register,
  wistful,
});
// Keyed by the ID of the medium.
export const MOODS: Record<string, Mood> = {
  ice: mood(0.3, -8, "long", "sparse", "light", "sine", "high", 0.2),
  sea: mood(0.8, 0, "flowing", "wave", "light", "triangle", "middle", 0.15),
  sky: mood(0.35, 8, "flowing", "roll", "light", "sine", "high", 0),
  desert: mood(0.1, 0, "skipping", "stab", "full", "sawtooth", "middle", 0.5),
  forest: mood(0.5, 0, "plain", "roll", "light", "sine", "middle", 0.1),
  cavern: mood(0.15, -6, "plain", "roll", "light", "triangle", "deep", 0.7),
  void: mood(0.4, -12, "long", "wave", "none", "sine", "high", 0.4),
  marsh: mood(0.6, -6, "plain", "sparse", "light", "triangle", "low", 0.5),
  archive: mood(0.5, 0, "flowing", "roll", "none", "sawtooth", "middle", 0.3),
  beast: mood(0, 6, "skipping", "block", "march", "square", "low", 0),
  ruin: mood(0.25, -8, "long", "roll", "light", "square", "low", 0.8),
  dream: mood(0.7, -6, "flowing", "sparse", "none", "sine", "middle", 0.2),
};
