import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { SCRATCH } from '../src/physics/player';
import { judgeLie } from '../src/physics/shot';
import { airDensity } from '../src/physics/types';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { loadCourse } from './helpers';

const IDS = ["auburn-hills", "arthur-b-sim", "macdonald", "tex-consolver"];
describe.each(IDS)('Wichita safety and playability audit: %s', id => {
  it('loads all required tree model sets', () => {
    const d = JSON.parse(readFileSync(new URL(`../public/assets/${id}.json`, import.meta.url), 'utf8'));
    const modelIds = new Set((d.treeSets ?? ['trees']).flatMap((set: string) => JSON.parse(readFileSync(new URL(`../public/assets/${set}.json`, import.meta.url), 'utf8')).map((m: {id:string})=>m.id)));
    for(const tree of [...d.species.flat(),...(d.look.farTrees ?? [])]) expect(modelIds.has(tree),tree).toBe(true);
  });
  it('keeps every shot marker and flag on the right playable surface', () => {
    const c = loadCourse(id), pads = c.data.tees.map(p=>closedCurve(p.outline));
    expect(c.holes).toHaveLength(18);
    for (const h of c.holes) {
      for (const t of h.tees) {
        const name = `Hole ${h.number}: ${t.name}`;
        expect(c.surface(t.x,t.z),name).toBe('tee');
        expect(c.outOfBounds(t.x,t.z),name).toBe(false);
        expect(c.fields.sand.bilinear(t.x,t.z),name).toBeLessThan(0.3);
        expect(c.fields.water.bilinear(t.x,t.z),name).toBeLessThan(0.3);
        expect(pads.some(p=>signedDistance(p,t.x,t.z)>0),name).toBe(true);
        expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.5),name).toBe(false);
      }
      for (const p of h.pins) {
        expect(c.surface(p.x,p.z),`Hole ${h.number} ${p.name}`).toBe('green');
        expect(c.outOfBounds(p.x,p.z)).toBe(false);
        expect(c.fields.water.bilinear(p.x,p.z)).toBeLessThan(0);
      }
    }
  },60_000);
  it('allows a usable caddie opening from each tee', () => {
    const c=loadCourse(id), cond={windX:0,windZ:0,stimp:c.data.stimp??10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,cond,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for (const h of c.holes) {
      c.play(h.number);
      for (const t of h.tees) {
        const d=cad.firstGuess(t,lie), samples=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
        const direct=Math.hypot(h.centre.x-t.x,h.centre.z-t.z), min=Math.min(direct*.65,h.par===3?50:120);
        expect(samples.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>min),`Hole ${h.number} ${t.name}`).toBe(true);
      }
    }
  },120_000);
});
