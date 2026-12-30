// Shared domain types. Erased at build time; this file has no runtime content.

// --- Conditions -------------------------------------------------------------
export type Scalar = string | number | boolean;
export type RelationType =
  | "at"
  | "ownedBy"
  | "heldBy"
  | "controlledBy"
  | "confinedIn"
  | "staffs"
  | "accompanies"
  | "supplies"
  | "blocks"
  | "feels"
  | "kin"
  | "memberOf"
  | "knows"
  | "sworn"; // agreed to keep a fact to themselves
// An entity ID, '*' for "any", or a variable bound by a quantifier.
export type Term = string | ["var", string] | ["ref", string];
export type Comparison = "eq" | "ne" | "lt" | "lte" | "gt" | "gte";
export type Quantifier = "any" | "all" | "count" | "sum";
export interface MemberFilter {
  kind: EntityKind;
  ids?: string[];
  tag?: string;
  skill?: string;
  not?: string[];
}
export type AndExpr = ["and", ...Expr[]];
export type OrExpr = ["or", ...Expr[]];
export type NotExpr = ["not", Expr];
export type PropExpr = ["prop", Term, PropKey];
export type RelExpr = ["rel", RelationType, Term, Term];
export type RelValueExpr = ["relval", RelationType, Term, Term];
export type Expr =
  | ["const", Scalar]
  | ["ref", string]
  | ["var", string]
  | PropExpr
  | RelExpr
  | RelValueExpr
  | ["known", string]
  | ["occurred", string]
  | ["reachable", Term, string]
  | AndExpr
  | OrExpr
  | NotExpr
  | [Quantifier, string, MemberFilter, Expr]
  | [Comparison, Expr, Expr];

// --- Entities ---------------------------------------------------------------
export interface Props {
  alive?: boolean;
  buried?: boolean;
  ailing?: boolean;
  treated?: boolean;
  illness?: boolean;
  coin?: number;
  working?: boolean;
  broken?: boolean;
  sealed?: boolean;
  capacity?: number;
  amplified?: boolean;
  strength?: number;
  surge?: number;
  quelled?: boolean;
  discovered?: boolean;
  public?: boolean;
  evidence?: boolean;
  hidden?: boolean;
  danger?: number;
  happened?: boolean;
  lost?: boolean; // an item somebody misses, see Item.loser
  entrusted?: boolean; // carried by the hero only to be returned
  taken?: boolean; // kept by the hero although somebody misses it
  noticed?: boolean; // the loser knows that the hero kept it
  left?: boolean; // a beast that went away for good without being slain
  beset?: boolean; // something in force blocks it; derived, see settle()
  missing?: boolean; // a person whom nobody can tell to be safe, see Absence
  met?: boolean; // the hero has found this missing person and come to terms with them
  word?: boolean; // the hero carries word from them to those who wait
  sheltered?: boolean; // the hero promised never to tell where they are
  vowed?: boolean; // a fact that the hero promised never to tell
  kept?: boolean; // a promised secret that nobody is left to give away; derived, see settle()
  whispers?: number; // how long a promised secret has been in danger
  atoned?: boolean; // a fact that whoever it blames has told of their own accord
  pledged?: boolean; // the hero promised whoever the deed wronged to see it punished
  declined?: boolean; // and went back on that promise, which cannot be made again
  redressed?: boolean; // and brought word that it is done
}
export type PropKey = keyof Props;
type WithProps<K extends PropKey> = Props & Required<Pick<Props, K>>;

export type SkillArt = "slip" | "calm" | "debate";
export interface Cap {
  op: string;
  filter?: { tag?: string; kind?: EntityKind[] };
  sourceId?: string;
  cardName?: string;
  natural?: boolean; // authority over a thing rather than a learned ability
}
export type ReasonType =
  | "scarcity"
  | "containment"
  | "concealment"
  | "vengeance"
  | "greed"
  | "reform"
  | "claim"
  | "interest"
  | "quarrel"
  | "accident"
  | "debt"
  | "nature"
  | "kin"
  | "bond"
  | "lifeline"
  | "duty"
  | "keepsake"
  | "treasure"
  | "lost"
  | "home"
  | "pride"
  | "grief"
  | "freedom"
  | "justice"
  | "peace"
  | "relief"
  | "threat"
  | "lovedNeeds"
  | "secret"
  | "unexplained"
  | "suspicion"
  | "heir"
  | "ambition"
  | "legacy"
  | "craft"
  | "unserved"
  | "slain"
  | "displaced"
  | "famine"
  | "vanished"
  | "fled"
  | "stranded"
  | "hiding"
  | "dear"; // done by somebody the hero holds dear
