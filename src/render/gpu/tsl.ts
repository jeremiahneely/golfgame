import * as T from 'three/tsl';

/**
 * Three's shading language, loosely typed. Its own types follow every swizzle and operator, which slows the compiler down
 * and rejects much that works, so nodes are checked by drawing them instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Node = any;
export const {
  renderGroup, Fn, If, Loop, Break, Continue, Discard, Return, select, float, int, uint, bool, vec2, vec3, vec4, ivec2, uvec2, uvec4, mat2, mat3, mat4, color, uniformArray, attribute, varying, property,
  texture, textureLoad, textureSize, textureLevel, textureStore, sampler, reference, context, struct, storage, instancedArray, attributeArray, atomicAdd, atomicStore, atomicLoad, atomicMin, instanceIndex, vertexIndex,
  positionLocal, positionWorld, positionView, positionGeometry, positionViewDirection, normalLocal, normalWorld, normalView, normalGeometry, normalViewGeometry, tangentLocal, uv, vertexColor, frontFacing, faceDirection,
  cameraPosition, cameraViewMatrix, cameraWorldMatrix, cameraProjectionMatrix, cameraNear, cameraFar, modelWorldMatrix, modelViewMatrix, screenUV, screenCoordinate, screenSize, viewportUV,
  materialColor, materialRoughness, materialMetalness, materialNormal, materialOpacity, materialEmissive, materialReference, instanceColor, diffuseColor, specularColor, specularColorBlended, specularF90, roughness, metalness, output,
  sin, cos, tan, asin, acos, atan, abs, sign, floor, ceil, fract, mod, min, max, pow, exp, exp2, log2, sqrt, inverseSqrt, mix, clamp, saturate, smoothstep, step, length, distance, dot, cross, normalize, reflect, refract, dFdx, dFdy, fwidth, transpose, negate, oneMinus, equal, all, any, not, and, or,
  referenceAttribute, hash, time, fog, shadow, pmremTexture, interleavedGradientNoise, vogelDiskSample, transformDirection, transformNormalToView, normalMap, bumpMap, mx_noise_float, cubeTexture, builtinAOContext, builtinShadowContext, bitcast, shiftLeft, shiftRight, drawIndex, instance,
} = T as unknown as Record<string, Node>;

/**
 * A number the whole picture shares. Three would send its own copy to the graphics card with every single object, hundreds of tiny uploads a frame,
 * so these go into the group that is sent once for each picture drawn. Anything that differs from object to object belongs in an attribute.
 */
export const uniform: Node = (...a: unknown[]): Node => (T.uniform as Node)(...a).setGroup(renderGroup);

/** Works out every `lin(r., g., b.)`, a colour as a paint program gives it, before the shader is built: three powers fewer for each. */
export const colours = (code: string): string => code.replace(/\blin\((\d+)\., ?(\d+)\., ?(\d+)\.\)/g, (_, ...c: string[]) => `vec3f(${c.slice(0, 3).map((v) => ((Number(v) / 255) ** 2.2).toFixed(6)).join(', ')})`);
/** Code in the graphics card's own language, with its colours worked out. */
export const wgslFn = (code: string, includes: Node[] = []): Node => (T.wgslFn as Node)(colours(code), includes);
export const wgsl = (code: string, includes: Node[] = []): Node => (T.wgsl as Node)(colours(code), includes);
