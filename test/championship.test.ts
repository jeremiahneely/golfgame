import { describe, expect, it } from 'vitest';
import { conditionsOn, GROUNDS, hardship, isNormalGround, NORMAL_GROUNDS } from '../src/game/rules';
import { optionsFrom } from '../src/game/options';
import { careerSchedule, careerTournament, newCareer } from '../src/tour/career';
import { eventForTour, groundFor, Field } from '../src/tour/tournament';
import { eventOf } from '../src/tour/events';
import { rollDay, weatherAt } from '../src/course/weather';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, launchConditions, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { BALL_RADIUS, rng, type Conditions, type SurfaceId, type World } from '../src/physics/types';
import { careerCourseHoles } from '../src/tour/career';
const today = weatherAt({ id: 'pebble-beach', heading: 0 }, rollDay('pebble-beach', 'afternoon', 'sunny', 18, rng(120)));
const normal = conditionsOn({ elevation: 0, stimp: 10 }, 'fast', today);
const open = conditionsOn({ elevation: 0, stimp: 10 }, 'open-championship', today);
const land = (surface: SurfaceId): World => ({ height: () => 0, gradient: (_x,_z,o) => { o.x = 0; o.z = 0; }, surface: () => surface, waterLevel: () => -1e3, pin: { x: 1e6, z: 1e6 }, treesNear: () => [], outOfBounds: () => false });
const roll = (surface: SurfaceId, cond: Conditions) => {
 const b = new BallSim(land(surface), { ...cond, windX: 0, windZ: 0 });
 b.place(0,0); b.launch({ x: 0, y: 0, z: -5 }, { x: -5 / BALL_RADIUS, y: 0, z: 0 }, true); runToRest(b); return Math.abs(b.pos.z);
};
describe('Open championship course preparation', () => {
  it('only uses championship setup for U.S. Open and The Open, independent of the host course', () => {
    for (const mode of ['majors','tour'] as const) for (const season of [1,2,3,4,5]) {
      const c = newCareer({ mode, rounds: 4, player: 'jaylen', region: 'southwest', name: 'Test' }, 89);
      c.season = season; c.schedule = careerSchedule(mode, c.level, c.region, season);
      for (const e of c.schedule) {
        const t = careerTournament(c, e), hard = e.major === 'us-open' || e.major === 'open';
        expect(groundFor(eventForTour(t)) === 'open-championship').toBe(hard);
        if (e.major) expect(t.career!.field.length).toBe(39);
        expect(groundFor(eventOf(e.course))).not.toBe('open-championship');
      }
    }
  });
  it('keeps normal presets selectable and always has faster greens than any normal setting on the same day', () => {
    expect(Object.keys(NORMAL_GROUNDS)).toEqual(['poor','soft','normal','firm','fast']);
    expect(isNormalGround('open-championship')).toBe(false);
    expect(optionsFrom({ ground: 'open-championship' }).ground).toBe('normal');
    expect(GROUNDS.fast.stimp).toBe(12);
    for (const state of ['sunny','rain','windy','hot'] as const) {
      const w = weatherAt({ id:'pebble-beach', heading:0 }, rollDay('pebble-beach','afternoon',state,18,rng(120)));
      for (const stimp of [8,10,13]) {
        const c = { elevation:0, stimp }, strong = conditionsOn(c,'open-championship',w), fast = conditionsOn(c,'fast',w);
        expect(strong.stimp).toBeGreaterThan(fast.stimp);
        expect(strong.stimp).toBeGreaterThan(13);
        expect(strong.deepRough).toBe(true);
        expect(fast.deepRough).toBeUndefined();
      }
    }
  });
  it('rolls a putt farther and stops a ball entering the rough sooner', () => {
    expect(roll('green',open)).toBeGreaterThan(roll('green',normal)*1.12);
    for (const s of ['rough','native','prairie'] as const) expect(roll(s,open)).toBeLessThan(roll(s,normal)*0.85);
  });
  it('makes rough lies penal, less reliable and more likely to be buried, without changing fairway or sand', () => {
    let buried=0, regularBuried=0, speed=0, oldSpeed=0;
    for(let i=0;i<100;i++) {
      const r=()=>i/100, a=judgeLie('rough',0,r), b=judgeLie('rough',0,r,true);
      buried+=Number(b.quality==='buried'); regularBuried+=Number(a.quality==='buried'); speed+=b.speed;oldSpeed+=a.speed;
      expect(b.spread).toBeGreaterThanOrEqual(a.spread);
      expect(judgeLie('fairway',0,r,true)).toEqual(judgeLie('fairway',0,r));
      expect(judgeLie('sand',16,r,true)).toEqual(judgeLie('sand',16,r));
    }
    expect(buried).toBe(55);expect(regularBuried).toBe(20);expect(speed/oldSpeed).toBeLessThan(0.79);
    const strike = (deep: boolean) => {
      const sim=new BallSim(land('fairway'),normal);sim.place(0,0);
      const lie=judgeLie('rough',0,()=>0.6,deep);
      const {vel,spin}=launchConditions({player:SCRATCH,club:CLUBS.find(c=>c.id==='7i')!,type:SHOT_TYPES[0],lie,aim:0,power:1,shape:0,shapeOffset:0,slopeAlong:0,slopeAcross:0},PERFECT);
      sim.launch(vel,spin,false); return Math.abs(runToRest(sim,true).carry.z);
    };
    expect(strike(true)).toBeLessThan(strike(false)*0.75);
  });
  it('also penalizes the independent tournament field rather than only the human golfer', () => {
    const c=newCareer({mode:'majors',rounds:4,player:'jaylen',region:'southwest',name:'Test'},42);
    const t=careerTournament(c,c.schedule[2]); const e=eventForTour(t), h=careerCourseHoles(t.course,t.tee);
    expect(hardship('fair',groundFor(e),today)).toBeGreaterThan(hardship('fair','fast',today));
    const strong=new Field(e,h,t), ordinary=new Field({...e,setup:undefined},h,t);
    const avg=(f:Field)=>f.rivals.flatMap(r=>r.cards.flat()).reduce((n,s)=>n+s,0);
    expect(avg(strong)).toBeGreaterThan(avg(ordinary));
  });
});
