import { kilometres, type Part, type Place, type Region } from './places';
import { box, el } from './parts';

/**
 * The world, with its regions pinned from afar and the places in them from close by. It is drawn by one small shader over
 * a satellite picture, so the menus still load no 3D engine. The bar below turns it to a part of the world; dragging,
 * pinching and scrolling work too.
 */
const RAD = Math.PI / 180;
/** How far in the globe goes, where regions give way to places, and the most a whole part of the world fills. */
const CLOSEST = 9, CLOSE = 2.7, FAR = 2.2;
/** Pixels at the foot that the bar takes. The globe is centred in what is left. */
const FOOT = 62;
type View = { lat: number; lon: number; zoom: number };
/** The earth twice over: a small one that is there at once, and the sharp one that takes its place. */
let pictures: Promise<HTMLImageElement>[] | null = null;
function earth(): Promise<HTMLImageElement>[] {
  return pictures ??= ['earth-small', 'earth'].map((name) => { const i = new Image(); i.fetchPriority = 'high'; i.src = `./menu/${name}.webp`; return i.decode().then(() => i); });
}
/** Fetches the globe's pictures. Anything large waits for this, so the globe is never stuck behind it. */
export const fetchEarth = (): Promise<unknown> => Promise.all(earth()).catch(() => { pictures = null; });
/** Where the globe was left, once it has been anywhere. */
let view: View = { lat: 36, lon: -90, zoom: 1 }, left = false;

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D earth; uniform vec2 middle; uniform float radius, lat, lon, detail; out vec4 colour;
const float PI = 3.14159265;
void main() {
  vec2 p = (gl_FragCoord.xy - middle) / radius; float d = length(p);
  vec3 sky = vec3(0.051, 0.082, 0.071), air = vec3(0.36, 0.62, 0.86);
  if (d > 1.0) { colour = vec4(mix(sky, air, 0.55 * exp(-(d - 1.0) * 22.0)), 1.0); return; }
  float z = sqrt(1.0 - d * d), a = z * cos(lat) - p.y * sin(lat);
  vec2 uv = vec2((lon + atan(p.x, a)) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.y * cos(lat) + z * sin(lat), -1.0, 1.0)) / PI);
  vec3 c = textureLod(earth, uv, detail).rgb;
  c += vec3(0.0, 0.035, 0.08) * (1.0 - smoothstep(0.08, 0.22, c.r + c.g));
  c *= 1.12 * (0.55 + 0.45 * z);
  c = mix(c, air, 0.6 * pow(1.0 - z, 3.0));
  colour = vec4(mix(sky, c, clamp((1.0 - d) * radius, 0.0, 1.0)), 1.0);
}`;

/** Where a point of the world falls on a unit globe seen from `v`: right, up, and towards the eye. */
function project(lat: number, lon: number, v: View): [number, number, number] {
  const a = lat * RAD, o = (lon - v.lon) * RAD, c = v.lat * RAD;
  return [Math.cos(a) * Math.sin(o), Math.cos(c) * Math.sin(a) - Math.sin(c) * Math.cos(a) * Math.cos(o), Math.sin(c) * Math.sin(a) + Math.cos(c) * Math.cos(a) * Math.cos(o)];
}

export class Globe {
  readonly element = box('globe');
  private readonly canvas = el('canvas');
  private readonly pins = box('pins');
  private readonly bar = box('seg parts');
  private readonly watch = new ResizeObserver(() => this.draw());
  private gl: WebGL2RenderingContext | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private width = 0;
  private sized = '';
  private frame = 0;
  private flight = 0;
  private dead = false;

  constructor(private readonly parts: readonly Part[], private readonly choose: (p: Place) => void) {
    this.bar.setAttribute('role', 'group'); this.bar.setAttribute('aria-label', 'Part of the world');
    for (const part of parts) { const b = el('button', part.name); b.onclick = () => { left = true; this.fly(this.whole(part)); }; this.bar.append(b); }
    this.canvas.setAttribute('aria-hidden', 'true');
    this.element.append(this.canvas, this.pins, this.bar);
    this.listen();
    this.start();
    this.watch.observe(this.element);
  }

  /** The closest view, up to a limit, with all of these in it and room for their names. */
  private fit(places: readonly Place[], limit: number): View {
    const mean = places.reduce((m, p) => { const a = p.lat * RAD, o = p.lon * RAD; return [m[0] + Math.cos(a) * Math.cos(o), m[1] + Math.cos(a) * Math.sin(o), m[2] + Math.sin(a)]; }, [0, 0, 0]);
    const to = { lat: Math.atan2(mean[2], Math.hypot(mean[0], mean[1])) / RAD, lon: Math.atan2(mean[1], mean[0]) / RAD, zoom: limit }, w = this.element.clientWidth, h = this.element.clientHeight;
    const inside = () => places.every((p) => { const [x, y, z] = project(p.lat, p.lon, to), r = this.size * to.zoom; return z > 0.3 && Math.abs(x * r) < w / 2 - 58 && Math.abs(y * r) < (h - FOOT) / 2 - 46; });
    while (to.zoom > 1 && !inside()) to.zoom = Math.max(1, to.zoom / 1.05);
    return to;
  }
  private whole(part: Part): View { return this.fit(part.regions, FAR); }
  /** The part of the world in view. */
  private get part(): Part {
    const far = (p: Part) => Math.min(...p.regions.map((r) => kilometres([r.lat, r.lon], [view.lat, view.lon])));
    return this.parts.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  private get close(): boolean { return view.zoom >= CLOSE; }

  /** Steps back from a region to the whole part of the world. False when there already. */
  out(): boolean { if (!this.close || this.element.classList.contains('flat')) return false; this.fly(this.whole(this.part)); return true; }

  /** Gives the graphics memory back before a course needs it. */
  dispose(): void { this.dead = true; this.watch.disconnect(); cancelAnimationFrame(this.frame); cancelAnimationFrame(this.flight); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.gl = null; }

  private start(): void {
    const gl = this.canvas.getContext('webgl2', { antialias: false });
    // Without 3D graphics there is no globe, only its destinations in a list.
    if (!gl) { this.element.classList.add('flat'); return; }
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { this.element.classList.add('flat'); return; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['middle', 'radius', 'lat', 'lon', 'detail']) this.uniforms[name] = gl.getUniformLocation(program, name);
    this.gl = gl;
    const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (const picture of earth()) void picture.then((image) => {
      // The small picture can arrive late from the cache, after the sharp one.
      if (this.dead || image.width < this.width) return;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
      this.width = image.width; this.element.classList.add('ready'); this.draw();
    }).catch(() => { pictures = null; if (!this.width) this.element.classList.add('flat'); this.draw(); });
  }

  /** The globe's radius on screen when nothing is zoomed. */
  private get size(): number { return Math.min(this.element.clientWidth, this.element.clientHeight) * 0.47; }

  private draw(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const { gl, canvas } = this, w = this.element.clientWidth, h = this.element.clientHeight;
      if (!w || !h) return;
      if (this.sized !== `${w}x${h}`) { this.sized = `${w}x${h}`; if (!left) view = this.whole(this.parts[0]); }
      const radius = this.size * view.zoom;
      if (gl && this.width) {
        const dense = Math.min(devicePixelRatio, 2), cw = Math.round(w * dense), ch = Math.round(h * dense);
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; gl.viewport(0, 0, cw, ch); }
        gl.uniform2f(this.uniforms.middle, cw / 2, (ch + FOOT * dense) / 2); gl.uniform1f(this.uniforms.radius, radius * dense);
        gl.uniform1f(this.uniforms.lat, view.lat * RAD); gl.uniform1f(this.uniforms.lon, view.lon * RAD);
        gl.uniform1f(this.uniforms.detail, Math.max(0, Math.log2(this.width / (2 * Math.PI) / (radius * dense))));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      this.pin(w, h, radius);
      const here = this.parts.indexOf(this.part); [...this.bar.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === here)));
    });
  }

  /** Puts a pin on each region, or on each place once they are close enough to tell apart. */
  private pin(w: number, h: number, radius: number): void {
    const flat = this.element.classList.contains('flat'), regions = this.parts.flatMap((p) => p.regions), places: readonly (Region | Place)[] = flat || this.close ? regions.flatMap((r) => r.places) : regions;
    // The region in the middle of the screen has the first call on space. Its neighbours show where there is room.
    const off = (r: Region) => kilometres([r.lat, r.lon], [view.lat, view.lon]), here: readonly unknown[] = this.close ? regions.reduce((a, b) => (off(b) < off(a) ? b : a)).places : this.part.regions;
    const spots = places.map((p) => { const [x, y, z] = project(p.lat, p.lon, view); return { p, x: w / 2 + x * radius, y: (h - FOOT) / 2 - y * radius, z, first: here.includes(p) }; })
      .filter((s) => flat || ((s.first || this.close) && s.z > 0.2 && s.x > 8 && s.x < w - 8 && s.y > 8 && s.y < h - FOOT - 8));
    const sides = flat ? [] : arrange(spots, w), seen = spots.filter((_, i) => flat || sides[i]), side = sides.filter(Boolean), old = new Map([...this.pins.children].map((c) => [(c as HTMLElement).dataset.key, c as HTMLButtonElement]));
    seen.forEach(({ p, x, y }, i) => {
      const inside = 'places' in p ? p.places : null, key = `${inside ? 'region' : 'place'} ${p.name}`, n = p.ids.length;
      let pin = old.get(key); old.delete(key);
      if (!pin) {
        pin = el('button'); pin.dataset.key = key; const label = el('span', p.name); if (n > 1) label.append(el('b', String(n))); pin.append(label);
        pin.setAttribute('aria-label', `${p.name}, ${n} ${n > 1 ? 'courses' : 'course'}`);
        // A region with one place in it has nothing to come closer for.
        pin.onclick = () => { left = true; if (!inside) this.choose(p); else if (inside.length === 1) this.choose(inside[0]); else { const to = this.fit(inside, CLOSEST * 0.7); this.fly({ ...to, zoom: Math.max(CLOSE * 1.1, to.zoom) }); } };
        this.pins.append(pin);
      }
      pin.className = side[i] ?? ''; if (!flat) pin.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
    for (const gone of old.values()) gone.remove();
  }

  private fly(to: View): void {
    cancelAnimationFrame(this.flight);
    const from = { ...view }, turn = ((to.lon - from.lon + 540) % 360) - 180, started = performance.now(), long = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 650;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - started) / long), k = t * t * (3 - 2 * t);
      view.lat = from.lat + (to.lat - from.lat) * k; view.lon = from.lon + turn * k; view.zoom = from.zoom * (to.zoom / from.zoom) ** k; this.draw();
      if (t < 1) this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  private turn(dx: number, dy: number): void {
    const r = this.size * view.zoom;
    view.lon = ((view.lon - dx / r / RAD / Math.max(0.35, Math.cos(view.lat * RAD)) + 540) % 360) - 180;
    view.lat = Math.max(-75, Math.min(75, view.lat + dy / r / RAD));
    this.draw();
  }
  private zoom(by: number): void { view.zoom = Math.max(1, Math.min(CLOSEST, view.zoom * by)); this.draw(); }

  private listen(): void {
    const fingers = new Map<number, { x: number; y: number }>(); let travelled = 0;
    const at = this.element;
    at.addEventListener('pointerdown', (e) => { if (!fingers.size) travelled = 0; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); cancelAnimationFrame(this.flight); });
    at.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId); if (!was || at.classList.contains('flat')) return;
      const now = { x: e.clientX, y: e.clientY }, other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      travelled += Math.hypot(now.x - was.x, now.y - was.y);
      if (travelled > 8 && !at.hasPointerCapture(e.pointerId)) at.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, now);
      if (other) this.zoom(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)));
      else if (travelled > 8) this.turn(now.x - was.x, now.y - was.y);
    });
    // A touch is at first held by what it landed on, which says it has lost it when the globe takes over. Only the globe's own loss ends a drag.
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) at.addEventListener(end, (e) => { if (end !== 'lostpointercapture' || e.target === at) fingers.delete(e.pointerId); });
    // A drag that ends on a pin is not a tap on it.
    at.addEventListener('click', (e) => { if (travelled > 8) { e.stopPropagation(); e.preventDefault(); } travelled = 0; }, true);
    at.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
  }
}

type Side = 'top' | 'bottom' | 'right' | 'left';
type Box = [number, number, number, number];
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Which side of its dot each name goes. Those that come first cover as little as they can; any other needs a free spot, or has no side. */
function arrange(spots: readonly { p: Place; x: number; y: number; first: boolean }[], across: number): (Side | null)[] {
  const taken: (Box | null)[] = spots.map(({ x, y, first }) => (first ? [x - 9, y - 9, x + 9, y + 9] : null)), sides: (Side | null)[] = spots.map(() => null);
  for (const i of spots.map((_, n) => n).sort((a, b) => Number(spots[b].first) - Number(spots[a].first) || spots[b].p.ids.length - spots[a].p.ids.length)) {
    const { p, x, y, first } = spots[i], w = p.name.length * 7.6 + 22 + (p.ids.length > 1 ? 22 : 0), dot: Box = [x - 9, y - 9, x + 9, y + 9];
    const choices: [Side, Box][] = [['top', [x - w / 2, y - 42, x + w / 2, y - 10]], ['bottom', [x - w / 2, y + 10, x + w / 2, y + 42]], ['right', [x + 11, y - 16, x + 11 + w, y + 16]], ['left', [x - 11 - w, y - 16, x - 11, y + 16]]];
    const covers = (b: Box) => taken.reduce((n, t, j) => n + (j === i || !t ? 0 : overlap(t, b)), 0), cost = (b: Box) => covers(b) + (Math.max(0, 4 - b[0]) + Math.max(0, b[2] - across + 4)) * 32 + Math.max(0, 2 - b[1]) * w;
    const [side, area] = choices.reduce((a, b) => (cost(b[1]) < cost(a[1]) ? b : a));
    if (!first && cost(area) + covers(dot) > 0) continue;
    sides[i] = side; taken.push(area); taken[i] = dot;
  }
  return sides;
}
