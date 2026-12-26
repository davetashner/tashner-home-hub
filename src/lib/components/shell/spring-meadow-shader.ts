/**
 * 60 FPS WebGL1 shaders for the Spring Meadow photo background:
 * - Root-anchored gusting wind wave + foreground micro leaf-flutter parallax
 * - Breathing volumetric sunbeams radiating from the top-left corner
 * - Subtle specular dewdrop glints along bright backlit leaf edges
 * - Wind-coupled sunlit pollen motes by day, softly pulsing golden fireflies at night
 * - Soft sunlit morning-mist veil in Light mode (crisp dark-ink legibility) & moonlit emerald at Night
 */

export const MEADOW_VERTEX = `
attribute vec2 a;
varying vec2 vUv;
void main() {
  vUv = a * 0.5 + 0.5;
  gl_Position = vec4(a, 0.0, 1.0);
}`;

export const MEADOW_FRAGMENT = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec4 uCover;    // (scaleX, scaleY, offsetX, offsetY)
uniform float uTime;
uniform float uWind;    // 0.72..2.15 from local weather (default 1.0)
uniform float uSunbeam; // 0.42..1.08 from sky condition (default 0.95)
uniform float uNight;   // 0.0 = day morning-mist, 1.0 = moonlit emerald night

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Smooth organic gust envelope (alternates calm lulls and gentle gusts).
float gustEnvelope(float t) {
  float slow = 0.58 + 0.42 * sin(t * 0.24 + 0.5);
  float swell = 0.55 + 0.45 * sin(t * 0.53 + sin(t * 0.17) * 2.1);
  return mix(0.38, 1.0, slow * swell);
}

