// Silhouettes of people and creatures. Cosmetic: nothing here affects the world or the rules.

import { stream } from "../core/rng.ts";
import type { Look } from "../simulation/project.ts";
import { data } from "./avatar/common/geometry.ts";
import { generateAvatar, type Recipe } from "./avatar/index.ts";
import { h } from "./dom.ts";

const TYPES = {
  robot: ["worker", "combat", "scout"],
  beast: ["wolf", "raptor", "dragon", "feline"],
  blade: ["sword", "saber", "axe", "scythe"],
  spirit: ["wisp", "gale", "halo", "frost"],
};
// The devourers are one family: whales without a spout, whose tail tapers like a serpent's.
// Mouth, head and back tell them apart. The engine picks a form from the range a value falls in.
const devourer = (overrides: Record<string, number>): Omit<Recipe, "seed"> => ({
  kind: "beast",
  type: "whale",
  overrides: { crestForm: -1, flukeForm: 1, ...overrides },
});
// Silhouettes of the wild creatures. Words missing here, as in older saves, are drawn as abstract shapes.
export const CREATURES: Record<string, Omit<Recipe, "seed">> = {
  白狼: { kind: "beast", type: "wolf" },
  墨犬: { kind: "beast", type: "wolf" },
  錆犬: { kind: "beast", type: "wolf" },
  霧鷺: { kind: "beast", type: "raptor" },
  翼蛇: { kind: "beast", type: "dragon" },
  盲いた蜥蜴: { kind: "beast", type: "dragon" },
  影猫: { kind: "beast", type: "feline" },
  海竜: { kind: "beast", type: "dragon", overrides: { coat: 0 } }, // fin
  虚空竜: { kind: "beast", type: "dragon", overrides: { coat: 1 } }, // mane
  角竜: { kind: "beast", type: "dragon", overrides: { crestForm: 0 } }, // ram horns
  砂蟲: {
    kind: "beast",
    type: "worm",
    overrides: { crestForm: 1, coat: -1, girth: 0.7 }, // petal jaws, ring plates, thick
  },
  背啄み: {
    kind: "beast",
    type: "raptor",
    overrides: { crestForm: 1, crestLength: 0.8, coat: -1 }, // long plumes, sleek
  },
  寄生蔓: {
    kind: "beast",
    type: "worm",
    overrides: { crestForm: 1, coat: 0, girth: -1, extent: 1 }, // a thorny vine with a bloom
  },
  塩獅子: {
    kind: "beast",
    type: "feline",
    overrides: { crestForm: -1, coat: 1 }, // round ears, mane
  },
  // Ear tufts and a short beak
  蔦木菟: {
    kind: "beast",
    type: "raptor",
    overrides: { crestForm: 0, coat: 1, length: -1 },
  },
  書庫の木菟: {
    kind: "beast",
    type: "raptor",
    overrides: { crestForm: 0, coat: 1, length: -1 },
  },
  鬼火: { kind: "spirit", type: "wisp" },
  氷喰い: devourer({ coat: 0.75, headForm: 0, finForm: -1 }), // tusks, blunt head
  潮喰い: devourer({ coat: -0.25, headForm: -1, pleatForm: 0 }), // baleen, long pleats
  風喰い: devourer({ coat: -0.75, headForm: -1, finForm: 0, poseForm: 1 }), // bare mouth, fin, rearing
  石喰い: devourer({ coat: 0.25, headForm: 0, finForm: 1 }), // teeth, blunt head, knuckles
  船喰い: devourer({ coat: 0.25, headForm: -1, finForm: 0 }), // teeth, flat head, fin
  夢喰い: devourer({ coat: -0.75, headForm: 1, finForm: -1 }), // bare mouth, round head
  番人像: { kind: "robot", type: "combat" },
};

