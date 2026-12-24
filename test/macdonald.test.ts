import { describe, it, expect } from 'vitest';
import { loadCourse } from './helpers';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { PERFECT, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
const c=loadCourse('macdonald');
const pars=[5,3,4,4,4,5,4,4,3,5,4,3,5,4,4,4,3,4];
const indexes=[5,13,15,17,7,3,11,9,1,18,14,8,10,6,16,2,12,4];
const card=[505,215,415,361,432,515,386,387,217,524,396,195,573,422,389,440,173,413];
describe('MacDonald Golf Course',()=>{
  it('plays the current full municipal card, including five real tee colours',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.map(h=>h.index)).toEqual(indexes);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(72);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Blue','White','Gold','Red','Silver']);
    for(const [i,h] of c.holes.entries()) expect(Math.abs(h.length(h.tees[0].id)/.9144-card[i])/card[i],`Hole ${i+1} length`).toBeLessThan(.14);
    expect(c.data.greens.length).toBeGreaterThanOrEqual(23);
    expect(c.data.bunkers.length).toBeGreaterThan(50);
    expect(c.data.water.length).toBeGreaterThanOrEqual(10);
    expect(c.data.trees.length).toBeGreaterThan(300);
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(c.data.decks?.length).toBe(3);
  });
  it('puts every tee and cup onto valid playable surveyed turf',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    for(const h of c.holes) {
      expect(h.tees.length).toBe(5);
      for(const p of h.tees){
        expect(c.outOfBounds(p.x,p.z),`Hole ${h.number} ${p.name} boundary`).toBe(false);
        expect(c.surface(p.x,p.z),`Hole ${h.number} ${p.name} tee`).toBe('tee');
        expect(c.fields.sand.bilinear(p.x,p.z),`Hole ${h.number} ${p.name} sand`).toBeLessThan(0);
        expect(c.fields.water.bilinear(p.x,p.z),`Hole ${h.number} ${p.name} water`).toBeLessThan(0);
        expect(c.treesNear(p.x,p.z).some(t=>Math.hypot(t.x-p.x,t.z-p.z)<t.trunkRadius+.6),`Hole ${h.number} ${p.name} trunk`).toBe(false);
        expect(pads.some(q=>signedDistance(q,p.x,p.z)>.6)).toBe(true);
      }
      for(const p of h.pins){
        expect(c.outOfBounds(p.x,p.z)).toBe(false);
        expect(c.surface(p.x,p.z),`Hole ${h.number} ${p.name} pin`).toBe('green');
        expect(c.fields.sand.bilinear(p.x,p.z)).toBeLessThan(0);
        expect(c.fields.water.bilinear(p.x,p.z)).toBeLessThan(0);
        const g={x:0,y:0,z:0};c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z),`Hole ${h.number} pin grade`).toBeLessThan(.15);
      }
    }
  });
  it('keeps surveyed trunks outside fairway interiors',()=>{
    const fw=c.data.fairways.map(t=>closedCurve(t.outline));
    for(const [x,z] of c.data.trees)expect(fw.some(f=>signedDistance(f,x,z)>1),`Tree at ${x},${z}`).toBe(false);
  });
  it('opens a normal longer shot from the 14th Silver tee',()=>{
    c.play(14);
    const conditions={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5),t=c.hole.tee('silver'),d=cad.firstGuess(t,lie);
    for(const seed of [0,1,2,3]){
      const o=cad.sample(d,t,lie,false,seed);
      expect(o.mode).toBe('rest');
      expect(Math.hypot(o.end.x-t.x,o.end.z-t.z)).toBeGreaterThan(120);
    }
  });
  it('finds usable opening shots from all 90 tee markers',()=>{
    const conditions={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes){
      c.play(h.number);
      for(const t of h.tees){
        const shot=cad.firstGuess(t,lie),sim=new BallSim(c,conditions);sim.place(t.x,t.z);
        let early=false;sim.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(sim.pos.x-t.x,sim.pos.z-t.z)<35)early=true};
        cad.strike(sim,shot,t,lie,PERFECT);
        const {end}=runToRest(sim);
        const minimum=h.par===3?Math.min(40,h.length(t.id)*.5):Math.min(t.id==='silver'?55:110,h.length(t.id)*.5);
        expect(!early && Math.hypot(end.x-t.x,end.z-t.z)>minimum,`Hole ${h.number} ${t.name}`).toBe(true);
      }
    }
  },60000);
});
