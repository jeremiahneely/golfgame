import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { PERFECT, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { walkingOnly } from '../src/course/walking';
const c=loadCourse('westman-islands');
const card=[388,139,311,515,319,392,198,247,354,300,416,150,355,118,260,473,133,435];
describe('Westman Islands',()=>{
  it('matches all 18 named holes to the official par and stroke indices',()=>{
    expect(c.holes.map(h=>h.par)).toEqual([4,3,4,5,4,4,3,4,4,4,4,3,4,3,4,5,3,5]);
    expect(c.holes.map(h=>h.index)).toEqual([12,4,14,10,16,8,2,18,6,17,5,7,1,15,11,9,3,13]);
    expect(c.holes.reduce((p,h)=>p+h.par,0)).toBe(70);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['White','Yellow','Blue','Red']);
    expect(c.holes[16].name).toBe('Mormónapollur');
    for(const h of c.holes) {
      const metres=h.length(h.tees[0].id);
      expect(Math.abs(metres-card[h.number-1])/card[h.number-1], 'Hole '+h.number+': '+metres+'m').toBeLessThan(.13);
    }
  });
  it('validates all 72 markers, 18 greens and surrounding sand and sea on the actual engine surfaces',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    for(const h of c.holes){
      for(const t of h.tees){
        const k='Hole '+h.number+' '+t.name;
        const pad=pads.find(p=>signedDistance(p,t.x,t.z)>0);
        expect(pad,k+' pad').toBeDefined();
        expect(c.outOfBounds(t.x,t.z),k+' OB').toBe(false);
        expect(c.surface(t.x,t.z),k).toBe('tee');
        for(let x=t.x-6;x<=t.x+6;x+=.8)for(let z=t.z-6;z<=t.z+6;z+=.8){
          if(signedDistance(pad!,x,z)<.75)continue;
          expect(c.fields.sand.bilinear(x,z),k+' sand').toBeLessThan(.35);
          expect(c.fields.water.bilinear(x,z),k+' sea').toBeLessThan(.35);
        }
        expect(c.treesNear(t.x,t.z)).toHaveLength(0);
      }
      for(const p of h.pins){
        const k='Hole '+h.number+' '+p.name;
        expect(c.outOfBounds(p.x,p.z),k+' OB').toBe(false);
        expect(c.surface(p.x,p.z),k+' green').toBe('green');
        const g={x:0,y:0,z:0};c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z),k+' slope').toBeLessThan(.18);
      }
    }
    expect(c.data.greens).toHaveLength(20);
    expect(c.data.trees).toHaveLength(0);
  },30000);
  it('retains the true ocean lagoon and dry basalt apron at signature hole 17',()=>{
    c.play(17);
    const t=c.hole.tees[0],p=c.hole.centre;
    const q={x:t.x+(p.x-t.x)*.5,z:t.z+(p.z-t.z)*.5};
    expect(c.fields.water.bilinear(q.x,q.z)).toBeLessThan(.25);
    expect(c.surface(350,560)).toBe('water');
    expect(c.data.water.some(p=>p.sea)).toBe(true);
  });
  it('keeps the actual range and both practice surfaces, plus the real clubhouse',()=>{
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    const { tee }=c.data.practice.range!;
    expect(c.surface(...tee)).toBe('tee');
    expect(c.bars).toHaveLength(1);
    expect(walkingOnly(c.data.id)).toBe(false);
  });
  it('actually strikes and lands caddie-guided opening shots from every tee',()=>{
    const conditions={windX:0,windZ:0,stimp:9.4,firmness:.5,airDensity:airDensity(c.data.elevation,15)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    const errors:string[]=[];
    for(const h of c.holes){c.play(h.number);for(const t of h.tees){
      const d=cad.firstGuess(t,lie),sim=new BallSim(c,conditions);sim.place(t.x,t.z);
      cad.strike(sim,d,t,lie,PERFECT);
      const result=runToRest(sim);
      const samples=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
      const legal=samples.some(o=>o.mode==='rest'&&Math.hypot(o.end.x-t.x,o.end.z-t.z)>(h.par===3?45:100));
      if(!legal)errors.push(h.number+' '+t.name+': perfect '+c.surface(result.end.x,result.end.z)+'; '+samples.map(o=>o.mode+':'+Math.round(Math.hypot(o.end.x-t.x,o.end.z-t.z))).join(','));
    }}
    expect(errors).toEqual([]);
  },60000);
});
