// src/Client/src/v2/world/worldEngine.ts
// 世界を描く（WebGL2）。1 枚の絵を、ドットの細かさのまま照らし直す。
//   ① 絵と同じ大きさの下描きに、灯り・技の光・カーソルの灯・霧・水面・漂う粒を計算して描く（明るさは網目のドットで段を付ける）
//   ② 明るい所だけをにじませる
//   ③ ドットの角を保ったまま画面へ拡大し、にじみを重ねる。場所が変わる時は、16 px の升目ごとに組み替わる
// 灯りと光っている物は、鳴っている曲の拍で少し強くなる（audio/pulse.ts。音が無い時は、ふだんの揺れだけ）。
// 虚飾の廃都だけは、看板・店・窓が組ごとに点いたり消えたりし（cityLights.ts）、「帳の塔」の画面に、乱れた映像とルージュの広告が映る（vision.ts）。
// どれも①の中で 1 度に計算するので、重ねる物（要素・canvas）は増えない。
// WebGL2 が無い所では作れない（create が null）。その時は WorldCanvas が絵をそのまま出す。
import { Pulse, loudness } from '../audio/pulse'
import { GROUP_SLOTS, levelOf, lightMap, type LightMap, type Mood } from './cityLights'
import { driftOf, ground } from './drift'
import { findLamps, formOf, gainOf, glowOf, lumaOf, nightOf, type Lamp } from './lights'
import { cropOf, lampsOf, type Air, type Place } from './places'
import { adTop } from './rougeSpots'
import { visionAt, type Vision } from './vision'

export type Rgb = readonly [number, number, number]
export type WorldMotion = 'full' | 'still'

const LAMP_SLOTS = 16
const FRAME_MS = 1000 / 30
const DISSOLVE_MS = 720
/** 止めて見せる時の時刻（光の揺れがほどよい所）。 */
const STILL_TIME = 7.3
const AIR_ID: Readonly<Record<Air, number>> = { none: 0, firefly: 1, ember: 2, dust: 3, spore: 4, traffic: 5 }
/** 振れる光の帯と、車の列の道筋の、席の数。 */
const BEAM_SLOTS = 2
const LANE_SLOTS = 2
/** 広告の人の首の高さ（画面の高さの割合）。ここから上だけが、1 ドット動く。 */
const NECK = 0.6
const AIR_COUNT = 120
const MAX_PIXELS = 2_600_000
const NO_DRIFT = { x: 0, y: 0 }
const STEADY = { power: 0, born: 0, life: 1 }

const FULL = `#version 300 es
out vec2 vUv;
void main() {
  vec2 v = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = v;
  gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`

