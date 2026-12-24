import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { Caddie } from '../src/game/caddie';
import { judgeLie } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
import { closedCurve, signedDistance } from '../src/course/shapes';

const c=loadCourse('lofoten-links');
const card=[301,138,420,375,344,149,481,518,321,343,383,222,478,381,319,430,146,343];
describe('Lofoten Links permanent routing',()=>{
  it('has the official 2025 hole order, pars, stroke indices, and four tee sets',()=>{
    expect(c.holes.map(h=>h.par)).toEqual([4,3,4,4,4,3,5,5,4,4,4,3,5,4,4,4,3,4]);
    expect(c.holes.map(h=>h.index)).toEqual([15,7,13,11,9,17,3,1,5,10,8,6,16,2,14,4,18,12]);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['61','55','48','42']);
    const lengths=c.holes.map(h=>h.length(h.tees[0].id));
    for(let i=0;i<18;i++)expect(Math.abs(lengths[i]-card[i])/card[i], 'Hole '+(i+1)).toBeLessThan(.12);
    expect(c.data.water.some(p=>p.sea)).toBe(true);
    expect(c.data.beach!.length).toBeGreaterThan(1);
  });
  it('uses playable surveyed tee and pin surfaces, without artificial sand, water or trees under tee markers',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    for(const h of c.holes){
      for(const t of h.tees){
        const desc=h.number+' '+t.name;
        expect(c.outOfBounds(t.x,t.z),desc).toBe(false);
        expect(c.surface(t.x,t.z),desc).toBe('tee');
        const pad=pads.find(p=>signedDistance(p,t.x,t.z)>0);
        expect(pad,desc).toBeDefined();
        for(let x=t.x-9;x<=t.x+9;x+=1)for(let z=t.z-9;z<=t.z+9;z+=1){
          if(signedDistance(pad!,x,z)<.8)continue;
          expect(c.fields.sand.bilinear(x,z),desc+' sand').toBeLessThan(.3);
          expect(c.fields.water.bilinear(x,z),desc+' water').toBeLessThan(.3);
        }
        expect(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.5),desc).toBe(false);
      }
      for(const p of h.pins){
        expect(c.outOfBounds(p.x,p.z),'Pin '+h.number).toBe(false);
        expect(c.surface(p.x,p.z),'Pin '+h.number).toBe('green');
      }
    }
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
  },30000);
  it('keeps Arholmen rocky around its actual green rather than filling the granite headland with grass', () => {
    expect(c.data.look?.bareCoast).toBe(true);
    for (const [x,z] of [[-350,-350],[-375,-315],[-335,-320]]) {
      expect(c.crag(x,z), x+','+z).toBeGreaterThan(.5);
      expect(c.tall(x,z), x+','+z).toBeLessThan(.13);
    }
    expect(c.surface(-354.52,-329.07)).toBe('green');
  });
  it('has no surveyed tree trunks inside the mown fairways',()=>{
    const fairways=c.data.fairways.map(f=>closedCurve(f.outline));
    for(const [x,z] of c.data.trees)expect(fairways.some(f=>signedDistance(f,x,z)>1),x+','+z).toBe(false);
  });
  it('allows caddie-guided opening shots from every tee',()=>{
    const conditions={windX:0,windZ:0,stimp:9.5,firmness:.5,airDensity:airDensity(c.data.elevation,14)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    for(const h of c.holes){c.play(h.number);for(const t of h.tees){
      const d=cad.firstGuess(t,lie);
      const outcomes=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
      expect(outcomes.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>(h.par===3?45:100)),h.number+' '+t.name).toBe(true);
    }}
  },60000);
});
