import { ApkConfig, LogcatEntry, ToolchainConfig } from './types';

export const DEFAULT_APK_CONFIG: ApkConfig = {
  packageId: 'dev.ferroide.preview',
  appLabel: 'FerroIDE Preview',
  versionName: '0.1.0',
  versionCode: 1,
  minSdk: 26,
  targetSdk: 35,
  orientation: 'sensor',
  abis: ['arm64-v8a'],
  signingMode: 'debug',
  keystorePath: 'android/release.keystore',
  keystoreAlias: 'ferroide',
  fullscreen: false,
  keepScreenOn: true,
};

export function generateAndroidManifestXml(apk: ApkConfig, libName: string): string {
  const orientationAttr =
    apk.orientation === 'sensor' ? '' : `\n            android:screenOrientation="${apk.orientation}"`;
  const themeAttr = apk.fullscreen
    ? `\n        android:theme="@android:style/Theme.NoTitleBar.Fullscreen"`
    : '';
  const safeLabel = apk.appLabel.replace(/[<>&"]/g, '');
  const safePkg = apk.packageId.replace(/[^a-zA-Z0-9._]/g, '');

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${safePkg}"
    android:versionCode="${apk.versionCode}"
    android:versionName="${apk.versionName}">

    <uses-sdk
        android:minSdkVersion="${apk.minSdk}"
        android:targetSdkVersion="${apk.targetSdk}" />

    <uses-feature android:glEsVersion="0x00030002" android:required="true" />
    <uses-feature android:name="android.hardware.vulkan.level" android:version="1" android:required="false" />
    <uses-permission android:name="android.permission.INTERNET" />

    <application
        android:label="${safeLabel}"
        android:hasCode="false"
        android:hardwareAccelerated="true"${themeAttr}>
        <activity
            android:name="android.app.NativeActivity"
            android:exported="true"${orientationAttr}
            android:configChanges="orientation|keyboardHidden|screenSize|uiMode">
            <meta-data
                android:name="android.app.lib_name"
                android:value="${libName}" />
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;
}

export function generateCargoApkMetadata(apk: ApkConfig): string {
  const targetsList = apk.abis.map((a) => `"${a}"`).join(', ');
  return `[package.metadata.android]
package = "${apk.packageId}"
apk_label = "${apk.appLabel}"
version = "${apk.versionName}"
version_code = ${apk.versionCode}
build_targets = [${targetsList}]

[package.metadata.android.sdk]
min_sdk_version = ${apk.minSdk}
target_sdk_version = ${apk.targetSdk}
`;
}

export function syncCargoTomlWithApk(cargoToml: string, apk: ApkConfig): string {
  const metaBlock = generateCargoApkMetadata(apk);
  const existingIdx = cargoToml.indexOf('[package.metadata.android]');
  if (existingIdx !== -1) {
    const afterIdx = cargoToml.indexOf('\n[profile.', existingIdx);
    const tail = afterIdx !== -1 ? cargoToml.slice(afterIdx) : '';
    return `${cargoToml.slice(0, existingIdx).trimEnd()}\n\n${metaBlock.trimEnd()}\n${tail}`;
  }
  return `${cargoToml.trimEnd()}\n\n${metaBlock}`;
}

export function generateApkBuildScript(apk: ApkConfig, toolchain: ToolchainConfig, crateName: string): string {
  const releaseFlag = toolchain.profile === 'release' ? ' --release' : '';
  const signBlock =
    apk.signingMode === 'release-keystore'
      ? `apksigner sign --ks "${apk.keystorePath}" --ks-key-alias "${apk.keystoreAlias}" "$APK_OUT"`
      : `echo "Signed with Android debug keystore"`;

  return `#!/usr/bin/env bash
# FerroIDE APK Build & Install Script
set -euo pipefail

export ANDROID_NDK_HOME="${toolchain.ndkHome}"
PKG_ID="${apk.packageId}"
APK_OUT="target/${toolchain.profile}/apk/${crateName}.apk"

echo "[1/4] Validating WGSL shaders..."
naga src/shaders/scene.wgsl

echo "[2/4] Building APK for ${apk.abis.join(', ')} (API ${apk.minSdk}-${apk.targetSdk})..."
cargo apk build${releaseFlag} --lib

echo "[3/4] Signing artifact..."
${signBlock}

echo "[4/4] Installing over ADB & opening NativeActivity..."
adb install -r "$APK_OUT"
adb shell am start -n "$PKG_ID/android.app.NativeActivity"
adb logcat -c
adb logcat -s RustStdoutStderr:V wgpu_core:I FerroIDE:V
`;
}

export function generateLogcatEntries(
  apk: ApkConfig,
  toolchain: ToolchainConfig,
  crateName: string,
  compileOk: boolean,
  errorCount: number,
  geometry: string
): LogcatEntry[] {
  const now = new Date().toTimeString().slice(0, 8);
  const base: LogcatEntry[] = [
    {
      id: 'lc-1',
      time: `${now}.104`,
      level: 'I',
      tag: 'ActivityTaskManager',
      message: `START u0 {cmp=${apk.packageId}/android.app.NativeActivity}`,
    },
    {
      id: 'lc-2',
      time: `${now}.142`,
      level: 'D',
      tag: 'NativeActivity',
      message: `Loaded lib${crateName}.so (${toolchain.target}, API ${apk.targetSdk})`,
    },
    {
      id: 'lc-3',
      time: `${now}.188`,
      level: 'I',
      tag: 'wgpu_hal',
      message: `Initialized ${toolchain.backend.toUpperCase()} surface adapter · validation=${toolchain.validationLayers}`,
    },
  ];

  if (compileOk) {
    base.push(
      {
        id: 'lc-4',
        time: `${now}.215`,
        level: 'I',
        tag: 'FerroIDE',
        message: `Pipeline created for ${geometry} (vs_main / fs_main)`,
      },
      {
        id: 'lc-5',
        time: `${now}.249`,
        level: 'V',
        tag: 'Choreographer',
        message: `First swapchain frame presented (${apk.abis.join(', ')})`,
      }
    );
  } else {
    base.push(
      {
        id: 'lc-4',
        time: `${now}.204`,
        level: 'W',
        tag: 'naga',
        message: `Shader/Rust compile blocked deployment (${errorCount} error${errorCount > 1 ? 's' : ''})`,
      },
      {
        id: 'lc-5',
        time: `${now}.211`,
        level: 'E',
        tag: 'RustStdoutStderr',
        message: `Aborting NativeActivity hot-reload — retaining last valid pipeline`,
      }
    );
  }

  return base;
}

export function applyUniformsToSource(
  files: { path: string; language: string; content: string }[],
  patch: {
    metallic: number;
    roughness: number;
    rotationSpeed: number;
    scale: number;
    accentColor?: [number, number, number];
  }
): { path: string; language: string; content: string }[] {
  return files.map((file) => {
    if (file.path === 'src/main.rs') {
      let next = file.content;
      next = next.replace(/(metallic\s*:\s*)[\d.]+/, `$1${patch.metallic.toFixed(2)}`);
      next = next.replace(/(roughness\s*:\s*)[\d.]+/, `$1${patch.roughness.toFixed(2)}`);
      next = next.replace(/(rotation_speed\s*:\s*)[\d.]+/, `$1${patch.rotationSpeed.toFixed(2)}`);
      next = next.replace(/(mesh_scale\s*:\s*)[\d.]+/, `$1${patch.scale.toFixed(2)}`);
      if (patch.accentColor) {
        next = next.replace(
          /(accent_color\s*:\s*\[)[\d.,\s]+(\])/,
          `$1${patch.accentColor.map((v) => v.toFixed(2)).join(', ')}$2`
        );
      }
      return { ...file, content: next };
    }
    if (file.path === 'src/shaders/scene.wgsl' && patch.accentColor) {
      const next = file.content.replace(
        /((?:base_color|albedo|primary_color)\s*=\s*vec3f?\s*\()[\d.,\s]+(\))/,
        `$1${patch.accentColor.map((v) => v.toFixed(2)).join(', ')}$2`
      );
      return { ...file, content: next };
    }
    return file;
  });
}
