import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';
import { closedCurve, signedDistance } from '../src/course/shapes';
const c = loadCourse('crans-sur-sierre');
const pars=[4,4,3,4,4,4,4,3,5,4,3,4,3,5,5,3,4,4];
const reference=[530,446,178,497,364,324,347,166,633,418,200,417,195,552,566,198,397,402];
describe('Crans-sur-Sierre (2026 Omega European Masters layout)',()=> {
 it('has eighteen tournament holes, five genuine tee colours and Swiss alpine terrain',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(70);
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Black','White','Yellow','Blue','Red']);
    expect(c.data.elevation).toBeGreaterThan(1400);
    expect(c.data.elevation).toBeLessThan(1600);
    expect(c.data.trees.length).toBeGreaterThan(200);
    expect(c.data.greens.length).toBeGreaterThanOrEqual(21);
    for(const [i,h] of c.holes.entries()){
      const y=h.length('black')/.9144;
      expect(Math.abs(y-reference[i])/reference[i],`Hole ${h.number}: ${y}`).toBeLessThan(.18);
    }
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(c.bars.map(b=>b.name)).toContain('Le Sporting');
 });
 it('keeps all 90 actual tee markers clear of sand, water, and trunks; valid pins on every green',()=>{
   const pads=c.data.tees.map(t=>closedCurve(t.outline));
   const failures:string[]=[];
   for(const h of c.holes){
     for(const p of h.pins){
       if(c.surface(p.x,p.z)!=='green'||c.outOfBounds(p.x,p.z))failures.push(`h${h.number} pin ${p.name} ${c.surface(p.x,p.z)}`);
       const g={x:0,y:0,z:0};c.gradient(p.x,p.z,g);
       if(Math.hypot(g.x,g.z)>.12)failures.push(`h${h.number} pin ${p.name} slope ${Math.hypot(g.x,g.z).toFixed(2)}`);
     }
     for(const t of h.tees){
       const tag=`h${h.number} ${t.name}`;
       if(c.outOfBounds(t.x,t.z)||c.surface(t.x,t.z)!=='tee')failures.push(tag+' marker '+c.surface(t.x,t.z));
       const pad=pads.find(p=>signedDistance(p,t.x,t.z)>0);
       if(!pad){failures.push(tag+' pad');continue}
       for(let x=t.x-9;x<=t.x+9;x+=1)for(let z=t.z-9;z<=t.z+9;z+=1){
          if(signedDistance(pad,x,z)<.6)continue;
          if(c.fields.sand.bilinear(x,z)>.4||c.fields.water.bilinear(x,z)>.4){failures.push(tag+' sand/water intrusion');x=t.x+10;break;}
       }
       if(c.treesNear(t.x,t.z).some(v=>Math.hypot(v.x-t.x,v.z-t.z)<v.trunkRadius+.65)) failures.push(tag+' tree trunk');
     }
   }
   expect(failures).toEqual([]);
 },60000);
 it('has genuine fairway geometry without surveyed crown centers turned into false fairway trunks',()=>{
   const failures:string[]=[];
   for(const [x,z] of c.data.trees)if(c.fields.fairway.bilinear(x,z)>.7||c.fields.green.bilinear(x,z)>.4||c.fields.tee.bilinear(x,z)>.4)failures.push(`${x},${z}`);
   expect(failures).toEqual([]);
 });
 it('offers playable caddie-guided opening shots from all ninety tees',()=>{
   const conditions={windX:0,windZ:0,stimp:10.5,firmness:.5,airDensity:airDensity(c.data.elevation,20)};
   const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
   const fails:string[]=[];
   for(const h of c.holes) {c.play(h.number);for(const t of h.tees){
     const d=cad.firstGuess(t,lie);
     const values=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
     const miles=values.map(o=>Math.round(Math.hypot(o.end.x-t.x,o.end.z-t.z)));
     const min=h.par===3?45:115;
     if(!values.some((o,i)=>o.mode==='rest'&&miles[i]>min)) fails.push(`h${h.number} ${t.name}: ${miles.join('/')} (${values.map(v=>v.mode)})`);
   }}
   expect(fails).toEqual([]);
 },120000);
 it('has no unrealistic near-tee foliage collision on the normal perfect opening shot',()=>{
   const conditions={windX:0,windZ:0,stimp:10.5,firmness:.5,airDensity:airDensity(c.data.elevation,20)};
   const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
   const fails:string[]=[];
   for(const h of c.holes) {c.play(h.number);for(const t of h.tees){
     const d=cad.firstGuess(t,lie);
     const sim=new BallSim(c,conditions);sim.place(t.x,t.z);
     const shot={...(h.par===3?d:{club:CLUBS[0],type:SHOT_TYPES[0],shape:0,power:1,pace:1}),aim:h.par===3?d.aim:h.heading(t)*180/Math.PI};
     let hit='';
     sim.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(sim.pos.x-t.x,sim.pos.z-t.z)<45)hit=e.part};
     cad.strike(sim,shot,t,lie,PERFECT);
     const {end}=runToRest(sim);
     if(hit)fails.push(`h${h.number} ${t.name} ${hit} ${Math.round(Math.hypot(end.x-t.x,end.z-t.z))}m`);
   }}
   expect(fails).toEqual([]);
 },120000);
});
