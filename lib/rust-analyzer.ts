import {
  BuildLogEntry,
  CompileResult,
  Diagnostic,
  ProjectFile,
  SceneGeometry,
  SceneParameters,
  ToolchainConfig,
} from './types';
import { buildCargoCommand, estimateArtifactSizeKb, TARGET_METADATA } from './toolchain';
import { compileWgslToGlsl } from './wgsl-compiler';

function formatTime(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

export function extractExecutableLines(source: string): number[] {
  const result: number[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('#[')) continue;
    if (t === '{' || t === '}' || t === '});' || t === '},') continue;
    if (t.startsWith('use ') || t.startsWith('mod ') || t.startsWith('pub struct ') || t.startsWith('struct ')) continue;
    if (/^(let|return|state\.|self\.|queue\.|encoder\.|render_pass\.|surface\.|window\.|log::|println!|if\s|match\s|for\s|while\s)/.test(t) || t.includes('(') && t.endsWith(';')) {
      result.push(i + 1);
    }
  }
  return result;
}

export function analyzeRustFile(source: string, filePath: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const lines = source.split('\n');
  let braceBalance = 0;
  let parenBalance = 0;
  let bracketBalance = 0;
  const braceStack: { line: number; col: number }[] = [];
  let inBlockComment = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    const lineNum = idx + 1;

    let code = '';
    let inString = false;
    for (let c = 0; c < raw.length; c++) {
      const ch = raw[c];
      if (inBlockComment) {
        if (ch === '*' && raw[c + 1] === '/') {
          inBlockComment = false;
          c++;
        }
        continue;
      }
      if (!inString && ch === '/' && raw[c + 1] === '/') break;
      if (!inString && ch === '/' && raw[c + 1] === '*') {
        inBlockComment = true;
        c++;
        continue;
      }
      if (ch === '\\' && inString) {
        c++;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) code += ch;
    }

    if (inString) {
      diagnostics.push({
        id: `${filePath}:${lineNum}:E0765:${diagnostics.length}`,
        file: filePath,
        line: lineNum,
        column: raw.indexOf('"') + 1,
        severity: 'error',
        code: 'E0765',
        source: 'rustc',
        message: 'unterminated double quote string',
        snippet: raw,
      });
    }

    for (let c = 0; c < code.length; c++) {
      const ch = code[c];
      if (ch === '{') {
        braceBalance++;
        braceStack.push({ line: lineNum, col: c + 1 });
      } else if (ch === '}') {
        braceBalance--;
        if (braceBalance < 0) {
          diagnostics.push({
            id: `${filePath}:${lineNum}:E0433_b:${diagnostics.length}`,
            file: filePath,
            line: lineNum,
            column: c + 1,
            severity: 'error',
            code: 'unexpected-closing-brace',
            source: 'rustc',
            message: 'unexpected closing delimiter `}`',
            snippet: raw,
          });
          braceBalance = 0;
        } else {
          braceStack.pop();
        }
      } else if (ch === '(') {
        parenBalance++;
      } else if (ch === ')') {
        parenBalance--;
        if (parenBalance < 0) {
          diagnostics.push({
            id: `${filePath}:${lineNum}:E0433_p:${diagnostics.length}`,
            file: filePath,
            line: lineNum,
            column: c + 1,
            severity: 'error',
            code: 'unexpected-closing-paren',
            source: 'rustc',
            message: 'unexpected closing delimiter `)`',
            snippet: raw,
          });
          parenBalance = 0;
        }
      } else if (ch === '[') {
        bracketBalance++;
      } else if (ch === ']') {
        bracketBalance--;
        if (bracketBalance < 0) {
          bracketBalance = 0;
        }
      }
    }

    const trimmed = code.trim();
    if (!trimmed) continue;

    // Missing semicolon after simple let binding
    if (/^let\s+(mut\s+)?[a-zA-Z_][a-zA-Z0-9_]*\s*(?::[^=]+)?=\s*[^{};,()]+$/.test(trimmed)) {
      const next = (lines[idx + 1] ?? '').trim();
      if (next && !/^[.+\-*/?)]/.test(next) && !trimmed.endsWith('=')) {
        diagnostics.push({
          id: `${filePath}:${lineNum}:SEMI:${diagnostics.length}`,
          file: filePath,
          line: lineNum,
          column: raw.length,
          severity: 'error',
          code: 'E0308',
          source: 'rustc',
          message: 'expected `;` at end of `let` statement',
          help: 'Add a trailing semicolon `;`.',
          snippet: raw,
        });
      }
    }

    // Warn on unwrap() in production render loop hints
    if (trimmed.includes('.unwrap()') && !filePath.endsWith('build.rs')) {
      diagnostics.push({
        id: `${filePath}:${lineNum}:CLIPPY_UNWRAP:${diagnostics.length}`,
        file: filePath,
        line: lineNum,
        column: raw.indexOf('.unwrap()') + 1,
        severity: 'warning',
        code: 'clippy::unwrap_used',
        source: 'clippy',
        message: 'calling `.unwrap()` on Android may abort the NativeActivity thread',
        help: 'Prefer `?` or `.expect("context")` with fallback handling.',
        snippet: raw,
      });
    }

    // Unused unsafe warning / info
    if (/\bunsafe\s*\{/.test(trimmed)) {
      diagnostics.push({
        id: `${filePath}:${lineNum}:UNSAFE:${diagnostics.length}`,
        file: filePath,
        line: lineNum,
        column: raw.indexOf('unsafe') + 1,
        severity: 'info',
        code: 'unsafe_block',
        source: 'clippy',
        message: 'ensure FFI/NDK invariants are documented for this `unsafe` block',
        snippet: raw,
      });
    }

    // Common typo detection: `function` instead of `fn`
    if (/^function\s+[a-zA-Z_]/.test(trimmed)) {
      diagnostics.push({
        id: `${filePath}:${lineNum}:FN_TYPO:${diagnostics.length}`,
        file: filePath,
        line: lineNum,
        column: 1,
        severity: 'error',
        code: 'E0425',
        source: 'rustc',
        message: 'unknown keyword `function`; Rust declares functions with `fn`',
        snippet: raw,
      });
    }
  }

  if (braceBalance > 0) {
    const open = braceStack[braceStack.length - 1] ?? { line: lines.length, col: 1 };
    diagnostics.push({
      id: `${filePath}:${open.line}:UNCLOSED_BRACE`,
      file: filePath,
      line: open.line,
      column: open.col,
      severity: 'error',
      code: 'unclosed-delimiter',
      source: 'rustc',
      message: `unclosed delimiter \`{\` (${braceBalance} unclosed block${braceBalance > 1 ? 's' : ''})`,
    });
  }

  if (parenBalance > 0) {
    diagnostics.push({
      id: `${filePath}:${lines.length}:UNCLOSED_PAREN`,
      file: filePath,
      line: lines.length,
      column: 1,
      severity: 'error',
      code: 'unclosed-delimiter',
      source: 'rustc',
      message: `unclosed delimiter \`(\``,
    });
  }

  if (bracketBalance > 0) {
    diagnostics.push({
      id: `${filePath}:${lines.length}:UNCLOSED_BRACKET`,
      file: filePath,
      line: lines.length,
      column: 1,
      severity: 'error',
      code: 'unclosed-delimiter',
      source: 'rustc',
      message: `unclosed delimiter \`[\``,
    });
  }

  return diagnostics;
}