export interface Reason {
  type: ReasonType;
  who?: string | null;
  by?: string;
  need?: string | null;
  facility?: string;
  phenomenon?: string;
  filter?: string | null;
  skill?: string;
  info?: string;
  site?: string;
  deed?: string;
  value?: string;
}
export type ValueKind =
  | "loved"
  | "lifeline"
  | "duty"
  | "devotion"
  | "office"
  | "relic"
  | "home"
  | "free"
  | "rival"
  | "calm"
  | "secret"
  | "claim"
  | "grudge"
  | "peace"
  | "truth"
  | "removal"
  | "relief"
  | "rule"
  | "justice"
  | "seat" // take an office one has never held
  | "prize" // obtain an item one has never owned
  | "founding" // bring a facility that has never run into operation
  | "avenge" // see the beast dead that killed somebody close
  | "reunion" // find somebody who has gone missing
  | "shield" // see no harm come to somebody dear over what they did
  | "silence" // promise them never to tell
  | "amends"; // move them to tell it themselves
export interface Value {
  id: string;
  kind: ValueKind;
  desired: Expr;
  importance: number;
  reasons: Reason[];
  about: string;
}
export type Drive =
  | "survival"
  | "loyalty"
  | "curiosity"
  | "aggression"
  | "empathy"
  | "profit"
  | "pride";
export interface Lesson {
  principle?: string;
  art?: string;
}
export type Service = "hone" | "relinquish";

interface EntityBase {
  id: string;
  name: string; // assigned by the dress stage; events stay unnamed
  tags: string[];
  props: Props;
  originId?: string;
  gone?: boolean;
  // Optional traits that code looks for on any kind of entity.
  caps?: Cap[];
  values?: Value[];
  services?: Service[];
  teaches?: Lesson;
  skills?: string[];
  battle?: boolean;
  req?: Expr | null;
  drive?: Expr;
  hides?: string;
  bypass?: string;
  cell?: boolean;
  historic?: boolean;
  protagonist?: boolean;
  lifeline?: string | null;
  sapient?: string;
  suspects?: { who: string; info: string };
}
export interface Place extends EntityBase {
  kind: "place";
}
export interface Route extends EntityBase {
  kind: "route";
  a: string;
  b: string;
  oneway: boolean;
  span: boolean;
  props: WithProps<"broken" | "sealed" | "danger">;
}
export type Gender = "male" | "female" | "none";
// What the owner of the tie is to the other person. Love is one-way; two people who love each other are lovers.
export type TieKind =
  | "parent"
  | "child"
  | "elder"
  | "younger"
  | "relative"
  | "formerLover"
  | "loves";
export interface Tie {
  to: string;
  kind: TieKind;
}
export interface Person extends EntityBase {
  kind: "person";
  sapient: string;
  gender: Gender; // gender and ties are for description only
  ties: Tie[];
  drives: Record<Drive, number>;
  skills: string[];
  caps: Cap[];
  values: Value[];
  role: string;
  roleWord: string;
  lifeline: string | null;
  home: string;
  props: WithProps<"alive" | "ailing" | "coin">;
  arts: string[]; // only the hero has any
  suspects?: { who: string; info: string }; // wrongly blamed for what the info explains
  absence?: Absence; // only of somebody who was missing when the story began
  resigned?: string[];
  capsBase?: Cap[]; // unused, kept because version 1 worlds contain it
}
// Why somebody went missing: from whom they flee, what road is closed, or what they are after in secret.
export type AbsenceKind = "fled" | "stranded" | "hiding";
export interface Absence {
  why: AbsenceKind;
  event: string; // the past change behind it
  hideout: string;
  foe?: string; // fled
  wish?: string; // the value of their own that keeps them away until it is fulfilled
  route?: string; // stranded
}
export interface Faction extends EntityBase {
  kind: "faction";
}
export interface Facility extends EntityBase {
  kind: "facility";
  req: Expr | null;
  props: WithProps<"working" | "broken" | "sealed">;
  need: string | null;
  principle: string; // cells have neither
  ward?: string;
  unstarted?: boolean; // had never run when the story began
}
export interface Source extends EntityBase {
  kind: "source";
  substance: string;
  props: WithProps<"capacity" | "broken">;
}
export type Lean = "damage" | "block" | "heal" | "draw" | "energy";
export type ItemRole =
  "core" | "key" | "tool" | "relic" | "spoil" | "gear" | "goods";
