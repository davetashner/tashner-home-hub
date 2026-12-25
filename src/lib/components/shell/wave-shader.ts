/**
 * Wave background shaders, evolved from the Wave Studio prototype (hub-gj6.17).
 * Layered luminous silk/aurora ribbons with satin internal folds, soft crest halos,
 * and organically jittered stardust motes over a dual-bloom atmospheric sky.
 * A fourth, slimmer band rides high on the screen (hub-5p2) so the waves still show
 * behind the header strip when the calendar or photos cover the middle.
 */
export const VERTEX = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;

export const FRAGMENT = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uAmp, uCols, uRows, uDot;
uniform vec3 uBg0, uBg1, uBg2, uBloom, uSheetA, uSheetB, uLine, uDotC;
uniform float uSheetAlpha, uLineAlpha, uDotAlpha, uVignette;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float waveY(float x, float t, float s){
  float warp = 0.28 * sin(x * 0.95 - t * 0.11 + s * 1.3);
  return 0.52 * sin(x * 1.55 + t * 0.24 + s + warp)
       + 0.31 * sin(x * 2.85 - t * 0.19 + s * 1.7)
       + 0.17 * sin(x * 5.20 + t * 0.34 + s * 2.9);
}

float thick(float x, float t, float s){
  return 0.72 + 0.21 * sin(x * 1.1 - t * 0.15 + s * 3.1)
       + 0.08 * cos(x * 2.3 + t * 0.21 + s);
}

vec4 sheet(vec2 p, float t, float center, float s, float h){
  float px = 1.0 / uRes.y;
  float H = h * thick(p.x, t, s);
  float y0 = center + uAmp * waveY(p.x, t, s) - 0.5 * H;
  float v = (p.y - y0) / H;
  float vc = clamp(v, 0.0, 1.0);
  float inside = smoothstep(-0.04, 0.15, v) * (1.0 - smoothstep(0.89, 1.02, v));
  float satin = 0.78 + 0.22 * sin(vc * 6.28318 + p.x * 2.1 - t * 0.26 + s * 2.0);
  float fill = inside * (0.16 + 0.84 * pow(vc, 1.38)) * satin;

  float dT = p.y - (y0 + H);
  float dB = p.y - y0;
  float rimCrisp = exp(-dT * dT / (px * px * 4.5));
  float rimGlow = exp(-dT * dT / (px * px * 110.0)) * 0.34;
  float rimBot = exp(-dB * dB / (px * px * 9.0)) * 0.28;
  float edge = rimCrisp + rimGlow + rimBot;

  float aspect = uRes.x / uRes.y;
  float dx = aspect / uCols;
  float drift = t * 0.011;
  float k = floor((p.x + drift) / dx + 0.5);
  float Hk = h * thick(k * dx - drift, t, s);
  float y0k = center + uAmp * waveY(k * dx - drift, t, s) - 0.5 * Hk;
  float j = clamp(floor((p.y - y0k) / Hk * uRows + 0.5), 0.0, uRows);
  float h1 = hash(vec2(k, j + s * 13.0));
  float h2 = hash(vec2(k * 1.7 + 3.1, j * 2.3 + s * 7.0));
  float xc = (k + (h1 - 0.5) * 0.62) * dx - drift;
  float Hc = h * thick(xc, t, s);
  float y0c = center + uAmp * waveY(xc, t, s) - 0.5 * Hc;
  float yc = y0c + ((j + (h2 - 0.5) * 0.48) / uRows) * Hc;
  float d = length(vec2(p.x - xc, p.y - yc));
  float bulge = sin(3.14159 * j / uRows);
  float r = uDot * (0.52 + 0.92 * bulge) * (0.7 + 0.58 * h2);
  float tw = 0.38 + 0.62 * pow(0.5 + 0.5 * sin(t * (0.9 + 0.75 * h1) + h2 * 6.28318), 1.6);
  float dotA = (1.0 - smoothstep(r - px, r + px, d)) * (0.25 + 0.75 * bulge) * tw;
  float halo = exp(-d * d / (r * r * 16.0)) * 0.34 * bulge * tw;
  return vec4(fill, edge, dotA, halo);
}