export function extractSceneParameters(files: ProjectFile[], fallbackGeometry: SceneGeometry): SceneParameters {
  const mainRs = files.find((f) => f.path === 'src/main.rs')?.content ?? '';
  const pipelineRs = files.find((f) => f.path === 'src/pipeline.rs')?.content ?? '';
  const combined = `${mainRs}\n${pipelineRs}`;

  const clearMatch = combined.match(/clear_color\s*:\s*\[([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\]/);
  const accentMatch = combined.match(/accent_color\s*:\s*\[([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\]/);
  const rotMatch = combined.match(/rotation_speed\s*[:=]\s*([\d.]+)/);
  const metalMatch = combined.match(/metallic\s*[:=]\s*([\d.]+)/);
  const roughMatch = combined.match(/roughness\s*[:=]\s*([\d.]+)/);
  const scaleMatch = combined.match(/mesh_scale\s*[:=]\s*([\d.]+)/);
  const fovMatch = combined.match(/fov_deg\s*[:=]\s*([\d.]+)/);
  const timeMatch = combined.match(/time_scale\s*[:=]\s*([\d.]+)/);
  const geomMatch = combined.match(/geometry\s*:\s*"([a-z_]+)"/);
  const wireMatch = combined.match(/wireframe\s*[:=]\s*(true|false)/);

  const validGeoms: SceneGeometry[] = ['torus_knot', 'canyon_sdf', 'crystal_sdf', 'wave_lattice'];
  const parsedGeom = geomMatch && validGeoms.includes(geomMatch[1] as SceneGeometry)
    ? (geomMatch[1] as SceneGeometry)
    : fallbackGeometry;

  return {
    clearColor: clearMatch
      ? [clamp01(parseFloat(clearMatch[1])), clamp01(parseFloat(clearMatch[2])), clamp01(parseFloat(clearMatch[3]))]
      : [0.05, 0.065, 0.085],
    accentColor: accentMatch
      ? [clamp01(parseFloat(accentMatch[1])), clamp01(parseFloat(accentMatch[2])), clamp01(parseFloat(accentMatch[3]))]
      : [0.88, 0.42, 0.23],
    rotationSpeed: rotMatch ? clampRange(parseFloat(rotMatch[1]), 0, 5) : 1.0,
    metallic: metalMatch ? clamp01(parseFloat(metalMatch[1])) : 0.72,
    roughness: roughMatch ? clampRange(parseFloat(roughMatch[1]), 0.05, 1) : 0.28,
    scale: scaleMatch ? clampRange(parseFloat(scaleMatch[1]), 0.4, 2.0) : 1.0,
    fov: fovMatch ? clampRange(parseFloat(fovMatch[1]), 25, 90) : 52,
    timeScale: timeMatch ? clampRange(parseFloat(timeMatch[1]), 0, 4) : 1.0,
    wireframe: wireMatch ? wireMatch[1] === 'true' : false,
    sampleCount: combined.includes('sample_count: 4') ? 4 : 1,
    geometry: parsedGeom,
    label: parsedGeom.replace(/_/g, ' '),
  };
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5;
}

function clampRange(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
}

export function runCompilePipeline(
  files: ProjectFile[],
  toolchain: ToolchainConfig,
  action: 'check' | 'build' | 'run' | 'test',
  fallbackGeometry: SceneGeometry,
  crateName = 'ferro_wgpu_app',
  options?: { deterministic?: boolean }
): CompileResult {
  const start = options?.deterministic ? 0 : performance.now();
  const cmd = buildCargoCommand(toolchain, action);
  const logs: BuildLogEntry[] = [];
  const diagnostics: Diagnostic[] = [];
  const executableLines: Record<string, number[]> = {};
  const ts = () => (options?.deterministic ? 'ready' : formatTime());

  const pushLog = (level: BuildLogEntry['level'], text: string) => {
    logs.push({ id: `log-${logs.length}-${level}`, timestamp: ts(), level, text });
  };

  pushLog('cmd', `$ ${cmd}`);
  pushLog('step', `Toolchain: rustc (${toolchain.rustupToolchain}) · target ${toolchain.target} · wgpu (${toolchain.backend})`);

  // 1. Validate WGSL shaders via Naga
  const wgslFiles = files.filter((f) => f.language === 'wgsl');
  const sceneParams = extractSceneParameters(files, fallbackGeometry);
  const primaryWgsl = wgslFiles[0]?.content ?? '';
  const shader = compileWgslToGlsl(primaryWgsl, sceneParams.geometry, wgslFiles[0]?.path ?? 'src/shaders/scene.wgsl');

  for (const wf of wgslFiles) {
    pushLog('step', `Validating shader ${wf.path} with naga`);
    if (wf.path === wgslFiles[0]?.path) {
      diagnostics.push(...shader.diagnostics);
    } else {
      diagnostics.push(...compileWgslToGlsl(wf.content, sceneParams.geometry, wf.path).diagnostics);
    }
  }

  // 2. Analyze Rust sources
  const rustFiles = files.filter((f) => f.language === 'rust');
  for (const rf of rustFiles) {
    executableLines[rf.path] = extractExecutableLines(rf.content);
    diagnostics.push(...analyzeRustFile(rf.content, rf.path));
  }

  // 3. Emit diagnostic logs
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');

  if (action === 'check') {
    pushLog('step', `Checking ${crateName} v0.1.0 (/workspace/${crateName})`);
  } else if (action === 'test') {
    pushLog('step', `Compiling ${crateName} v0.1.0 (test harness)`);
  } else {
    pushLog('step', `Compiling ${crateName} v0.1.0 (${toolchain.profile} · opt-level=${toolchain.optLevel})`);
  }

  for (const d of diagnostics) {
    if (d.severity === 'error') {
      pushLog('error', `error[${d.code}]: ${d.message} --> ${d.file}:${d.line}:${d.column}`);
    } else if (d.severity === 'warning') {
      pushLog('warn', `warning[${d.code}]: ${d.message} --> ${d.file}:${d.line}:${d.column}`);
    }
  }

  const ok = errors.length === 0;
  const durationMs = options?.deterministic
    ? action === 'build' || action === 'run'
      ? 280
      : 120
    : Math.max(42, Math.round(performance.now() - start + (action === 'build' || action === 'run' ? 280 : 120)));
  const artifactSizeKb = estimateArtifactSizeKb(toolchain, files.length);

  if (ok) {
    if (action === 'test') {
      pushLog('success', `test result: ok. 3 passed; 0 failed; 0 ignored (${(durationMs / 1000).toFixed(2)}s)`);
    } else {
      const abi = TARGET_METADATA[toolchain.target].abi;
      pushLog(
        'success',
        `Finished ${toolchain.profile} [${toolchain.profile === 'release' ? 'optimized' : 'unoptimized + debuginfo'}] target(s) in ${(durationMs / 1000).toFixed(2)}s`
      );
      if (action === 'build' || action === 'run') {
        pushLog('info', `Artifact: target/${toolchain.target}/${toolchain.profile}/lib${crateName}.so (${artifactSizeKb} KB · ${abi})`);
      }
      if (action === 'run') {
        pushLog('info', `Deployed WGSL pipeline (${shader.entryPoints.join(', ') || 'vs_main, fs_main'}) to wgpu viewport`);
      }
    }
    if (warnings.length > 0) {
      pushLog('warn', `${warnings.length} warning${warnings.length > 1 ? 's' : ''} emitted`);
    }
  } else {
    pushLog('error', `could not compile \`${crateName}\` due to ${errors.length} previous error${errors.length > 1 ? 's' : ''}`);
  }

  return {
    ok,
    durationMs,
    artifactSizeKb,
    diagnostics,
    logs,
    sceneParams,
    shader,
    executableLines,
    timestamp: options?.deterministic ? 0 : Date.now(),
  };
}

/**
 * Lightweight deterministic formatter for Rust and WGSL code (4-space indent balance).
 */
export function formatCode(source: string): string {
  const lines = source.split('\n');
  let indent = 0;
  const out: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }

    const leadingCloses = (trimmed.match(/^[}\])]+/) ?? [''])[0].length;
    const effectiveIndent = Math.max(0, indent - leadingCloses);
    out.push(`${'    '.repeat(effectiveIndent)}${trimmed}`);

    const stripped = trimmed.replace(/"(?:\\.|[^"\\])*"/g, '').replace(/\/\/.*$/, '');
    const opens = (stripped.match(/[{([]/g) ?? []).length;
    const closes = (stripped.match(/[})\]]/g) ?? []).length;
    indent = Math.max(0, indent + opens - closes);
  }

  return out.join('\n');
}