export interface Item extends EntityBase {
  kind: "item";
  role: ItemRole;
  of?: string;
  worth: number;
  noun: string;
  lean?: Lean;
  giver?: string | null;
  loser?: string; // who lost it, while props.lost holds
}
export type Succession = "kin" | "contract" | "skill" | "trust";
export interface Office extends EntityBase {
  kind: "office";
  title: string;
  group: string | null;
  succession: Succession;
  skill: string;
  contract: string;
}
export interface Phenomenon extends EntityBase {
  kind: "phenomenon";
  blight: Blight;
  base: number;
  ails: boolean;
  fedBy?: string;
  props: WithProps<"strength" | "surge" | "quelled">;
}
export type Fact =
  "cause" | "motive" | "deed" | "means" | "route" | "law" | "whereabouts";
export interface Info extends EntityBase {
  kind: "info";
  fact: Fact;
  disgraces?: string | null;
  by?: string; // the person who did what the fact explains
  props: WithProps<"discovered" | "public" | "evidence">;
  change?: string;
  beast?: string; // released by the change that this fact explains
  holder?: string;
  cap?: Cap;
  route?: string;
  law?: string;
  whom?: string; // which of these is set follows from fact
}
export type Temper = "hungry" | "territorial" | "wary";
// Why a beast of the past is where it is. Each has a way to make it leave without a fight.
export type Plight = "driven" | "loosed" | "hungry";
export interface Creature extends EntityBase {
  kind: "creature";
  noun: string;
  touched: string | null;
  temper: Temper;
  danger: number;
  plight?: Plight; // only beasts that are part of the past have one, creatures of the road do not
  cause?: string; // the phenomenon, the person or the stopped facility behind the plight
}
export interface EventEntity extends EntityBase {
  kind: "event";
  change: string;
}
export type Entity =
  | Place
  | Route
  | Person
  | Faction
  | Facility
  | Source
  | Item
  | Office
  | Phenomenon
  | Info
  | Creature
  | EventEntity;
export type EntityKind = Entity["kind"];
export type EntityOf<K extends EntityKind> = Extract<Entity, { kind: K }>;
export interface Relation {
  id: string;
  type: RelationType;
  from: string;
  to: string;
  value?: number;
}
export interface State {
  ents: Record<string, Entity>;
  rels: Record<string, Relation>;
}

// --- Changes to the state ---------------------------------------------------
export type Op =
  | { op: "set"; id: string; key: PropKey; value: Scalar }
  | {
      op: "add";
      id: string;
      key: PropKey;
      delta: number;
      min?: number;
      max?: number;
    }
  | {
      op: "link" | "move";
      type: RelationType;
      from: string;
      to: string;
      value?: number;
    }
  | { op: "feel"; from: string; to: string; delta: number }
  | { op: "unlink"; type: RelationType; from: string; to: string }
  | { op: "create"; entity: Entity }
  | { op: "retire"; id: string }
  | {
      op: "reveal";
      id: string;
      discovered?: boolean;
      evidence?: boolean;
      public?: boolean;
    };
export type Diff =
  | {
      k: "prop";
      id: string;
      key: PropKey;
      before: Scalar | undefined;
      after: Scalar | undefined;
    }
  | {
      k: "rel";
      id: string;
      before: Relation | undefined;
      after: Relation | undefined;
    }
  | {
      k: "ent";
      id: string;
      before: Entity | undefined;
      after: Entity | undefined;
    };
export type LawTrigger =
  | "death"
  | "stop"
  | "start"
  | "unseal"
  | "mend"
  | "exposure"
  | "handover"
  | "usurp";
export interface Law {
  id: string;
  trigger: LawTrigger;
  mediator: string;
  subject: string;
  effect: "surge" | "wane" | "enrich";
  effects: Op[];
  filter?: { tag?: string };
  guard?: Expr;
  termination: string;
  originId: string;
}