const LIGHT = `#version 300 es
precision highp float;
uniform sampler2D uArt;
uniform sampler2D uForm;
uniform vec2 uSize;
uniform float uTime;
uniform float uBase;
uniform vec2 uPan;
uniform vec4 uLamp[${LAMP_SLOTS}];
uniform vec3 uTint[${LAMP_SLOTS}];
uniform float uPaint[${LAMP_SLOTS}];
uniform int uLamps;
uniform vec4 uWater;
uniform float uSway;
uniform vec4 uShaft;
uniform vec4 uShaftTint;
uniform vec3 uMist;
uniform vec3 uMistTint;
uniform vec3 uWisp;
uniform float uBeat;
// 組ごとに点いたり消えたりする灯り（cityLights.ts）。uMap = 画素ごとの組の番号・効き目・画面より手前の印、uLevel = 組の今の明るさ。
uniform sampler2D uMap;
uniform int uGroups;
uniform vec4 uLevel[${GROUP_SLOTS / 4}];
uniform vec4 uBeam[${BEAM_SLOTS}];
uniform vec4 uBeamTint[${BEAM_SLOTS}];
// 「帳の塔」の画面（vision.ts）。uScreen = 左・上・幅・高さ、uPose = 広告の始まる行・首の行・寄り、uVision = 映りの割合・乱れ・明るさ。
uniform vec4 uScreen;
uniform sampler2D uAd;
uniform vec4 uPose;
uniform vec3 uVision;
out vec4 color;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float bayer(vec2 p) {
  ivec2 i = ivec2(p) & 3;
  int v = (((i.x ^ i.y) & 1) << 3) | ((i.y & 1) << 2) | ((((i.x ^ i.y) >> 1) & 1) << 1) | ((i.y >> 1) & 1);
  return (float(v) + 0.5) / 16.0;
}

// 画面の下地: 電波の乱れた映像。崩れたかたまりがゆっくり流れ、帯ごとに左右へずれ、色がずれ、細かい粒が動く。
// 粒は細かく、明るさの平均はほとんど変わらない（ちらつかせない）。
float mass(vec2 p, float k) { return noise(vec2(floor(p.x / (6.0 * k)) * 0.37, floor(p.y / (3.0 * k)) * 0.42 - uTime * 0.55)); }
vec3 astray(vec2 at, vec2 size, float k) {
  float strip = floor((at.y + uTime * 5.0) / (8.0 * k));
  float slip = floor((hash(vec2(strip, floor(uTime * 1.1 + hash(vec2(strip, 4.0)) * 5.0))) - 0.5) * 26.0 * k);
  vec2 p = vec2(at.x + slip, at.y);
  vec3 m = vec3(mass(p + vec2(2.0 * k, 0.0), k), mass(p, k), mass(p - vec2(2.0 * k, 0.0), k));
  vec3 c = vec3(0.045, 0.02, 0.1) + vec3(0.62, 0.3, 0.74) * smoothstep(vec3(0.42, 0.52, 0.34), vec3(0.92, 1.0, 0.86), m);
  // ところどころの帯は、1 色だけ残る。
  float odd = hash(vec2(strip, 9.0));
  c = mix(c, (odd > 0.5 ? vec3(0.6, 0.05, 0.34) : vec3(0.05, 0.42, 0.56)) * (0.35 + m.g), step(0.72, hash(vec2(strip, 21.0))) * 0.75);
  c *= 0.6 + 0.8 * hash(at + floor(uTime * 9.0) * vec2(17.0, 31.0));
  return c;
}
// 広告。首から上は 1 ドットだけ動き、後ろの幕の光の筋はゆっくり回る。乱れた時だけ、帯がずれて色が割れる。
vec3 advert(vec2 at, vec2 size, float k) {
  vec2 p = at;
  if (p.y < uPose.y) p += uPose.zw;
  float beat9 = floor(uTime * 9.0);
  float band = floor(at.y / (4.0 * k));
  p.x += step(0.68, hash(vec2(band, beat9))) * floor((hash(vec2(beat9, band)) - 0.5) * 8.0 * k * uVision.y + 0.5);
  ivec2 far = ivec2(size) - 1;
  int split = uVision.y > 0.25 ? 1 : 0;
  vec3 c = texelFetch(uAd, clamp(ivec2(p), ivec2(0), far), 0).rgb;
  vec2 to = p - size * vec2(0.5, 0.485);
  float angle = atan(to.y, to.x);
  // 幕の 4 色（絵を描く道具の paintVision と同じ）だけを、回した角度で塗り直す。
  float inner = min(distance(c, vec3(0.784, 0.102, 0.525)), distance(c, vec3(0.369, 0.071, 0.518)));
  float outer = min(distance(c, vec3(0.58, 0.063, 0.431)), distance(c, vec3(0.243, 0.047, 0.4)));
  if (min(inner, outer) < 0.012) {
    bool ray = mod(floor((angle + 3.14159 + uTime * 0.09) / 0.349066), 2.0) > 0.5;
    c = inner < outer ? (ray ? vec3(0.784, 0.102, 0.525) : vec3(0.369, 0.071, 0.518)) : (ray ? vec3(0.58, 0.063, 0.431) : vec3(0.243, 0.047, 0.4));
  } else if (c.r > 0.85 && c.g > 0.6 && c.b < 0.65 && length(to) > size.x * 0.27) {
    // 顔から離れた、金の電球と房: 明かりが、まわりをゆっくり巡る。
    c *= 0.8 + 0.34 * sin(angle * 3.0 - uTime * 1.5);
  }
  if (split > 0) {
    c.r = texelFetch(uAd, clamp(ivec2(p) + ivec2(split, 0), ivec2(0), far), 0).r;
    c.b = texelFetch(uAd, clamp(ivec2(p) - ivec2(split, 0), ivec2(0), far), 0).b;
  }
  return c * c * uVision.z;
}
vec3 screen(vec2 at, vec2 size) {
  float k = clamp(size.x / 70.0, 0.5, 1.5);
  vec3 under = astray(at, size, k);
  float lace = mod(at.y, 3.0) < 1.0 ? 1.0 : 0.0;
  // 上から下へ流れる、明るい帯。
  float flow = smoothstep(9.0 * k, 0.0, abs(at.y - (fract(uTime / 5.6) * (size.y + 40.0 * k) - 20.0 * k)));
  vec3 c = under * (1.0 - 0.38 * lace) * (1.0 + 0.7 * flow);
  vec2 on = vec2(at.x, at.y - uPose.x);
  if (uVision.x > 0.0 && on.y >= 0.0) {
    float edge = min(min(at.x, size.x - 1.0 - at.x), min(on.y, size.y - 1.0 - at.y)) / k;
    float cut = hash(vec2(floor(at.y / 2.0), floor(uTime * 7.0)));
    // 縁のところだけ、下地がにじみ出る。映っている間も、薄い粒と走査線は残る。
    float hold = uVision.x * smoothstep(-1.6, 1.4, edge);
    if (cut < hold) c = advert(on, size, k) * (1.0 - 0.2 * lace) * (1.0 + 0.24 * flow) + under * 0.1;
  }
  return c;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  float grid = bayer(p);
  float depth = texelFetch(uForm, ivec2(p), 0).b;
  vec2 q = p + floor(uPan * (depth - 0.3) + 0.5);
  if (p.x > uWater.x && p.x < uWater.z && p.y > uWater.y && p.y < uWater.w) {
    float edge = min(1.0, min(min(p.x - uWater.x, uWater.z - p.x) / 14.0, min(p.y - uWater.y, uWater.w - p.y) / 7.0));
    q.x += floor((sin(p.y * 0.8 + uTime * 2.3) + sin(p.y * 0.31 - uTime * 1.4)) * uSway * edge + 0.5);
  }
  q = clamp(q, vec2(0.5), uSize - 0.5);
  vec4 art = texelFetch(uArt, ivec2(q), 0);
  vec4 form = texelFetch(uForm, ivec2(q), 0);
  vec3 ink = art.rgb * art.rgb;
  bool front = false;
  if (uGroups > 0) {
    vec4 lamp = texelFetch(uMap, ivec2(q), 0);
    front = lamp.b > 0.5;
    int group = int(lamp.r * 255.0 + 0.5);
    if (group > 0) ink *= mix(1.0, uLevel[group >> 2][group & 3], lamp.g);
  }
  vec3 lit = ink;
  vec3 n = normalize(vec3((form.rg - 0.5) * 2.0, 0.85));
  vec3 light = vec3(uBase);
  // 物の色を抜いて、光の色だけで染める分（茶色い壁にも、紫や水色がそのまま乗る）。
  vec3 wash = vec3(0.0);
  for (int i = 0; i < ${LAMP_SLOTS}; i++) {
    if (i >= uLamps) break;
    vec2 to = uLamp[i].xy - q;
    float near = max(0.0, 1.0 - length(to) / uLamp[i].z);
    if (near <= 0.0) continue;
    near *= near;
    near = floor(near * 9.0 + grid) / 9.0;
    float facing = max(0.0, dot(n, normalize(vec3(to, 34.0))));
    vec3 ray = uTint[i] * uLamp[i].w * near * (0.35 + facing);
    light += ray * (1.0 - uPaint[i]);
    wash += ray * uPaint[i];
  }
  lit = lit * light + wash * dot(lit, vec3(0.34, 0.5, 0.16));

  // 光っている物は、それぞれの間合いで瞬き、曲の拍で一斉に強くなる（もう明るい所は、白くつぶさない）。
  float twinkle = 0.75 + 0.5 * noise(vec2(floor(q.x / 9.0) + floor(q.y / 9.0) * 7.0, uTime * 1.7));
  float room = max(0.0, 1.0 - max(lit.r, max(lit.g, lit.b)));
  lit += ink * form.a * (twinkle * 0.9 + room * uBeat);

  // 「帳の塔」の画面は、自分で光る（まわりの灯りでは照らさない）。手前を渡る電線（wires.ts）の所は塗らず、絵の電線を見せる。
  vec2 at = floor(q) - uScreen.xy;
  if (!front && at.x >= 0.0 && at.y >= 0.0 && at.x < uScreen.z && at.y < uScreen.w) lit = screen(at, uScreen.zw);

  // ゆっくり振れる光の帯。
  for (int i = 0; i < ${BEAM_SLOTS}; i++) {
    if (uBeamTint[i].a <= 0.0) continue;
    vec2 to = q - uBeam[i].xy;
    float ahead = dot(to, uBeam[i].zw);
    if (ahead <= 0.0 || ahead >= 240.0) continue;
    float off = abs(to.x * uBeam[i].w - to.y * uBeam[i].z) / (2.0 + ahead * 0.07);
    lit += uBeamTint[i].rgb * uBeamTint[i].rgb * uBeamTint[i].a * floor(max(0.0, 1.0 - off) * (1.0 - ahead / 240.0) * 7.0 + grid) / 7.0;
  }

  // 差しこむ光。筋がゆっくり入れ替わる。
  if (uShaftTint.a > 0.0) {
    vec2 to = q - uShaft.xy;
    float angle = atan(to.x, to.y + 24.0) - uShaft.z;
    float band = smoothstep(uShaft.w, 0.0, abs(angle));
    float streak = noise(vec2(angle * 26.0 + uTime * 0.11, uTime * 0.17)) * 0.65 + noise(vec2(angle * 61.0 - uTime * 0.07, 3.0)) * 0.35;
    float fade = exp(-length(to) / (uSize.y * 0.85));
    float ray = floor(band * smoothstep(0.34, 0.9, streak) * fade * 8.0 + grid) / 8.0;
    lit += uShaftTint.rgb * uShaftTint.rgb * ray * uShaftTint.a;
  }

  // 地を這う霧。
  if (uMist.z > 0.0) {
    float cloud = noise(vec2(q.x * 0.013 + uTime * 0.05, q.y * 0.045 - uTime * 0.02)) * 0.6
      + noise(vec2(q.x * 0.034 - uTime * 0.07, q.y * 0.1 + uTime * 0.03)) * 0.4;
    float level = smoothstep(uMist.x, mix(uMist.x, uMist.y, 0.6), q.y) * smoothstep(uMist.y + 24.0, mix(uMist.x, uMist.y, 0.75), q.y);
    // 手前の物（木の幹・岩）には掛けない。
    float veil = floor(level * smoothstep(0.4, 0.82, cloud) * smoothstep(0.92, 0.5, depth) * 5.0 + grid) / 5.0;
    lit = mix(lit, uMistTint * uMistTint + lit * 0.35, veil * uMist.z);
  }

  // カーソルの灯（召喚師の光）。
  if (uWisp.z > 0.0) {
    float d = length(uWisp.xy - p);
    lit += vec3(0.5, 0.9, 1.0) * uWisp.z * (exp(-d * d / 5.0) * 0.9 + exp(-d * d / 60.0) * 0.16);
  }
  // 明るすぎる所は、白く飛ばさずに丸める。
  lit = min(lit, 0.5) + 0.5 * (1.0 - exp(-max(lit - 0.5, 0.0) / 0.5));
  color = vec4(sqrt(max(lit, 0.0)), 1.0);
}`

