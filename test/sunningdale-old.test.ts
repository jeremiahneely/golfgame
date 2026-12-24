import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { PERFECT, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
const c=loadCourse('sunningdale-old');
const pars=[5,4,4,3,4,4,4,3,4,4,4,4,3,5,3,4,4,4], index=[8,4,12,16,2,10,6,18,14,7,15,1,17,5,11,3,13,9];
const card=[492,470,292,157,400,386,393,168,267,467,298,416,173,477,222,423,417,411];
describe('Sunningdale Old Course',()=>{
  it('recreates the Old—not New—routing and named visitor/members tee sets',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);expect(c.holes.map(h=>h.index)).toEqual(index);
    expect(c.holes.reduce((s,h)=>s+h.par,0)).toBe(70);expect(c.holes[0].tees.map(t=>t.name)).toEqual(['White','Yellow','Red']);
    for(const h of c.holes){expect(Math.abs(h.length('white')/.9144-card[h.number-1]),`hole ${h.number}`).toBeLessThan(18);}
    expect(c.data.trees.length).toBeGreaterThan(1500);expect(c.data.bunkers.length).toBeGreaterThan(80);expect(c.data.water.length).toBeGreaterThanOrEqual(1);
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);expect(c.data.practice.range?.targets.length).toBe(3);
    expect(c.data.buildings.find(b=>b.kind==='clubhouse')).toBeDefined();
    expect(c.data.trees.some(([x,z,h])=>Math.hypot(x-359.5,z+364.5)<1&&h>20)).toBe(true);
  },30000);
  it('audits all 54 physical tee pads and every fairway/green for actual sand, water and trunks',()=>{
    const pads=c.data.tees.map(q=>closedCurve(q.outline));
    for(const h of c.holes){
      for(const t of h.tees){
        expect(c.outOfBounds(t.x,t.z),`${h.number} ${t.name}`).toBe(false);expect(c.surface(t.x,t.z),`${h.number} ${t.name}`).toBe('tee');
        const p=pads.find(p=>signedDistance(p,t.x,t.z)>.1);expect(p,`${h.number} ${t.name} mapped pad`).toBeDefined();
        for(let x=t.x-5;x<t.x+5;x+=1)for(let z=t.z-5;z<t.z+5;z+=1){if(signedDistance(p!,x,z)<.8)continue;expect(c.fields.sand.bilinear(x,z),`${h.number} ${t.name} sand`).toBeLessThan(.3);expect(c.fields.water.bilinear(x,z),`${h.number} ${t.name} water`).toBeLessThan(.3);}
        expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.6),`${h.number} ${t.name} trunk`).toBe(false);
      }
      for(const p of h.pins){expect(c.surface(p.x,p.z),`hole ${h.number} pin`).toBe('green');expect(c.outOfBounds(p.x,p.z)).toBe(false);}
    }
    const fw=c.data.fairways.map(f=>closedCurve(f.outline));for(const [x,z] of c.data.trees)expect(fw.some(f=>signedDistance(f,x,z)>1),`tree at ${x},${z}`).toBe(false);
  },30000);
  it('uses actual game physics / caddie aim to launch a playable shot from every tee',()=>{
    const cond={windX:0,windZ:0,stimp:11,firmness:.5,airDensity:airDensity(c.data.elevation,22)},cad=new Caddie(c,cond,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes){c.play(h.number);for(const t of h.tees){
      const d=cad.firstGuess(t,lie),sim=new BallSim(c,cond);sim.place(t.x,t.z);
      let near=false;sim.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(sim.pos.x-t.x,sim.pos.z-t.z)<40)near=true;};cad.strike(sim,d,t,lie,PERFECT);
      const {end}=runToRest(sim),dist=Math.hypot(end.x-t.x,end.z-t.z);
      expect(near,`hole ${h.number} ${t.name} immediate tree strike`).toBe(false);expect(dist,`hole ${h.number} ${t.name} perfect opening`).toBeGreaterThan(h.par===3?48:110);
      const s=cad.sample(d,t,lie,false,1);expect(Math.hypot(s.end.x-t.x,s.end.z-t.z),`hole ${h.number} ${t.name} seeded opening`).toBeGreaterThan(h.par===3?40:95);
    }}
  },60000);
});