export type ChangeKind =
  | "mend"
  | "unseal"
  | "seal"
  | "break"
  | "allot"
  | "divert"
  | "cut"
  | "heal"
  | "quell"
  | "amplify"
  | "staff"
  | "confine"
  | "slay"
  | "give"
  | "receive"
  | "pick"
  | "install"
  | "seize"
  | "take"
  | "usurp"
  | "publish"
  | "learn"
  | "appoint"
  | "depose"
  | "go"
  | "explore"
  | "sicken"
  | "surge"
  | "recruit"
  | "part"
  | "reconcile"
  | "thanks"
  | "stop"
  | "service"
  | "lesson"
  | "tell"
  | "notice"
  | "drive"
  | "soothe"
  | "feed"
  | "infest"
  | "loose"
  | "recall"
  | "vanish"
  | "fetch" // bring a missing person home
  | "entrust" // take word from them
  | "assure" // deliver that word
  | "shelter"
  | "vow" // promise a culprit never to tell
  | "hush" // ask somebody who knows to keep it to themselves
  | "erase" // remove the traces of a deed
  | "murmur" // a secret begins to get about
  | "leak" // it comes out after all
  | "atone" // move a culprit to tell it themselves
  | "pledge" // promise somebody wronged to see the deed punished
  | "dissuade" // talk them out of wanting that
  | "withdraw" // go back on that promise
  | "redress" // bring word that it is kept
  | "finalize";
// What the language layer needs to know about any change, past, proposed or done.
export interface ChangeDescription {
  kind: ChangeKind;
  target: string;
  actor?: string | null;
  facility?: string | null;
  loser?: string | null;
  gainer?: string | null;
  person?: string | null;
  hero?: string;
  route?: string | null;
  haunt?: string | null; // what a beast makes unusable
  reason?: Reason;
  ops?: Op[];
}
// A concrete world change that would advance some condition.
export interface Delta {
  kind: ChangeKind;
  cap: string | null;
  target: string;
  site: string | null;
  ops: Op[];
  pre: Expr[];
  facility?: string;
  loser?: string;
  person?: string;
}
export type Writer = (Delta & { expand?: undefined }) | { expand: Expr };
export interface CapHolder {
  who: string | null;
  via: string;
  cap: Cap;
}
export interface PlanStep {
  kind: ChangeKind;
  target: string;
  who: string | null;
  via: string | null;
}
export interface SolvedStep extends PlanStep {
  cap: string | null;
  ops: Op[];
}
export interface Missing {
  cap: string;
  target: string;
  kind: ChangeKind;
}
export interface Budget {
  nodes: number;
  depth: number;
  beam: number;
  used: number;
  exhausted?: boolean;
}

// --- World definition -------------------------------------------------------
export type PrincipleEffect = Lean | "status";
export interface Need {
  word: string;
  lack: string;
  mod: string[];
  tags: string[];
}
export type Terrain =
  | "shard"
  | "wave"
  | "cloud"
  | "dune"
  | "leaf"
  | "rock"
  | "star"
  | "reed"
  | "grid"
  | "scale";
