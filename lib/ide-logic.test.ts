import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWgsl, compileWgslToGlsl, extractWgslColorHints } from './wgsl-compiler';
import { analyzeRustFile, extractSceneParameters, formatCode, runCompilePipeline } from './rust-analyzer';
import {
  createInitialDebugState,
  toggleBreakpoint,
  startDebugSession,
  stepDebugSession,
  evaluateWatchExpression,
} from './debugger-engine';
import { buildCargoCommand, DEFAULT_TOOLCHAIN, generateTermuxSetupScript } from './toolchain';
import { PROJECT_TEMPLATES } from './templates';

test('all starter templates compile cleanly with zero errors', () => {
  for (const tpl of PROJECT_TEMPLATES) {
    const result = runCompilePipeline(tpl.files, DEFAULT_TOOLCHAIN, 'build', tpl.geometry, tpl.crateName);
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    assert.equal(errors.length, 0, `Template ${tpl.id} had unexpected errors: ${JSON.stringify(errors)}`);
    assert.equal(result.ok, true);
    assert.equal(result.shader.ok, true);
    assert.ok(result.shader.glslFragment.includes('#version 300 es'));
  }
});

test('WGSL validator catches float typo and unclosed brace', () => {
  const broken = `
@fragment
fn fs_main() -> @location(0) vec4f {
    let x: float = 1.0;
    return vec4f(x, 0.0, 0.0, 1.0);
`;
  const res = validateWgsl(broken);
  assert.ok(res.diagnostics.some((d) => d.code === 'WGSL010'), 'Should flag `float`');
  assert.ok(res.diagnostics.some((d) => d.code === 'WGSL001'), 'Should flag unclosed brace');
});

test('WGSL color hint extractor reads edited base_color and frequency', () => {
  const src = `
@fragment
fn fs_main() -> @location(0) vec4f {
    let base_color = vec3f(0.12, 0.65, 0.88);
    let rim_color = vec3f(0.95, 0.45, 0.20);
    let frequency: f32 = 5.5;
    return vec4f(base_color, 1.0);
}
`;
  const hints = extractWgslColorHints(src);
  assert.deepEqual(hints.primary, [0.12, 0.65, 0.88]);
  assert.deepEqual(hints.secondary, [0.95, 0.45, 0.2]);
  assert.equal(hints.freq, 5.5);

  const compiled = compileWgslToGlsl(src, 'torus_knot');
  assert.equal(compiled.ok, true);
  assert.ok(compiled.glslFragment.includes('0.1200, 0.6500, 0.8800'));
});

test('Rust analyzer detects missing semicolon and function keyword typo', () => {
  const bad = `
function broken() {
    let value = 42
    let next = value + 1;
}
`;
  const diags = analyzeRustFile(bad, 'src/main.rs');
  assert.ok(diags.some((d) => d.code === 'E0425'), 'Should flag `function` keyword');
  assert.ok(diags.some((d) => d.code === 'E0308'), 'Should flag missing semicolon');
});

test('Rust formatter restores consistent 4-space indentation', () => {
  const messy = `fn main() {\nlet x = 1;\nif x > 0 {\nlet y = 2;\n}\n}`;
  const formatted = formatCode(messy);
  assert.equal(formatted, `fn main() {\n    let x = 1;\n    if x > 0 {\n        let y = 2;\n    }\n}`);
});

test('Debugger toggles breakpoints, starts paused, steps, and evaluates watches', () => {
  const init = createInitialDebugState();
  const bpAdded = toggleBreakpoint(init.breakpoints, 'src/main.rs', 40);
  assert.ok(bpAdded['src/main.rs'].includes(40));
  const bpRemoved = toggleBreakpoint(bpAdded, 'src/main.rs', 40);
  assert.ok(!bpRemoved['src/main.rs'].includes(40));

  const tpl = PROJECT_TEMPLATES[0];
  const params = extractSceneParameters(tpl.files, tpl.geometry);
  const exec = { 'src/main.rs': [20, 31, 35, 39, 44] };

  const paused = startDebugSession(init, exec, params, DEFAULT_TOOLCHAIN, 1.25);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.activeLine, 35);
  assert.ok(paused.callStack.length >= 3);
  assert.ok(paused.variables.length >= 6);

  const stepped = stepDebugSession(paused, exec, params, DEFAULT_TOOLCHAIN);
  assert.equal(stepped.activeLine, 39);
  assert.equal(stepped.stepCount, 1);
  assert.ok(evaluateWatchExpression('uniforms.time', stepped.variables).includes('f32'));
});

