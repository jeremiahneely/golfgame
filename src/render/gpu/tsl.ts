import * as T from 'three/tsl';

/**
 * Three's shading language, loosely typed. Its own types follow every swizzle and operator, which slows the compiler down
 * and rejects much that works, so nodes are checked by drawing them instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Node = any;
export const {
  renderGroup, Fn, If, Loop, Discard, select, float, int, uint, vec2, vec3, vec4, ivec2, mat3, uniformArray, attribute, varying, texture, textureLoad, textureLevel, sampler, reference,
  context, storage, atomicAdd, atomicStore, instanceIndex, positionLocal, positionWorld, positionView, positionGeometry, positionViewDirection, normalLocal, tangentView, bitangentView, normalWorld, normalView,
  normalGeometry, normalViewGeometry, uv, frontFacing, faceDirection, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cameraProjectionMatrix, modelWorldMatrix, modelViewMatrix,
  screenCoordinate, screenSize, materialColor, materialNormal, instanceColor, diffuseColor, specularColor, specularColorBlended, specularF90, roughness, output, sin, cos, asin, atan, abs,
  sign, floor, fract, mod, min, max, pow, exp, log2, sqrt, mix, clamp, saturate, smoothstep, step, length, dot, cross, normalize, reflect, dFdx, dFdy, fwidth, oneMinus, referenceAttribute,
  fog, shadow, interleavedGradientNoise, transformNormalToView, builtinAOContext, builtinShadowContext, globalId, storageTexture, textureStore, uvec2,
} = T as unknown as Record<string, Node>;

/**
 * A number the whole picture shares. Three would send its own copy to the graphics card with every single object, hundreds of tiny uploads a frame,
 * so these go into the group that is sent once for each picture drawn. Anything that differs from object to object belongs in an attribute.
 */
export const uniform: Node = (...a: unknown[]): Node => (T.uniform as Node)(...a).setGroup(renderGroup);

/** A number of one compute job's own, which may change between two runs in the same frame. */
export const ownUniform: Node = T.uniform;

/** Works out every `lin(r., g., b.)`, a colour as a paint program gives it, before the shader is built: three powers fewer for each. */
export const colours = (code: string): string => code.replace(/\blin\((\d+)\., ?(\d+)\., ?(\d+)\.\)/g, (_, ...c: string[]) => `vec3f(${c.slice(0, 3).map((v) => ((Number(v) / 255) ** 2.2).toFixed(6)).join(', ')})`);
/** Code in the graphics card's own language, with its colours worked out. */
export const wgslFn = (code: string, includes: Node[] = []): Node => (T.wgslFn as Node)(colours(code), includes);
export const wgsl = (code: string, includes: Node[] = []): Node => (T.wgsl as Node)(colours(code), includes);