// How the known parts of a world are drawn on the map.
export type Landform = "isle" | "haze" | "land" | "hollow" | "block";
export interface Tint {
  hue: number;
  sat: number;
}
export interface MediumLook {
  form: Landform;
  hue: number; // base hue of the screens
  light: number; // chance of a light theme
  ground: Tint; // around known places
  gap: Tint; // everything between them
}
export interface Medium {
  id: string;
  word: string;
  tags: string[];
  needs: string[];
  places: string[];
  routes: string[];
  spans: string[];
  beasts: string[];
  terrain: Terrain;
  look: MediumLook;
}
export interface Principle {
  id: string;
  word: string;
  tags: string[];
  fuels: string[];
  facility: string[];
  skill: string;
  staff: string;
  part: string;
  tool: string[];
  strike: string;
  ward: string;
  effects: PrincipleEffect[];
}
export interface Sapient {
  id: string;
  word: string;
  genders: Record<Gender, number>;
  tags: string[];
  needs: string[];
  body: string[];
  guard: string;
}
export interface Substance {
  id: string;
  word: string;
  tags: string[];
  principle: string;
}
export interface Blight {
  word: string;
  mod: string;
  harm: string;
  tags: string[];
}
export interface Params {
  reuse: number;
  concentration: number;
  scarcity: number;
  spare: number;
  depth: number;
  intensity: number;
  relatedness: number;
  problems: number;
  factions: number;
  loops: number;
  places: number;
  people: number;
  money: boolean;
  succession: Succession;
  statuses: number;
  hp: number;
  danger: number;
}
export interface Frame {
  medium: Medium;
  sapients: Sapient[];
  principles: Principle[];
  needs: (Need & { id: string })[];
  substances: Substance[];
  blights: Blight[];
  params: Params;
  society: string;
  coin: string | null;
  tags: string[];
}
export interface PastChange {
  id: string;
  order: number;
  actor: string | null;
  kind: ChangeKind;
  target: string;
  victim: string;
  reason: Reason;
  public: boolean;
  causedBy: string[];
  motiveIds: string[];
  valueId?: string;
  facility?: string | null;
  gainer?: string | null;
  route?: string | null;
  strands?: string | null;
  haunt?: string | null;
  ops?: Op[];
}
export interface Goal {
  id: string;
  holder: string;
  valueId: string;
  desired: Expr;
  kind: ValueKind;
  about: string;
  reasons: Reason[];
}
export type EndingType =
  | "own"
  | "whole"
  | "coexist"
  | "reconcile"
  | "truth"
  | "other"
  | "shared"
  | "rule"
  | "silence"
  | "amends"
  | "verdict"; // a promise to see a deed punished
export interface EndingDraft {
  type: EndingType;
  condition: Expr;
  goals: Goal[];
  weight: number;
  cause: string | null;
  signature?: string;
  finalAction: { place: string; kind: ValueKind; about: string };
}
export interface Ending extends EndingDraft {
  id: string;
  plans: PlanStep[][];
  missing: Missing[];
  discoverWhen: Expr;
  title: string;
}
export interface Origin {
  id: string;
  stage: string;
  roleIds: string[];
  parentIds: string[];
  constraintIds: string[];
  ruleIds: string[];
}
export interface Failure {
  stage: string;
  reason: string;
}
export type CandidateFailure = Failure & { candidate: number; attempt: number };
export interface Visual {
  hue: number;
  accent: number;
  form: Landform;
  ground: Tint;
  gap: Tint;
  light: boolean;
  geometry: number;
  rough: number;
  glow: number;
  ornament: number;
}
export interface Voice {
  wave: OscillatorType;
  root: number;
  scale: number[];
  attack: number;
  release: number;
}
export interface Point {
  x: number;
  y: number;
}

export type EffectOp = PrincipleEffect | "lose";
export type Holder = "foe" | "self";
export interface StatusCondition {
  holder: Holder;
  statusId: string;
  min: number;
}
export interface Effect {
  op: EffectOp;
  target: Holder;
  fixedAmount: number;
  statusId?: string;
  when?: StatusCondition;
  consume?: number;
}
export type StatusEffect =
  "burnout" | "weaken" | "expose" | "might" | "shell" | "insight";
export interface Status {
  id: string;
  name: string;
  scope: Holder;
  effect: StatusEffect;
  tag: string;
  threshold: number;
  trigger: "turnStart" | "onAttack" | "onHurt";
  amount: number;
  decay: number;
  consume: number;
  cap: number;
}
export type CardKind = "basic" | "skill" | "item" | "person" | "memory";
export interface Card {
  id: string;
  sourceId: string;
  name: string;
  kind: CardKind;
  cost: number;
  guard: StatusCondition | null;
  effects: Effect[];
  drawbacks: Effect[];
  caps: Cap[];
  tags: string[];
  unique: boolean;
  passive: boolean;
  use: string | null;
}
export interface Scale {
  hp: number;
  energy: number;
  hand: number;
  deck: number;
  power: number;
}

