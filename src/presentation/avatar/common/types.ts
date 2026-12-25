// Shared types of the silhouette engine.

export type Point=[x:number,y:number]
// A point that may carry a third element. A truthy one marks a corner.
export type Vertex=readonly number[]
export type Segment=[control1:Point,control2:Point,end:Point]
export interface Path{
  name:string
  start:Point
  segments:Segment[]
  holes?:Path[] // cut out with the even-odd rule
  free?:boolean // may float beside the body
  c(a:Point,b:Point,end:Point):void
  line(end:Point):void
}
export type Landmarks=Record<string,Point>
export type Correction=[what:string,before:unknown,after:unknown]
export type Random=()=>number

// Trait names are listed in strings separated by spaces, one string for each group.
export type Words<S extends string>=S extends `${infer A} ${infer B}`?A|Words<B>:S
export type Groups=Readonly<Record<string,string>>
export type TraitsOf<G extends Groups>=Record<Words<G[keyof G]>,number>

export type Gender='male'|'female'|'neutral'
export interface Recipe{
  kind?:'human'|'robot'|'beast'|'blade'|'spirit'
  type?:string
  seed?:string|number
  gender?:Gender
  age?:number|'child'|'young'|'adult'|'elderly'
  revisions?:Record<string,number>
  overrides?:Record<string,number|boolean>
}
export interface Skull{cx:number,cy:number,rx:number,ry:number}
export interface Figure{
  L:Landmarks
  paths:Path[]
  corrections:Correction[]
  skull?:Skull
  guide?:Point[]
}
