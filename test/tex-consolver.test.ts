import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { Caddie } from '../src/game/caddie';
import { judgeLie } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
import { closedCurve, signedDistance } from '../src/course/shapes';

const c = loadCourse('tex-consolver');
const card = [452,440,178,434,558,413,577,218,433,545,423,204,600,431,423,194,418,420];
const pars = [4,4,3,4,5,4,5,3,4,5,4,3,5,4,4,3,4,4];
const indexes = [5,7,17,11,3,13,1,15,9,4,10,18,2,6,8,16,14,12];
describe('Tex Consolver, Wichita', () => {
  it('matches the municipal scorecard and preserves all numbered holes', () => {
    expect(c.holes).toHaveLength(18);
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.map(h=>h.index)).toEqual(indexes);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(72);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Blue','White','Gold','Red']);
    for (const [i,h] of c.holes.entries()) {
      const yd = h.length('blue') / .9144;
      expect(Math.abs(yd-card[i])/card[i], `hole ${i+1} measured ${yd} / ${card[i]}`).toBeLessThan(.105);
      expect(h.tees).toHaveLength(4);
      expect(h.length('blue')).toBeGreaterThan(h.length('white'));
      expect(h.length('white')).toBeGreaterThan(h.length('gold'));
      expect(h.length('gold')).toBeGreaterThan(h.length('red'));
    }
  });
  it('places every marker and cup on real, safe playing turf', () => {
    const pads = c.data.tees.map(t => closedCurve(t.outline));
    for (const h of c.holes) {
      for (const t of h.tees) {
        expect(c.outOfBounds(t.x,t.z), `hole ${h.number} ${t.name}`).toBe(false);
        expect(c.surface(t.x,t.z), `hole ${h.number} ${t.name}`).toBe('tee');
        const pad=pads.find(p=>signedDistance(p,t.x,t.z)>0);
        expect(pad).toBeDefined();
        for(let x=t.x-8;x<=t.x+8;x+=.5) for(let z=t.z-8;z<=t.z+8;z+=.5) {
          if(signedDistance(pad!,x,z)<.6) continue;
          expect(c.fields.sand.bilinear(x,z),`hole ${h.number} ${t.name} tee sand`).toBeLessThan(.3);
          expect(c.fields.water.bilinear(x,z),`hole ${h.number} ${t.name} tee water`).toBeLessThan(.3);
        }
        expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.5)).toBe(false);
      }
      for(const p of h.pins) {
        expect(c.outOfBounds(p.x,p.z)).toBe(false);
        expect(c.surface(p.x,p.z), `hole ${h.number} ${p.name}`).toBe('green');
        const g={x:0,y:0,z:0}; c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z)).toBeLessThan(.15);
      }
    }
  },30000);
  it('retains open fairway corridors, actual bunkers, lakes, tree belts and practice areas', () => {
    const ways=c.data.fairways.map(f=>closedCurve(f.outline));
    for(const [x,z] of c.data.trees)
      expect(ways.some(f=>signedDistance(f,x,z)>1),`tree at ${x}, ${z}`).toBe(false);
    expect(c.data.fairways.length).toBeGreaterThanOrEqual(15);
    expect(c.data.greens.length).toBe(21);
    expect(c.data.bunkers.length).toBeGreaterThanOrEqual(45);
    expect(c.data.water.length).toBeGreaterThanOrEqual(6);
    expect(c.data.trees.length).toBeGreaterThan(300);
    expect(c.data.opening).toBe(9);
    expect(c.bars.length).toBeGreaterThan(0);
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
  },30000);
  it('has playable ordinary launch shots from every tee in the real game physics',()=>{
    const conditions={windX:0,windZ:0,stimp:9.5,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes) {c.play(h.number);for(const t of h.tees){
      const d=cad.firstGuess(t,lie);
      const samples=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
      expect(samples.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>(h.par===3?50:120)),
        `Hole ${h.number} ${t.name}`).toBe(true);
    }}
  },60000);
});
