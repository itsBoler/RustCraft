'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Smartphone,
  RefreshCw,
  Terminal,
  Package,
  FileArchive,
  RefreshCcw,
} from 'lucide-react';
import {
  AndroidTargetTriple,
  ApkConfig,
  CargoProfile,
  OptLevel,
  ProjectFile,
  ToolchainConfig,
  WgpuBackend,
} from '@/lib/types';
import {
  buildCargoCommand,
  estimateArtifactSizeKb,
  generateRustflags,
  generateTermuxSetupScript,
  serializeProjectBundle,
  TARGET_METADATA,
} from '@/lib/toolchain';
import { generateApkBuildScript } from '@/lib/apk-config';
import { buildZipArchive } from '@/lib/zip-export';
import { usePWAInstall } from '@/hooks/use-pwa-install';
import {
  copyTextNativeOrWeb,
  downloadBytesNativeOrWeb,
  downloadTextNativeOrWeb,
  getNativeDeviceInfo,
  NativeDeviceInfo,
  openTermuxNative,
} from '@/lib/native-bridge';

interface ToolchainViewProps {
  projectName: string;
  crateName: string;
  files: ProjectFile[];
  config: ToolchainConfig;
  apkConfig: ApkConfig;
  onChange: (next: ToolchainConfig) => void;
  onApkChange: (next: ApkConfig) => void;
  onSyncApkToFiles: () => void;
  onTriggerBuild: () => void;
}

const FEATURE_OPTIONS = [
  'android-native-activity',
  'wgpu-vulkan',
  'wgpu-gles',
  'spirv-opt',
  'profile-tracy',
];

const ABI_OPTIONS: ApkConfig['abis'][number][] = ['arm64-v8a', 'armeabi-v7a', 'x86_64'];

