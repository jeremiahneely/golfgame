/** Original procedural models for the Sonoran Desert at Scottsdale National.
 * Heights match treeSpecs; packed in the existing tree asset format, no external models or photos.
 * Run node tools/bake-saguaros.mjs.
 */
import { BufferGeometry, Float32BufferAttribute, CatmullRomCurve3, Vector3 } from 'three';
import { writeFileSync } from 'node:fs';
const chunks=[]; let offset=0; const meta=[];
function push(a) { const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength), at=offset, pad=(4-b.length%4)%4; chunks.push(b,Buffer.alloc(pad));offset+=b.length+pad;return {offset:at,length:a.length}; }
function model(id,arms) {
 const pos=[],uv=[],ix=[],height=5.2;
 function column(points,radius,ribs=12) {
  const path=new CatmullRomCurve3(points.map(p=>new Vector3(...p))), rings=64, sides=48, start=pos.length/3;
  for(let i=0;i<=rings;i++){
   const t=i/rings,P=path.getPoint(t),T=path.getTangent(t).normalize(),U=new Vector3(0,0,1);
   if(Math.abs(T.dot(U))>.92)U.set(1,0,0);
   U.cross(T).normalize();const V=new Vector3().crossVectors(T,U).normalize();
   const cap=t>.91?Math.sqrt(Math.max(.0001,1-((t-.91)/.09)**2)):1,base=t<.08?.82+.18*t/.08:1;
   for(let j=0;j<sides;j++){
    const a=j/sides*2*Math.PI,r=radius*(1-.18*t)*cap*base*(.92+.085*Math.cos(a*ribs));
    const q=P.clone().addScaledVector(U,r*Math.cos(a)).addScaledVector(V,r*Math.sin(a));pos.push(q.x,q.y,q.z);uv.push(j/sides*1.2,t*2.5);
   }
   if(i>0)for(let j=0;j<sides;j++){const a=start+(i-1)*sides+j,b=start+(i-1)*sides+(j+1)%sides,c=b+sides,d=a+sides;ix.push(a,b,d,b,c,d);}
  }
 }
 column([[0,0,0],[-.015,1.8,.01],[.02,3.6,0],[.045,height,0]],.235);
 if(arms){
  column([[.1,2.1,0],[.57,2.1,.06],[.88,2.43,.12],[.89,3.2,.13],[.86,4.2,.14]],.15,9);
  column([[-.12,2.72,-.02],[-.48,2.65,-.07],[-.72,2.91,-.18],[-.75,3.65,-.22],[-.73,4.64,-.22]],.15,9);
 }
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();
 const normals=g.getAttribute('normal').array,count=pos.length/3;
 const bark={count,wide:false,position:push(Int16Array.from(pos,p=>Math.round(p*1000))),normal:push(Int8Array.from(normals,p=>Math.round(p*127))),uv:push(Float32Array.from(uv)),ao:push(new Uint8Array(count).fill(255)),index:push(Uint16Array.from(ix))};
 meta.push({id,kind:'oak',height,bark,sprays:{offset,length:0},crown:[height/2,arms?1:.28,height/2],barkTint:[.56,1.26,.48]});
}
model('saguaro-column',false);model('saguaro-arms',true);
writeFileSync('public/assets/trees-sonoran.json',JSON.stringify(meta));
writeFileSync('public/assets/trees-sonoran.b64.txt',Buffer.concat(chunks).toString('base64'));
