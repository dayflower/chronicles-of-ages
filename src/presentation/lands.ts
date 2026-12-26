// Silhouettes of every kind of place in the dictionary. Each stands on the origin and fits a box
// about 90 wide and 56 tall, with its landmark left of the middle, clear of a building.
import type { Rng } from "../core/rng.ts";
import { between, n, oval, spike } from "./backdrop.ts";

// Each entry is a shape of its own, drawn in this order.
export interface Land {
  pool?: string[]; // water, holes in the ground
  back?: string[];
  front?: string[];
  gaps?: string[]; // windows and doors
  over?: string[]; // things inside those
  lines?: string[];
  veil?: string[]; // mist in front of everything
}

const reed = (x: number, y: number, tall: number, lean: number) =>
  `M${n(x - 1.2)} ${n(y)}Q${n(x - 0.8)} ${n(y - tall * 0.6)} ${n(x + lean)} ${n(y - tall)}Q${n(x + 1.2)} ${n(y - tall * 0.6)} ${n(x + 1.2)} ${n(y)}Z`;
const cattail = (x: number, y: number) => oval(x, y, 1.9, 5);
// A floating leaf, seen at a slant, with a notch cut out of it.
const pad = (x: number, y: number, s: number) =>
  `M${n(x)} ${n(y)}L${n(x + s)} ${n(y - s * 0.12)}A${n(s)} ${n(s * 0.36)} 0 1 1 ${n(x + s * 0.7)} ${n(y - s * 0.27)}Z`;
const rubble = (x: number, y: number, s: number) =>
  `M${n(x - s)} ${n(y)}l${n(s * 0.4)} ${n(-s * 0.8)}l${n(s * 0.7)} ${n(-s * 0.1)}l${n(s * 0.9)} ${n(s * 0.9)}Z`;
const column = (x: number, y: number, tall: number, whole: boolean) =>
  `M${n(x - 5)} ${n(y)}v-3h2V${n(y - tall)}${
    whole ? "h-2v-3h10v3h-2" : "l2 3l2 -5l2 4"
  }V${n(y - 3)}h2v3Z`;

// A ring one can see through; its inner edge runs the other way.
const ring = (x: number, y: number, outer: number, inner: number) =>
  `${oval(x, y, outer, outer)}M${n(x - inner)} ${n(y)}a${n(inner)} ${n(inner)} 0 1 1 ${n(inner * 2)} 0a${n(inner)} ${n(inner)} 0 1 1 ${n(-inner * 2)} 0Z`;

