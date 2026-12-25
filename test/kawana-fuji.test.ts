import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { walkingOnly } from '../src/course/walking';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
import { judgeLie, PERFECT, runToRest } from '../src/physics/shot';
import { BallSim } from '../src/physics/ball';
import { build } from '../src/courses/kawana-fuji';
const id='kawana-fuji', c=loadCourse(id);
const card=[415,411,450,482,181,434,393,150,367,143,619,404,395,416,480,185,410,366];
const pars=[4,4,5,5,3,4,4,3,4,3,5,4,4,4,5,3,4,4];
const indexes=[9,15,3,1,13,7,5,11,17,16,4,10,8,14,2,12,6,18];
describe('Kawana – Fuji Course',()=>{
  it('keeps the original par 72, Japanese scorecard and actual tee sets',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.map(h=>h.index)).toEqual(indexes);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(72);
    for (const [i,h] of c.holes.entries()) {
      expect(h.tees.map(t=>t.name)).toEqual(['Black','Blue','White','Brown']);
      const length=h.length(h.tees[0].id)/.9144;
      expect(Math.abs(length-card[i])/card[i],`Hole ${i+1}: ${length} yards`).toBeLessThan(.12);
    }
  });
  it('has measured cliffs, both green layouts, the putting practice, and landmarks',()=>{
    expect(c.data.greens.length).toBe(26);
    expect(c.data.bunkers.length).toBe(72);
    expect(c.data.tees.length).toBe(62);
    expect(c.data.sea).toBe(-60);
    expect(c.data.water.every(w=>w.sea)).toBe(true);
    expect(c.data.trees.length).toBeGreaterThan(5000);
    expect(c.areas.map(a=>a.kind)).toEqual(['putting']);
    expect(walkingOnly(id)).toBe(true);
    const m=build(c);
    expect(m.getObjectByName('Mount Fuji – angular, measured terrain skyline')).toBeDefined();
    expect(m.children.length).toBeGreaterThan(10);
    expect(c.bars.length).toBe(1);
  });
  it('checks all 72 tee markers, 72 pins, and their immediate platforms',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    for(const h of c.holes) {
      for(const p of h.tees) {
        const label=`${h.number} ${p.name}`;
        expect(c.outOfBounds(p.x,p.z),label).toBe(false);
        expect(c.surface(p.x,p.z),label).toBe('tee');
        const pad=pads.find(a=>signedDistance(a,p.x,p.z)>0);
        expect(pad,label).toBeDefined();
        for(let x=p.x-10;x<p.x+10;x+=1) for(let z=p.z-10;z<p.z+10;z+=1) {
          if(signedDistance(pad!,x,z)<.8) continue;
          expect(c.fields.sand.bilinear(x,z),label+' sand').toBeLessThan(.3);
          expect(c.fields.water.bilinear(x,z),label+' sea').toBeLessThan(.3);
        }
        expect(c.treesNear(p.x,p.z).some(t=>Math.hypot(t.x-p.x,t.z-p.z)<t.trunkRadius+.5),label+' trunk').toBe(false);
      }
      for (const p of h.pins) {
        expect(c.surface(p.x,p.z),`${h.number} ${p.name}`).toBe('green');
        expect(c.outOfBounds(p.x,p.z)).toBe(false);
        const g={x:0,y:0,z:0};c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z),`${h.number} ${p.name} slope`).toBeLessThan(.18);
      }
    }
  },30000);
  it('uses only aerial-identified palms along the 11th and adjacent 12th',()=>{
    const palms=c.data.trees.filter(t=>t[4]>=2);
    expect(palms.length).toBe(21);
    expect(c.data.treeSets).toContain('trees-florida');
    expect(c.data.species?.slice(2)).toEqual([['palm-a'],['palm-b'],['palm-c']]);
    expect(palms.some(t=>Math.hypot(t[0]-1289,t[1]-150)<.2)).toBe(true);
    for (const [x,z] of palms) {
      expect(c.surface(x,z)).not.toMatch(/fairway|tee|green|sand|water/);
      expect(c.treesNear(x,z).some(t=>Math.hypot(t.x-x,t.z-z)<.15 && t.trunkRadius<.5 && t.canopyRadius<3.5)).toBe(true);
    }
  });
  it('keeps trunks outside all mapped fairways and all surfaces',()=>{
    const fairways=c.data.fairways.map(f=>closedCurve(f.outline));
    for(const [x,z] of c.data.trees) expect(fairways.some(f=>signedDistance(f,x,z)>1),`tree ${x},${z}`).toBe(false);
  },30000);
  it('opens an ordinary shot from every tee without an immediate phantom tree collision',()=>{
    const cond={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,cond,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes) {
      c.play(h.number);
      for(const tee of h.tees) {
        const label=`${h.number} ${tee.name}`, d=cad.firstGuess(tee,lie);
        const sim=new BallSim(c,cond);sim.place(tee.x,tee.z);
        const trees:number[]=[];sim.onEvent=e=>{if(e.kind==='tree') trees.push(Math.hypot(sim.pos.x-tee.x,sim.pos.z-tee.z));};
        cad.strike(sim,d,tee,lie,PERFECT);
        const {end}=runToRest(sim);
        const travel=Math.hypot(end.x-tee.x,end.z-tee.z);
        if (process.env.SHOW) console.log(label,d.club.short,travel.toFixed(1),trees,end);
        expect(trees.every(t=>t>30),label+' premature tree contact').toBe(true);
        expect(travel,label+' travel').toBeGreaterThan(Math.min(60, h.length(tee.id)*.45));
      }
    }
  },60000);
  it('leaves a way out from every tee for a ball hit straight down the hole',()=>{
    const cond={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,cond,SCRATCH),lie=judgeLie('tee',0,()=>.5),blocked:string[]=[];
    for(const h of c.holes) {
      c.play(h.number);
      const data=c.data.holes[h.number-1],g=c.data.greens[data.green].outline;
      const [x,z]=h.par>3?data.line[0]:[g.reduce((s,p)=>s+p[0],0)/g.length,g.reduce((s,p)=>s+p[1],0)/g.length];
      for(const tee of h.tees) {
        // The caddie's own club may lay up short of trouble, so the long holes are tried with the longest one.
        const guess=cad.firstGuess(tee,lie),d=h.par>3?{...guess,club:(cad as unknown as {longest(l:typeof lie):typeof guess.club}).longest(lie),shape:0,power:1}:guess;
        for(const off of [-3,-1.5,0,1.5,3]) {
          const sim=new BallSim(c,cond);sim.place(tee.x,tee.z);let at=Infinity;
          sim.onEvent=e=>{if(e.kind==='tree') at=Math.min(at,Math.hypot(sim.pos.x-tee.x,sim.pos.z-tee.z));};
          cad.strike(sim,{...d,aim:cad.headingTo(tee,{x,z})+off},tee,lie,PERFECT);
          runToRest(sim,true);
          if(at<150) blocked.push(`${h.number} ${tee.name}, ${off} degrees: tree at ${at.toFixed(0)} m`);
        }
      }
    }
    expect(blocked).toEqual([]);
  },60000);
});
