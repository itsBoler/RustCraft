export type FileLanguage = 'rust' | 'wgsl' | 'toml' | 'xml' | 'markdown' | 'text';

export interface ProjectFile {
  path: string;
  language: FileLanguage;
  content: string;
  readOnly?: boolean;
}

export type SceneGeometry = 'torus_knot' | 'canyon_sdf' | 'crystal_sdf' | 'wave_lattice';

export type RenderPassMode = 'shaded' | 'normals' | 'depth' | 'wireframe' | 'uv';

export type AndroidTargetTriple =
  | 'aarch64-linux-android'
  | 'armv7-linux-androideabi'
  | 'x86_64-linux-android'
  | 'wasm32-unknown-unknown';

export type WgpuBackend = 'vulkan' | 'gles' | 'webgpu' | 'auto';

export type CargoProfile = 'debug' | 'release';

export type OptLevel = '0' | '1' | '2' | '3' | 's' | 'z';

export interface ToolchainConfig {
  target: AndroidTargetTriple;
  apiLevel: number;
  profile: CargoProfile;
  backend: WgpuBackend;
  optLevel: OptLevel;
  ndkHome: string;
  rustupToolchain: 'stable' | 'beta' | 'nightly';
  stripSymbols: boolean;
  validationLayers: boolean;
  extraFeatures: string[];
  linkTimeOptimization: boolean;
  companionEndpoint: string;
}

export interface Diagnostic {
  id: string;
  file: string;
  line: number;
  column: number;
  endColumn?: number;
  severity: 'error' | 'warning' | 'info';
  code: string;
  source: 'rustc' | 'naga' | 'cargo' | 'clippy';
  message: string;
  help?: string;
  snippet?: string;
}

export interface BuildLogEntry {
  id: string;
  timestamp: string;
  level: 'step' | 'info' | 'warn' | 'error' | 'success' | 'cmd';
  text: string;
}

export interface SceneParameters {
  clearColor: [number, number, number];
  accentColor: [number, number, number];
  rotationSpeed: number;
  metallic: number;
  roughness: number;
  fov: number;
  scale: number;
  geometry: SceneGeometry;
  sampleCount: number;
  wireframe: boolean;
  timeScale: number;
  label: string;
}

export interface CompiledShaderResult {
  ok: boolean;
  glslFragment: string;
  entryPoints: string[];
  uniforms: string[];
  diagnostics: Diagnostic[];
  transpiledLines: number;
}

export interface CompileResult {
  ok: boolean;
  durationMs: number;
  artifactSizeKb: number;
  diagnostics: Diagnostic[];
  logs: BuildLogEntry[];
  sceneParams: SceneParameters;
  shader: CompiledShaderResult;
  executableLines: Record<string, number[]>;
  timestamp: number;
}

export interface DebugFrame {
  id: string;
  fnName: string;
  file: string;
  line: number;
  module: string;
}

export interface DebugVariable {
  name: string;
  type: string;
  value: string;
  scope: 'local' | 'uniform' | 'register';
  changed?: boolean;
}

export interface GpuBindingSnapshot {
  group: number;
  binding: number;
  name: string;
  resourceType: string;
  sizeBytes: number;
  visibility: string;
  preview: string;
}

export interface DebugState {
  status: 'idle' | 'running' | 'paused';
  activeFile: string | null;
  activeLine: number | null;
  breakpoints: Record<string, number[]>;
  callStack: DebugFrame[];
  variables: DebugVariable[];
  gpuBindings: GpuBindingSnapshot[];
  stepCount: number;
  frameIndex: number;
  elapsedSeconds: number;
  watchExpressions: string[];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  crateName: string;
  subtitle: string;
  description: string;
  geometry: SceneGeometry;
  crates: string[];
  difficulty: string;
  files: ProjectFile[];
}

export interface ApkConfig {
  packageId: string;
  appLabel: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  orientation: 'sensor' | 'portrait' | 'landscape';
  abis: ('arm64-v8a' | 'armeabi-v7a' | 'x86_64')[];
  signingMode: 'debug' | 'release-keystore';
  keystorePath: string;
  keystoreAlias: string;
  fullscreen: boolean;
  keepScreenOn: boolean;
}

export interface LogcatEntry {
  id: string;
  time: string;
  level: 'V' | 'D' | 'I' | 'W' | 'E';
  tag: string;
  message: string;
}

export type IdeNavSection = 'workspace' | 'debugger' | 'toolchain' | 'templates';

export type MobilePane = 'editor' | 'viewport' | 'files' | 'debug' | 'toolchain';

export type SidebarAppId = 'files' | 'search' | 'viewport' | 'debug' | 'toolchain' | 'templates' | 'settings';

export type BottomDrawerTab = 'output' | 'diagnostics' | 'debug' | 'logcat' | 'terminal';

export interface PersistedWorkspaceState {
  templateId: string;
  files: ProjectFile[];
  activeFilePath: string;
  openTabPaths?: string[];
  themeId?: string;
  quickToolsExpanded?: boolean;
  toolchain: ToolchainConfig;
  apkConfig?: ApkConfig;
  editorFontSize?: number;
  breakpoints: Record<string, number[]>;
  watchExpressions: string[];
  passMode: RenderPassMode;
}
