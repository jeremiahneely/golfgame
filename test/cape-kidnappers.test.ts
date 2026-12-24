import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { closedCurve, signedDistance } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity } from '../src/physics/types';

const c=loadCourse('cape-kidnappers');
const pars=[4,5,3,5,4,3,4,3,4,4,3,4,3,4,5,5,4,4];
const indexes=[8,18,16,10,6,4,2,14,12,9,7,13,17,11,1,15,3,5];
describe('Cape Kidnappers surveyed course',()=>{
  it('retains the named eighteen-hole Tom Doak layout and five sets of tees',()=>{
    expect(c.holes.map(h=>h.par)).toEqual(pars);
    expect(c.holes.map(h=>h.index)).toEqual(indexes);
    expect(c.holes.reduce((n,h)=>n+h.par,0)).toBe(71);
    expect(c.holes[14].name).toBe("Pirate's Plank");
    expect(c.holes[0].tees.map(t=>t.name)).toEqual(['Blue','White','Green','Red','Yellow']);
    const total=c.holes.reduce((sum,h)=>sum+h.length('blue')/.9144,0);
    expect(total).toBeGreaterThan(7000);expect(total).toBeLessThan(7350);
    expect(c.data.sea).toBeLessThan(-125);
    expect(c.data.water.filter(w=>w.sea).length).toBeGreaterThan(0);
    expect(c.data.waste.length).toBeGreaterThan(10);
    expect(c.data.trees.length).toBeGreaterThan(500);
  });
  it('keeps every teeing marker and platform free of bunkers, water and tree trunks',()=>{
    const pads=c.data.tees.map(t=>closedCurve(t.outline));
    const fw=c.data.fairways.map(f=>closedCurve(f.outline));
    for(const [x,z] of c.data.trees) expect(fw.some(f=>signedDistance(f,x,z)>1),`Fairway trunk at ${x} ${z}`).toBe(false);
    for(const h of c.holes){
      expect(h.tees.length).toBe(5);
      for(const t of h.tees){
        const label=`Hole ${h.number} ${t.name}`;
        expect(c.outOfBounds(t.x,t.z),label).toBe(false);
        expect(c.surface(t.x,t.z),label).toBe('tee');
        const pad=pads.find(o=>signedDistance(o,t.x,t.z)>0);
        expect(pad,label).toBeDefined();
        expect(c.fields.sand.bilinear(t.x,t.z),label+' sand').toBeLessThan(0.3);
        expect(c.fields.water.bilinear(t.x,t.z),label+' water').toBeLessThan(0.3);
        expect(c.treesNear(t.x,t.z).some(s=>Math.hypot(s.x-t.x,s.z-t.z)<s.trunkRadius+.5),label+' trunk').toBe(false);
        const g={x:0,y:0,z:0}; c.gradient(t.x,t.z,g);
        expect(Math.hypot(g.x,g.z),label+' gradient').toBeLessThan(.12);
      }
      for(const p of h.pins){
        const label=`Hole ${h.number} ${p.name}`;expect(c.surface(p.x,p.z),label).toBe('green');
        expect(c.outOfBounds(p.x,p.z),label).toBe(false);
        const g={x:0,y:0,z:0}; c.gradient(p.x,p.z,g);
        expect(Math.hypot(g.x,g.z),label+' pin slope').toBeLessThan(.17);
      }
    }
  },60000);
  it('provides the mapped practice range, chipping and putting by the clubhouse',()=>{
    expect(c.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(c.data.practice.range?.targets.length).toBeGreaterThanOrEqual(4);
    expect(c.data.buildings.some(b=>b.kind==='clubhouse' && b.hidden)).toBe(true);
    expect(c.data.decks?.length).toBe(3);
    for(const a of c.areas){ for(const h of a.holes){for(const t of h.tees)expect(c.outOfBounds(t.x,t.z)).toBe(false);}}
  });
  it('provides playable launch corridors from all ninety tees in the actual physics model',()=>{
    const conditions={windX:0,windZ:0,stimp:10,firmness:.5,airDensity:airDensity(c.data.elevation,22)};
    const cad=new Caddie(c,conditions,SCRATCH),lie=judgeLie('tee',0,()=>.5);
    const failures=[];
    for(const h of c.holes){
      c.play(h.number);
      for(const t of h.tees){
        const d=cad.firstGuess(t,lie);
        const shots=[0,1,2,3].map(seed=>cad.sample(d,t,lie,false,seed));
        const min=h.par===3?Math.min(50,h.length(t.id)*.4):110;
        const straight=new BallSim(c,conditions);straight.place(t.x,t.z);
        const cmd={...(h.par===3?d:{club:CLUBS[0],type:SHOT_TYPES[0],shape:0,power:1,pace:1}),aim:h.heading(t)*180/Math.PI};
        const hits:string[]=[];straight.onEvent=e=>{if(e.kind==='tree'&&Math.hypot(straight.pos.x-t.x,straight.pos.z-t.z)<50) hits.push(e.part);};
        cad.strike(straight,cmd,t,lie,PERFECT); const s=runToRest(straight);
        const d0=Math.round(Math.hypot(s.end.x-t.x,s.end.z-t.z));
        const samples=shots.map(o=>({m:Math.round(Math.hypot(o.end.x-t.x,o.end.z-t.z)),mode:o.mode}));
        if(!samples.some(o=>o.mode==='rest'&&o.m>min)) failures.push({hole:h.number,tee:t.name,aim:d.aim,straight:d0,hits,samples});
        if(hits.length||d0<min) console.log('Direct-line obstacle',h.number,t.name,d0,hits,samples);
      }
    }
    expect(failures).toEqual([]);
  },120000);
});