// By the last word of the name of a place.
export const LANDS: Record<string, (r: Rng) => Land> = {
  // Marsh
  泥沼: (r) => {
    const lean = between(r, -3, 3);
    return {
      pool: [oval(8, 3, 32, 8), oval(-30, 7, 11, 3)],
      front: [
        // A dead tree sinking at the edge
        `M-30 3Q-26 -14 ${n(-29 + lean)} -30L${n(-38 + lean)} -41L${n(-27 + lean)} -34L${n(-22 + lean)} -48L${n(-22 + lean)} -32L${n(-10 + lean)} -39L${n(-21 + lean)} -26Q-20 -10 -16 3Z`,
        "M-42 5q9 -9 20 -1q10 -5 14 1Z",
        "M22 -1q7 -8 15 -1q6 -2 8 4h-24Z",
      ],
      lines: [oval(4, 3, 5, 1.6), oval(18, 6, 3.4, 1.1), "M-6 7h9M22 3h7"],
    };
  },
  葦原: (r) => {
    const stems: string[] = [],
      heads: string[] = [];
    for (let i = 0; i < 17; i++) {
      const x = -40 + i * 5 + between(r, -1.5, 1.5),
        y = between(r, -2, 8),
        tall = between(r, 22, 46) * (1 - Math.abs(i - 6) / 26),
        lean = between(r, 2, 9);
      stems.push(reed(x, y, tall, lean));
      if (i % 3 !== 1) heads.push(cattail(x + lean, y - tall - 1));
    }
    return {
      pool: [oval(6, 7, 26, 4)],
      front: [...stems, ...heads],
    };
  },
  浮き草地: (r) => {
    const flower = (x: number, y: number) =>
      `M${n(x - 7)} ${n(y - 5)}Q${n(x - 4)} ${n(y + 1)} ${n(x)} ${n(y)}Q${n(x + 4)} ${n(y + 1)} ${n(x + 7)} ${n(y - 5)}L${n(x + 3)} ${n(y - 4)}L${n(x)} ${n(y - 10)}L${n(x - 3)} ${n(y - 4)}Z`;
    return {
      pool: [oval(0, 2, 45, 14)],
      back: [pad(-6, -6, 11), pad(20, -5, 12)],
      front: [
        pad(-26, 0, 14 + between(r, 0, 3)),
        pad(4, 6, 15 + between(r, 0, 3)),
        pad(31, 4, 9),
        pad(-12, 12, 8),
        flower(-27, -3),
        flower(29, -7),
      ],
    };
  },
  霧の淵: (r) => {
    const top = between(r, 38, 46);
    return {
      pool: [oval(2, 5, 34, 9)],
      back: [
        `M-44 2L-40 ${n(-top)}L-31 ${n(-top - 5)}L-24 ${n(-top * 0.6)}L-15 ${n(-top * 0.5)}L-10 0Z`,
        `M44 2L41 ${n(-top * 0.8)}L32 ${n(-top * 0.95)}L25 ${n(-top * 0.4)}L16 0Z`,
      ],
      lines: ["M-12 5h12M6 9h14M8 2h10"],
      veil: [
        "M-46 -13q12 -9 27 -3t30 -1t29 3q-12 7 -30 4t-32 2t-24 -5Z",
        "M-34 -1q12 -6 24 -1t26 -1t26 2q-14 6 -30 3t-26 1t-20 -4Z",
        "M-22 -25q10 -6 22 -2t24 0q-10 6 -22 4t-24 -2Z",
      ],
    };
  },
  // Ruined city
  崩れた塔: (r) => {
    const tall = between(r, 46, 53);
    return {
      back: ["M-44 3V-14l5 -4l4 6l6 -2V3Z", "M18 3V-11l6 -5l4 5l8 2V3Z"],
      front: [
        `M-26 4L-23 ${n(-tall)}L-17 ${n(-tall - 3)}L-14 ${n(-tall + 9)}L-8 ${n(-tall + 6)}L-4 ${n(-tall + 21)}L1 ${n(-tall + 19)}L4 4Z`,
        rubble(14, 6, 7),
        rubble(29, 5, 5),
        rubble(-36, 6, 6),
      ],
      gaps: [
        "M-19 -29v-6a3 3 0 0 1 6 0v6Z",
        "M-11 -13v-6a3 3 0 0 1 6 0v6Z",
        "M-18 4v-7a4 4 0 0 1 8 0v7Z",
      ],
    };
  },
  広場跡: (r) => ({
    pool: [oval(0, 4, 36, 9)],
    back: [column(-22, -3, 30, true), column(-6, -5, 24, false)],
    front: [
      column(-36, 4, between(r, 32, 38), true),
      column(34, 5, between(r, 12, 20), false),
      // A fallen column
      "M2 9l22 -6l2 5l-22 6Z",
    ],
    lines: [oval(0, 4, 22, 5), "M-36 4h72M0 -5v18"],
  }),
  地下街: (r) => ({
    back: [
      `M-44 0V${n(-between(r, 24, 30))}h10v-6h9v9h8V0Z`,
      "M20 0V-20h8v-5h10V0Z",
    ],
    front: ["M-27 6V-14Q-27 -34 -5 -34Q17 -34 17 -14V6Z"],
    gaps: ["M-19 6V-13Q-19 -26 -5 -26Q9 -26 9 -13V6Z"],
    // Steps going down
    lines: ["M-19 5h28M-17 0h24M-15 -5h20M-13 -9.500h16M-11 -13.500h12"],
  }),
  工廠跡: (r) => ({
    back: [
      `M-40 0L-38 ${n(-between(r, 46, 52))}l3 3l3 -4L-28 0Z`,
      "M-24 0V-31h9V0Z",
    ],
    front: ["M-42 5V-16L-24 -27V-16L-6 -27V-16L12 -27V-16L24 -23V-9l6 5l5 9Z"],
    gaps: ["M-36 -9h8v6h-8ZM-22 -9h8v6h-8ZM-8 -9h8v6h-8Z", "M8 5V-7h9V5Z"],
  }),
  // Ice
  氷棚: (r) => ({
    pool: [oval(8, 6, 38, 8)],
    back: [`M-44 2V${n(-between(r, 38, 44))}L-26 -40L-8 -34L2 -26V2Z`],
    gaps: [
      "M-31 -25L-27 -14L-30 -9L-26 5L-24 -9L-22 -14L-26 -25Z",
      "M-6 -24L-4 -12L-6 -6L-1 -13L-3 -24Z",
    ],
    front: [
      "M-46 5V-20L-30 -25L8 -23L22 -17L17 -9L21 -1L12 5Z",
      "M26 5l6 -5l9 1l3 4l-8 3Z",
    ],

    lines: ["M24 11h11M8 11h7", "M-36 -34l6 7M-14 -31l-3 6"],
  }),
  雪原: (r) => {
    const fir = (x: number, y: number, s: number) =>
      `M${n(x)} ${n(y - s)}L${n(x + s * 0.24)} ${n(y - s * 0.6)}H${n(x + s * 0.12)}L${n(x + s * 0.33)} ${n(y - s * 0.28)}H${n(x + s * 0.16)}L${n(x + s * 0.4)} ${n(y)}H${n(x - s * 0.4)}L${n(x - s * 0.16)} ${n(y - s * 0.28)}H${n(x - s * 0.33)}L${n(x - s * 0.12)} ${n(y - s * 0.6)}H${n(x - s * 0.24)}Z`;
    return {
      back: [
        "M-46 4Q-34 -20 -14 -13Q4 -24 20 -11Q38 -13 46 4Z",
        fir(-5, -12, between(r, 18, 24)),
      ],
      front: [
        fir(-27, 0, between(r, 34, 42)),
        fir(-10, 1, 25),
        "M-46 6Q-30 -7 -8 3Q14 -9 46 6Q0 13 -46 6Z",
      ],
    };
  },
  凍湖: (r) => ({
    pool: [oval(0, 2, 44, 13)],
    front: [
      spike(-36, 2, 13, between(r, 24, 32), 3),
      spike(-27, 0, 11, between(r, 34, 42), -2),
      spike(-19, -3, 9, 20, 3),
      spike(33, -2, 11, 17, 3),
      spike(40, 1, 8, 11, 3),
    ],
    lines: [
      "M4 3L-8 -5L-10 -10M4 3L16 -4L30 -5M4 3L22 10M4 3L-10 9L-22 8M-8 -5L-18 -2M16 -4L18 -10",
    ],
  }),
  氷窟: (r) => {
    const top = between(r, 40, 47);
    return {
      back: [spike(-34, 3, 26, 34, -4), spike(30, 3, 26, 30, 4)],
      front: [
        `M-36 5L-32 -20L-20 ${n(-top + 6)}L-6 ${n(-top)}L10 ${n(-top + 5)}L22 -22L28 5Z`,
      ],
      // The mouth, with icicles along its upper edge
      gaps: [
        "M-24 5L-21 -15L-17 -22L-14 -12L-10 -27L-6 -14L-2 -27L2 -13L7 -22L12 -14L15 5Z",
      ],
    };
  },
  // Sea
  入り江: (r) => ({
    pool: [oval(4, 4, 40, 11)],
    back: [
      `M-46 1Q-42 ${n(-between(r, 26, 34))} -24 -24Q-8 -20 2 -9Q22 -18 36 -11Q46 -6 46 1Q20 -7 0 -6Q-26 -6 -46 1Z`,
    ],
    front: [
      "M-47 5L-45 -13L-38 -22L-28 -16L-25 -5L-15 3L-22 8L-36 10Z",
      // A sail boat at anchor
      "M-9 4h20l-4 5h-12Z",
      "M0 2V-19L11 2Z",
      "M-2 2V-13L-9 2Z",
    ],
    lines: ["M14 11q3 -3 6 0t6 0M-16 11q3 -3 6 0"],
  }),
  岩礁: (r) => ({
    pool: [oval(0, 4, 46, 12)],
    back: [
      `M-14 2L-9 ${n(-between(r, 24, 30))}L-3 -20L4 2Z`,
      "M20 0L27 -19L34 -12L38 0Z",
    ],
    front: [
      `M-42 6L-37 -20L-31 ${n(-between(r, 36, 44))}L-25 -28L-21 -31L-13 6Z`,
      "M-4 9L2 -9L8 -14L14 -4L20 9Z",
      "M31 8L36 -3L43 7Z",
    ],
    lines: [
      "M-46 9q4 -4 8 0t8 0t8 0t8 0M-8 12q4 -4 8 0t8 0t8 0M28 11q4 -4 8 0",
    ],
  }),
  砂州: (r) => ({
    pool: [oval(0, 3, 47, 14)],
    back: ["M-36 -5Q-14 -14 8 -8Q24 -12 38 -5Q10 -2 -36 -5Z"],
    front: [
      "M-44 5Q-32 -8 -8 -3Q14 1 32 -4Q44 -4 40 2Q22 11 -4 7Q-30 4 -44 5Z",
      // A mooring post and what the tide left
      `M-29 2V${n(-between(r, 24, 30))}h4V2Z`,
      `M-17 2V${n(-between(r, 16, 21))}h4V2Z`,
      "M2 1L16 -8L18 -14L20 -9L26 -11L19 -6L6 4Z",
    ],
    lines: ["M-27 -20Q-20 -9 -15 -14", "M-30 11q4 -3 8 0t8 0M16 12q4 -3 8 0"],
  }),
  小島: (r) => {
    const lean = between(r, 3, 9);
    const x = -16 + lean;
    return {
      pool: [oval(0, 4, 47, 13)],
      front: [
        "M-36 6Q-26 -8 -8 -7Q14 -9 34 6Q0 13 -36 6Z",
        `M-21 -3Q-20 -22 ${n(x - 1)} -40L${n(x + 3)} -39Q-15 -20 -15 -3Z`,
        `M${n(x)} -40Q${n(x - 12)} -51 ${n(x - 21)} -35Q${n(x - 11)} -42 ${n(x)} -38Z`,
        `M${n(x)} -40Q${n(x + 12)} -51 ${n(x + 21)} -34Q${n(x + 11)} -42 ${n(x)} -38Z`,
        `M${n(x)} -40Q${n(x - 13)} -40 ${n(x - 13)} -24Q${n(x - 8)} -34 ${n(x + 1)} -37Z`,
        `M${n(x)} -40Q${n(x + 13)} -39 ${n(x + 13)} -23Q${n(x + 8)} -34 ${n(x)} -37Z`,
        `M${n(x)} -39Q${n(x - 2)} -52 ${n(x + 9)} -52Q${n(x + 3)} -47 ${n(x + 2)} -39Z`,
      ],
      lines: ["M-44 9q4 -3 8 0t8 0M22 12q4 -3 8 0t8 0"],
    };
  },
  // Sky: the land hangs in the air, so it shows its underside
  浮き島: (r) => ({
    back: [
      `M-46 4L-30 13L-20 12L${n(-between(r, 3, 9))} 22L6 14L22 17L46 4Z`,
      oval(-6, -30, 9, 8),
    ],
    front: [
      "M-47 4Q-30 -9 0 -7Q32 -9 47 4Q0 11 -47 4Z",
      "M-28 -3Q-24 -14 -24 -24H-19Q-19 -14 -14 -3Z",
      oval(-22, -34, 15, between(r, 11, 14)),
      oval(-33, -27, 9, 7),
      oval(-11, -27, 9, 7),
      oval(30, -6, 7, 5),
    ],
  }),
  雲棚: (r) => {
    const puff = (x: number, y: number, s: number) => [
      oval(x - s * 0.55, y - s * 0.25, s * 0.5, s * 0.36),
      oval(x, y - s * 0.45, s * 0.55, s * 0.5),
      oval(x + s * 0.55, y - s * 0.22, s * 0.48, s * 0.34),
      `M${n(x - s * 1.15)} ${n(y)}Q${n(x - s)} ${n(y - s * 0.3)} ${n(x)} ${n(y - s * 0.3)}T${n(x + s * 1.15)} ${n(y)}Z`,
    ];
    return {
      back: [...puff(12, -18, between(r, 19, 23)), ...puff(27, 1, 17)],
      front: [...puff(-20, -26, between(r, 12, 15)), ...puff(-15, 6, 27)],
      lines: ["M-34 -20h30M-2 -12h34"],
    };
  },
  風穴: (r) => ({
    back: ["M8 5L14 -26L28 -30L42 -12L46 5Z"],
    front: [
      `M-44 5L-41 -22L-30 ${n(-between(r, 41, 47))}L-10 -44L8 -36L18 -14L22 5Z`,
    ],
    gaps: [oval(-13, -17, 15, 16)],
    lines: [
      "M-46 -17H-14Q-6 -17 -6 -22Q-6 -26 -10 -26Q-13 -25 -13 -22",
      "M-38 -10H4Q12 -10 12 -5Q11 -1 7 -2",
    ],
  }),
  吊り庭: (r) => ({
    back: [oval(-28, -17, 9, 8), oval(-13, -20, 11, between(r, 9, 13))],
    front: [
      "M-46 -51h70v5h-70Z",
      "M-42 -46h2v33h-2Z",
      "M18 -46h2v33h-2Z",
      "M-42 -13H20L15 -3H-37Z",
      oval(-21, -15, 8, 7),
      oval(-3, -14, 9, 6),
      oval(9, -14, 6, 5),
    ],
    lines: [
      // Trailing vines
      `M-32 -3V${n(between(r, 5, 10))}M-24 -3V4M-14 -3V9M-5 -3V3M4 -3V${n(between(r, 5, 9))}M11 -3V2`,
    ],
  }),
  // Desert
  砂丘: (r) => {
    const top = between(r, 34, 42),
      crest = `-14 ${n(-top)}Q-19 -20 -9 -12Q0 -4 -6 6`;
    return {
      // The side away from the wind lies in shade
      back: [
        `M${crest}L24 6Q4 -2 -14 ${n(-top)}Z`,
        "M20 -20Q38 -4 46 4H28Q30 -8 20 -20Z",
      ],
      front: [
        `M-46 6Q-28 -8 ${crest}Z`,
        "M2 6Q14 -4 20 -20Q18 -8 28 5Z",
        "M-34 8Q0 0 46 7Q10 13 -34 8Z",
      ],
      lines: ["M-44 11q8 -4 16 0t16 0"],
    };
  },
  岩陰: (r) => ({
    back: ["M8 4L13 -13L25 -17L36 -8L42 4Z"],
    front: [
      `M-42 5L-37 -26L-28 ${n(-between(r, 40, 46))}L6 -43L27 -33L24 -26L-6 -22L-13 5Z`,
      rubble(32, 7, 6),
    ],
    pool: ["M-14 5L-7 -22L23 -26L12 6Z"],
    lines: ["M-32 -14l9 -3M-30 -28l14 -4M-34 -4h7", "M-2 7h9"],
  }),
  涸れ谷: (r) => ({
    back: ["M-14 -4L-10 -17L4 -21L16 -17L20 -4Z"],
    // The bed of a river that is gone, winding towards us
    pool: ["M0 -6Q10 -2 -1 2Q-13 7 -9 14L17 13Q13 8 17 3Q21 -2 9 -6Z"],
    front: [
      `M-46 5V${n(-between(r, 38, 45))}H-27L-23 -26H-17L-13 -10L-9 3Z`,
      `M46 5V${n(-between(r, 29, 36))}H32L29 -20H23L20 3Z`,
    ],
    lines: ["M-1 9l7 -2l5 3M6 7l1 -5l5 -1M7 2l-3 -4"],
  }),
  泉地: (r) => {
    const palm = (x: number, y: number, tall: number, lean: number) => {
      const X = x + lean,
        Y = y - tall;
      return [
        `M${n(x - 2)} ${n(y)}Q${n(x - 1)} ${n(y - tall / 2)} ${n(X - 1)} ${n(Y)}H${n(X + 1.5)}Q${n(x + 3)} ${n(y - tall / 2)} ${n(x + 3)} ${n(y)}Z`,
        ...[
          [-15, 6],
          [15, 7],
          [-10, 14],
          [11, 14],
          [-6, -8],
          [8, -7],
        ].map(
          ([a, b]) =>
            `M${n(X)} ${n(Y - 1)}Q${n(X + a * 0.6)} ${n(Y - 7)} ${n(X + a)} ${n(Y + b)}Q${n(X + a * 0.5)} ${n(Y - 1)} ${n(X)} ${n(Y + 2)}Z`,
        ),
      ];
    };
    return {
      pool: [oval(8, 5, 28, 8)],
      back: palm(-12, -3, 25, 5),
      front: [
        ...palm(-28, 2, between(r, 34, 40), between(r, -4, 1)),
        "M-40 5q8 -8 20 0Z",
        reed(32, 1, 13, 4),
        reed(35, 2, 17, 2),
        reed(38, 2, 12, -4),
      ],
      lines: ["M0 5h10M12 9h9"],
    };
  },
  // Forest
  樹洞: (r) => ({
    back: [
      oval(-32, -39, 15, 11),
      oval(16, -40, 17, 11),
      oval(-8, -46, 20, between(r, 8, 10)),
    ],
    front: [
      "M-46 6Q-30 2 -27 -14Q-24 -28 -31 -42L-22 -38L-16 -50L-9 -38L3 -50L3 -40L15 -44Q6 -28 9 -13Q12 2 30 6Z",
    ],
    gaps: [oval(-9, -10, 9, between(r, 12, 15))],
    lines: ["M-24 0q3 -9 2 -18M7 -1q-2 -8 0 -16"],
  }),
  林床: (r) => {
    const cap = (x: number, y: number, s: number) =>
      `M${n(x - s)} ${n(y - s)}Q${n(x)} ${n(y - s * 2.6)} ${n(x + s)} ${n(y - s)}H${n(x + s * 0.3)}V${n(y)}H${n(x - s * 0.3)}V${n(y - s)}Z`;
    return {
      back: [-38, -21, 0, 19, 35].map((x) => {
        const w = between(r, 5, 9);
        return `M${n(x - w / 2 - 2)} 1L${n(x - w / 2)} -50H${n(x + w / 2)}L${n(x + w / 2 + 2)} 1Z`;
      }),
      front: [
        cap(-28, 5, between(r, 9, 11)),
        cap(-12, 7, 6),
        cap(35, 6, 7),
        "M-4 6Q0 -10 -10 -15Q2 -14 3 -2Q6 -15 18 -14Q8 -8 9 6Z",
      ],
    };
  },
  苔原: (r) => ({
    back: [
      "M-32 1Q-24 -20 -8 -19Q8 -18 14 1Z",
      "M12 0Q20 -14 30 -13Q42 -10 44 1Z",
    ],
    front: [
      `M-46 6Q-44 ${n(-between(r, 14, 19))} -29 -15Q-14 -14 -12 6Z`,
      "M-16 8Q-10 -8 4 -8Q18 -7 22 8Z",
      "M24 7Q28 -3 36 -3Q44 -2 46 7Z",
    ],
    lines: [
      // Spore stalks
      ...[-36, -30, -24, -1, 5, 34].map((x) => {
        const y = x < -20 ? -14 : x < 20 ? -7 : -2,
          t = between(r, 8, 15);
        return `M${x} ${y}q0 ${n(-t)} 3 ${n(-t)}q3 0 2 3`;
      }),
    ],
  }),
  根の広間: (r) => ({
    back: ["M-37 3Q-35 -28 -6 -30Q23 -28 26 3Z"],
    gaps: ["M-29 4Q-27 -22 -6 -23Q15 -22 18 4Z"],
    front: [
      `M-46 6Q-40 -12 -34 -24Q-26 ${n(-between(r, 44, 50))} -4 -47Q22 -46 28 -22Q32 -8 44 6H31Q22 -8 19 -20Q14 -34 -4 -35Q-24 -34 -27 -18Q-30 -4 -36 6Z`,
      "M-21 6Q-17 -10 -19 -32L-12 -34Q-12 -10 -15 6Z",
      "M3 6Q6 -12 1 -33L8 -31Q12 -12 9 6Z",
    ],
  }),
  // Underground
  空洞: (r) => ({
    front: [
      `M-46 6Q-47 -28 -26 -38Q-4 ${n(-between(r, 46, 54))} 20 -38Q42 -28 45 6Z`,
    ],
    gaps: ["M-35 6Q-36 -18 -20 -27Q-2 -34 14 -27Q31 -18 33 6Z"],
    lines: ["M-21 5l4 -7l7 -2l5 9M4 5l3 -5l6 1l3 4"],
  }),
  鍾乳洞: (r) => {
    const tooth = () => between(r, -4, 4);
    return {
      front: [
        `M-46 6Q-49 -28 -34 -42Q-20 ${n(-between(r, 50, 55))} 0 -50Q26 -52 38 -38Q48 -24 44 6Z`,
      ],
      gaps: [
        `M-39 6Q-41 -22 -35 -31L-31 ${n(-15 + tooth())}L-27 -37L-22 ${n(-22 + tooth())}L-17 -40L-10 ${n(-11 + tooth())}L-3 -41L2 ${n(-25 + tooth())}L8 -41L15 ${n(-19 + tooth())}L22 -38L27 ${n(-24 + tooth())}L32 -31Q39 -20 37 6Z`,
      ],
      over: [
        spike(-29, 6, 13, between(r, 14, 18)),
        spike(-19, 6, 8, 9),
        spike(-4, 6, 12, between(r, 10, 13)),
        spike(13, 6, 11, 13),
        spike(26, 6, 10, between(r, 15, 20)),
      ],
    };
  },
  縦穴: (r) => ({
    front: [oval(-2, 1, 42, 14)],
    gaps: [oval(-2, 2, 31, 9)],
    // A winch over the shaft
    lines: [
      `M-26 -3L-4 ${n(-between(r, 42, 48))}L16 -4M-4 -42V4M-15 -21H5`,
      "M-8 4h8v5h-8Z",
    ],
  }),
  地底湖: (r) => ({
    back: [
      `M-46 -2V-32Q-24 ${n(-between(r, 48, 54))} 0 -48Q28 -50 46 -30V-2L38 -26L32 -18L26 -32L18 -34L12 -20L5 -36L-6 -36L-13 -22L-19 -36L-27 -32L-33 -14L-38 -27Z`,
    ],
    pool: [oval(0, 4, 44, 12)],
    front: ["M-46 6L-41 -7L-34 -10L-26 5Z", "M30 7L35 -4L42 -6L46 6Z"],
    lines: [oval(-13, 4, 11, 3), oval(-13, 4, 4, 1), "M8 9h14M4 0h9"],
  }),
  // Among the stars
  小惑星: (r) => ({
    front: [
      `M-42 -10L-35 -30L-17 ${n(-between(r, 40, 46))}L4 -39L19 -26L24 -8L14 8L-10 13L-32 7Z`,
      "M32 -30l6 -4l6 3l-1 7l-7 2Z",
      "M31 -5l4 -3l4 3l-3 4Z",
    ],
    gaps: [
      oval(-20, -23, between(r, 7, 9), 6),
      oval(1, -10, 9, 7),
      oval(-24, -3, 5, 4),
      oval(5, -29, 4, 3),
    ],
  }),
  漂流船: (r) => {
    // A spaceship broken in two, turned out of its course
    const turn = between(r, -0.42, -0.24),
      at = (u: number, v: number) => [
        -3 + (u * Math.cos(turn) - v * Math.sin(turn)) * 0.95,
        -20 + (u * Math.sin(turn) + v * Math.cos(turn)) * 0.95,
      ],
      part = (...points: [number, number][]) =>
        `M${points.map(([u, v]) => at(u, v).map(n).join(" ")).join("L")}Z`,
      port = (u: number, v: number, s: number) => {
        const [x, y] = at(u, v);
        return oval(x, y, s, s);
      },
      gap = between(r, 5, 9);
    return {
      back: [
        // Fins
        part([-9, -8], [-19, -24], [-9, -24], [8, -8]),
        part([-9, 8], [-17, 21], [-8, 21], [6, 8]),
        rubble(35, 5, 4),
        rubble(-37, -34, 3),
      ],
      front: [
        part(
          [40, 1],
          [34, -5],
          [20, -10],
          [-15, -10],
          [-20, -6],
          [-15, -2],
          [-22, 2],
          [-16, 6],
          [-19, 10],
          [20, 10],
          [34, 6],
        ),
        // The engines, torn off and drifting behind
        part(
          [-20 - gap, -9],
          [-33 - gap, -9],
          [-39 - gap, -14],
          [-39 - gap, -4],
          [-35 - gap, 0],
          [-39 - gap, 4],
          [-39 - gap, 14],
          [-33 - gap, 9],
          [-21 - gap, 9],
          [-25 - gap, 5],
          [-18 - gap, 1],
          [-24 - gap, -4],
        ),
      ],
      gaps: [
        part([33, -3], [24, -6], [22, -1], [34, 0]),
        port(12, -2, 2.4),
        port(3, -2, 2.4),
        port(-6, -2, 2.4),
      ],
    };
  },
  環礁台: (r) => ({
    // A shelf of rock adrift: a rim around a lagoon that holds nothing but the void
    back: [
      `M-46 -17L-37 -5L-28 -3L-22 ${n(between(r, 6, 11))}L-12 2L-4 ${n(between(r, 13, 18))}L6 3L16 7L24 -4L34 -7L40 -17Z`,
      ...[-31, -17, -2, 13, 26].map((x) =>
        spike(x, -21, between(r, 9, 13), between(r, 9, 19), between(r, -3, 3)),
      ),
    ],
    front: [oval(-3, -17, 43, 11), rubble(38, 4, 4), rubble(-41, 6, 3)],
    gaps: [oval(-3, -18, 31, 6.5)],
    over: [
      // The landing stage in the middle
      oval(-3, -18, 12, 3),
      "M-4 -18V-33H-2V-18Z",
      oval(-3, -34, 2.6, 2.6),
      oval(-23, -18, 0.8, 0.8),
      oval(17, -20, 0.8, 0.8),
      oval(20, -16, 0.8, 0.8),
    ],
  }),
  停泊環: (r) => {
    const t = between(r, -0.4, 0.4);
    return {
      front: [
        ring(-10, -23, 28, 21),
        ...[0, 1, 2, 3].map((i) => {
          const a = t + (i * Math.PI) / 2 + 0.785;
          return ring(-10 + Math.cos(a) * 25, -23 + Math.sin(a) * 25, 5, 1.5);
        }),
        "M-24 8L-18 1H-2L4 8Z",
      ],
      // A ship coming in
      back: [
        "M-27 -23L-22 -28H-7L4 -22.500L-7 -17H-22Z",
        "M-20 -27L-26 -34H-18L-10 -27Z",
        "M-20 -18L-26 -11H-18L-10 -18Z",
      ],
    };
  },
  // Library
  書架の谷: (r) => {
    // Books of uneven height on each shelf, seen as gaps above them
    const shelf = (x: number, y: number, count: number) =>
      Array.from({ length: count }, (_, i) => {
        const t = between(r, 5, 9);
        return `M${n(x + i * 4)} ${y}v${n(-t)}h2.800v${n(t)}Z`;
      });
    return {
      back: ["M-10 1V-38H14V1Z"],
      gaps: [
        "M-43 -39h26v10h-26ZM-43 -26h26v10h-26ZM-43 -13h26v11h-26Z",
        "M20 -33h22v9h-22ZM20 -20h22v9h-22ZM20 -7h22v8h-22Z",
        "M-3 1V-27H7V1Z",
      ],
      front: ["M-47 6V-51H-13V6Z", "M16 6V-43H46V6Z"],
      over: [
        ...[-29, -16, -2].flatMap((y) => shelf(-42, y, 6)),
        ...[-24, -11, 1].flatMap((y) => shelf(21, y, 5)),
      ],
    };
  },
  目録室: (r) => ({
    back: [`M10 4V${n(-between(r, 18, 28))}H42V4Z`],
    front: ["M-42 6V-45H6V6Z", "M-46 -50H10V-45H-46Z"],
    gaps: [-41, -30, -19, -8].flatMap((y) =>
      [-38, -23, -8].map((x) => `M${x} ${y}h11v7h-11Z`),
    ),
    over: [
      ...[-41, -30, -19, -8].flatMap((y) =>
        [-38, -23, -8].map((x) => `M${x + 4} ${y + 2.5}h3v2h-3Z`),
      ),
      // One drawer left open
      `M${[-39, -24, -9][r.int(3)]} ${[-31, -20][r.int(2)]}h13v9h-13Z`,
    ],
  }),
  写本の間: (r) => ({
    back: ["M-46 2V-40Q-46 -50 -36 -50Q-26 -50 -26 -40V2Z"],
    gaps: ["M-42 -8V-39Q-42 -45 -36 -45Q-30 -45 -30 -39V-8Z"],
    front: [
      // A lectern with an open book and a quill
      "M-15 6L-8 0H-3V-18H3V0H8L15 6Z",
      "M-22 -14L20 -22V-17L-22 -9Z",
      "M-22 -18Q-12 -27 -1 -21Q8 -31 20 -27L19 -23L-1 -18L-21 -14Z",
      `M8 -29Q${n(between(r, 14, 19))} -48 25 -51Q24 -38 11 -28Z`,
      "M24 6V-1h16v7Z",
      "M26 -2v-4h13v4Z",
    ],
  }),
  紙塚: (r) => {
    const sheet = (x: number, y: number, a: number) =>
      `M${n(x)} ${n(y)}l${n(9 * Math.cos(a))} ${n(9 * Math.sin(a))}l${n(3 + 3 * Math.sin(a))} ${n(-6)}l${n(-9 * Math.cos(a))} ${n(-9 * Math.sin(a))}Z`;
    return {
      back: ["M-34 3L-20 -22L-6 -31L8 -25L22 -10L38 3Z"],
      front: [
        "M-46 6L-34 -5L-26 -4L-20 -13L-8 -11L2 -15L12 -5L24 -6L44 6Z",
        sheet(-27, -14, between(r, -0.5, 0.3)),
        sheet(-15, -24, between(r, -0.3, 0.5)),
        sheet(0, -21, between(r, -0.5, 0.5)),
        sheet(15, -10, between(r, 0, 0.7)),
        sheet(-29, -36, between(r, -0.6, 0.6)),
        sheet(3, -42, between(r, -0.6, 0.6)),
      ],
      gaps: [
        "M-32 1h13v1.600h-13ZM-14 -4h15v1.600h-15ZM5 1h13v1.600h-13ZM-9 3h9v1.600h-9Z",
      ],
    };
  },
  // On the beast
  背びれの丘: (r) => ({
    back: ["M-46 5Q-26 -17 0 -17Q28 -16 46 5Z"],
    front: [
      ...[-34, -20, -5, 11, 25].map((x, i) => {
        const y = [1, -7, -9, -8, -2][i],
          t = [18, 29, 36, 26, 15][i] + between(r, -3, 3);
        return `M${x - 8} ${y + 5}Q${x - 2} ${n(y - t * 0.5)} ${x + 7} ${n(y - t)}Q${x + 5} ${n(y - t * 0.4)} ${x + 9} ${y + 5}Z`;
      }),
      "M-46 7Q-24 -6 0 -6Q26 -5 46 7Q0 13 -46 7Z",
    ],
  }),
  鱗の野: (r) => {
    const scales: string[] = [],
      far: string[] = [];
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 6 - (row === 0 ? 1 : 0); i++) {
        const s = 8,
          x = -40 + i * 15 + (row % 2 ? 0 : 7.5),
          y = -13 + row * 7,
          t = between(r, 7, 12);
        (row % 2 ? scales : far).push(
          `M${n(x - s)} ${n(y + 2)}Q${n(x - s)} ${n(y - t * 0.6)} ${n(x + 2)} ${n(y - t)}Q${n(x + s + 1)} ${n(y - t * 0.5)} ${n(x + s)} ${n(y + 2)}Q${n(x)} ${n(y + 6)} ${n(x - s)} ${n(y + 2)}Z`,
        );
      }
    return { back: far, front: scales };
  },
  毛深い谷: (r) => {
    // A slope whose crest bristles with fur
    const slope = (from: number, to: number, high: number) => {
      const steps = 9;
      let d = `M${from} 6`;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          x = from + (to - from) * t,
          y = 4 - high * Math.cos(t * 1.5) ** 1.2;
        d += `L${n(x - 1)} ${n(y - between(r, 6, 11))}L${n(x + (to - from) / steps / 2)} ${n(y + 2)}`;
      }
      return `${d}L${to} 6Z`;
    };
    return {
      back: [slope(-20, 14, 14), slope(24, 0, 17)],
      front: [slope(-46, -3, 36), slope(46, 14, 27)],
      lines: [
        "M-38 -14l-2 8M-32 -6l-2 7M-26 -15l-2 8M-22 -4l-1 6M38 -9l2 7M31 -3l2 6",
      ],
    };
  },
  肩の台地: (r) => {
    const top = between(r, 33, 39);
    return {
      back: ["M-2 4Q8 -24 24 -23Q40 -20 46 4Z"],
      front: [
        `M-46 6Q-44 ${n(-top)} -28 ${n(-top)}H4Q14 -30 16 -14Q18 0 28 6Z`,
        // Spurs of bone along the edge
        `M-33 ${n(-top + 3)}L-34 ${n(-top - 13)}L-25 ${n(-top + 3)}Z`,
        `M-19 ${n(-top + 3)}L-18 ${n(-top - 10)}L-11 ${n(-top + 3)}Z`,
        `M-5 ${n(-top + 3)}L-2 ${n(-top - 7)}L3 ${n(-top + 3)}Z`,
      ],
      gaps: [
        "M-36 2Q-37 -14 -30 -21Q-32 -10 -31 2ZM-24 2Q-25 -14 -18 -22Q-20 -10 -19 2ZM-12 2Q-13 -13 -5 -21Q-8 -10 -7 2Z",
      ],
    };
  },
  // Dream
  逆さの庭: (r) => ({
    front: [
      "M-46 -48Q-20 -56 24 -48Q34 -46 26 -43Q-10 -38 -44 -43Q-50 -45 -46 -48Z",
      ...[
        [-32, between(r, 17, 22), 9],
        [-9, between(r, 23, 28), 12],
        [13, between(r, 13, 17), 8],
      ].flatMap(([x, long, s]) => [
        `M${n(x - 3)} -43L${n(x - 1.5)} ${n(-43 + long)}H${n(x + 1.5)}L${n(x + 3)} -43Z`,
        oval(x, -43 + long, s, s * 0.8),
        oval(x + s * 0.2, -36 + long, s * 0.65, s * 0.6),
      ]),
    ],
    // Their shade on the ground
    pool: [oval(-32, 5, 8, 2.5), oval(-8, 6, 12, 3.5), oval(14, 4, 8, 2.5)],
  }),
  薄明の野: (r) => ({
    back: [
      // Half of a sun, and its light
      "M-28 0A20 20 0 0 1 12 0Z",
      ...[-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35].map((t) => {
        const at = (a: number, q: number) =>
          `${n(-8 + Math.sin(a) * q)} ${n(-Math.cos(a) * q)}`;
        return `M${at(t - 0.07, 25)}L${at(t, between(r, 36, 45))}L${at(t + 0.07, 25)}Z`;
      }),
    ],
    front: [
      "M-47 6Q-26 -5 0 -1Q26 -6 47 6Q0 14 -47 6Z",
      ...Array.from({ length: 13 }, (_, i) =>
        reed(-40 + i * 6.5, 4, between(r, 8, 17), between(r, -4, 4)),
      ),
    ],
  }),
  忘れられた部屋: (r) => ({
    back: ["M-46 3V-46H20V3Z"],
    gaps: ["M-14 3V-32H4V3Z", "M-40 -20V-37H-24V-20Z"],
    front: [
      "M-17 4V-36H7V4H4V-33H-14V4Z",
      // The door stands ajar
      `M4 4L${n(between(r, 13, 17))} 8V-30L4 -33Z`,
      // An empty chair
      "M-40 6V-14h3V-5h11V6h-3V-1h-8V6Z",
    ],
    lines: ["M-32 -37v17M-40 -28.500h16"],
  }),
  鏡の浜: (r) => {
    const a = between(r, 26, 32),
      b = between(r, 14, 20);
    return {
      pool: [oval(0, 5, 47, 14)],
      front: [
        `M-37 0L-31 ${n(-a * 0.7)}L-23 ${n(-a)}L-15 ${n(-a * 0.5)}L-9 0Z`,
        `M0 0L6 ${n(-b)}L14 ${n(-b * 0.7)}L19 0Z`,
        ring(-2, -40, 8, 5.5),
      ],
      // The same, upside down in the water
      back: [
        `M-37 2L-31 ${n(2 + a * 0.3)}L-23 ${n(2 + a * 0.46)}L-15 ${n(2 + a * 0.24)}L-9 2Z`,
        `M0 2L6 ${n(2 + b * 0.5)}L14 ${n(2 + b * 0.35)}L19 2Z`,
      ],
      lines: ["M-44 1H44M24 7h12M-4 12h9"],
    };
  },
};
