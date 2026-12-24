import { describe,it,expect } from 'vitest';
import { loadCourse } from './helpers';
import { closedCurve,signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { PERFECT,judgeLie,runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';

const c=loadCourse('auburn-hills');
const black=[390,457,536,207,432,430,178,464,541,575,365,201,342,404,356,235,446,597];
const pars=[4,4,5,3,4,4,3,4,5,5,4,3,4,4,4,3,4,5];
const index=[17,15,1,7,3,11,13,5,9,4,16,12,14,6,18,10,8,2];
describe('Auburn Hills, Wichita',()=>{
  it('has the full official 18-hole par-72 card and five mapped tee colours',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.map(h=>h.index)).toEqual(index);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Black','Blue','White','Gold','Red']);
    for(const [i,h] of c.holes.entries()){
      expect(Math.abs(h.length(h.tees[0].id)/.9144-black[i]),`Hole ${i+1} back tee distance`).toBeLessThan(4);
    }
  });
  it('places all 90 tee markers and 72 cups on the mapped playable surfaces',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    for(const h of c.holes){
      for(const t of h.tees){
        expect(c.surface(t.x,t.z),`Hole ${h.number} ${t.name}`).toBe('tee');
        expect(c.outOfBounds(t.x,t.z)).toBe(false);
        expect(c.fields.sand.bilinear(t.x,t.z)).toBeLessThan(.3);
        expect(c.fields.water.bilinear(t.x,t.z)).toBeLessThan(.3);
        expect(pads.some(p=>signedDistance(p,t.x,t.z)>0)).toBe(true);
        expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+1),`Hole ${h.number} ${t.name} trunk`).toBe(false);
      }
      for(const p of h.pins){
        expect(c.surface(p.x,p.z),`Hole ${h.number} cup`).toBe('green');
        expect(c.outOfBounds(p.x,p.z)).toBe(false);
        const g={x:0,y:0,z:0};c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z),`Hole ${h.number} pin slope`).toBeLessThan(.15);
      }
    }
  });
  it('preserves wetlands, residential scenery, three cart bridges and the signed tunnel beneath 135th Street',()=>{
    expect(c.data.water.length).toBeGreaterThanOrEqual(15);
    expect(c.data.bunkers.length).toBeGreaterThanOrEqual(45);
    expect(c.data.buildings.length).toBeGreaterThan(100);
    expect(c.data.trees.length).toBeGreaterThan(200);
    expect(c.data.decks.filter(d=>d.kind==='cart').length).toBe(3);
    expect(c.data.decks.some(d=>d.kind==='road'&&d.passage)).toBe(true);
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
  });
  it('contains no measured trees rooted on fairways or putting surfaces',()=>{
    const fair=c.data.fairways.map(f=>closedCurve(f.outline));
    const violations=c.data.trees.filter(([x,z])=>fair.some(f=>signedDistance(f,x,z)>1)||c.fields.green.bilinear(x,z)>.8);
    expect(violations).toEqual([]);
  });
  it('gives a normal opening shot a chance to escape each real teeing corridor',()=>{
    const conditions={windX:0,windZ:0,firmness:.5,stimp:10,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes){c.play(h.number);for(const t of h.tees){
      const decision=cad.firstGuess(t,lie);
      const sim=new BallSim(c,conditions);sim.place(t.x,t.z);
      let early=false;
      sim.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(sim.pos.x-t.x,sim.pos.z-t.z)<30)early=true;};
      cad.strike(sim,decision,t,lie,PERFECT);
      const result=runToRest(sim);
      expect(early,`Hole ${h.number} ${t.name} early tree contact`).toBe(false);
      expect(Math.hypot(result.end.x-t.x,result.end.z-t.z),`Hole ${h.number} ${t.name} shot distance`).toBeGreaterThan(h.par===3?35:100);
    }}
  },60000);
});
