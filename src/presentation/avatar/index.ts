// Silhouette engine, ported to TypeScript from `engine/` of the silhouette-lab repository at e793e6b.
// The line layout follows the original, so that later changes there are easy to carry over.
import type {Figure,Recipe} from './common/types.ts'
export type {Recipe} from './common/types.ts'
import {generateRobot} from './robot.ts'
import {generateBeast} from './beast.ts'
import {generateBlade} from './blade.ts'
import {generateSpirit} from './spirit.ts'
export {renderAvatar} from './common/render.ts'
import {identity,adjust,constrain} from './model.ts'
import {anatomy,validateAnatomy} from './shape.ts'
import {hair,beard,clothing} from './layers.ts'
import {validate} from './common/check.ts'
export function generateAvatar(recipe:Recipe={}):Figure{
  if(recipe.kind==='robot')return generateRobot(recipe)
  if(recipe.kind==='beast')return generateBeast(recipe)
  if(recipe.kind==='blade')return generateBlade(recipe)
  if(recipe.kind==='spirit')return generateSpirit(recipe)
  if(recipe.kind!==undefined && recipe.kind!=='human')throw Error('Invalid avatar kind')
  return generateHuman(recipe)
}

function generateHuman({seed='npc-482',gender='neutral',age='adult',revisions={},overrides={}}:Recipe={}){
  const base=identity(seed,revisions)
  const {years,sex,aged}=adjust(base,gender,age)
  const {p,corrections}=constrain(aged,overrides)
  const shape=anatomy(p,corrections)
  const {parts,guide}=hair(shape,p,seed,revisions.hair)
  validateAnatomy(shape.L)
  const paths=validate(shape.body,[...parts,...beard(shape,p,years),...clothing(shape,p)],corrections)
  return {seed,gender,age,years,base,sex,aged,p,corrections,...shape,guide,paths}
}
