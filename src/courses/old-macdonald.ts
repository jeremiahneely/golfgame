import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';

/** The third's Port Orford cedar, at OSM node 6534085955, as it stood after
 * stabilization. The broad bent fork and tall, bare spur are modelled, not
 * a photograph on a billboard. DSM returns show about 23 m total height. */
export function build(course: Course): Group {
  const group = new Group(), x = 223.36, z = -306.55;
  group.position.set(x, course.height(x, z) - 0.12, z);
  const random = rng(731), positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const bark = new Color(0x8d8070), bleached = new Color(0xc4b8a0), shade = new Color(0x44382e);
  const axis = new Vector3(0, 0, 1);
  const wood = (points: number[][], r0: number, r1: number, sides = 8) => {
    const c = new CatmullRomCurve3(points.map(([a,b,d]) => new Vector3(a,b,d))), segments = Math.max(3, (points.length - 1) * 4), start = positions.length / 3;
    const rough = Array.from({ length: sides }, () => 0.84 + 0.32 * random());
    for (let j = 0; j <= segments; j++) {
      const t = j / segments, center = c.getPoint(t), tangent = c.getTangent(t).normalize();
      const normal = tangent.clone().cross(axis);
      if (normal.lengthSq() < 0.001) normal.copy(tangent).cross(new Vector3(1, 0, 0));
      normal.normalize(); const binormal = tangent.clone().cross(normal).normalize();
      const radius = r0 * Math.pow(1 - t, .79) + r1 * t;
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, r = radius * rough[k] * (0.96 + 0.08 * random());
        const p = center.clone().addScaledVector(normal, Math.cos(a)*r).addScaledVector(binormal, Math.sin(a)*r);
        positions.push(p.x,p.y,p.z);
        const colour = bark.clone().lerp(k % 3 === 0 ? shade : bleached, .14 + random()*.46);
        colours.push(colour.r, colour.g, colour.b);
      }
    }
    for (let j = 0; j < segments; j++) for (let k = 0; k < sides; k++) {
      const a = start + j*sides+k, b = start + j*sides+(k+1)%sides;
      indices.push(a, b, a+sides, b, b+sides, a+sides);
    }
  };
  // Weathered trunk, then the long, bent and almost bare northern fork.
  wood([[0,0,0],[-.13,3,.14],[.12,7,.22],[.3,10.7,.3],[.44,13.4,.4],[.2,15.5,.5],[.18,17.1,.75]],.45,.035,12);
  wood([[.3,10.7,.3],[1.3,11.6,-1.3],[2.7,12.3,-3.2],[3.55,14.25,-5.1],[3.8,17.4,-6.1],[4,20.4,-6.9],[4.2,22.9,-7.0]],.31,.009,10);
  // The low horizontal sweep hangs from the trunk; other primary branches
  // are irregular, with broken tips and knots rather than repetitive tiers.
  const branches: number[][][] = [
    [[-.05,2.65,.14],[-1.5,2.2,1.2],[-3.25,1.9,2.2],[-4.15,2.4,2.8]],
    [[.02,5.3,.2],[1.1,5.5,.95],[2.8,4.7,2.0]],
    [[.14,6.1,.3],[-1.9,5.9,-.4],[-3.8,5.1,-1.0],[-4.3,4.65,-1.1]],
    [[.15,7.6,.25],[-1.0,7.2,1.4],[-2.6,6.4,2.4],[-2.95,5.9,3.1]],
    [[.2,8.4,.3],[1.3,8.5,1.5],[3.1,7.8,2.3],[4.35,7.65,2.65]],
    [[.28,9.8,.3],[-1.1,10.6,-1.5],[-2.6,10.5,-2.8],[-3.3,11.1,-3.25]],
    [[.36,11.7,.34],[.7,12.7,2.0],[1.85,13.15,3.3],[3.0,12.9,4.2]],
    [[.41,12.9,.38],[-1.65,13.7,1.4],[-3.0,14.5,2.25],[-3.85,14.25,2.6]],
    [[.35,14.45,.45],[1.15,15.5,1.65],[1.65,16.3,2.8]],
    [[.3,15.2,.5],[-.5,16.65,-.7],[-1.45,17.15,-.8],[-1.9,18.1,-.8]],
    [[2.6,12.5,-3.2],[3.3,12.4,-2.5],[4.3,12.95,-1.0],[5.3,13.4,-.55]],
    [[3.65,15.5,-5.5],[2.3,15.4,-6.25],[1.4,16.1,-6.95]],
    [[3.83,18.65,-6.6],[5.3,18.25,-6.6],[6.4,18.7,-7.1]],
    [[4,20.7,-6.93],[3.2,20.45,-7.7],[2.4,20.8,-8.3]]
  ];
  branches.forEach((branch,k) => {
    wood(branch, k===0?.18 : Math.max(.045,.15-k*.005),.012,7);
    const a = branch[branch.length-2], b = branch[branch.length-1];
    for(let j=0;j<(k===0?1:3);j++){
      const t=.18 + .7*random(), p=a.map((v,i)=>v+(b[i]-v)*t);
      const theta=random()*Math.PI*2, l=.5+random()*.9, up=.35+random()*.95;
      wood([p,[p[0]+Math.cos(theta)*l*.45,p[1]+up*.6,p[2]+Math.sin(theta)*l*.45],[p[0]+Math.cos(theta)*l,p[1]+up,p[2]+Math.sin(theta)*l]],.032,.004,5);
    }
  });
  // Root flare and split deadwood stubs at the foot.
  for(let i=0;i<5;i++) {
    const a=i*Math.PI*2/5, r=.55+random()*.32;
    wood([[0,.75,0],[Math.cos(a)*r*.65,.2,Math.sin(a)*r*.65],[Math.cos(a)*r,-.08,Math.sin(a)*r]],.19,.12,7);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const tree = new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0}));
  tree.castShadow=true;tree.receiveShadow=true;group.add(tree);
  return group;
}
