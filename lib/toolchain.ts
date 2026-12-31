import { AndroidTargetTriple, ProjectFile, ToolchainConfig } from './types';

export const DEFAULT_TOOLCHAIN: ToolchainConfig = {
  target: 'aarch64-linux-android',
  apiLevel: 31,
  profile: 'debug',
  backend: 'vulkan',
  optLevel: '1',
  ndkHome: '$ANDROID_HOME/ndk/27.1.12297006',
  rustupToolchain: 'stable',
  stripSymbols: false,
  validationLayers: true,
  extraFeatures: ['android-native-activity', 'wgpu-vulkan'],
  linkTimeOptimization: false,
  companionEndpoint: '',
};

export const TARGET_METADATA: Record<
  AndroidTargetTriple,
  { label: string; abi: string; arch: string; clangPrefix: string }
> = {
  'aarch64-linux-android': {
    label: 'ARM64 (v8a)',
    abi: 'arm64-v8a',
    arch: 'ARM64',
    clangPrefix: 'aarch64-linux-android',
  },
  'armv7-linux-androideabi': {
    label: 'ARMv7 (32-bit)',
    abi: 'armeabi-v7a',
    arch: 'ARM32',
    clangPrefix: 'armv7a-linux-androideabi',
  },
  'x86_64-linux-android': {
    label: 'x86_64 Emulator',
    abi: 'x86_64',
    arch: 'x86_64',
    clangPrefix: 'x86_64-linux-android',
  },
  'wasm32-unknown-unknown': {
    label: 'WebAssembly Preview',
    abi: 'wasm32',
    arch: 'WASM',
    clangPrefix: 'wasm32-unknown-unknown',
  },
};

export function buildCargoCommand(config: ToolchainConfig, action: 'check' | 'build' | 'run' | 'test'): string {
  const rustupPrefix =
    config.rustupToolchain === 'stable' ? 'cargo' : `cargo +${config.rustupToolchain}`;

  const featuresFlag =
    config.extraFeatures.length > 0 ? ` --features "${config.extraFeatures.join(',')}"` : '';
  const profileFlag = config.profile === 'release' ? ' --release' : '';

  if (action === 'test') {
    return `${rustupPrefix} test${featuresFlag}`;
  }

  if (config.target === 'wasm32-unknown-unknown') {
    return `${rustupPrefix} ${action} --target wasm32-unknown-unknown${profileFlag}${featuresFlag}`;
  }

  const abi = TARGET_METADATA[config.target].abi;
  if (action === 'run') {
    return `${rustupPrefix} ndk -t ${abi} -p ${config.apiLevel} -- build${profileFlag}${featuresFlag} && adb shell am start -n dev.ferroide.app/android.app.NativeActivity`;
  }
  return `${rustupPrefix} ndk -t ${abi} -p ${config.apiLevel} -- ${action}${profileFlag}${featuresFlag}`;
}

export function generateRustflags(config: ToolchainConfig): string {
  const flags: string[] = [`-C opt-level=${config.optLevel}`];
  if (config.stripSymbols) flags.push('-C strip=symbols');
  if (config.linkTimeOptimization) flags.push('-C lto=fat');
  if (config.backend === 'vulkan') flags.push('--cfg wgpu_backend="vulkan"');
  if (config.backend === 'gles') flags.push('--cfg wgpu_backend="gles"');
  if (config.validationLayers) flags.push('--cfg debug_assertions');
  return flags.join(' ');
}

export function generateTermuxSetupScript(config: ToolchainConfig): string {
  const meta = TARGET_METADATA[config.target];
  const linkerEnv =
    config.target === 'wasm32-unknown-unknown'
      ? '# WebAssembly target requires no Android NDK linker'
      : `export ANDROID_NDK_HOME="${config.ndkHome}"
export CC_${config.target.replace(/-/g, '_')}="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/${meta.clangPrefix}${config.apiLevel}-clang"
export CARGO_TARGET_${config.target.replace(/-/g, '_').toUpperCase()}_LINKER="$CC_${config.target.replace(/-/g, '_')}"`;

  return `#!/usr/bin/env bash
# FerroIDE local Android toolchain setup script
set -euo pipefail

# 1. Install Rust toolchain and Android target (Termux / Linux host)
rustup toolchain install ${config.rustupToolchain}
rustup target add ${config.target}
cargo install cargo-ndk naga-cli --locked

# 2. Export linker and compiler flags
${linkerEnv}
export RUSTFLAGS="${generateRustflags(config)}"

# 3. Validate WGSL shaders before compiling Rust binary
naga src/shaders/scene.wgsl

# 4. Build & deploy
${buildCargoCommand(config, 'build')}
`;
}

export function estimateArtifactSizeKb(config: ToolchainConfig, fileCount: number): number {
  let base = 4200 + fileCount * 115;
  if (config.profile === 'release') base *= 0.42;
  if (config.optLevel === 's' || config.optLevel === 'z') base *= 0.78;
  if (config.stripSymbols) base *= 0.62;
  if (config.linkTimeOptimization) base *= 0.85;
  if (config.target === 'wasm32-unknown-unknown') base *= 0.34;
  return Math.round(base);
}

export function serializeProjectBundle(
  projectName: string,
  files: ProjectFile[],
  toolchain: ToolchainConfig
): string {
  return JSON.stringify(
    {
      name: projectName,
      generatedBy: 'FerroIDE',
      exportedAt: new Date().toISOString(),
      toolchain,
      setupCommand: buildCargoCommand(toolchain, 'build'),
      files: files.map((f) => ({ path: f.path, language: f.language, content: f.content })),
    },
    null,
    2
  );
}
