import { kilometres, type Place } from './places';
import { box, el } from './parts';

/**
 * The world, with a pin on every destination. It is drawn by one small shader over a satellite picture, so the menus
 * still load no 3D engine. Drag to turn it, pinch or scroll to come closer, tap a pin.
 */
const RAD = Math.PI / 180, CLOSEST = 16;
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
  private readonly world: HTMLButtonElement;
  private readonly watch = new ResizeObserver(() => this.draw());
  private gl: WebGL2RenderingContext | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private width = 0;
  private sized = '';
  private home: View = view;
  private frame = 0;
  private flight = 0;
  private dead = false;

  constructor(private readonly places: readonly Place[], private readonly choose: (p: Place) => void) {
    this.world = el('button', 'Zoom out', 'world'); this.world.onclick = () => this.fly(this.home);
    this.world.hidden = true;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.element.append(this.canvas, this.pins, this.world);
    this.listen();
    this.start();
    this.watch.observe(this.element);
  }

  /** The view that shows the most courses at once: everything within a continent's width of where they centre. */
  private fit(places: readonly Place[]): View {
    const mean = places.reduce((m, p) => { const a = p.lat * RAD, o = p.lon * RAD, n = p.ids.length; return [m[0] + n * Math.cos(a) * Math.cos(o), m[1] + n * Math.cos(a) * Math.sin(o), m[2] + n * Math.sin(a)]; }, [0, 0, 0]);
    const to = { lat: Math.atan2(mean[2], Math.hypot(mean[0], mean[1])) / RAD, lon: Math.atan2(mean[1], mean[0]) / RAD, zoom: CLOSEST };
    const w = this.element.clientWidth, h = this.element.clientHeight;
    const inside = () => places.every((p) => { const [x, y, z] = project(p.lat, p.lon, to), r = this.size * to.zoom; return z > 0.3 && Math.abs(x * r) < w / 2 - 52 && Math.abs(y * r) < h / 2 - 48; });
    while (to.zoom > 1 && !inside()) to.zoom = Math.max(1, to.zoom / 1.05);
    return to;
  }

  private settle(): void {
    const all = this.fit(this.places), near = this.places.filter((p) => kilometres([p.lat, p.lon], [all.lat, all.lon]) < 3500);
    // Never so close that the curve of the world is lost.
    this.home = this.fit(near.length ? near : this.places); this.home.zoom = Math.min(this.home.zoom, 1.7);
    if (!left) view = { ...this.home };
  }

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
      if (this.sized !== `${w}x${h}`) { this.sized = `${w}x${h}`; this.settle(); }
      const radius = this.size * view.zoom;
      if (gl && this.width) {
        const dense = Math.min(devicePixelRatio, 2), cw = Math.round(w * dense), ch = Math.round(h * dense);
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; gl.viewport(0, 0, cw, ch); }
        gl.uniform2f(this.uniforms.middle, cw / 2, ch / 2); gl.uniform1f(this.uniforms.radius, radius * dense);
        gl.uniform1f(this.uniforms.lat, view.lat * RAD); gl.uniform1f(this.uniforms.lon, view.lon * RAD);
        gl.uniform1f(this.uniforms.detail, Math.max(0, Math.log2(this.width / (2 * Math.PI) / (radius * dense))));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      this.pin(w, h, radius);
      this.world.hidden = view.zoom < this.home.zoom * 1.3 && kilometres([view.lat, view.lon], [this.home.lat, this.home.lon]) < 2500;
    });
  }

  /** Puts the pins where their places are now. One out of sight waits at the edge, and those too close to tell apart share a pin that leads in. */
  private pin(w: number, h: number, radius: number): void {
    const flat = this.element.classList.contains('flat');
    const all = this.places.map((p) => { const [x, y, z] = project(p.lat, p.lon, view); const sx = w / 2 + x * radius, sy = h / 2 - y * radius; return { p, x: sx, y: sy, out: !flat && !(z > 0.12 && sx > 8 && sx < w - 8 && sy > 8 && sy < h - 8), dx: x, dy: -y }; });
    // A few far away are worth pointing to from the edge; a whole continent of them is what "Zoom out" is for.
    const away = all.filter((s) => s.out), edges = away.length <= 2 && view.zoom < this.home.zoom * 1.3 ? away.map((s) => {
      const right = s.dx >= 0, y = Math.max(40, Math.min(h - 80, h / 2 + s.dy / Math.max(1e-3, Math.hypot(s.dx, s.dy)) * h * 0.4));
      return { members: [{ ...s, x: right ? w - 8 : 8, y }], side: (right ? 'edge-right' : 'edge-left') as Side };
    }) : [];
    const blocked = edges.map((e): Box => { const { x, y } = e.members[0], wide = width(e.members[0].p.name, 0) + 14; return e.side === 'edge-right' ? [x - wide, y - 16, x, y + 16] : [x, y - 16, x + wide, y + 16]; });
    const groups = flat ? all.map((s) => ({ members: [s], side: 'top' as Side })) : [...arrange(all.filter((s) => !s.out), w, blocked), ...edges];
    const shown = new Set<string>();
    for (const { members: g, side } of groups) {
      const one = g.length === 1 ? g[0].p : null, key = g.map((s) => s.p.name).join('|'), count = g.reduce((n, s) => n + s.p.ids.length, 0), more = g.length - 1;
      shown.add(key);
      let pin = [...this.pins.children].find((c) => (c as HTMLElement).dataset.key === key) as HTMLButtonElement | undefined;
      if (!pin) {
        pin = el('button'); pin.dataset.key = key;
        const label = el('span', g[0].p.name);
        if (more) label.append(el('i', `+${more}`)); else if (count > 1) label.append(el('b', String(count)));
        pin.append(label);
        pin.setAttribute('aria-label', one ? `${one.name}, ${count} ${count > 1 ? 'courses' : 'course'}` : `${count} courses: ${g.map((s) => s.p.name).join(', ')}. Come closer`);
        this.pins.append(pin);
      }
      pin.className = `${one ? 'pin' : 'shared'} ${side}`;
      pin.onclick = () => { if (one) { left = true; this.choose(one); } else this.closer(g.map((s) => s.p)); };
      if (!flat) pin.style.transform = `translate(${Math.round(g.reduce((n, s) => n + s.x, 0) / g.length)}px, ${Math.round(g.reduce((n, s) => n + s.y, 0) / g.length)}px)`;
    }
    for (const c of [...this.pins.children] as HTMLElement[]) if (!shown.has(c.dataset.key!)) c.remove();
  }

  /** Flies in on destinations that share a pin, far enough for them to come apart. */
  private closer(places: Place[]): void {
    // Closer, but not so close that the picture of the ground turns to mush.
    const to = this.fit(places); to.zoom = Math.max(Math.min(to.zoom, view.zoom * 2.6), Math.min(CLOSEST, view.zoom * 1.8));
    this.fly(to);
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

type Side = 'top' | 'bottom' | 'right' | 'left' | 'edge-left' | 'edge-right';
type Box = [number, number, number, number];
const meets = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** About how wide a name is on screen, with room for the figure after it. */
const width = (name: string, figures: number) => name.length * 7.6 + 22 + (figures ? 20 : 0);

/**
 * Puts each name above, below or beside its dot, so that no two cover each other or anything in `blocked`. Destinations
 * whose dots all but touch, or whose name finds no room, share a pin with their nearest neighbour.
 */
function arrange<T extends { p: Place; x: number; y: number }>(seen: T[], across: number, blocked: readonly Box[]): { members: T[]; side: Side }[] {
  const middle = (g: T[]): [number, number] => [g.reduce((n, s) => n + s.x, 0) / g.length, g.reduce((n, s) => n + s.y, 0) / g.length];
  const apart = (a: T[], b: T[]) => { const [x, y] = middle(a), [u, v] = middle(b); return Math.hypot(x - u, y - v); };
  let groups = [...seen].sort((a, b) => b.p.ids.length - a.p.ids.length).map((s) => [s]);
  // The one with more courses gives a shared pin its name.
  const join = (g: T[]) => { const near = groups.filter((o) => o !== g).sort((a, b) => apart(g, a) - apart(g, b))[0]; near.push(...g); near.sort((a, b) => b.p.ids.length - a.p.ids.length); groups = groups.filter((o) => o !== g); };
  for (let touching = true; touching;) { const g = groups.find((a) => groups.some((b) => a !== b && apart(a, b) < 24)); if (g) join(g); else touching = false; }
  for (;;) {
    const taken: Box[] = groups.map((g) => { const [x, y] = middle(g); return [x - 9, y - 9, x + 9, y + 9]; }), sides: Side[] = [];
    const stuck = groups.find((g, i) => {
      const [x, y] = middle(g), w = width(g[0].p.name, g.length > 1 || g[0].p.ids.length > 1 ? 1 : 0);
      const choices: [Side, Box][] = [['top', [x - w / 2, y - 42, x + w / 2, y - 10]], ['bottom', [x - w / 2, y + 10, x + w / 2, y + 42]], ['right', [x + 11, y - 16, x + 11 + w, y + 16]], ['left', [x - 11 - w, y - 16, x - 11, y + 16]]];
      const free = choices.find(([, b]) => b[0] > 2 && b[2] < across - 2 && !blocked.some((t) => meets(t, b)) && !taken.some((t, j) => j !== i && meets(t, b)));
      if (!free) return true;
      sides[i] = free[0]; taken.push(free[1]); return false;
    });
    if (!stuck || groups.length < 2) return groups.map((members, i) => ({ members, side: sides[i] ?? 'top' }));
    join(stuck);
  }
}