float skySparkle(vec2 p, vec2 q, float t){
  float px = 1.0 / uRes.y;
  float cell = 0.145;
  vec2 id = floor(p / cell);
  float h1 = hash(id + 17.3);
  float h2 = hash(id * 1.37 + 41.7);
  vec2 c = (id + 0.22 + 0.56 * vec2(h1, h2)) * cell;
  float d = length(p - c);
  float r = px * (1.2 + 1.6 * h1);
  float tw = pow(0.5 + 0.5 * sin(t * (0.55 + 0.7 * h2) + h1 * 6.28318), 2.4);
  float mask = smoothstep(0.32, 0.92, q.y) * step(0.42, hash(id + 91.1));
  float core = 1.0 - smoothstep(r * 0.4, r * 1.8, d);
  float glow = exp(-d * d / (r * r * 18.0)) * 0.45;
  return (core + glow) * tw * mask;
}

void main(){
  vec2 f = gl_FragCoord.xy;
  vec2 q = f / uRes;
  vec2 p = f / uRes.y;
  float t = uTime;

  float g = clamp(q.x * 0.52 + (1.0 - q.y) * 0.48 + 0.06 * sin(t * 0.045) + 0.035 * sin(q.x * 3.1 - t * 0.035), 0.0, 1.0);
  float ig = 1.0 - g;
  vec3 col = ig * ig * uBg0 + 2.0 * ig * g * uBg1 + g * g * uBg2;

  vec2 bc1 = vec2(0.73 + 0.055 * sin(t * 0.06), 0.78 + 0.03 * cos(t * 0.045));
  vec2 d1 = (q - bc1) * vec2(0.82, 1.15);
  col = mix(col, uBloom, exp(-dot(d1, d1) * 2.5) * 0.62);

  vec2 bc2 = vec2(0.22 + 0.05 * cos(t * 0.05), 0.24 + 0.035 * sin(t * 0.04));
  vec2 d2 = (q - bc2) * vec2(0.9, 1.1);
  vec3 wash = mix(uBloom, uSheetA, 0.35);
  col = mix(col, wash, exp(-dot(d2, d2) * 3.1) * 0.24);

  vec4 s1 = sheet(p, t,        0.45, 0.0, 0.24);
  vec4 s2 = sheet(p, t * 0.84, 0.60, 2.3, 0.16);
  vec4 s3 = sheet(p, t * 1.08, 0.27, 4.7, 0.13);
  vec4 s4 = sheet(p, t * 0.92, 0.85, 6.1, 0.13);

  float irid1 = 0.5 + 0.5 * sin(p.x * 1.1 + t * 0.12);
  float irid2 = 0.5 + 0.5 * sin(p.x * 1.3 - t * 0.10 + 2.1);
  vec3 tintA = mix(uSheetA, uSheetB, 0.24 * irid1);
  vec3 tintB = mix(uSheetB, uSheetA, 0.24 * irid2);

  col = mix(col, tintA, clamp(s1.x * uSheetAlpha, 0.0, 1.0));
  col = mix(col, tintB, clamp(s2.x * uSheetAlpha * 0.84, 0.0, 1.0));
  col = mix(col, tintA, clamp(s3.x * uSheetAlpha * 0.65, 0.0, 1.0));
  col = mix(col, tintB, clamp(s4.x * uSheetAlpha * 0.78, 0.0, 1.0));

  float edges = s1.y + 0.82 * s2.y + 0.62 * s3.y + 0.76 * s4.y;
  col = mix(col, uLine, clamp(edges * uLineAlpha, 0.0, 1.0));

  float dots = s1.z + 0.82 * s2.z + 0.7 * s3.z + 0.75 * s4.z
             + 0.68 * (s1.w + 0.85 * s2.w + 0.75 * s3.w + 0.8 * s4.w)
             + 0.26 * skySparkle(p, q, t);
  col = mix(col, uDotC, clamp(dots * uDotAlpha, 0.0, 1.0));

  col *= 1.0 - uVignette * dot(q - 0.5, q - 0.5);
  col += (hash(f + fract(t)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;