test('Toolchain builder produces accurate cargo ndk and Termux script output', () => {
  const cmd = buildCargoCommand(
    { ...DEFAULT_TOOLCHAIN, target: 'armv7-linux-androideabi', profile: 'release', apiLevel: 29 },
    'build'
  );
  assert.ok(cmd.includes('-t armeabi-v7a'));
  assert.ok(cmd.includes('-p 29'));
  assert.ok(cmd.includes('--release'));

  const script = generateTermuxSetupScript(DEFAULT_TOOLCHAIN);
  assert.ok(script.includes('aarch64-linux-android'));
  assert.ok(script.includes('naga src/shaders/scene.wgsl'));
});

test('ZIP archive builder produces valid PK header, central directory, and EOCD', async () => {
  const { buildZipArchive, crc32 } = await import('./zip-export');
  const bytes = buildZipArchive([
    { path: 'Cargo.toml', content: '[package]\nname = "demo"\n' },
    { path: 'src/main.rs', content: 'fn main() {}\n' },
  ]);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  const view = new DataView(bytes.buffer);
  const eocdSig = view.getUint32(bytes.length - 22, true);
  assert.equal(eocdSig, 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 12, true), 2);
  assert.notEqual(crc32(new TextEncoder().encode('hello')), 0);
});

test('APK manifest sync, Cargo.toml metadata sync, and uniform code writer work accurately', async () => {
  const {
    DEFAULT_APK_CONFIG,
    generateAndroidManifestXml,
    syncCargoTomlWithApk,
    generateApkBuildScript,
    applyUniformsToSource,
  } = await import('./apk-config');

  const manifest = generateAndroidManifestXml(
    { ...DEFAULT_APK_CONFIG, packageId: 'com.acme.rustgpu', appLabel: 'Acme GPU', orientation: 'landscape' },
    'acme_gpu'
  );
  assert.ok(manifest.includes('package="com.acme.rustgpu"'));
  assert.ok(manifest.includes('android:screenOrientation="landscape"'));
  assert.ok(manifest.includes('android:value="acme_gpu"'));

  const syncedCargo = syncCargoTomlWithApk(PROJECT_TEMPLATES[0].files[3].content, DEFAULT_APK_CONFIG);
  assert.ok(syncedCargo.includes('[package.metadata.android]'));
  assert.ok(syncedCargo.includes('min_sdk_version = 26'));

  const script = generateApkBuildScript(DEFAULT_APK_CONFIG, DEFAULT_TOOLCHAIN, 'ferro_torus');
  assert.ok(script.includes('cargo apk build'));
  assert.ok(script.includes('adb install -r'));

  const patched = applyUniformsToSource(PROJECT_TEMPLATES[0].files, {
    metallic: 0.91,
    roughness: 0.12,
    rotationSpeed: 2.3,
    scale: 1.25,
    accentColor: [0.22, 0.74, 0.55],
  });
  const mainRs = patched.find((f) => f.path === 'src/main.rs')?.content ?? '';
  assert.ok(mainRs.includes('metallic: 0.91'));
  assert.ok(mainRs.includes('roughness: 0.12'));
  assert.ok(mainRs.includes('rotation_speed: 2.30'));
});

test('Acode theme registry and global workspace search work accurately', async () => {
  const { ACODE_THEMES, getAcodeTheme, searchAcrossFiles } = await import('./themes');
  assert.ok(ACODE_THEMES.length >= 5);
  assert.equal(getAcodeTheme('acode-amoled').editorBg, '#000000');
  assert.equal(getAcodeTheme('unknown-id').id, 'acode-dark');

  const hits = searchAcrossFiles(PROJECT_TEMPLATES[0].files, 'torus_knot');
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].file, 'src/main.rs');
  assert.ok(hits[0].line > 0);
});