export function ToolchainView({
  projectName,
  crateName,
  files,
  config,
  apkConfig,
  onChange,
  onApkChange,
  onSyncApkToFiles,
  onTriggerBuild,
}: ToolchainViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [synced, setSynced] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<NativeDeviceInfo | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setDeviceInfo(getNativeDeviceInfo());
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const buildCmd = buildCargoCommand(config, 'build');
  const rustflags = generateRustflags(config);
  const setupScript = generateTermuxSetupScript(config);
  const apkScript = generateApkBuildScript(apkConfig, config, crateName);
  const estSizeKb = estimateArtifactSizeKb(config, files.length);

  const copyText = async (key: string, text: string) => {
    const ok = await copyTextNativeOrWeb(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      setCopiedKey(null);
    }
  };

  const handleDownloadZip = () => {
    const zipEntries = [
      ...files.map((f) => ({ path: `${crateName}/${f.path}`, content: f.content })),
      { path: `${crateName}/build-apk.sh`, content: apkScript },
      { path: `${crateName}/setup-android-rust.sh`, content: setupScript },
    ];
    const zipBytes = buildZipArchive(zipEntries);
    downloadBytesNativeOrWeb(`${crateName}-android-wgpu.zip`, zipBytes, 'application/zip');
  };

  const toggleFeature = (feat: string) => {
    const exists = config.extraFeatures.includes(feat);
    const next = exists
      ? config.extraFeatures.filter((f) => f !== feat)
      : [...config.extraFeatures, feat];
    onChange({ ...config, extraFeatures: next });
  };

  const toggleAbi = (abi: ApkConfig['abis'][number]) => {
    const exists = apkConfig.abis.includes(abi);
    if (exists && apkConfig.abis.length === 1) return; // keep at least 1 ABI
    const next = exists ? apkConfig.abis.filter((a) => a !== abi) : [...apkConfig.abis, abi];
    onApkChange({ ...apkConfig, abis: next });
  };

  const handleSync = () => {
    onSyncApkToFiles();
    setSynced(true);
    window.setTimeout(() => setSynced(false), 1800);
  };

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6 pb-8"
      style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text)' }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b"
          style={{ borderColor: 'var(--acode-border)' }}
        >
          <div>
            <h1 className="font-display text-xl font-semibold">APK Packaging &amp; Local Toolchain</h1>
            <p className="text-xs mt-1" style={{ color: 'var(--acode-text-secondary)' }}>
              Configure Android APK metadata, NDK targets, Cargo flags, and export a ready-to-build ZIP bundle.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--acode-primary)',
                  borderColor: 'var(--acode-border)',
                  color: 'var(--acode-text)',
                }}
              >
                <Smartphone className="w-3.5 h-3.5" style={{ color: 'var(--acode-active)' }} />
                Install App
              </button>
            )}
            {!isInstalled && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide((s) => !s)}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--acode-primary)',
                  borderColor: 'var(--acode-border)',
                  color: 'var(--acode-text)',
                }}
              >
                <Smartphone className="w-3.5 h-3.5" style={{ color: 'var(--acode-active)' }} />
                Install App
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-medium whitespace-nowrap"
              style={{
                backgroundColor: 'var(--acode-primary)',
                borderColor: 'var(--acode-border)',
                color: 'var(--acode-text)',
              }}
            >
              <FileArchive className="w-3.5 h-3.5" style={{ color: 'var(--acode-active)' }} />
              Download .zip
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextNativeOrWeb(
                  `${crateName}-ferroide.json`,
                  serializeProjectBundle(projectName, files, config),
                  'application/json'
                )
              }
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border text-xs font-medium whitespace-nowrap"
              style={{
                backgroundColor: 'var(--acode-primary)',
                borderColor: 'var(--acode-border)',
                color: 'var(--acode-text-secondary)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={onTriggerBuild}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap"
              style={{
                backgroundColor: 'var(--acode-active)',
                color: 'var(--acode-active-text)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Compile Now
            </button>
          </div>
        </div>

        {showIOSGuide && (
          <div
            className="p-4 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--acode-active-soft)',
              borderColor: 'var(--acode-active)',
              color: 'var(--acode-text)',
            }}
          >
            Open your browser Share menu and choose <span className="font-semibold">Add to Home Screen</span> to launch FerroIDE standalone.
          </div>
        )}

        {deviceInfo && (
          <div
            className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--acode-primary)',
              borderColor: 'var(--acode-border)',
            }}
          >
            <div className="flex items-start gap-3 min-w-0">
              <Smartphone className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--acode-active)' }} />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold truncate">
                  {deviceInfo.manufacturer} {deviceInfo.model} · Android {deviceInfo.release} (API {deviceInfo.sdkInt})
                </p>
                <p className="text-[11px] editor-font truncate" style={{ color: 'var(--acode-text-secondary)' }}>
                  ABI: {deviceInfo.primaryAbi} · Local Kotlin APK v{deviceInfo.appVersion}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openTermuxNative()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--acode-active-soft)',
                color: 'var(--acode-active)',
              }}
            >
              <Terminal className="w-3.5 h-3.5" />
              Open Termux
            </button>
          </div>
        )}

        {/* APK Packaging & Manifest Config */}
        <div
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--acode-primary)',
            borderColor: 'var(--acode-border)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4" style={{ color: 'var(--acode-active)' }} />
              <h2 className="text-sm font-semibold">Android APK Manifest &amp; Signing</h2>
            </div>
            <button
              type="button"
              onClick={handleSync}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: 'var(--acode-active-soft)',
                color: 'var(--acode-active)',
              }}
            >
              {synced ? <Check className="w-3.5 h-3.5" /> : <RefreshCcw className="w-3.5 h-3.5" />}
              {synced ? 'Synced to Manifest & Cargo.toml' : 'Sync to Project Files'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Package ID</span>
              <input
                type="text"
                value={apkConfig.packageId}
                onChange={(e) => onApkChange({ ...apkConfig, packageId: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              />
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>App label</span>
              <input
                type="text"
                value={apkConfig.appLabel}
                onChange={(e) => onApkChange({ ...apkConfig, appLabel: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Version name</span>
              <input
                type="text"
                value={apkConfig.versionName}
                onChange={(e) => onApkChange({ ...apkConfig, versionName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Version code</span>
              <input
                type="number"
                min={1}
                value={apkConfig.versionCode}
                onChange={(e) => onApkChange({ ...apkConfig, versionCode: Math.max(1, Number(e.target.value) || 1) })}
                className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>minSdk / targetSdk</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={21}
                  max={35}
                  value={apkConfig.minSdk}
                  onChange={(e) => onApkChange({ ...apkConfig, minSdk: Number(e.target.value) || 26 })}
                  aria-label="Minimum Android SDK"
                  className="w-full h-10 px-2.5 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                />
                <input
                  type="number"
                  min={26}
                  max={36}
                  value={apkConfig.targetSdk}
                  onChange={(e) => onApkChange({ ...apkConfig, targetSdk: Number(e.target.value) || 35 })}
                  aria-label="Target Android SDK"
                  className="w-full h-10 px-2.5 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                />
              </div>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Orientation</span>
              <select
                value={apkConfig.orientation}
                onChange={(e) =>
                  onApkChange({ ...apkConfig, orientation: e.target.value as ApkConfig['orientation'] })
                }
                className="w-full h-10 px-3 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              >
                <option value="sensor">Auto Sensor</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="space-y-2">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Bundled APK ABIs</span>
              <div className="flex flex-wrap gap-1.5">
                {ABI_OPTIONS.map((abi) => {
                  const active = apkConfig.abis.includes(abi);
                  return (
                    <button
                      key={abi}
                      type="button"
                      onClick={() => toggleAbi(abi)}
                      className="px-3 py-2 min-h-[38px] rounded-md editor-font text-xs transition-colors border"
                      style={{
                        backgroundColor: active ? 'var(--acode-active-soft)' : 'var(--acode-bg)',
                        color: active ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
                        borderColor: active ? 'var(--acode-active)' : 'var(--acode-border)',
                      }}
                    >
                      {abi}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 md:pt-5">
              <select
                aria-label="APK Signing Mode"
                value={apkConfig.signingMode}
                onChange={(e) =>
                  onApkChange({ ...apkConfig, signingMode: e.target.value as ApkConfig['signingMode'] })
                }
                className="h-10 px-3 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              >
                <option value="debug">Debug keystore</option>
                <option value="release-keystore">Release keystore</option>
              </select>
              <label
                className="flex items-center gap-2 px-3 h-10 rounded-lg border text-xs cursor-pointer"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              >
                <input
                  type="checkbox"
                  checked={apkConfig.fullscreen}
                  onChange={(e) => onApkChange({ ...apkConfig, fullscreen: e.target.checked })}
                  style={{ accentColor: 'var(--acode-active)' }}
                />
                <span>Fullscreen APK</span>
              </label>
            </div>
          </div>
        </div>

        {/* Toolchain Configuration Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--acode-primary)', borderColor: 'var(--acode-border)' }}
          >
            <h2 className="text-sm font-semibold">Target ABI &amp; Graphics Backend</h2>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-target">
                Rust target triple
              </label>
              <select
                id="tc-target"
                value={config.target}
                onChange={(e) => onChange({ ...config, target: e.target.value as AndroidTargetTriple })}
                className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              >
                {(Object.keys(TARGET_METADATA) as AndroidTargetTriple[]).map((triple) => (
                  <option key={triple} value={triple}>
                    {triple} ({TARGET_METADATA[triple].label})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-api">
                  Android API level
                </label>
                <select
                  id="tc-api"
                  value={config.apiLevel}
                  onChange={(e) => onChange({ ...config, apiLevel: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                >
                  {[26, 28, 29, 30, 31, 33, 34, 35].map((api) => (
                    <option key={api} value={api}>
                      API {api}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-backend">
                  wgpu backend
                </label>
                <select
                  id="tc-backend"
                  value={config.backend}
                  onChange={(e) => onChange({ ...config, backend: e.target.value as WgpuBackend })}
                  className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                >
                  <option value="vulkan">Vulkan 1.3</option>
                  <option value="gles">OpenGL ES 3.2</option>
                  <option value="webgpu">WebGPU</option>
                  <option value="auto">Auto Select</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-ndk">
                Local ANDROID_NDK_HOME path
              </label>
              <input
                id="tc-ndk"
                type="text"
                value={config.ndkHome}
                onChange={(e) => onChange({ ...config, ndkHome: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
              />
            </div>
          </div>

          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--acode-primary)', borderColor: 'var(--acode-border)' }}
          >
            <h2 className="text-sm font-semibold">Cargo Profile &amp; Optimization</h2>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-channel">
                  Channel
                </label>
                <select
                  id="tc-channel"
                  value={config.rustupToolchain}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      rustupToolchain: e.target.value as 'stable' | 'beta' | 'nightly',
                    })
                  }
                  className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                >
                  <option value="stable">stable</option>
                  <option value="beta">beta</option>
                  <option value="nightly">nightly</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-profile">
                  Profile
                </label>
                <select
                  id="tc-profile"
                  value={config.profile}
                  onChange={(e) => onChange({ ...config, profile: e.target.value as CargoProfile })}
                  className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                >
                  <option value="debug">debug</option>
                  <option value="release">release</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="tc-opt">
                  opt-level
                </label>
                <select
                  id="tc-opt"
                  value={config.optLevel}
                  onChange={(e) => onChange({ ...config, optLevel: e.target.value as OptLevel })}
                  className="w-full h-10 px-3 rounded-lg border editor-font text-xs outline-none"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                >
                  {['0', '1', '2', '3', 's', 'z'].map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {[
                { key: 'validationLayers', label: 'Validation layers' },
                { key: 'stripSymbols', label: 'Strip symbols' },
                { key: 'linkTimeOptimization', label: 'Thin/Fat LTO' },
              ].map((item) => {
                const checked = config[item.key as keyof Pick<ToolchainConfig, 'validationLayers' | 'stripSymbols' | 'linkTimeOptimization'>];
                return (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs cursor-pointer"
                    style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)', color: 'var(--acode-text)' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onChange({ ...config, [item.key]: e.target.checked })}
                      style={{ accentColor: 'var(--acode-active)' }}
                    />
                    <span>{item.label}</span>
                  </label>
                );
              })}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium" style={{ color: 'var(--acode-text-secondary)' }}>Cargo features</span>
              <div className="flex flex-wrap gap-1.5">
                {FEATURE_OPTIONS.map((feat) => {
                  const active = config.extraFeatures.includes(feat);
                  return (
                    <button
                      key={feat}
                      type="button"
                      onClick={() => toggleFeature(feat)}
                      className="px-2.5 py-1.5 rounded-md editor-font text-[11px] transition-colors border"
                      style={{
                        backgroundColor: active ? 'var(--acode-active-soft)' : 'var(--acode-bg)',
                        color: active ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
                        borderColor: active ? 'var(--acode-active)' : 'var(--acode-border)',
                      }}
                    >
                      {feat}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Generated Command */}
        <div
          className="rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--acode-primary)', borderColor: 'var(--acode-border)' }}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3 border-b"
            style={{ borderColor: 'var(--acode-border)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Terminal className="w-3.5 h-3.5" style={{ color: 'var(--acode-active)' }} />
              <span>Generated Build Invocation</span>
              <span style={{ color: 'var(--acode-text-muted)' }} aria-hidden="true">·</span>
              <span className="editor-font font-normal" style={{ color: 'var(--acode-text-secondary)' }}>est. ~{estSizeKb} KB .so</span>
            </div>
            <button
              type="button"
              onClick={() => copyText('cmd', buildCmd)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs hover:bg-white/[0.06]"
              style={{ color: 'var(--acode-text-secondary)' }}
            >
              {copiedKey === 'cmd' ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--acode-ok)' }} /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'cmd' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="p-4 space-y-2 editor-font text-xs" style={{ backgroundColor: 'var(--acode-bg)' }}>
            <p className="break-all" style={{ color: 'var(--acode-text)' }}>{buildCmd}</p>
            <p className="break-all" style={{ color: 'var(--acode-text-muted)' }}>RUSTFLAGS=&quot;{rustflags}&quot;</p>
          </div>
        </div>

        {/* Generated build-apk.sh */}
        <div
          className="rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--acode-primary)', borderColor: 'var(--acode-border)' }}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3 border-b"
            style={{ borderColor: 'var(--acode-border)' }}
          >
            <span className="text-xs font-semibold">APK Build &amp; ADB Deploy Script (build-apk.sh)</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyText('apk', apkScript)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs hover:bg-white/[0.06]"
                style={{ color: 'var(--acode-text-secondary)' }}
              >
                {copiedKey === 'apk' ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--acode-ok)' }} /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'apk' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => downloadTextNativeOrWeb('build-apk.sh', apkScript, 'text/x-shellscript')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs hover:bg-white/[0.06]"
                style={{ color: 'var(--acode-text-secondary)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Download .sh
              </button>
            </div>
          </div>
          <pre
            className="p-4 overflow-x-auto editor-font text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text-secondary)' }}
          >
            {apkScript}
          </pre>
        </div>
      </div>
    </div>
  );
}
