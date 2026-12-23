import { CylinderGeometry, LatheGeometry, SphereGeometry, Vector2, type BufferGeometry, type Group } from 'three';
import { Kit } from '../courses/kit';
import { ITEMS, type Item } from '../physics/refreshment';

/** What each thing to eat or drink is wrapped, poured or tinned in. */
const TINT: Record<string, string> = {
  beer: '#d7a63a', ale: '#9a4f16', seltzer: '#dfe9ee', transfusion: '#6d2a5a', margarita: '#cfd98a', wine: '#6a1426', whisky: '#b8691c', fireball: '#a8401a', water: '#cfe4f0', sports: '#ff7a1c', soda: '#c22a26', coffee: '#f0ebe0', tea: '#f0ebe0', soup: '#f0ebe0',
  hotdog: '#c9543a', burger: '#d9b04a', burrito: '#d9dadc', fritopie: '#d8372a', pimento: '#2f7a48', eggsalad: '#2f7a48', barbecue: '#2f7a48', peach: '#f3b98a', club: '#efe9da', bratwurst: '#e0b23a', haggisroll: '#efe4cc', macpie: '#d79a3e', crisps: '#e6b422', candy: '#5a3520',
};
const lathe = (points: [number, number][], sides = 18): BufferGeometry => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), sides);
const tube = (r0: number, r1: number, y0: number, y1: number, sides = 18): BufferGeometry => { const g = new CylinderGeometry(r1, r0, y1 - y0, sides); g.translate(0, (y0 + y1) / 2, 0); return g; };

/** Adds one serving to a kit, standing at the kit's place. It is about as tall as the real thing. */
export function serve(k: Kit, i: Item): Kit {
  const c = TINT[i.id] ?? '#dddddd';
  switch (i.kind) {
    case 'can': return k.add(tube(0.033, 0.033, 0.006, 0.112), c, 'glass').add(tube(0.027, 0.033, 0, 0.006), '#c9ccce', 'glass').add(tube(0.033, 0.026, 0.112, 0.122), '#c9ccce', 'glass').add(tube(0.0335, 0.0335, 0.045, 0.075), i.id === 'beer' ? '#b3261e' : '#4c93b5', 'glass');
    case 'pint': return k.add(tube(0.03, 0.041, 0, 0.128), c, 'glass').add(tube(0.041, 0.042, 0.128, 0.145), '#f3ead2');
    case 'glass': return i.id === 'wine' ? k.add(lathe([[0.001, 0], [0.034, 0.002], [0.034, 0.006], [0.004, 0.012], [0.004, 0.085]]), '#e2ecee', 'glass').add(lathe([[0.004, 0.085], [0.034, 0.112], [0.038, 0.135], [0.001, 0.136]]), c, 'glass').add(lathe([[0.038, 0.135], [0.033, 0.18]]), '#dfe8ea', 'glass')
      : k.add(tube(0.034, 0.038, 0, 0.1), c, 'glass').add(tube(0.0385, 0.0385, 0.1, 0.106), i.id === 'margarita' ? '#f7f7f2' : '#8a4a78').add(new SphereGeometry(0.013, 8, 6).translate(0.036, 0.108, 0), i.id === 'margarita' ? '#7da83a' : '#9ab84a');
    case 'dram': return k.add(tube(0.032, 0.036, 0, 0.03), c, 'glass').add(tube(0.036, 0.038, 0.03, 0.078), '#e3e8e6', 'glass');
    case 'cup': return k.add(tube(0.03, 0.041, 0, 0.115), c).add(tube(0.043, 0.043, 0.115, 0.125), i.id === 'soda' ? '#f4f4f0' : '#2b2320').add(tube(0.0365, 0.0395, 0.045, 0.085), i.id === 'soda' ? '#f4f4f0' : '#8a6a48');
    case 'bottle': return k.add(lathe([[0.001, 0], [0.032, 0.002], [0.032, 0.13], [0.014, 0.165], [0.014, 0.182]]), c, 'glass').add(tube(0.016, 0.016, 0.182, 0.2), i.id === 'sports' ? '#f4f4f0' : '#3c78b4').add(tube(0.0328, 0.0328, 0.055, 0.105), '#f2f5f6');
    case 'wrap': {
      if (['hotdog', 'bratwurst', 'burrito', 'haggisroll'].includes(i.id)) {
        const roll = (r: number, l: number, y: number, colour: string) => { const g = new CylinderGeometry(r, r, l, 12); g.rotateZ(Math.PI / 2); g.translate(0, y, 0); k.add(g, colour); k.add(new SphereGeometry(r, 12, 8).translate(l / 2, y, 0), colour).add(new SphereGeometry(r, 12, 8).translate(-l / 2, y, 0), colour); };
        if (i.id === 'burrito' || i.id === 'haggisroll') { roll(0.031, 0.1, 0.031, i.id === 'burrito' ? '#dcdde0' : '#c98d44'); return k; }
        roll(0.027, 0.12, 0.027, '#d49a52'); roll(0.0135, 0.15, 0.05, i.id === 'hotdog' ? '#b0452c' : '#b98a58'); return k.box(-0.06, 0.06, 0.061, 0.066, -0.003, 0.003, '#e8b81e');
      }
      if (i.id === 'burger' || i.id === 'barbecue') return k.add(tube(0.05, 0.052, 0, 0.018), '#c98a42').add(tube(0.055, 0.055, 0.018, 0.034), '#4a2a1a').add(tube(0.057, 0.055, 0.034, 0.041), i.id === 'burger' ? '#8fae3a' : '#8a3418').add(new SphereGeometry(0.053, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1).translate(0, 0.041, 0), '#cf9048');
      if (i.id === 'macpie') return k.add(tube(0.046, 0.054, 0, 0.034), '#c68a3c').add(tube(0.049, 0.049, 0.03, 0.037), '#e8a636');
      return k.box(-0.055, 0.055, 0, 0.05, -0.048, 0.048, c).box(-0.045, 0.045, 0.05, 0.056, -0.038, 0.038, i.id === 'club' ? '#d9b27a' : '#f2ead2');
    }
    case 'bag': return i.id === 'candy' ? k.box(-0.055, 0.055, 0, 0.02, -0.018, 0.018, c) : k.add(lathe([[0.001, 0], [0.045, 0.004], [0.052, 0.07], [0.047, 0.14], [0.05, 0.165]], 4).scale(1, 1, 0.5), c);
  }
}
/** One serving to hold in the hand. */
export function serving(id: string): Group | null { const i = ITEMS.get(id); return i ? serve(new Kit(), i).build() : null; }