// Procedural tiled floating particles (sunlit pollen motes by day, warm pulsing fireflies at night).
float particleLayer(vec2 uv, float aspect, float t, float wind, float scale, float speed, float seed, float night) {
  vec2 p = vec2(uv.x * aspect, uv.y) * scale;
  // Wind-coupled horizontal drift + gentle upward thermal buoyancy.
  p.x -= t * speed * (0.38 + 0.42 * wind);
  p.y -= t * speed * (night > 0.5 ? 0.07 : 0.12);

  vec2 id = floor(p);
  vec2 gv = fract(p) - 0.5;
  float h1 = hash21(id + seed);
  float h2 = hash21(id + seed + 17.3);
  float h3 = hash21(id + seed + 41.9);

  // Sparse natural density so the scene stays serene, never noisy.
  float threshold = night > 0.5 ? 0.79 : 0.74;
  if (h1 < threshold) return 0.0;

  vec2 jitter = vec2(
    (h2 - 0.5) * 0.52 + sin(t * (0.7 + h3 * 0.8) + h1 * 12.0) * 0.16,
    (h3 - 0.5) * 0.52 + cos(t * (0.6 + h2 * 0.9) + h2 * 12.0) * 0.14
  );
  float d = length(gv - jitter);

  if (night > 0.5) {
    // Warm firefly core + soft glowing halo pulsing slowly, smoothly attenuated before cell edges.
    float pulse = pow(0.5 + 0.5 * sin(t * (1.2 + h3 * 1.1) + h1 * 19.0), 3.2);
    float core = smoothstep(0.055, 0.01, d);
    float halo = exp(-d * 11.0) * smoothstep(0.36, 0.06, d) * 0.62;
    return (core + halo) * (0.18 + 0.82 * pulse);
  }
  // Soft sunlit pollen mote catching the breeze.
  float twinkle = 0.55 + 0.45 * sin(t * (1.4 + h2) + h3 * 15.0);
  return smoothstep(0.052, 0.01, d) * twinkle;
}

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  // Flip Y so vUv.y = 1.0 is top of image (WebGL texture origin is bottom-left unless flipped).
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 baseUv = screenUv * uCover.xy + uCover.zw;

  // Estimate local foreground sharpness/contrast to give sharp sunlit stems slightly more sway
  // than the dreamy shallow-DOF background bokeh.
  vec2 texel = vec2(1.0 / 1600.0, 1.0 / 900.0) * 2.5;
  vec3 cCenter = texture2D(uTex, baseUv).rgb;
  vec3 cRight = texture2D(uTex, baseUv + vec2(texel.x, 0.0)).rgb;
  vec3 cDown = texture2D(uTex, baseUv + vec2(0.0, texel.y)).rgb;
  float edge = length(cRight - cCenter) + length(cDown - cCenter);
  float luma0 = dot(cCenter, vec3(0.299, 0.587, 0.114));
  float fgMask = clamp(0.46 + 0.54 * smoothstep(0.025, 0.14, edge) + 0.22 * smoothstep(0.42, 0.82, luma0), 0.38, 1.25);

  // Root-anchored vertical bend: bottom stems stay planted (y=1), upper tips bow gracefully (y=0).
  float heightFromRoot = clamp(1.0 - screenUv.y, 0.0, 1.0);
  float bend = pow(heightFromRoot, 1.38);

  float windSpeed = 0.78 + 0.42 * uWind;
  float t = uTime;
  float gust = gustEnvelope(t * (0.85 + 0.25 * uWind));

  // Rolling macro meadow breeze sweeping left-to-right across the stems.
  float macroWave =
    sin(t * 0.92 * windSpeed - screenUv.x * 3.2 + sin(screenUv.y * 2.1) * 0.35) +
    0.34 * sin(t * 1.68 * windSpeed - screenUv.x * 5.9 + 1.3);

  // Delicate foreground micro leaf-flutter.
  float flutter =
    sin(t * 3.1 * windSpeed + screenUv.x * 16.0 + screenUv.y * 9.0) *
    0.0019 * fgMask * gust * uWind * smoothstep(0.1, 0.8, heightFromRoot);

  float dx = (macroWave * 0.0085 * gust * uWind * bend * fgMask) + flutter;
  // Physical stem arc: bending sideways dips tips gently downward.
  float dy = abs(dx) * 0.24 * bend;

  vec2 warpedUv = clamp(baseUv + vec2(-dx, -dy), vec2(0.002), vec2(0.998));
  vec3 col = texture2D(uTex, warpedUv).rgb;

  // Breathing top-left volumetric sunbeams matching the photo's natural golden rays.
  vec2 sunOrigin = vec2(-0.07, -0.06);
  vec2 toPix = screenUv - sunOrigin;
  float sunDist = length(toPix);
  float rayAngle = atan(toPix.y, toPix.x);
  float ray1 = 0.5 + 0.5 * sin(rayAngle * 14.0 + t * 0.22 + sin(t * 0.13) * 0.6);
  float ray2 = 0.5 + 0.5 * sin(rayAngle * 23.0 - t * 0.16 + 1.4);
  float rayMask = pow(ray1 * 0.62 + ray2 * 0.38, 1.85);
  float rayCone = smoothstep(1.38, 0.08, rayAngle) * smoothstep(-0.1, 0.22, rayAngle);
  float rayFade = exp(-sunDist * 1.55) * rayCone;
  float rayBreath = 0.78 + 0.22 * sin(t * 0.35 + 0.9);
  float sunbeam = rayMask * rayFade * rayBreath * uSunbeam;

  // Subtle dewdrop specular glints along brightest sunlit leaf edges.
  float hi = smoothstep(0.75, 0.95, max(col.r, max(col.g, col.b))) * smoothstep(0.05, 0.17, edge);
  float glintWave = pow(0.5 + 0.5 * sin(t * 2.3 + screenUv.x * 26.0 + screenUv.y * 18.0), 7.0);
  float dewGlint = hi * glintWave * (0.4 + 0.6 * gust) * (1.0 - uNight * 0.85);

  // Wind-coupled particles: sunlit pollen motes by day, warm pulsing fireflies at night.
  float pNear = particleLayer(screenUv, aspect, t, uWind, 5.2, 0.22, 1.7, uNight);
  float pMid  = particleLayer(screenUv, aspect, t, uWind, 8.6, 0.15, 7.3, uNight) * 0.75;
  float pFar  = particleLayer(screenUv, aspect, t, uWind, 13.0, 0.1, 13.9, uNight) * 0.45;
  float particles = pNear + pMid + pFar;

  // Apply day sunlit treatment vs. rich moonlit emerald night grading.
  vec3 dayCol = col;
  dayCol += vec3(1.0, 0.93, 0.72) * sunbeam * 0.26;
  dayCol += vec3(1.0, 0.99, 0.92) * dewGlint * 0.55;
  // Pollen motes catch light most vividly inside the sunbeams.
  float moteBoost = 0.45 + 1.0 * clamp(rayFade * 1.6, 0.0, 1.0);
  dayCol += vec3(1.0, 0.96, 0.82) * particles * 0.55 * moteBoost;

  // Soft sunlit morning-mist veil in Light mode: keeps the rich meadow clearly visible
  // while ensuring crisp dark-ink readability & WCAG contrast across the top clock and cards.
  vec3 mistColor = mix(vec3(0.95, 0.97, 0.91), vec3(0.98, 0.96, 0.89), clamp(rayFade * 1.4, 0.0, 1.0));
  float mistAmount = mix(0.62, 0.38, smoothstep(0.08, 0.92, screenUv.y));
  dayCol = mix(dayCol, mistColor, mistAmount);

  // Night mode: serene moonlit emerald meadow with glowing golden fireflies.
  float nLuma = dot(col, vec3(0.28, 0.58, 0.14));
  vec3 nightBase = mix(vec3(0.035, 0.085, 0.075), vec3(0.09, 0.23, 0.17), pow(nLuma, 0.92));
  vec3 nightTint = col * vec3(0.14, 0.26, 0.23);
  vec3 nightCol = mix(nightBase, nightTint, 0.55);
  // Cool silvery moonlight shaft from top-left.
  nightCol += vec3(0.32, 0.56, 0.54) * sunbeam * 0.14;
  // Warm golden-amber fireflies glowing softly between the dark stems.
  nightCol += vec3(1.0, 0.84, 0.36) * particles * 0.92;
  // Gentle edge vignette for calm nocturnal depth.
  float vig = smoothstep(0.35, 1.18, length(screenUv - vec2(0.5)));
  nightCol *= 1.0 - vig * 0.32;

  vec3 finalCol = mix(dayCol, nightCol, uNight);
  gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}`;