export interface Definition {
  version: number;
  worldSeed: number;
  candidate: number;
  attempt: number;
  hero: string;
  title: string;
  subtitle: string;
  frame: Frame;
  laws: Law[];
  origins: Record<string, Origin>;
  past: PastChange[];
  influences: { setting: string; value: string | string[]; acts: string[] }[];
  endings: Ending[];
  scale: Scale;
  statuses: Status[];
  cards: Record<string, Card>;
  deck: string[];
  accident: number;
  initial: State;
  nameStats: { collisions: number; script: string };
  map: {
    width: number;
    height: number;
    terrain: Terrain;
    pos: Record<string, Point>;
  };
  visual: Visual;
  audio: Voice;
  searchNodes: number;
  quality: { score: number; parts: Record<string, number> };
  notes: { stage: string; rejected: string | number; budget?: number }[];
  report: {
    candidates: number;
    passed: { candidate: number; score: number }[];
    failures: CandidateFailure[];
    nodes: number;
  };
}
export type GenerationResult =
  | { ok: true; definition: Definition }
  | {
      ok: false;
      version: number;
      seed: number;
      failures: CandidateFailure[];
      stats: { candidates: number; nodes: number };
    };
export interface GenerationProgress {
  progress: number;
  candidate: number;
  stage: string;
}

// --- Combat -----------------------------------------------------------------
export interface CardInstance {
  id: string;
  defId: string;
  numericUpgrades: number;
  ownedBy: string;
  sourceLink: string;
}
export interface Fighter {
  hp: number;
  max: number;
  block: number;
  statuses: Record<string, number>;
}
export interface Enemy {
  id: string;
  name: string;
  hp: number;
  provenance: string[];
  requirements: (Expr | null)[];
  pattern: Effect[][];
  weakened: boolean;
  ailing: boolean;
  confined: boolean;
  carries: string[];
}
export type Side = "hero" | "foe";
export interface BattleNote {
  side: Side;
  label: string;
  op: EffectOp | "burn" | "use";
  n?: number;
  blocked?: number;
  statusId?: string;
}
export interface Battle {
  id: string;
  turn: number;
  phase: "player";
  outcome: "won" | "lost" | null;
  notice: "loop" | null;
  rng: number;
  hero: Fighter & { energy: number };
  foe: Fighter;
  enemy: Enemy;
  cards: Record<string, CardInstance>;
  passives: string[];
  draw: string[];
  hand: string[];
  discard: string[];
  log: BattleNote[];
  visits: Record<string, number>;
  fired: number;
}

// --- Session ----------------------------------------------------------------
export type MeansType =
  | "direct"
  | "consent"
  | "bargain"
  | "slip"
  | "debate"
  | "calm"
  | "leverage"
  | "authority"
  | "force"
  | "trust";
export interface Means {
  type: MeansType;
  via?: string;
  with?: string;
}
export type Special = { type: "learn"; card: string } | { type: Service };
export interface ActionDraft {
  kind: ChangeKind;
  target: string;
  ops: Op[];
  means: Means;
  label: string;
  effects: string[];
  notes: string[];
  delta?: ChangeDescription;
  person?: string;
  hero?: string;
  consent?: string;
  price?: number;
  tradable?: boolean;
  disabled?: string;
  unaffordable?: boolean; // disabled only for want of a single payment; a combined offer may still do
  hidden?: boolean;
  evades?: string;
  battle?: string;
  special?: Special;
  card?: string;
  gains?: string;
  terms?: Terms;
  short?: string; // wording for a button already placed beside the item it is about
}
// A price kept apart from the act itself, for lists that show the two side by side.
export interface Terms {
  pay: string;
  coin: boolean;
  act: string;
}
export interface Action extends ActionDraft {
  id: string;
}
export interface Situation {
  id: string;
  target: string;
  topic: string;
  title: string;
  text: string;
  actions: Action[];
  score: number;
}
// Somebody or something at hand, with everything that can be done about it.
export interface Subject {
  id: string;
  situations: Situation[];
  help: Action[]; // what this person could agree to do about the other subjects
}
export interface EncounterAction {
  id: string;
  label: string;
  kind?: ChangeKind;
  target?: string;
  means?: Means;
  ops?: Op[];
  battle?: string;
  notes?: string[];
  disabled?: string;
  back?: boolean;
  consent?: string;
}
export interface Reaction {
  key: string;
  who: string;
  delta: Delta;
  ops: Op[];
  via: string;
  site: string;
  valueId: string;
  score: number;
  severe: boolean;
}
export interface ReactionState {
  queue: string[];
  acted: string[];
  cause: string;
  allowed?: string[];
}