// How to draw someone, or null when the engine has nothing suitable.
export function recipeOf(world: number, look: Look): Recipe | null {
  const r = stream("figure", world, look.id),
    seed = `${world}:${look.id}`,
    human = (overrides?: Recipe["overrides"]): Recipe => ({
      kind: "human",
      seed,
      gender:
        look.gender === "male" || look.gender === "female"
          ? look.gender
          : "neutral",
      // Worlds hold no ages, so keep to a range that suits any role or family tie.
      age: r.range(20, 45),
      overrides,
    });
  switch (look.sapient) {
    case "human":
    case "shade":
      return human();
    case "merfolk":
      // The tail is out of sight, so loose long hair has to set them apart.
      return human({ tie: false, hairLength: 1, volume: 0.6, recession: -1 });
    case "construct":
      // Some are androids, built to pass for a person.
      return r.chance(0.25)
        ? human()
        : { kind: "robot", type: r.pick(TYPES.robot), seed };
    case "beastfolk":
      // One species for each world, so that relatives resemble each other.
      return {
        kind: "beast",
        type: stream("beastfolk", world).pick(TYPES.beast),
        seed,
      };
    case "blade":
      return { kind: "blade", type: r.pick(TYPES.blade), seed };
    case "spirit":
      return { kind: "spirit", type: r.pick(TYPES.spirit), seed };
    default: {
      const shape = look.noun && CREATURES[look.noun];
      return shape ? { ...shape, seed } : null;
    }
  }
}

interface Outline {
  d: string;
  pierced: boolean;
}
// Screens are rebuilt on every input, and an outline takes milliseconds to generate.
const outlines = new Map<string, Outline[]>();
function outlineOf(recipe: Recipe) {
  const key = JSON.stringify(recipe);
  let found = outlines.get(key);
  if (!found) {
    found = generateAvatar(recipe).paths.map((p) => ({
      d: data(p),
      pierced: Boolean(p.holes),
    }));
    if (outlines.size >= 200) outlines.clear();
    outlines.set(key, found);
  }
  return found;
}

// Colours that tell people apart. The golden angle keeps the hues of neighbouring IDs far from each other.
export const toneOf = (look: Look) => ({
  class: look.sapient === "shade" ? " shade" : "",
  style: {
    "--hue": ((Number.parseInt(look.id.slice(2), 10) || 0) * 137.5) % 360,
  },
});

export function figure(
  world: number,
  look: Look,
  name: string,
  facing: "left" | "right" = "left",
) {
  const recipe = recipeOf(world, look),
    tone = toneOf(look),
    shapes = recipe ? outlineOf(recipe) : abstract(world, look.id);
  return h(
    "svg",
    {
      class: `figure${tone.class}`,
      style: tone.style,
      viewBox: recipe ? "0 0 256 256" : "-15 0 150 150",
      role: "img",
      "aria-label": `${name}の姿`,
    },
    h(
      "g",
      {
        transform:
          recipe && facing === "right" && "translate(256 0) scale(-1 1)",
      },
      shapes.map(({ d, pierced }) =>
        h("path", { d, "fill-rule": pierced && "evenodd" }),
      ),
    ),
  );
}

// Portrait card, centred on the origin.
export const CARD = { w: 48, h: 56 };
export const FRAME = {
  x: -CARD.w / 2,
  y: -CARD.h / 2,
  width: CARD.w,
  height: CARD.h,
  rx: 8,
};
// The figure at its place on the card. Whoever draws the card has to clip it.
export function bust(world: number, look: Look, name: string) {
  const face = figure(world, look, name),
    // Busts stand on the lower edge of the card; weapons and spirits float in the middle.
    floats = ["blade", "spirit"].includes(look.sapient ?? ""),
    size = floats ? 44 : 54;
  for (const [k, v] of Object.entries({
    x: -size / 2,
    y: floats ? -size / 2 : CARD.h / 2 - size + 3, // busts end a little above their box
    width: size,
    height: size,
  }))
    face.setAttribute(k, String(v));
  return face;
}
// A card on its own, to go beside the name. Decorative, since the name says who it is.
export function portrait(
  world: number,
  look: Look,
  name: string,
  dead = false,
) {
  const tone = toneOf(look);
  return h(
    "svg",
    {
      class: `portrait${tone.class}${dead ? " dead" : ""}`,
      style: tone.style,
      viewBox: `${FRAME.x} ${FRAME.y} ${CARD.w} ${CARD.h}`,
      "aria-hidden": "true",
    },
    h("rect", { class: "card-face", ...FRAME }),
    bust(world, look, name),
  );
}

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;

function abstract(world: number, id: string): Outline[] {
  const r = stream("figure", world, id),
    n = 5 + r.int(5),
    points = Array.from({ length: n * 2 }, (_, i) => {
      const t = (i / (n * 2)) * Math.PI * 2,
        q = i % 2 ? 24 + r.next() * 14 : 40 + r.next() * 14;
      return `${60 + Math.cos(t) * q} ${78 + Math.sin(t) * q * 1.15}`;
    });
  return [
    {
      d: `M${points.join("L")}Z${circle(60, 74, 7 + r.int(5))}`,
      pierced: true,
    },
  ];
}