const AIR_VS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform int uAir;
uniform vec4 uHearth;
uniform vec4 uLane[${LANE_SLOTS}];
out vec4 vTint;
float h(float n) { return fract(sin(n * 91.17 + 4.1) * 47453.5453); }
void main() {
  float i = float(gl_VertexID);
  float a = h(i), b = h(i + 137.0), c = h(i + 271.0), e = h(i + 413.0);
  vec2 pos = vec2(0.0);
  float alpha = 0.0;
  float size = 1.0;
  vec3 tint = vec3(1.0);
  if (uAir == 1) {
    pos = vec2(a, mix(0.3, 0.97, b)) * uSize;
    pos += vec2(sin(uTime * (0.2 + c * 0.35) + i) * 26.0, cos(uTime * (0.25 + e * 0.3) + i * 1.7) * 13.0);
    alpha = pow(max(0.0, sin(uTime * (0.5 + c * 0.9) + i * 2.3)), 3.0);
    if (i > 46.0) alpha = 0.0;
    size = e > 0.72 ? 2.0 : 1.0;
    tint = mix(vec3(0.75, 1.0, 0.45), vec3(0.45, 0.95, 1.0), step(0.6, c));
  } else if (uAir == 2) {
    float life = fract(uTime * (0.07 + c * 0.11) + a);
    pos = uHearth.xy + vec2((b - 0.5) * uHearth.z * (0.35 + life), -life * uHearth.w * (0.5 + e * 0.6));
    pos.x += sin(uTime * (1.1 + c) + i) * 9.0 * life;
    alpha = (1.0 - life) * smoothstep(0.0, 0.08, life);
    if (i > 64.0) alpha = 0.0;
    size = e > 0.8 && life < 0.5 ? 2.0 : 1.0;
    tint = mix(vec3(1.0, 0.82, 0.36), vec3(1.0, 0.36, 0.16), life);
  } else if (uAir == 3) {
    pos = vec2(fract(a + uTime * 0.004 * (0.4 + c)), fract(b - uTime * 0.006 * (0.3 + e))) * uSize;
    pos.x += sin(uTime * 0.3 + i) * 6.0;
    alpha = 0.16 + 0.3 * max(0.0, sin(uTime * (0.3 + c * 0.5) + i));
    if (i > 70.0) alpha = 0.0;
    tint = vec3(0.85, 0.9, 1.0);
  } else if (uAir == 4) {
    float life = fract(uTime * (0.018 + c * 0.03) + a);
    pos = vec2(b * uSize.x + sin(uTime * (0.4 + e * 0.4) + i) * 12.0, mix(uSize.y, uSize.y * 0.28, life));
    alpha = smoothstep(0.0, 0.15, life) * smoothstep(1.0, 0.7, life) * (0.35 + 0.65 * max(0.0, sin(uTime * (0.8 + c) + i)));
    if (i > 74.0) alpha = 0.0;
    size = e > 0.78 ? 2.0 : 1.0;
    tint = mix(vec3(0.45, 0.95, 1.0), vec3(0.72, 0.6, 1.0), step(0.55, c));
  } else if (uAir == 5) {
    // 空を渡る車の灯り。行きは赤と金、帰りは青白い。道筋の端では、霞に消える。
    int way = i < 24.0 ? 0 : 1;
    vec4 lane = uLane[way];
    float along = fract(a + uTime * (0.026 + c * 0.016));
    pos = mix(lane.xy, lane.zw, along) + vec2(0.0, sin(along * 6.0) * 2.0 + floor(b * 3.0) - 1.0);
    alpha = smoothstep(0.0, 0.1, along) * smoothstep(1.0, 0.9, along) * (0.55 + 0.4 * e);
    if (i > 47.0) alpha = 0.0;
    size = e > 0.7 ? 2.0 : 1.0;
    tint = way == 0 ? mix(vec3(1.0, 0.24, 0.3), vec3(1.0, 0.72, 0.3), step(0.6, c)) : mix(vec3(0.45, 0.9, 1.0), vec3(0.95, 0.95, 1.0), step(0.6, c));
  }
  pos = floor(pos) + (size > 1.5 ? 0.0 : 0.5);
  gl_Position = vec4(pos / uSize * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = size;
  vTint = vec4(tint * alpha, alpha);
}`

const AIR_FS = `#version 300 es
precision mediump float;
in vec4 vTint;
out vec4 color;
void main() { color = vTint; }`

const BRIGHT = `#version 300 es
precision mediump float;
uniform sampler2D uFrom;
uniform float uNight;
in vec2 vUv;
out vec4 color;
void main() {
  vec3 c = texture(uFrom, vUv).rgb;
  float top = max(c.r, max(c.g, c.b));
  color = vec4(c * smoothstep(0.52, 0.95, top) * uNight, 1.0);
}`

const BLUR = `#version 300 es
precision mediump float;
uniform sampler2D uFrom;
uniform vec2 uStep;
in vec2 vUv;
out vec4 color;
void main() {
  vec3 c = texture(uFrom, vUv).rgb * 0.227;
  c += (texture(uFrom, vUv + uStep * 1.385).rgb + texture(uFrom, vUv - uStep * 1.385).rgb) * 0.316;
  c += (texture(uFrom, vUv + uStep * 3.231).rgb + texture(uFrom, vUv - uStep * 3.231).rgb) * 0.0703;
  color = vec4(c, 1.0);
}`

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D uLitA;
uniform sampler2D uGlowA;
uniform vec4 uViewA;
uniform vec2 uSizeA;
uniform sampler2D uLitB;
uniform sampler2D uGlowB;
uniform vec4 uViewB;
uniform vec2 uSizeB;
uniform float uMix;
uniform vec2 uStage;
uniform vec2 uFrom;
uniform float uDim;
uniform float uBeat;
in vec2 vUv;
out vec4 color;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// ドットの角を保ったまま、半端な倍率でもむらなく拡大する。
vec3 crisp(sampler2D from, vec2 px, vec2 size) {
  vec2 seam = floor(px + 0.5);
  vec2 width = max(fwidth(px), vec2(1e-4));
  vec2 at = seam + clamp((px - seam) / width, -0.5, 0.5);
  return texture(from, at / size).rgb;
}
vec3 scene(sampler2D lit, sampler2D glow, vec4 view, vec2 size, vec2 uv) {
  vec2 px = view.xy + uv * view.zw;
  vec3 halo = texture(glow, px / size).rgb;
  vec3 c = crisp(lit, px, size) + halo * 0.55;
  // 曲の拍では、にじみの裾だけを強める（もう明るい所は、白くつぶさない）。
  return c + halo * uBeat * 0.7 * max(vec3(0.0), 1.0 - c);
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 c = scene(uLitA, uGlowA, uViewA, uSizeA, uv);
  if (uMix > 0.0) {
    vec2 stage = uv * uStage;
    vec2 cell = floor(stage / 16.0);
    float far = distance((cell + 0.5) * 16.0, uFrom) / length(uStage);
    float edge = uMix * 1.5 - (far * 0.95 + hash(cell) * 0.42) - 0.001;
    vec3 next = scene(uLitB, uGlowB, uViewB, uSizeB, uv);
    c = mix(c, next, step(0.0, edge));
    float rim = smoothstep(0.13, 0.0, abs(edge - 0.03));
    vec2 in16 = abs(fract(stage / 16.0) - 0.5);
    c += vec3(0.3, 0.8, 1.0) * rim * (0.35 + 0.65 * step(0.4, max(in16.x, in16.y)));
  }
  vec2 off = (uv - 0.5) * vec2(1.05, 1.0);
  c *= 1.0 - dot(off, off) * 0.62;
  c *= 1.0 - uDim;
  color = vec4(c, 1.0);
}`

type Program = { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
type Target = { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number }
/** city = 組ごとに点いたり消えたりする灯り（虚飾の廃都だけ）。lampGroups = 絵から見つけた灯りが、どの組の物か（0 = どれでもない）。 */
type Painted = { width: number; height: number; art: Uint8Array; form: Uint8Array; lamps: Lamp[]; gain: number; night: number; city: LightMap | null; lampGroups: number[] }
/** 塔の画面に映す広告。texture は、絵が届くまで null（その間は、下地の乱れた映像だけが流れる）。born = 届いた時刻。 */
type Ad = { art: string; texture: WebGLTexture | null; born: number }
/** flat = 奥行きのずれを消した割合（人が立っている所では 1。足元の地面だけが、人と違う幅でずれないように、景色を 1 枚の板として動かす）。 */
type Slot = Painted & {
  place: Place; flat: number; artTexture: WebGLTexture; formTexture: WebGLTexture; mapTexture: WebGLTexture | null; ad: Ad | null; lit: Target; glow: Target; spare: Target
}
type Flash = { x: number; y: number; r: number; color: Rgb; power: number; paint: number; born: number; life: number }

/** 絵を読んで、画素にする。 */
async function pixelsOf(art: string): Promise<ImageData> {
  const image = new Image()
  image.src = art
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2d context')
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

/** 灯りの真ん中か、すぐそばにある組の番号（無ければ 0）。看板が消えれば、壁を照らしていた光も一緒に消える。画面の手前の電線は、後ろの画面の組を見る。 */
function groupNear({ map }: LightMap, width: number, x: number, y: number): number {
  for (let far = 0; far <= 6; far += 2) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const at = (Math.round(y + dy * far) * width + Math.round(x + dx * far)) * 4
    if (map[at] > 0 && map[at + 1] > 120 && !map[at + 2]) return map[at]
  }
  return 0
}

const paintedCache = new Map<string, Promise<Painted>>()

/** 絵を読み、光の計算に使う物まで用意する（同じ絵は 1 回だけ）。 */
export function readPlace(place: Place): Promise<Painted> {
  const known = paintedCache.get(place.art)
  if (known) return known
  const made = (async () => {
    const pixels = await pixelsOf(place.art)
    const { width, height } = pixels
    const luma = lumaOf(pixels)
    const night = nightOf(luma)
    const glow = glowOf(pixels, luma).map(value => value * night)
    const lamps = lampsOf(place, findLamps(pixels, glow))
    const city = place.city ? lightMap(pixels, place.city, place.screen, place.wires) : null
    return {
      width, height, art: new Uint8Array(pixels.data.buffer), form: formOf(pixels, luma, glow, place.vanish), lamps, gain: gainOf(luma), night,
      city, lampGroups: lamps.map(({ x, y }) => city ? groupNear(city, width, x, y) : 0),
    }
  })()
  paintedCache.set(place.art, made)
  made.catch(() => paintedCache.delete(place.art))
  while (paintedCache.size > 8) {
    const oldest = paintedCache.keys().next().value
    if (oldest === undefined) break
    paintedCache.delete(oldest)
  }
  return made
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) * (1 - t))

export class WorldEngine {
  private readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly programs: Record<'light' | 'air' | 'bright' | 'blur' | 'show', Program>
  private readonly empty: WebGLTexture
  private stage = { width: 1280, height: 720 }
  /** 舞台の 1 px が、画面の何ドットか。 */
  private ratio = 1
  private current: Slot | null = null
  private next: { slot: Slot; born: number; from: { x: number; y: number } } | null = null
  private asked = 0
  private motion: WorldMotion = 'full'
  private frame = 0
  private last = 0
  private flashes: Flash[] = []
  private wisp = { x: 640, y: 360, tx: 640, ty: 360, on: 0, want: 0 }
  /** カーソルの寄り（-0.5〜0.5）。 */
  private pan = NO_DRIFT
  private quake = STEADY
  /** 「画面の揺れ」の設定。 */
  private sway = true
  /** 「閃光」の設定。 */
  private blink = true
  /** 今のこまの、景色のずれ（舞台の px）。立っている物も、同じだけずれる（drift.ts）。 */
  private drift = NO_DRIFT
  private dim = { now: 0, to: 0 }
  /** 少しの間だけ、dim より暗くする。 */
  private quiet = { level: 0, until: 0 }
  private readonly pulse = new Pulse()
  /** 曲の拍の強さ（0〜1）。 */
  private beat = 0
  private lost = false
  private dead = false
  private readonly onLost = (event: Event) => { event.preventDefault(); this.lost = true; ground.move(NO_DRIFT); this.onTrouble?.() }
  private readonly onVisible = () => { if (!document.hidden) this.wake() }
  /** 途中で描けなくなった時（GPU が切れた時）。呼ぶ側は、絵をそのまま出す方へ切り替える。 */
  onTrouble: (() => void) | null = null

  static create(canvas: HTMLCanvasElement): WorldEngine | null {
    let gl: WebGL2RenderingContext | null
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false })
    } catch {
      gl = null
    }
    if (!gl) return null
    try {
      return new WorldEngine(canvas, gl)
    } catch (error) {
      console.warn('[world] 背景の光を準備できませんでした。絵をそのまま出します。', error)
      return null
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    this.programs = {
      light: this.build(FULL, LIGHT), air: this.build(AIR_VS, AIR_FS), bright: this.build(FULL, BRIGHT),
      blur: this.build(FULL, BLUR), show: this.build(FULL, SHOW),
    }
    gl.bindVertexArray(gl.createVertexArray())
    this.empty = this.texture(1, 1, new Uint8Array([0, 0, 0, 255]), gl.NEAREST)
    canvas.addEventListener('webglcontextlost', this.onLost)
    document.addEventListener('visibilitychange', this.onVisible)
  }

  // -------------------------------------------------------------- 頼まれること

  resize(width: number, height: number, ratio: number) {
    this.stage = { width, height }
    this.ratio = ratio
    const fit = Math.min(ratio, Math.sqrt(MAX_PIXELS / (width * height)))
    this.canvas.width = Math.max(1, Math.round(width * fit))
    this.canvas.height = Math.max(1, Math.round(height * fit))
    this.wake()
  }

  /** 場所を変える。用意ができて、画面に出始めたら解決する。from は組み替わりの始まる所（舞台の px）。 */
  async go(place: Place, { cut = false, from, ad }: { cut?: boolean; from?: { x: number; y: number }; ad?: string } = {}): Promise<void> {
    const ticket = ++this.asked
    if (!this.next && this.current?.place.art === place.art) {
      this.current.place = place
      this.advertise(this.current, ad)
      this.wake()
      return
    }
    const painted = await readPlace(place)
    if (this.dead || this.lost || ticket !== this.asked) return
    const slot = this.open(place, painted)
    this.advertise(slot, ad)
    this.settle()
    if (!this.current || cut || this.motion !== 'full') {
      if (this.current) this.close(this.current)
      this.current = slot
    } else {
      this.next = { slot, born: performance.now(), from: from ?? { x: this.stage.width / 2, y: this.stage.height / 2 } }
    }
    this.wake()
  }

  /** 塔の画面に、広告を映す（無ければ、下地の乱れた映像だけ）。景色は待たせず、絵が届いた時から、電波が合うように映り始める。 */
  private advertise(slot: Slot, art: string | undefined) {
    if (slot.ad?.art === art) return
    if (slot.ad?.texture) this.gl.deleteTexture(slot.ad.texture)
    slot.ad = null
    if (!art) return
    const ad: Ad = { art, texture: null, born: 0 }
    slot.ad = ad
    pixelsOf(art).then(({ width, height, data }) => {
      // 待っている間に、場所が替わったか、広告を出さなくなった。
      if (this.dead || this.lost || slot.ad !== ad) return
      ad.texture = this.texture(width, height, new Uint8Array(data.buffer), this.gl.NEAREST)
      ad.born = performance.now()
      this.wake()
      // 届かなければ、下地のまま。次に同じ場所へ来た時に、もう一度読む。
    }).catch(() => { if (slot.ad === ad) slot.ad = null })
  }

  /** 光らせる（舞台の px）。技・着弾・召喚など。paint（0〜1）= 照らした物を、光の色で染める強さ。 */
  flash(x: number, y: number, color: Rgb, power = 1, life = 480, r = 150, paint = 0) {
    if (this.motion !== 'full') return
    this.flashes.push({ x, y, r, color, power, life, paint, born: performance.now() })
    if (this.flashes.length > 6) this.flashes.shift()
  }

  /** 景色を揺らす。 */
  shake(power: number, life = 320) {
    if (this.motion !== 'full') return
    this.quake = { power, life, born: performance.now() }
  }

  /** ms の間だけ、景色を暗く沈める。hush(0, 0) は、沈んでいる景色をその場で戻す（すぐ後の光を、鈍らせない）。 */
  hush(level: number, ms: number) {
    if (this.motion !== 'full') return
    this.quiet = { level, until: performance.now() + ms }
    if (ms <= 0) this.dim.now = this.dim.to
  }

  /** 残っている光と揺れを消す。 */
  calm() {
    this.quiet = { level: 0, until: 0 }
    this.flashes = []
    this.quake = STEADY
  }

  /** 「画面の揺れ」の設定。止めている間は、揺れないだけでなく、カーソルにも付いていかない。 */
  setSway(on: boolean) {
    this.sway = on
    if (on) return
    this.pan = NO_DRIFT
    this.quake = STEADY
    this.wake()
  }

  /** 「閃光」の設定。止めている間は、街の灯りは点いたり消えたりせず、塔の画面も乱れない（わずかに息をするだけ）。 */
  setBlink(on: boolean) {
    this.blink = on
    this.wake()
  }

  /** カーソルの灯。null = 消す。 */
  point(at: { x: number; y: number } | null) {
    if (!at) {
      this.wisp.want = 0
      return
    }
    if (this.wisp.on < 0.02) Object.assign(this.wisp, at)
    this.wisp.tx = at.x
    this.wisp.ty = at.y
    this.wisp.want = 1
  }

  /** 絵全体を暗くする（0〜1）。窓を読みやすくする時に使う。 */
  shade(level: number) {
    this.dim.to = level
    if (this.motion !== 'full') this.dim.now = level
    this.wake()
  }

  setMotion(motion: WorldMotion) {
    if (this.motion === motion) return
    this.motion = motion
    if (motion !== 'full') {
      this.settle()
      this.flashes = []
      this.quiet = { level: 0, until: 0 }
      this.pan = NO_DRIFT
      this.wisp.on = 0
      this.dim.now = this.dim.to
      this.beat = 0
    }
    this.wake()
  }

  destroy() {
    this.dead = true
    window.cancelAnimationFrame(this.frame)
    this.canvas.removeEventListener('webglcontextlost', this.onLost)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.settle()
    if (this.current) this.close(this.current)
    this.current = null
    ground.move(NO_DRIFT)
    // React の開発時の二重実行で同じ canvas を使い直すため、WebGL の文脈そのものは捨てない。
    for (const program of Object.values(this.programs)) this.gl.deleteProgram(program.id)
    this.gl.deleteTexture(this.empty)
  }

  // -------------------------------------------------------------- 毎こま

  private wake() {
    if (this.frame || this.dead || this.lost) return
    this.frame = window.requestAnimationFrame(this.tick)
  }

  private readonly tick = (now: number) => {
    this.frame = 0
    if (this.dead || this.lost || !this.current) return
    if (this.motion !== 'full') {
      this.draw(STILL_TIME, now)
      return
    }
    if (document.hidden) return
    if (now - this.last >= FRAME_MS - 2) {
      const step = Math.min(0.1, (now - this.last) / 1000)
      this.last = now
      this.move(step)
      this.draw(now / 1000, now)
    }
    this.frame = window.requestAnimationFrame(this.tick)
  }

  /** 今いる場所（組み替わりの途中なら、これから出る方）。 */
  private get here() { return this.next?.slot ?? this.current }

  private move(step: number) {
    const { wisp, pan, dim } = this
    const place = this.here?.place
    const follow = 1 - Math.exp(-step * 7)
    wisp.x += (wisp.tx - wisp.x) * follow
    wisp.y += (wisp.ty - wisp.y) * follow
    // 戦場では、カーソルの灯も、景色のずれも消えていく（途中で場所が替わっても、急には動かさない）。
    const want = place?.steady ? 0 : wisp.want
    wisp.on += (want - wisp.on) * (1 - Math.exp(-step * 4))
    const slow = 1 - Math.exp(-step * 2.6)
    const led = this.sway && want > 0 && !place?.still
    const lead = led ? { x: wisp.tx / this.stage.width - 0.5, y: wisp.ty / this.stage.height - 0.5 } : NO_DRIFT
    this.pan = { x: pan.x + (lead.x - pan.x) * slow, y: pan.y + (lead.y - pan.y) * slow }
    const flat = ground.peopled() ? 1 : 0
    for (const slot of [this.current, this.next?.slot]) if (slot) slot.flat += (flat - slot.flat) * slow
    // 沈む時は速く、戻る時はゆっくり。
    const hushed = performance.now() < this.quiet.until
    dim.now += ((hushed ? Math.max(dim.to, this.quiet.level) : dim.to) - dim.now) * (1 - Math.exp(-step * (hushed ? 16 : 6)))
    this.beat = this.pulse.beat(loudness(), step)
  }

  private draw(time: number, now: number) {
    const { gl, current } = this
    if (!current) return
    this.flashes = this.flashes.filter(flash => now - flash.born < flash.life)
    const slots = this.next ? [current, this.next.slot] : [current]
    this.drift = this.motion === 'full' ? driftOf(slots, this.stage, this.pan, this.jolt(now), ground.peopled() ? this.ratio : 0) : NO_DRIFT
    ground.move(this.drift)
    for (const slot of slots) this.light(slot, time, now)

    const { id, at } = this.programs.show
    gl.useProgram(id)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    const put = (slot: Slot | null, letter: 'A' | 'B', unit: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, slot?.lit.texture ?? this.empty)
      gl.uniform1i(at(`uLit${letter}`), unit)
      gl.activeTexture(gl.TEXTURE0 + unit + 1)
      gl.bindTexture(gl.TEXTURE_2D, slot?.glow.texture ?? this.empty)
      gl.uniform1i(at(`uGlow${letter}`), unit + 1)
      if (!slot) return
      const view = this.view(slot)
      gl.uniform4f(at(`uView${letter}`), view.x, view.y, view.width, view.height)
      gl.uniform2f(at(`uSize${letter}`), slot.width, slot.height)
    }
    put(current, 'A', 0)
    put(this.next?.slot ?? null, 'B', 2)
    const mix = this.next ? Math.min(1, (now - this.next.born) / DISSOLVE_MS) : 0
    gl.uniform1f(at('uMix'), this.next ? Math.max(0.0001, easeInOut(mix)) : 0)
    gl.uniform2f(at('uFrom'), this.next?.from.x ?? 0, this.next?.from.y ?? 0)
    gl.uniform2f(at('uStage'), this.stage.width, this.stage.height)
    gl.uniform1f(at('uDim'), this.dim.now)
    gl.uniform1f(at('uBeat'), this.beat)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (mix >= 1) this.settle()
  }

  /** ①② 1 つの場所を、絵の細かさで照らし、明るい所をにじませる。 */
  private light(slot: Slot, time: number, now: number) {
    const { gl } = this
    const { place } = slot
    const { id, at } = this.programs.light
    gl.useProgram(id)
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.lit.frame)
    gl.viewport(0, 0, slot.width, slot.height)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, slot.artTexture)
    gl.uniform1i(at('uArt'), 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, slot.formTexture)
    gl.uniform1i(at('uForm'), 1)
    gl.uniform2f(at('uSize'), slot.width, slot.height)
    gl.uniform1f(at('uTime'), time)
    gl.uniform1f(at('uBeat'), this.beat)
    gl.uniform1f(at('uBase'), (place.light ?? 1) * slot.gain)
    gl.uniform2f(at('uPan'), this.pan.x * -13 * (1 - slot.flat), this.pan.y * -7 * (1 - slot.flat))

    const view = this.view(slot)
    const toArt = (x: number, y: number) => ({ x: view.x + (x / this.stage.width) * view.width, y: view.y + (y / this.stage.height) * view.height })
    const scale = view.width / this.stage.width
    const levels = this.shine(slot, time, now)
    // 灯りの席が足りない時は、弱い灯りから外す（技の光とカーソルの灯は、いつも入れる）。
    const seats = LAMP_SLOTS - this.flashes.length - 1
    const lamps: { x: number; y: number; r: number; w: number; color: Rgb; paint?: number }[] = slot.lamps.slice(0, seats).map((lamp, i) => ({
      x: lamp.x, y: lamp.y, color: lamp.color, r: lamp.r * (lamp.fire ? 0.94 + 0.1 * wave(time * 5.1 + i * 9) + 0.08 * this.beat : 1),
      w: lamp.power * (levels?.[slot.lampGroups[i]] ?? 1) * (lamp.fire ? 0.5 + 0.85 * wave(time * 3.3 + i * 13) + 0.8 * this.beat : 0.5 + 0.32 * Math.sin(time * 0.9 + i * 2.1) + 0.3 * this.beat),
    }))
    for (const flash of this.flashes) {
      const left = 1 - (now - flash.born) / flash.life
      lamps.push({ ...toArt(flash.x, flash.y), r: flash.r * (1.25 - left * 0.25), w: flash.power * 5 * left * left, color: flash.color, paint: flash.paint })
    }
    const wisp = toArt(this.wisp.x, this.wisp.y)
    if (this.wisp.on > 0.01) lamps.push({ ...wisp, r: 230 * scale, w: 1.5 * this.wisp.on * (0.3 + 0.7 * slot.night), color: [0.5, 0.86, 1] })
    const where = new Float32Array(LAMP_SLOTS * 4)
    const tint = new Float32Array(LAMP_SLOTS * 3)
    const paint = new Float32Array(LAMP_SLOTS)
    lamps.forEach((lamp, i) => {
      where.set([lamp.x, lamp.y, lamp.r, lamp.w], i * 4)
      tint.set(lamp.color, i * 3)
      paint[i] = lamp.paint ?? 0
    })
    gl.uniform4fv(at('uLamp'), where)
    gl.uniform3fv(at('uTint'), tint)
    gl.uniform1fv(at('uPaint'), paint)
    gl.uniform1i(at('uLamps'), lamps.length)
    gl.uniform3f(at('uWisp'), wisp.x, wisp.y, this.wisp.on)

    const { water, mist, shaft } = place
    gl.uniform4f(at('uWater'), water?.left ?? -9, water?.top ?? -9, water?.right ?? -9, water?.bottom ?? -9)
    gl.uniform1f(at('uSway'), water?.sway ?? 0)
    gl.uniform3f(at('uMist'), mist?.top ?? 0, mist?.bottom ?? 0, mist?.power ?? 0)
    gl.uniform3f(at('uMistTint'), ...(mist?.color ?? [0, 0, 0]))
    gl.uniform4f(at('uShaft'), shaft?.x ?? 0, shaft?.y ?? 0, ((shaft?.turn ?? 0) * -Math.PI) / 180, ((shaft?.spread ?? 1) * Math.PI) / 180)
    gl.uniform4f(at('uShaftTint'), ...(shaft?.color ?? [0, 0, 0]), shaft?.power ?? 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    if (place.air !== 'none') {
      const air = this.programs.air
      // 火の粉は、いちばん強い火から舞い上がる。火が無ければ、下から広く昇る。
      const fire = slot.lamps.find(lamp => lamp.fire)
      const wide = !fire || /\/(battle|map|fields)\//.test(place.art)
      gl.useProgram(air.id)
      gl.uniform2f(air.at('uSize'), slot.width, slot.height)
      gl.uniform1f(air.at('uTime'), time)
      gl.uniform1i(air.at('uAir'), AIR_ID[place.air])
      if (place.air === 'traffic') gl.uniform4fv(air.at('uLane'), seated(LANE_SLOTS, place.city?.lanes ?? []))
      gl.uniform4f(air.at('uHearth'), wide ? slot.width / 2 : fire.x, wide ? slot.height * 0.98 : fire.y, wide ? slot.width * 1.4 : 90, wide ? slot.height * 0.85 : slot.height * 0.62)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, AIR_COUNT)
      gl.disable(gl.BLEND)
    }

    gl.useProgram(this.programs.bright.id)
    gl.uniform1f(this.programs.bright.at('uNight'), slot.night)
    this.pass(this.programs.bright, slot.lit.texture, slot.glow)
    for (const spread of [1, 2.1]) {
      this.pass(this.programs.blur, slot.glow.texture, slot.spare, [spread / slot.glow.width, 0])
      this.pass(this.programs.blur, slot.spare.texture, slot.glow, [0, spread / slot.glow.height])
    }
  }

  /**
   * 虚飾の廃都の灯りと、塔の画面と、振れる光の帯を、下描きのプログラムへ伝える。返すのは、組ごとの今の明るさ（ほかの場所では null）。
   * 動きを止めている時は、灯りは描いてあるまま、画面は止まった 1 こまになる。
   */
  private shine(slot: Slot, time: number, now: number): Float32Array | null {
    const { gl } = this
    const { at } = this.programs.light
    const { city, screen } = slot.place
    const mood: Mood = this.motion !== 'full' ? 'still' : this.blink ? 'full' : 'gentle'
    const lights = slot.city
    const vision: Vision | null = screen ? visionAt(time, slot.ad?.texture ? (now - slot.ad.born) / 1000 : null, mood) : null

    let levels: Float32Array | null = null
    if (lights) {
      levels = new Float32Array(GROUP_SLOTS).fill(1)
      for (let i = 0; i < lights.groups.length; i++) levels[i + 1] = levelOf(lights.groups[i], time, mood)
      // 1 番は、塔の画面の照り返し（絵には、広告が映っている時の色で描いてある）。
      if (vision) levels[1] = vision.power * (0.6 + 0.4 * vision.signal)
      gl.uniform4fv(at('uLevel'), levels)
    }
    gl.uniform1i(at('uGroups'), lights ? 1 : 0)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, slot.mapTexture ?? this.empty)
    gl.uniform1i(at('uMap'), 2)

    const beams = city?.beams ?? []
    const turned = beams.map(({ x, y, turn, sway, period }) => {
      const angle = turn + (mood === 'still' ? 0 : sway * Math.sin(time * 2 * Math.PI / period))
      return [x, y, Math.sin(angle), -Math.cos(angle)] as const
    })
    gl.uniform4fv(at('uBeam'), seated(BEAM_SLOTS, turned))
    gl.uniform4fv(at('uBeamTint'), seated(BEAM_SLOTS, beams.map(({ color, power }) => [...color, power] as const)))

    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, slot.ad?.texture ?? this.empty)
    gl.uniform1i(at('uAd'), 3)
    gl.uniform4f(at('uScreen'), screen?.[0] ?? 0, screen?.[1] ?? 0, screen?.[2] ?? 0, screen?.[3] ?? 0)
    if (screen && vision) {
      gl.uniform4f(at('uPose'), adTop(slot.place, screen, this.stage), Math.round(screen[3] * NECK), vision.lean, vision.lift)
      gl.uniform3f(at('uVision'), vision.signal, vision.tear, vision.power)
    }
    return levels
  }

  private pass(program: Program, from: WebGLTexture, to: Target, step?: readonly [number, number]) {
    const { gl } = this
    gl.useProgram(program.id)
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame)
    gl.viewport(0, 0, to.width, to.height)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, from)
    gl.uniform1i(program.at('uFrom'), 0)
    if (step) gl.uniform2f(program.at('uStep'), step[0], step[1])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** 今の揺れ（舞台の px）。だんだん小さくなる。 */
  private jolt(now: number) {
    const left = Math.max(0, 1 - (now - this.quake.born) / this.quake.life)
    if (left === 0 || this.here?.place.still) return NO_DRIFT
    const power = this.quake.power * left * left
    return { x: Math.sin(now * 0.09) * power, y: Math.cos(now * 0.117) * power }
  }

  /** 舞台に映っている、絵の範囲（絵のドット）。 */
  private view(slot: Slot) {
    const { scale, x, y, width, height } = cropOf(slot.place, slot, this.stage)
    return { x: x - this.drift.x / scale, y: y - this.drift.y / scale, width, height }
  }

  // -------------------------------------------------------------- 用意と片付け

  /** 組み替わりの途中なら、終わらせる。 */
  private settle() {
    if (!this.next) return
    if (this.current) this.close(this.current)
    this.current = this.next.slot
    this.next = null
  }

  private open(place: Place, painted: Painted): Slot {
    const { gl } = this
    const { width, height } = painted
    const quarter = [Math.ceil(width / 4), Math.ceil(height / 4)] as const
    return {
      ...painted, place, flat: ground.peopled() ? 1 : 0, ad: null, mapTexture: painted.city && this.texture(width, height, painted.city.map, gl.NEAREST),
      artTexture: this.texture(width, height, painted.art, gl.NEAREST), formTexture: this.texture(width, height, painted.form, gl.NEAREST),
      lit: this.target(width, height), glow: this.target(...quarter), spare: this.target(...quarter),
    }
  }

  private close(slot: Slot) {
    const { gl } = this
    gl.deleteTexture(slot.artTexture)
    gl.deleteTexture(slot.formTexture)
    gl.deleteTexture(slot.mapTexture)
    gl.deleteTexture(slot.ad?.texture ?? null)
    // 読んでいる途中の広告が、片付けた後に届いても、置かない。
    slot.ad = null
    for (const target of [slot.lit, slot.glow, slot.spare]) {
      gl.deleteTexture(target.texture)
      gl.deleteFramebuffer(target.frame)
    }
  }

  private texture(width: number, height: number, data: Uint8Array | null, filter: number): WebGLTexture {
    const { gl } = this
    const texture = gl.createTexture()
    if (!texture) throw new Error('no texture')
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  private target(width: number, height: number): Target {
    const { gl } = this
    const texture = this.texture(width, height, null, gl.LINEAR)
    const frame = gl.createFramebuffer()
    if (!frame) throw new Error('no framebuffer')
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    return { texture, frame, width, height }
  }

  private build(vertex: string, fragment: string): Program {
    const { gl } = this
    const id = gl.createProgram()
    if (!id) throw new Error('no program')
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('no shader')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'compile failed')
      gl.attachShader(id, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(id)
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id) ?? 'link failed')
    const places = new Map<string, WebGLUniformLocation | null>()
    return {
      id,
      at: name => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(id, name))
        return places.get(name) ?? null
      },
    }
  }
}

/** 4 つ組の数を、決まった数の席に詰める（空いた席は 0）。 */
function seated(slots: number, rows: readonly (readonly [number, number, number, number])[]): Float32Array {
  const out = new Float32Array(slots * 4)
  rows.slice(0, slots).forEach((row, i) => out.set(row, i * 4))
  return out
}

/** 火の揺れ（0〜1）。いくつかの波を重ねて、くり返しに見えないようにする。 */
function wave(t: number): number {
  return 0.5 + 0.22 * Math.sin(t) + 0.16 * Math.sin(t * 2.7 + 1.3) + 0.12 * Math.sin(t * 5.9 + 0.4)
}