export interface Change {
  id: string;
  intervention: number;
  actor: string;
  kind: ChangeKind;
  target: string | null;
  means: MeansType;
  ops: Op[];
  diff: { key: string; before: Scalar | null; after: Scalar | null }[];
  causedBy: string[];
  enabledBy: string[];
  motiveIds: string[];
  observers: string[];
  public: boolean;
  place: string;
  seen: boolean;
  found?: boolean;
  facility?: string | null;
  loser?: string | null;
  person?: string | null;
  hero?: string;
  via?: string | null;
  label?: string | null;
  service?: Service;
}
export interface SessionEnding
  extends Omit<Ending, "plans" | "missing" | "discoverWhen" | "title"> {
  discovered: boolean;
  satisfied: boolean;
  lost: Impossibility | null;
  confirmed: boolean;
  bornFrom?: string;
  plans?: PlanStep[][];
  missing?: Missing[];
  discoverWhen?: Expr;
  title?: string;
}
export interface Impossibility {
  why:
    | "dead"
    | "gone"
    | "exposed"
    | "left"
    | "sheltered"
    | "vowed"
    | "declined";
  id: string;
}
export interface EndingNews {
  id: string;
  how: "born" | "found" | "lost" | "ready";
}

export interface EventPending {
  type: "event";
  target: string;
}
export interface OfferPending {
  type: "offer";
  reason: "thanks" | "memory";
  card: string | null;
  from?: string;
  item?: string;
  ops?: Op[];
}
export interface InterceptPending {
  type: "intercept";
  act: Reaction;
  resume: ReactionState;
}
export interface EncounterPending {
  type: "encounter";
  route: string;
  kind: "creature" | "person";
  who: string;
  to: string;
}
export type BattleGoal =
  | { type: "act"; action: Action; target: string }
  | { type: "encounter"; back: EncounterPending; action: EncounterAction }
  | { type: "intercept"; back: InterceptPending };
export interface PreparePending {
  type: "prepare";
  foe: string;
  onWin: BattleGoal;
  battleId: string;
}
// The hero has just learned that somebody dear did it.
export interface RealizePending {
  type: "realize";
  info: string;
}
export type Pending =
  | RealizePending
  | { type: "opening" }
  | EventPending
  | OfferPending
  | InterceptPending
  | EncounterPending
  | PreparePending
  | { type: "report"; changes: string[] }
  | { type: "choose"; purpose: Service; ops: Op[]; with: string };

export interface Offer {
  coin?: number;
  items?: string[];
}
export type Command =
  | { type: "open"; target: string }
  | { type: "close" }
  | { type: "act"; action: string; offer?: Offer; target?: string }
  | { type: "choose"; card: string | null }
  | { type: "offer"; accept: boolean }
  | { type: "respond"; option: string }
  | { type: "move"; route: string }
  | { type: "encounter"; action: string }
  | { type: "fight" }
  | { type: "withdraw" }
  | { type: "finalize"; ending: string }
  | { type: "play"; card: string }
  | { type: "endTurn" }
  | { type: "claim" }
  | { type: "retry" }
  | { type: "retreat" };
// The wish somebody last told the hero of, which may have changed since without the hero knowing.
export interface Heard {
  wish: string; // the ID of the value
  done: boolean; // the hero knows that it came true
}
export interface Session {
  schemaVersion: number;
  generatorVersion: number;
  worldSeed: number;
  playSeed: number;
  S: State;
  deck: CardInstance[];
  nextCard: number;
  history: Change[];
  counters: Record<
    "intervention" | "encounter" | "battle" | "change" | "ending",
    number
  >;
  endings: SessionEnding[];
  endingNews?: EndingNews[];
  seen: string[];
  visited: string[];
  knownPlaces: string[];
  recentRoutes: string[];
  prevented: string[];
  memories: string[];
  heard?: Record<string, Heard>; // by person; saves from before this was kept lack it
  stats: { battlesWon: number; battlesLost: number; moves: number };
  commands: Command[];
  notice: string | null;
  pending: Pending | null;
  focus?: string | null; // the person to return to once the outcome has been read
  queue: Pending[];
  battle: Battle | null;
  last: string[];
  over: { ending: string } | null;
}
export interface Reduction {
  session: Session;
  changes: Change[];
  error: string | null;
}
export interface SaveData {
  schemaVersion: number;
  generatorVersion: number;
  worldSeed: number;
  playSeed: number;
  preBattle: boolean;
  definition: Definition;
  session: Session;
}
