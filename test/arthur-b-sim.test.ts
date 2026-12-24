import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { SCRATCH } from '../src/physics/player';
import { judgeLie } from '../src/physics/shot';
import { airDensity } from '../src/physics/types';
const c=loadCourse('arthur-b-sim');
const card=[370,387,369,354,359,157,543,316,388,369,358,236,141,350,184,332,557,561];
describe('Arthur B. Sim real municipal course',()=>{
 it('plays the published par 71 and indexes, four permanent tee colours and signature fourth',()=>{
  expect(c.holes.map(h=>h.par)).toEqual([4,4,4,4,4,3,5,4,4,4,4,3,3,4,3,4,5,5]);
  expect(c.holes.map(h=>h.index)).toEqual([7,5,9,13,11,17,1,15,3,6,8,14,18,10,16,12,4,2]);
  expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(71);
  expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Blue','White','Gold','Red']);
  expect(c.data.opening).toBe(4);
  // Distances follow the real surveyed centre line, not the printed card if
  // the two disagree (especially the Blue #11 marker).
  for(const [i,h] of c.holes.entries())expect(Math.abs(h.length(h.tees[0].id)/.9144-card[i]),'Hole '+(i+1)).toBeLessThan(50);
 });
 it('preserves the Arkansas River, real sandbar shoreline, mown corridors, trees and putting/chipping green',()=>{
  expect(c.data.greens.length).toBe(19);
  expect(c.data.fairways.length).toBeGreaterThanOrEqual(13);
  expect(c.data.bunkers.length).toBeGreaterThanOrEqual(29);
  expect(c.data.trees.length).toBeGreaterThan(350);
  expect(c.data.water.length).toBeGreaterThan(2);
  expect(c.data.waste.length).toBeGreaterThan(3);
  expect(c.surface(46,516)).toBe('water');
  expect(c.areas.map(a=>a.kind)).toEqual(['putting','chipping']); // warm-up nets, no real outdoor range
 });
 it('puts all 72 tee markers and cup options on the surveyed playable surfaces, not sand, water, or trunks',()=>{
  const pads=c.data.tees.map(p=>closedCurve(p.outline));
  for(const h of c.holes){
   expect(h.tees.length).toBe(4);
   for(const t of h.tees){
    const name='Hole '+h.number+' '+t.name;
    expect(c.surface(t.x,t.z),name).toBe('tee');
    expect(c.outOfBounds(t.x,t.z),name).toBe(false);
    for(const p of pads.filter(p=>signedDistance(p,t.x,t.z)>0)){
     for(let x=t.x-10;x<t.x+10;x+=.8)for(let z=t.z-10;z<t.z+10;z+=.8)if(signedDistance(p,x,z)>.6){
      expect(c.fields.sand.bilinear(x,z),name+' tee sand').toBeLessThan(.3);
      expect(c.fields.water.bilinear(x,z),name+' tee water').toBeLessThan(.3);
     }
    }
    expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.5),name).toBe(false);
   }
   for(const p of h.pins){
    expect(c.surface(p.x,p.z),'Hole '+h.number+' '+p.name).toBe('green');
    expect(c.outOfBounds(p.x,p.z)).toBe(false);
    const slope={x:0,y:0,z:0};c.gradient(p.x,p.z,slope);
    expect(Math.hypot(slope.x,slope.z)).toBeLessThan(.15);
   }
  }
 },60000);
 it('retains the wooded corridors but no trees rooted in mown fairways',()=>{
  const fairways=c.data.fairways.map(p=>closedCurve(p.outline));
  for(const [x,z] of c.data.trees)expect(fairways.some(p=>signedDistance(p,x,z)>1),x+', '+z).toBe(false);
 });
 it('allows a usable caddie opening from every actual tee',()=>{
  const cond={windX:0,windZ:0,stimp:c.data.stimp??9,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
  const cad=new Caddie(c,cond,SCRATCH),lie=judgeLie('tee',0,()=>.5);
  for(const h of c.holes){c.play(h.number);for(const t of h.tees){
    const d=cad.firstGuess(t,lie), samples=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
    const direct=Math.hypot(h.centre.x-t.x,h.centre.z-t.z),min=Math.min(direct*.65,h.par===3?48:120);
    expect(samples.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>min),'Hole '+h.number+' '+t.name).toBe(true);
  }}
 },120000);
});
