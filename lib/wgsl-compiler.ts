import { CompiledShaderResult, Diagnostic, SceneGeometry } from './types';

function makeDiagId(file: string, line: number, code: string, idx: number): string {
  return `${file}:${line}:${code}:${idx}`;
}

/**
 * Validates WGSL shader source and emits Naga-style diagnostics with exact lines.
 */
export function validateWgsl(source: string, filePath = 'src/shaders/scene.wgsl'): {
  diagnostics: Diagnostic[];
  entryPoints: string[];
  uniforms: string[];
} {
  const diagnostics: Diagnostic[] = [];
  const entryPoints: string[] = [];
  const uniforms: string[] = [];
  const lines = source.split('\n');

  let braceBalance = 0;
  let parenBalance = 0;
  let openBraceStack: { line: number; col: number }[] = [];
  let inBlockComment = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const lineNum = idx + 1;

    // Strip comments safely for structural checks
    let code = '';
    for (let c = 0; c < rawLine.length; c++) {
      if (inBlockComment) {
        if (rawLine[c] === '*' && rawLine[c + 1] === '/') {
          inBlockComment = false;
          c++;
        }
        continue;
      }
      if (rawLine[c] === '/' && rawLine[c + 1] === '/') break;
      if (rawLine[c] === '/' && rawLine[c + 1] === '*') {
        inBlockComment = true;
        c++;
        continue;
      }
      code += rawLine[c];
    }

    const trimmed = code.trim();
    if (!trimmed) continue;

    // Track entry points
    const epMatch = rawLine.match(/@(vertex|fragment|compute)\s*fn\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (epMatch) {
      entryPoints.push(`${epMatch[1]}:${epMatch[2]}`);
    } else if (idx > 0) {
      const prev = lines[idx - 1].trim();
      const fnMatch = trimmed.match(/^fn\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (fnMatch && /^@(vertex|fragment|compute)\b/.test(prev)) {
        const stage = prev.slice(1).split(/\s|\(/)[0];
        entryPoints.push(`${stage}:${fnMatch[1]}`);
      }
    }

    // Track uniform bindings
    const uniMatch = trimmed.match(/var<uniform>\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (uniMatch) {
      uniforms.push(`${uniMatch[1]}: ${uniMatch[2]}`);
    }

    // Check delimiter balance
    for (let c = 0; c < code.length; c++) {
      const ch = code[c];
      if (ch === '{') {
        braceBalance++;
        openBraceStack.push({ line: lineNum, col: c + 1 });
      } else if (ch === '}') {
        braceBalance--;
        if (braceBalance < 0) {
          diagnostics.push({
            id: makeDiagId(filePath, lineNum, 'WGSL002', diagnostics.length),
            file: filePath,
            line: lineNum,
            column: c + 1,
            severity: 'error',
            code: 'WGSL002',
            source: 'naga',
            message: 'Unexpected closing brace `}` without matching opening brace',
            snippet: rawLine,
          });
          braceBalance = 0;
        } else {
          openBraceStack.pop();
        }
      } else if (ch === '(') {
        parenBalance++;
      } else if (ch === ')') {
        parenBalance--;
        if (parenBalance < 0) {
          diagnostics.push({
            id: makeDiagId(filePath, lineNum, 'WGSL003', diagnostics.length),
            file: filePath,
            line: lineNum,
            column: c + 1,
            severity: 'error',
            code: 'WGSL003',
            source: 'naga',
            message: 'Unexpected closing parenthesis `)`',
            snippet: rawLine,
          });
          parenBalance = 0;
        }
      }
    }

    // Check common WGSL mistakes
    if (/\bfloat\b/.test(trimmed)) {
      const col = rawLine.indexOf('float') + 1;
      diagnostics.push({
        id: makeDiagId(filePath, lineNum, 'WGSL010', diagnostics.length),
        file: filePath,
        line: lineNum,
        column: col,
        severity: 'error',
        code: 'WGSL010',
        source: 'naga',
        message: 'Unknown scalar type `float`; WGSL uses `f32`',
        help: 'Replace `float` with `f32`.',
        snippet: rawLine,
      });
    }

    if (/\bvec[234]\s*\(/.test(trimmed) && !/\bvec[234]f\s*\(/.test(trimmed)) {
      // Allowed in WGSL as type-inferred vector constructor, emit only no error.
    }

    if (/^(let|var)\s+[a-zA-Z_][a-zA-Z0-9_]*\s*[^;{}]*$/.test(trimmed) && !trimmed.endsWith('=') && !trimmed.endsWith(',') && !trimmed.endsWith('(') && !trimmed.endsWith('+') && !trimmed.endsWith('-') && !trimmed.endsWith('*') && !trimmed.endsWith('/')) {
      const nextLine = (lines[idx + 1] ?? '').trim();
      if (nextLine && !/^[+\-*/).,]/.test(nextLine) && !trimmed.includes('struct')) {
        diagnostics.push({
          id: makeDiagId(filePath, lineNum, 'WGSL005', diagnostics.length),
          file: filePath,
          line: lineNum,
          column: rawLine.length,
          severity: 'error',
          code: 'WGSL005',
          source: 'naga',
          message: 'Expected `;` after variable declaration statement',
          help: 'Terminate `let` and `var` statements with a semicolon.',
          snippet: rawLine,
        });
      }
    }

    if (/^return\s+[^;{}]+$/.test(trimmed) && !trimmed.endsWith(',') && !trimmed.endsWith('(') && !trimmed.endsWith('+') && !trimmed.endsWith('-') && !trimmed.endsWith('*') && !trimmed.endsWith('/')) {
      diagnostics.push({
        id: makeDiagId(filePath, lineNum, 'WGSL006', diagnostics.length),
        file: filePath,
        line: lineNum,
        column: rawLine.length,
        severity: 'error',
        code: 'WGSL006',
        source: 'naga',
        message: 'Expected `;` after `return` expression',
        snippet: rawLine,
      });
    }
  }

  if (braceBalance > 0) {
    const unclosed = openBraceStack[openBraceStack.length - 1] ?? { line: lines.length, col: 1 };
    diagnostics.push({
      id: makeDiagId(filePath, unclosed.line, 'WGSL001', diagnostics.length),
      file: filePath,
      line: unclosed.line,
      column: unclosed.col,
      severity: 'error',
      code: 'WGSL001',
      source: 'naga',
      message: `Unclosed brace \`{\` (${braceBalance} remaining)`,
    });
  }

  if (parenBalance > 0) {
    diagnostics.push({
      id: makeDiagId(filePath, lines.length, 'WGSL004', diagnostics.length),
      file: filePath,
      line: lines.length,
      column: 1,
      severity: 'error',
      code: 'WGSL004',
      source: 'naga',
      message: `Unclosed parenthesis \`(\` (${parenBalance} remaining)`,
    });
  }

  if (!source.includes('@fragment') && source.trim().length > 0) {
    diagnostics.push({
      id: makeDiagId(filePath, 1, 'WGSL020', diagnostics.length),
      file: filePath,
      line: 1,
      column: 1,
      severity: 'warning',
      code: 'WGSL020',
      source: 'naga',
      message: 'No `@fragment` entry point found; viewport will retain previous pipeline shader',
    });
  }

  return { diagnostics, entryPoints, uniforms };
}

/**
 * Extracts tunable color / frequency parameters from a WGSL shader source
 * so live WGSL edits drive the WebGL2 shader pipeline cleanly.
 */
export function extractWgslColorHints(source: string): {
  primary?: [number, number, number];
  secondary?: [number, number, number];
  freq?: number;
} {
  const hints: { primary?: [number, number, number]; secondary?: [number, number, number]; freq?: number } = {};
  const vecMatches = [...source.matchAll(/(?:base_color|albedo|primary_color|surface_color)\s*=\s*vec3f?\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/g)];
  if (vecMatches[0]) {
    hints.primary = [
      clamp01(parseFloat(vecMatches[0][1])),
      clamp01(parseFloat(vecMatches[0][2])),
      clamp01(parseFloat(vecMatches[0][3])),
    ];
  }
  const secMatches = [...source.matchAll(/(?:accent_color|rim_color|glow_color|sky_color)\s*=\s*vec3f?\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/g)];
  if (secMatches[0]) {
    hints.secondary = [
      clamp01(parseFloat(secMatches[0][1])),
      clamp01(parseFloat(secMatches[0][2])),
      clamp01(parseFloat(secMatches[0][3])),
    ];
  }
  const freqMatch = source.match(/(?:freq|frequency|detail|twist|density)\s*[:=]\s*(?:f32\s*=\s*)?([\d.]+)/);
  if (freqMatch) {
    const val = parseFloat(freqMatch[1]);
    if (Number.isFinite(val) && val > 0.1 && val < 40) hints.freq = val;
  }
  return hints;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(1, n));
}

/**
 * Generates the WebGL2 GLSL ES 3.00 fragment shader backing the wgpu viewport,
 * tailored to the active geometry pipeline and live WGSL parameters.
 */
export function compileWgslToGlsl(
  wgslSource: string,
  geometry: SceneGeometry,
  filePath = 'src/shaders/scene.wgsl'
): CompiledShaderResult {
  const { diagnostics, entryPoints, uniforms } = validateWgsl(wgslSource, filePath);
  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  const hints = extractWgslColorHints(wgslSource);

  const p = hints.primary ?? (
    geometry === 'canyon_sdf' ? [0.78, 0.42, 0.25] :
    geometry === 'crystal_sdf' ? [0.36, 0.68, 0.85] :
    geometry === 'wave_lattice' ? [0.88, 0.44, 0.24] :
    [0.86, 0.43, 0.23]
  );
  const s = hints.secondary ?? (
    geometry === 'canyon_sdf' ? [0.95, 0.72, 0.48] :
    geometry === 'crystal_sdf' ? [0.92, 0.60, 0.34] :
    geometry === 'wave_lattice' ? [0.35, 0.66, 0.82] :
    [0.42, 0.72, 0.90]
  );
  const freq = hints.freq ?? 3.0;

  const glslFragment = buildPipelineGlsl(geometry, p, s, freq);

  return {
    ok: !hasErrors,
    glslFragment,
    entryPoints,
    uniforms,
    diagnostics,
    transpiledLines: glslFragment.split('\n').length,
  };
}

function f(n: number): string {
  return n.toFixed(4);
}

function buildPipelineGlsl(
  geometry: SceneGeometry,
  primary: [number, number, number],
  secondary: [number, number, number],
  freq: number
): string {
  const header = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_camera;
uniform float u_zoom;
uniform vec3 u_clear_color;
uniform vec3 u_accent_color;
uniform float u_metallic;
uniform float u_roughness;
uniform int u_pass_mode;
uniform float u_scale;

const vec3 WGSL_PRIMARY = vec3(${f(primary[0])}, ${f(primary[1])}, ${f(primary[2])});
const vec3 WGSL_SECONDARY = vec3(${f(secondary[0])}, ${f(secondary[1])}, ${f(secondary[2])});
const float WGSL_FREQ = ${f(freq)};

mat2 rot2(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sdTorusKnot(vec3 p, float t) {
  float r = length(p.xz);
  float a = atan(p.z, p.x);
  float k = 2.0 * a + t * 0.12;
  float major = 1.05 + 0.28 * cos(k);
  vec2 q = vec2(r - major, p.y - 0.28 * sin(k));
  float cs = cos(a * 1.5), sn = sin(a * 1.5);
  q = mat2(cs, -sn, sn, cs) * q;
  // Smooth rounded square ribbon cross-section with exact safe Lipschitz factor
  float rib = length(max(abs(q) - vec2(0.14, 0.08), 0.0)) + min(max(abs(q.x) - 0.14, abs(q.y) - 0.08), 0.0);
  float micro = 0.012 * cos(a * 18.0 + q.x * WGSL_FREQ * 4.0);
  return (rib - 0.105 + micro) * 0.62;
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}
`;

  if (geometry === 'canyon_sdf') {
    return `${header}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float terrain(vec2 p) {
  float h = 0.0;
  float amp = 0.95;
  float fr = 0.45 * (WGSL_FREQ / 3.0);
  for (int i = 0; i < 4; i++) {
    float n = noise2(p * fr);
    h += amp * abs(n * 2.0 - 1.0);
    p = rot2(0.62) * p;
    fr *= 2.08;
    amp *= 0.48;
  }
  float canyon = smoothstep(0.25, 2.2, abs(p.x * 0.45));
  return h * 1.15 * canyon - 0.65;
}

float mapScene(vec3 p) {
  float d = p.y - terrain(p.xz + vec2(0.0, u_time * 0.35));
  return d * 0.62;
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.008, 0.0);
  return normalize(vec3(
    mapScene(p + e.xyy) - mapScene(p - e.xyy),
    mapScene(p + e.yxy) - mapScene(p - e.yxy),
    mapScene(p + e.yyx) - mapScene(p - e.yyx)
  ));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y);
  vec3 ro = vec3(sin(u_camera.x) * 5.2 * u_zoom, 2.35 + u_camera.y * 1.4, cos(u_camera.x) * 5.2 * u_zoom);
  vec3 target = vec3(0.0, -0.35, -1.2);
  vec3 fwd = normalize(target - ro);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(fwd * 1.55 + uv.x * right + uv.y * up);

  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    float d = mapScene(p);
    if (d < 0.008) { hit = true; break; }
    if (t > 26.0) break;
    t += max(d, 0.035);
  }

  vec3 sky = mix(u_clear_color * 1.25, WGSL_SECONDARY * 0.42 + u_clear_color, clamp(1.0 - rd.y * 1.7, 0.0, 1.0));
  vec3 sunDir = normalize(vec3(0.65, 0.52, -0.52));
  sky += WGSL_SECONDARY * pow(max(dot(rd, sunDir), 0.0), 16.0) * 0.85;

  if (!hit) {
    fragColor = vec4(u_pass_mode == 2 ? vec3(0.04) : sky, 1.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 n = calcNormal(p);
  if (u_pass_mode == 1) { fragColor = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (u_pass_mode == 2) { float d = clamp(1.0 - t / 20.0, 0.0, 1.0); fragColor = vec4(vec3(d), 1.0); return; }
  if (u_pass_mode == 3) {
    vec2 g = abs(fract(p.xz * 2.0) - 0.5);
    float wire = smoothstep(0.05, 0.015, min(g.x, g.y));
    fragColor = vec4(mix(u_clear_color, u_accent_color, wire), 1.0);
    return;
  }
  if (u_pass_mode == 4) {
    vec2 grid = fract(p.xz * 1.2);
    fragColor = vec4(grid.x, grid.y, 0.25, 1.0);
    return;
  }

  float diff = max(dot(n, sunDir), 0.0);
  float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  float strata = 0.5 + 0.5 * sin(p.y * 18.0);
  vec3 baseLin = pow(WGSL_PRIMARY, vec3(2.1));
  vec3 secLin = pow(WGSL_SECONDARY, vec3(2.1));
  vec3 albedo = mix(baseLin * 0.45, mix(baseLin, secLin, 0.25), strata * 0.65 + n.y * 0.25);
  vec3 col = albedo * (0.12 + diff * 1.25) + secLin * rim * 0.25;
  float fog = 1.0 - exp(-t * 0.055);
  col = mix(col, sky * 0.55, fog);
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.4545)), 1.0);
}
`;
  }

  if (geometry === 'crystal_sdf') {
    return `${header}
float mapScene(vec3 p) {
  p /= max(u_scale, 0.4);
  p.xz = rot2(u_time * 0.42 + u_camera.x) * p.xz;
  p.yz = rot2(u_camera.y * 0.7 + sin(u_time * 0.3) * 0.12) * p.yz;
  float core = sdOctahedron(p, 1.15);
  vec3 q = p;
  q.xz = rot2(0.78539) * q.xz;
  float facet = sdOctahedron(q * vec3(1.0, 0.68, 1.0), 1.08);
  float base = max(core, facet);
  float ring = sdTorus(vec3(p.x, p.y + sin(u_time) * 0.06, p.z), vec2(1.48, 0.032));
  return min(base, ring) * u_scale;
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.004, 0.0);
  return normalize(vec3(
    mapScene(p + e.xyy) - mapScene(p - e.xyy),
    mapScene(p + e.yxy) - mapScene(p - e.yxy),
    mapScene(p + e.yyx) - mapScene(p - e.yyx)
  ));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y);
  vec3 ro = vec3(0.0, 0.25, 4.1 * u_zoom);
  vec3 rd = normalize(vec3(uv, -1.65));

  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    float d = mapScene(p);
    if (d < 0.003) { hit = true; break; }
    if (t > 12.0) break;
    t += d;
  }

  vec3 bg = u_clear_color + vec3(0.035, 0.045, 0.065) * (1.0 - length(uv));
  float gridLine = smoothstep(0.02, 0.004, abs(mod(uv.y * 8.0, 1.0) - 0.5)) * 0.045;
  bg += vec3(gridLine);

  if (!hit) {
    fragColor = vec4(u_pass_mode == 2 ? vec3(0.04) : bg, 1.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 n = calcNormal(p);
  vec3 v = -rd;
  if (u_pass_mode == 1) { fragColor = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (u_pass_mode == 2) { float d = clamp(1.0 - (t - 2.0) / 5.0, 0.0, 1.0); fragColor = vec4(vec3(d), 1.0); return; }
  if (u_pass_mode == 3) {
    float edge = smoothstep(0.18, 0.0, abs(dot(n, v)));
    float band = smoothstep(0.06, 0.015, abs(fract(dot(p, vec3(2.2, 3.0, 2.2))) - 0.5));
    fragColor = vec4(mix(u_clear_color * 1.2, u_accent_color, max(edge, band * 0.7)), 1.0);
    return;
  }
  if (u_pass_mode == 4) { fragColor = vec4(fract(p.xy * 1.5), 0.35, 1.0); return; }

  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.2);
  vec3 l1 = normalize(vec3(0.8, 0.9, 0.6));
  vec3 l2 = normalize(vec3(-0.7, -0.3, 0.8));
  float diff1 = max(dot(n, l1), 0.0);
  float diff2 = max(dot(n, l2), 0.0);
  vec3 h1 = normalize(l1 + v);
  float spec = pow(max(dot(n, h1), 0.0), mix(16.0, 128.0, 1.0 - u_roughness));

  vec3 disp = vec3(
    sin(dot(n, l1) * WGSL_FREQ * 1.2 + u_time),
    sin(dot(n, l1) * WGSL_FREQ * 1.2 + u_time + 2.09),
    sin(dot(n, l1) * WGSL_FREQ * 1.2 + u_time + 4.18)
  ) * 0.14 + 0.86;

  vec3 col = mix(WGSL_PRIMARY, WGSL_SECONDARY, fresnel) * disp * (0.28 + diff1 * 0.85 + diff2 * 0.32);
  col += vec3(1.0, 0.94, 0.86) * spec * (0.6 + u_metallic * 0.5);
  col += WGSL_SECONDARY * fresnel * 0.62;
  col = col / (col + vec3(1.0));
  fragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}
`;
  }

  if (geometry === 'wave_lattice') {
    return `${header}
float waveHeight(vec2 xz) {
  float r = length(xz);
  return 0.28 * sin(r * WGSL_FREQ * 1.3 - u_time * 2.1) * exp(-r * 0.22)
       + 0.14 * cos(xz.x * 2.4 + u_time * 1.2) * sin(xz.y * 2.1 - u_time * 0.9);
}

float mapScene(vec3 p) {
  float h = waveHeight(p.xz);
  vec2 cell = mod(p.xz + 0.25, 0.5) - 0.25;
  float col = max(abs(cell.x) - 0.14, abs(cell.y) - 0.14);
  float top = p.y - (h + 0.35);
  return max(p.y - (h + 0.25), length(vec2(max(col, 0.0), max(top, 0.0))) - 0.015) * 0.62;
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.01, 0.0);
  return normalize(vec3(
    waveHeight(p.xz - e.xy) - waveHeight(p.xz + e.xy),
    0.04,
    waveHeight(p.xz - e.yx) - waveHeight(p.xz + e.yx)
  ));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y);
  vec3 ro = vec3(sin(u_camera.x) * 5.2 * u_zoom, 2.75 + u_camera.y * 1.8, cos(u_camera.x) * 5.2 * u_zoom);
  vec3 fwd = normalize(-ro);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(fwd * 1.7 + uv.x * right + uv.y * up);

  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 56; i++) {
    vec3 p = ro + rd * t;
    float d = p.y - waveHeight(p.xz);
    if (d < 0.008) { hit = true; break; }
    if (t > 18.0) break;
    t += max(d * 0.55, 0.04);
  }

  vec3 bg = u_clear_color * (0.9 + 0.35 * (1.0 - uv.y));
  if (!hit) {
    fragColor = vec4(u_pass_mode == 2 ? vec3(0.04) : bg, 1.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 n = calcNormal(p);
  if (u_pass_mode == 1) { fragColor = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (u_pass_mode == 2) { float d = clamp(1.0 - t / 14.0, 0.0, 1.0); fragColor = vec4(vec3(d), 1.0); return; }

  vec2 cell = abs(fract(p.xz * 2.0) - 0.5);
  float grid = smoothstep(0.07, 0.02, min(cell.x, cell.y));
  if (u_pass_mode == 3) {
    fragColor = vec4(mix(u_clear_color, u_accent_color, grid), 1.0);
    return;
  }
  if (u_pass_mode == 4) {
    fragColor = vec4(fract(p.xz * 0.5), 0.35, 1.0);
    return;
  }

  vec3 l = normalize(vec3(0.6, 0.85, 0.45));
  float diff = max(dot(n, l), 0.0);
  float spec = pow(max(dot(reflect(-l, n), -rd), 0.0), mix(12.0, 72.0, 1.0 - u_roughness));
  float hNorm = clamp(p.y * 1.8 + 0.5, 0.0, 1.0);
  vec3 base = mix(WGSL_SECONDARY, WGSL_PRIMARY, hNorm);
  vec3 col = base * (0.24 + diff * 0.9) + vec3(0.95, 0.88, 0.82) * spec * 0.55;
  col = mix(col, mix(col, vec3(0.95, 0.92, 0.88), 0.35), grid * 0.55);
  float fog = 1.0 - exp(-t * 0.11);
  col = mix(col, bg, fog);
  col = col / (col + vec3(1.0));
  fragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}
`;
  }

  // Default: PBR Torus Knot pipeline
  return `${header}
float mapScene(vec3 p) {
  p /= max(u_scale, 0.4);
  p.xz = rot2(u_time * 0.45 + u_camera.x) * p.xz;
  p.yz = rot2(u_camera.y * 0.75 + 0.38) * p.yz;
  float knot = sdTorusKnot(p, u_time);
  float floorD = p.y + 1.55;
  return min(knot * u_scale, floorD * u_scale);
}

bool isFloor(vec3 p) {
  vec3 q = p / max(u_scale, 0.4);
  q.xz = rot2(u_time * 0.45 + u_camera.x) * q.xz;
  q.yz = rot2(u_camera.y * 0.75 + 0.38) * q.yz;
  return (q.y + 1.55) < sdTorusKnot(q, u_time);
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.004, 0.0);
  return normalize(vec3(
    mapScene(p + e.xyy) - mapScene(p - e.xyy),
    mapScene(p + e.yxy) - mapScene(p - e.yxy),
    mapScene(p + e.yyx) - mapScene(p - e.yyx)
  ));
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 4; i++) {
    float h = 0.06 + 0.14 * float(i);
    float d = mapScene(p + h * n);
    occ += (h - d) * sca;
    sca *= 0.65;
  }
  return clamp(1.0 - 1.6 * occ, 0.15, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y);
  vec3 ro = vec3(0.0, 0.92, 5.45 * u_zoom);
  vec3 target = vec3(0.0, -0.08, 0.0);
  vec3 fwd = normalize(target - ro);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(fwd * 1.8 + uv.x * right + uv.y * up);

  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    vec3 p = ro + rd * t;
    float d = mapScene(p);
    if (d < 0.0035) { hit = true; break; }
    if (t > 16.0) break;
    t += max(d * 0.78, 0.015);
  }

  vec3 bg = u_clear_color * 0.92 + vec3(0.025, 0.032, 0.048) * smoothstep(1.3, 0.0, length(uv));
  if (!hit) {
    fragColor = vec4(u_pass_mode == 2 ? vec3(0.04) : bg, 1.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 n = calcNormal(p);
  vec3 v = -rd;
  if (u_pass_mode == 1) { fragColor = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (u_pass_mode == 2) { float d = clamp(1.0 - (t - 2.4) / 7.8, 0.0, 1.0); fragColor = vec4(vec3(d), 1.0); return; }

  bool floorHit = isFloor(p);
  if (u_pass_mode == 3) {
    vec2 g = floorHit ? abs(fract(p.xz * 2.0) - 0.5) : abs(fract(p.xy * 4.0) - 0.5);
    float wire = smoothstep(0.055, 0.015, min(g.x, g.y));
    float fres = smoothstep(0.28, 0.02, abs(dot(n, v)));
    fragColor = vec4(mix(u_clear_color * 1.15, u_accent_color, max(wire, floorHit ? 0.0 : fres * 0.65)), 1.0);
    return;
  }
  if (u_pass_mode == 4) {
    vec2 uvp = floorHit ? fract(p.xz * 0.8) : fract(p.xy * 1.2);
    fragColor = vec4(uvp.x, uvp.y, 0.3, 1.0);
    return;
  }

  vec3 keyDir = normalize(vec3(0.72, 0.88, 0.58));
  vec3 fillDir = normalize(vec3(-0.88, 0.28, 0.35));
  float ao = calcAO(p, n);

  if (floorHit) {
    vec2 g = abs(fract(p.xz * 1.0) - 0.5);
    float line = smoothstep(0.028, 0.005, min(g.x, g.y));
    vec3 fCol = u_clear_color * 1.15 + vec3(0.075, 0.088, 0.115) * line;
    fCol *= mix(0.45, 1.0, ao);
    float fog = 1.0 - exp(-t * 0.19);
    fCol = mix(fCol, bg, fog);
    fragColor = vec4(fCol, 1.0);
    return;
  }

  // Anodized Rust copper PBR shading in linear space
  vec3 baseLin = pow(WGSL_PRIMARY, vec3(2.2));
  vec3 secLin = pow(WGSL_SECONDARY, vec3(2.2));
  float ndlKey = max(dot(n, keyDir), 0.0);
  float ndlFill = max(dot(n, fillDir), 0.0);
  float ndv = max(dot(n, v), 0.0);
  float fresnel = pow(1.0 - ndv, 3.2);
  vec3 halfVec = normalize(keyDir + v);
  float shininess = mix(18.0, 96.0, 1.0 - u_roughness);
  float spec = pow(max(dot(n, halfVec), 0.0), shininess);
  vec3 specTint = mix(vec3(1.0, 0.92, 0.82), baseLin * 1.35, u_metallic * 0.65);

  vec3 col = baseLin * (0.08 + ndlKey * 1.15) * ao;
  col += secLin * ndlFill * 0.22 * ao;
  col += specTint * spec * (0.55 + u_metallic * 0.55);
  col += secLin * fresnel * 0.42;
  // ACES-inspired filmic tonemap
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.4545)), 1.0);
}
`;
}
