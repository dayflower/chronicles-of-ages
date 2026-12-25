import assert from "node:assert/strict";
import test from "node:test";
import { MEDIA } from "../src/data/semantics.ts";
import { writeAmbience } from "../src/presentation/ambience.ts";
import { MOODS } from "../src/presentation/moods.ts";
import { sceneOf } from "../src/presentation/music.ts";
import { compose, SCENES, type Song } from "../src/presentation/score.ts";
import { parseSound } from "../src/presentation/sound.ts";

const world = (worldSeed: number, id = MEDIA[worldSeed % MEDIA.length].id) => ({
  version: 1,
  worldSeed,
  audio: { root: 140 + ((worldSeed * 7) % 160), wave: "square" as const },
  frame: { medium: { id } },
});
const line = (song: Song) => song.notes.filter((n) => n.part === "lead");
const each = (check: (song: Song, name: string, seed: number) => void) => {
  for (let seed = 0; seed < 300; seed++) {
    const score = compose(world(seed));
    for (const scene of SCENES) check(score[scene], `${seed} ${scene}`, seed);
  }
};

test("the same world always gets the same songs, and worlds differ", () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 100; seed++) {
    const score = compose(world(seed));
    assert.deepEqual(score, compose(world(seed)));
    seen.add(
      JSON.stringify(
        line(score.explore).map((n) => [
          n.step,
          n.length,
          n.pitch - score.explore.tonic,
        ]),
      ),
    );
  }
  assert.ok(seen.size > 95, String(seen.size));
});
test("songs fill whole bars and the tune is one unbroken line", () => {
  each((song, name) => {
    assert.equal(song.steps, song.chords.length * song.beats * 4, name);
    let free = 0;
    for (const n of line(song)) {
      assert.ok(n.step >= free, `${name} overlaps at ${n.step}`);
      free = n.step + n.length;
    }
    for (const n of song.notes)
      assert.ok(Number.isInteger(n.step) && n.step < song.steps, name);
    assert.ok(free <= song.steps, name);
  });
});
test("tunes stay in key, in range and free of wild leaps", () => {
  each((song, name, seed) => {
    const root = world(seed).audio.root,
      // Every scale a voice can have lies in this key; battle adds the leading tone.
      key = [0, 2, 3, 5, 7, 8, 10, ...(song.minor ? [11] : [])];
    for (const n of song.notes)
      if (n.part !== "drum")
        assert.ok(key.includes(((n.pitch % 12) + 12) % 12), `${name} key`);
    line(song).forEach((n, i, all) => {
      const hz = root * 2 ** (n.pitch / 12);
      assert.ok(hz > 90 && hz < 1400, `${name} ${hz}`);
      if (i)
        assert.ok(
          Math.abs(n.pitch - all[i - 1].pitch) <= 16,
          `${name} leaps at ${n.step}`,
        );
    });
  });
});
test("the first verse comes home, and the ending recalls the journey", () => {
  each((song, name) => {
    const bar = song.beats * 4,
      last = line(song)
        .filter((n) => n.step < bar * 8)
        .at(-1);
    assert.equal(((last?.pitch ?? 0) - song.tonic) % 12, 0, name);
  });
  for (let seed = 0; seed < 50; seed++) {
    const { explore, ending } = compose(world(seed)),
      verse = (s: Song) =>
        line(s)
          .filter((n) => n.step < s.beats * 4 * 8)
          .map((n) => [n.step, n.pitch]);
    assert.deepEqual(verse(ending), verse(explore));
    assert.ok(ending.bpm < explore.bpm);
  }
});
test("every medium leans its own way without fixing the song", () => {
  assert.deepEqual(Object.keys(MOODS).sort(), MEDIA.map((m) => m.id).sort());
  const songs = (id: string) =>
    Array.from({ length: 200 }, (_, seed) => compose(world(seed, id)).explore);
  const share = (id: string, test: (s: Song) => boolean) =>
    songs(id).filter(test).length / 200;
  const waltz = share("sea", (s) => s.beats === 3);
  assert.ok(waltz > 0.7 && waltz < 0.9, String(waltz));
  assert.ok(share("desert", (s) => s.beats === 3) < 0.2);
  const flute = share("ice", (s) => s.reed === "sine");
  assert.ok(flute > 0.7 && flute < 0.9, String(flute));
  for (const { id } of MEDIA) {
    const tunes = new Set(
      songs(id).map((s) =>
        JSON.stringify(line(s).map((n) => [n.step, n.pitch - s.tonic])),
      ),
    );
    assert.ok(tunes.size > 190, `${id} ${tunes.size}`);
  }
});
test("the cavern sings lower than anywhere else", () => {
  const middle = (id: string) => {
    const all = Array.from({ length: 100 }, (_, seed) => {
      const w = world(seed, id);
      return line(compose(w).explore).map(
        (n) => w.audio.root * 2 ** (n.pitch / 12),
      );
    })
      .flat()
      .sort((a, b) => a - b);
    return all[all.length >> 1];
  };
  const cavern = middle("cavern");
  for (const { id } of MEDIA)
    if (id !== "cavern") assert.ok(cavern < middle(id) * 0.85, id);
});
test("each moment of the game has its song", () => {
  assert.equal(sceneOf({ over: null, battle: null }), "explore");
  assert.equal(sceneOf({ over: null, battle: { outcome: null } }), "battle");
  assert.equal(sceneOf({ over: null, battle: { outcome: "won" } }), null);
  assert.equal(sceneOf({ over: { ending: "en1" }, battle: null }), "ending");
});
test("sound settings survive a round trip, and damage falls back", () => {
  const kept = {
    master: { level: 0.7, muted: false },
    music: { level: 0.2, muted: true },
    cues: { level: 1, muted: false },
  };
  assert.deepEqual(parseSound(JSON.stringify(kept)), kept);
  const plain = parseSound(null);
  // Settings kept before there was a master volume stay as they were.
  assert.deepEqual(parseSound(JSON.stringify({ ...kept, master: undefined })), {
    ...kept,
    master: plain.master,
  });
  for (const text of ["", "null", "{", '{"music":{"level":9}}'])
    assert.deepEqual(parseSound(text), plain, text);
});
test("the title music is steady, bright and in one register", () => {
  for (let sky = 0; sky < 200; sky++) {
    const { beats, tones } = writeAmbience(sky);
    assert.deepEqual(writeAmbience(sky).tones, tones);
    assert.equal(tones[0].beat, 0);
    tones.forEach((t, i) => {
      assert.ok(t.beat < beats && (!i || t.beat >= tones[i - 1].beat));
      const [low, high] = t.kind === "pad" ? [70, 900] : [390, 2000];
      assert.ok(t.hz > low && t.hz < high, `${sky} ${t.kind} ${t.hz}`);
    });
  }
});
