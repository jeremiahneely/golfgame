import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { walkingOnly } from '../src/course/walking';
const id = 'tapatio-springs';
const c = loadCourse(id);
const card = [487,391,130,345,377,384,197,428,376,504,154,296,553,398,421,378,162,496];
const pars = [5,4,3,4,4,4,3,4,4,5,3,4,5,4,4,4,3,5];
const indexes = [15,1,17,13,5,9,7,3,11,18,8,16,4,10,2,6,12,14];
describe('Tapatio Springs', () => {
  it('plays the complete 2025 card with the correct pars, indexes and four actual tee colours', () => {
    expect(c.holes.map(h => h.par)).toEqual(pars);
    expect(c.holes.map(h => h.index)).toEqual(indexes);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(72);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Black','Gold','White','Green']);
    for (const [i,h] of c.holes.entries()) {
      const yards=h.length(h.tees[0].id)/.9144;
      expect(Math.abs(yards-card[i])/card[i], `Hole ${i+1}, ${yards} versus ${card[i]} yards`).toBeLessThan(.12);
    }
  });
  it('marks all tees and cups on valid surveyed playable surfaces', () => {
    for (const h of c.holes) {
      expect(h.tees.length).toBe(4);
      for (const p of h.tees) {
        expect(c.outOfBounds(p.x,p.z), `Hole ${h.number} tee ${p.name}`).toBe(false);
        expect(c.surface(p.x,p.z), `Hole ${h.number} tee ${p.name}`).toBe('tee');
      }
      for (const p of h.pins) {
        expect(c.outOfBounds(p.x,p.z), `Hole ${h.number} pin ${p.name}`).toBe(false);
        expect(c.surface(p.x,p.z), `Hole ${h.number} pin ${p.name}`).toBe('green');
        const g={x:0,y:0,z:0}; c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z), `Hole ${h.number} pin slope`).toBeLessThan(.15);
      }
    }
    expect(c.data.greens.length).toBeGreaterThanOrEqual(20);
    expect(c.data.trees.length).toBeGreaterThan(500);
    expect(c.data.water.length).toBeGreaterThanOrEqual(4);
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(c.bars.length).toBeGreaterThan(0);
    expect(walkingOnly(id)).toBe(false);
  },30000);
});

// Actual launch physics and foliage collision, not just coordinate/tee checks.
// The rear tees formerly started behind an oak grove, reducing perfect drives to 20–26m.
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
describe('Tapatio Springs opening tee', () => {
  it('preserves the wooded corridor but admits an ordinary opening drive from all four tees', () => {
    c.play(1);
    const conditions = { windX: 0, windZ: 0, stimp: 10, firmness: .5, airDensity: airDensity(c.data.elevation, 22) };
    const caddie = new Caddie(c, conditions, SCRATCH), lie = judgeLie('tee', 0, () => .5);
    for (const tee of c.hole.tees) {
      const driver = { club: CLUBS[0], type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: c.hole.heading(tee) * 180 / Math.PI };
      const sim = new BallSim(c, conditions);
      sim.place(tee.x, tee.z);
      const hits: string[] = [];
      sim.onEvent = e => { if (e.kind === 'tree') hits.push(e.part); };
      caddie.strike(sim, driver, tee, lie, PERFECT);
      const { end } = runToRest(sim);
      expect(hits, tee.name + ' tree contact').toEqual([]);
      expect(Math.hypot(end.x - tee.x, end.z - tee.z), tee.name).toBeGreaterThan(200);
      expect(c.surface(end.x, end.z), tee.name).toBe('fairway');
      const decision = caddie.firstGuess(tee, lie);
      for (let seed = 0; seed < 8; seed++) {
        const o = caddie.sample(decision, tee, lie, false, seed);
        expect(Math.hypot(o.end.x - tee.x, o.end.z - tee.z), tee.name + ' seed ' + seed).toBeGreaterThan(180);
        expect(o.mode).toBe('rest');
      }
    }
    expect(c.data.trees.length).toBeGreaterThan(5800);
  }, 30000);
});

// Use the game's own curved outlines / raster fields, not only the raw OSM polygons.
// A tee can be assigned the 'tee' lie while sand or water still renders inside it.
import { closedCurve, signedDistance } from '../src/course/shapes';
describe('Tapatio tee survey audit', () => {
  it('keeps every teeing platform free from sand and water and every marker clear of trunks', () => {
    const pads = c.data.tees.map(t=>closedCurve(t.outline));
    for (const h of c.holes) for (const t of h.tees) {
      const pad = pads.find(p=>signedDistance(p,t.x,t.z)>0);
      expect(pad, `Hole ${h.number} ${t.name} platform`).toBeDefined();
      for(let x=t.x-12;x<=t.x+12;x+=.5) for(let z=t.z-12;z<=t.z+12;z+=.5) {
        if(signedDistance(pad!,x,z)<.6) continue;
        expect(c.fields.sand.bilinear(x,z),`Hole ${h.number} ${t.name} sand`).toBeLessThan(.3);
        expect(c.fields.water.bilinear(x,z),`Hole ${h.number} ${t.name} water`).toBeLessThan(.3);
      }
      expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.5),
        `Hole ${h.number} ${t.name} trunk`).toBe(false);
    }
  },30000);
  it('does not mow straight through surveyed tree trunks',()=>{
    const fairways=c.data.fairways.map(f=>closedCurve(f.outline));
    for(const [x,z] of c.data.trees) {
      expect(fairways.some(f=>signedDistance(f,x,z)>1),`Tree at ${x}, ${z}`).toBe(false);
    }
  });
  it('keeps the 13th creek trees outside the false continuous fairway',()=>{
    expect(c.fields.fairway.bilinear(535,1010)).toBeLessThan(0);
    expect(c.fields.fairway.bilinear(577,1015)).toBeGreaterThan(0);
    expect(c.fields.fairway.bilinear(430,1043)).toBeGreaterThan(0);
  });
  it('opens an ordinary full shot from all four tees on 4, 7, 9 and the other corrected holes',()=>{
    const conditions={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const n of [4,7,9,12,13,17,18]) {
      c.play(n);
      for(const t of c.hole.tees){
        const sim=new BallSim(c,conditions);sim.place(t.x,t.z);
        const d=cad.firstGuess(t,lie);
        // The 9th Gold pad is set behind a real oak. The correct playing line is the
        // game's firstGuess aim around its right side, rather than through it.
        const shot={...(c.hole.par===3?d:{club:CLUBS[0],type:SHOT_TYPES[0],shape:0,power:1,pace:1}),aim:n===9&&t.name==='Gold'?d.aim:c.hole.heading(t)*180/Math.PI};
        let earlyContact=false;
        sim.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(sim.pos.x-t.x,sim.pos.z-t.z)<45)earlyContact=true;};
        cad.strike(sim,shot,t,lie,PERFECT);
        const {end}=runToRest(sim);
        expect(earlyContact,`Hole ${n}, ${t.name} early collision`).toBe(false);
        expect(Math.hypot(end.x-t.x,end.z-t.z),`Hole ${n}, ${t.name} distance`).toBeGreaterThan(c.hole.par===3?80:170);
      }
    }
  },30000);
  it('finds playable caddie-guided opening shots for every tee on the course',()=>{
    const conditions={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes) {c.play(h.number);for(const t of h.tees){
      const d=cad.firstGuess(t,lie);
      const samples=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
      expect(samples.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>(h.par===3?50:120)),
        `Hole ${h.number} ${t.name}`).toBe(true);
    }}
  },60000);
});
