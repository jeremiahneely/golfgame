import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

/** The converted, corrugated woolshed clubhouse. Dimensions and orientation
 * match the registered OSM footprint; roof and veranda follow the resort's
 * published 2023 reference photographs. Solid surveyed footprint remains in
 * the shared collision model. No photograph or branded artwork imported. */
export function build(course: Course): Group {
  const group = new Group();
  const b = course.data.buildings.find(p => p.kind === 'clubhouse' && p.hidden);
  if (!b) return group;
  const kit = new Kit(), x=1026.05, z=1466.64;
  const floor = Math.max(course.height(x,z)+.05,b.base+.22);
  const eave=Math.max(3.1,b.eaves+b.base-floor),ridge=Math.max(eave+1.9,b.ridge+b.base-floor);
  const wall=0x53625f, roof=0x414b51, timber=0xb9b2a1, post=0x807a6c;
  // The long axis of the building faces northwest–southeast in NZTM.
  kit.at(x,floor,z,Math.PI*.747);
  kit.box(-13.25,13.25,-.35,.14,-10.8,10.8,0x635e51)
     .box(-12.8,12.8,.12,eave,-8.95,8.95,wall)
     .gable(25.6,17.9,eave,ridge,.45,roof,wall);
  // Standing seam panels, not repeated wall wallpaper. Shallow folded
  // ridge flashing and subtle corrugated highlights follow the real roof.
  kit.box(-13.35,13.35,ridge-.045,ridge+.11,-.115,.115,0x737a7d);
  for(let i=-12.75;i<=12.75;i+=.48){
    const u=.018,low=eave+.01,high=ridge+.025;
    const q=9.22;
    kit.faces([
      [[i-u,high,0],[i+u,high,0],[i+u,low,q],[i-u,low,q]],
      [[i-u,low,-q],[i+u,low,-q],[i+u,high,0],[i-u,high,0]]
    ],0x697279);
  }
  // Continuous shallow porch roof and timber columns on the range-facing
  // side, with views from the actual clubhouse toward the putting lawn.
  kit.faces([[
    [-13.25,eave-.16,8.9],[13.25,eave-.16,8.9],
    [13.25,eave-.86,12.25],[-13.25,eave-.86,12.25]
  ]],roof);
  kit.box(-13.3,13.3,.08,.28,8.8,12.25,0x8e8070);
  kit.box(-13.45,13.45,eave-.93,eave-.72,12.05,12.3,0x686d6a);
  for (const p of [-12.85,-7.7,-2.55,2.55,7.7,12.85]) {
    kit.box(p-.10,p+.10,.24,eave-.84,11.98,12.18,post);
  }
  // Recessed doors and high windows, pale weatherboard frames, rainwater
  // gutter and masonry chimney; all drawn with low-cost kit geometry.
  for (const p of [-10.7,-6.35,-2.1,2.1,6.35,10.7]) {
    kit.window(p,.38,8.98,2.15,eave-.76,false,[2,2]);
    kit.window(p,.9,-8.98,1.65,1.62,false,[2,2]);
  }
  for(const facing of [Math.PI/2,-Math.PI/2]){
    kit.within(0,0,0,facing,()=>{
      for(const p of [-5.5,0,5.5])kit.window(p,.94,12.85,1.65,1.65,false,[2,2]);
      kit.box(-.7,.7,eave+.45,eave+1.64,12.54,12.85,timber);
    });
  }
  // One woolshed side has a smaller projecting roof and gable.
  kit.within(-11.9,0,-6.0,Math.PI/2,()=>{
    kit.box(-3.0,3.0,.12,eave-.65,0,4.0,wall)
       .gable(6,4.2,eave-.65,eave+.5,.25,roof,wall);
  });
  kit.box(5.2,6.0,ridge-.6,ridge+.84,-.3,.45,0x6e6962)
     .box(5.03,6.17,ridge+.78,ridge+.92,-.48,.63,0x5a5a55);
  for(const p of [-9.3,-3.15,3.15,9.3]){
    kit.box(p-1.05,p+1.05,.69,.78,10.28,11.18,0x8c785f);
    for(const s of [-.87,.87])kit.box(p+s-.055,p+s+.055,.28,.71,10.43,11.03,0x4a4a44);
  }
  group.add(kit.build());
  return group;
}
