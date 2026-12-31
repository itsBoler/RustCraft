'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Command,
  Cpu,
  Eye,
  FilePlus2,
  FolderOpen,
  Hammer,
  LayoutGrid,
  Menu,
  MoreVertical,
  Palette,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  SplitSquareVertical,
  Terminal,
  TestTube2,
  WifiOff,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ApkConfig,
  BottomDrawerTab,
  CompileResult,
  DebugState,
  IdeNavSection,
  LogcatEntry,
  ProjectFile,
  RenderPassMode,
  SidebarAppId,
  ToolchainConfig,
} from '@/lib/types';
import { PROJECT_TEMPLATES } from '@/lib/templates';
import { DEFAULT_TOOLCHAIN, buildCargoCommand, TARGET_METADATA } from '@/lib/toolchain';
import {
  DEFAULT_APK_CONFIG,
  applyUniformsToSource,
  generateAndroidManifestXml,
  generateLogcatEntries,
  syncCargoTomlWithApk,
} from '@/lib/apk-config';
import {
  AcodeThemeId,
  DEFAULT_ACODE_THEME_ID,
  applyThemeCssVars,
  getAcodeTheme,
  getThemeStyleObject,
} from '@/lib/themes';
import { formatCode, runCompilePipeline } from '@/lib/rust-analyzer';
import {
  createInitialDebugState,
  startDebugSession,
  stepDebugSession,
  toggleBreakpoint,
} from '@/lib/debugger-engine';
import { inferLanguage } from '@/lib/syntax-highlight';
import { loadWorkspaceState, saveWorkspaceState } from '@/lib/storage';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { AcodeSidebar } from './acode-sidebar';
import { CodeEditor } from './code-editor';
import { WgpuViewport } from './wgpu-viewport';
import { BottomDrawer } from './bottom-drawer';
import { DebuggerView } from './debugger-view';
import { ToolchainView } from './toolchain-view';
import { TemplatesView } from './templates-view';
import { CommandPalette, PaletteCommand } from './command-palette';

const DEFAULT_TEMPLATE = PROJECT_TEMPLATES[0];

const INITIAL_LOGCAT: LogcatEntry[] = [
  { id: 'lc-0', time: '00:00:00.100', level: 'I', tag: 'ActivityTaskManager', message: 'START dev.ferroide.preview/android.app.NativeActivity' },
  { id: 'lc-1', time: '00:00:00.145', level: 'D', tag: 'NativeActivity', message: 'Loaded libferro_torus.so (aarch64-linux-android, API 35)' },
  { id: 'lc-2', time: '00:00:00.188', level: 'I', tag: 'wgpu_hal', message: 'Initialized VULKAN surface adapter · validation=true' },
  { id: 'lc-3', time: '00:00:00.220', level: 'I', tag: 'FerroIDE', message: 'Pipeline created for torus knot (vs_main / fs_main)' },
];

export function IdeShell() {
  const isOnline = useOnlineStatus();
  const [hydrated, setHydrated] = useState(false);
  const [navSection, setNavSection] = useState<IdeNavSection>('workspace');
  const [sidebarApp, setSidebarApp] = useState<SidebarAppId>('files');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileConsoleOpen, setMobileConsoleOpen] = useState(false);
  const [mobileSplit, setMobileSplit] = useState(false);
  const [mobileViewportFull, setMobileViewportFull] = useState(false);

  const [themeId, setThemeId] = useState<AcodeThemeId>(DEFAULT_ACODE_THEME_ID);
  const [quickToolsExpanded, setQuickToolsExpanded] = useState(true);
  const [templateId, setTemplateId] = useState<string>(DEFAULT_TEMPLATE.id);
  const [files, setFiles] = useState<ProjectFile[]>(DEFAULT_TEMPLATE.files);
  const [openTabPaths, setOpenTabPaths] = useState<string[]>([
    'src/main.rs',
    'src/shaders/scene.wgsl',
    'Cargo.toml',
  ]);
  const [activeFilePath, setActiveFilePath] = useState<string>('src/main.rs');
  const [toolchain, setToolchain] = useState<ToolchainConfig>(DEFAULT_TOOLCHAIN);
  const [apkConfig, setApkConfig] = useState<ApkConfig>(DEFAULT_APK_CONFIG);
  const [editorFontSize, setEditorFontSize] = useState<number>(13);
  const [passMode, setPassMode] = useState<RenderPassMode>('shaded');
  const [drawerTab, setDrawerTab] = useState<BottomDrawerTab>('output');
  const [drawerCollapsed, setDrawerCollapsed] = useState<boolean>(false);
  const [viewportExpanded, setViewportExpanded] = useState<boolean>(false);
  const [jumpTarget, setJumpTarget] = useState<{ line: number; nonce: number } | null>(null);
  const [findOpenSignal, setFindOpenSignal] = useState(0);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [logcat, setLogcat] = useState<LogcatEntry[]>(INITIAL_LOGCAT);
  const [debugState, setDebugState] = useState<DebugState>(() => createInitialDebugState());

  const latestViewportTimeRef = useRef<{ elapsed: number; frame: number }>({ elapsed: 0.65, frame: 1 });
  const activeTheme = useMemo(() => getAcodeTheme(themeId), [themeId]);

  const activeTemplate = useMemo(
    () => PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? DEFAULT_TEMPLATE,
    [templateId]
  );

  const [compileResult, setCompileResult] = useState<CompileResult>(() =>
    runCompilePipeline(
      DEFAULT_TEMPLATE.files,
      DEFAULT_TOOLCHAIN,
      'run',
      DEFAULT_TEMPLATE.geometry,
      DEFAULT_TEMPLATE.crateName,
      { deterministic: true }
    )
  );

  const [lastGoodShader, setLastGoodShader] = useState<string>(compileResult.shader.glslFragment);

  // Sync CSS variables on document root whenever theme changes
  useEffect(() => {
    applyThemeCssVars(activeTheme);
  }, [activeTheme]);

  // Load persisted workspace from localStorage once after mount
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const saved = loadWorkspaceState();
      if (saved) {
        const tpl = PROJECT_TEMPLATES.find((t) => t.id === saved.templateId) ?? DEFAULT_TEMPLATE;
        const mergedToolchain = { ...DEFAULT_TOOLCHAIN, ...saved.toolchain };
        const mergedApk = { ...DEFAULT_APK_CONFIG, ...(saved.apkConfig ?? {}) };
        setTemplateId(tpl.id);
        setFiles(saved.files);
        const nextActive = saved.files.some((f) => f.path === saved.activeFilePath)
          ? saved.activeFilePath
          : saved.files[0].path;
        setActiveFilePath(nextActive);
        if (saved.openTabPaths && saved.openTabPaths.length > 0) {
          const validTabs = saved.openTabPaths.filter((p) => saved.files.some((f) => f.path === p));
          setOpenTabPaths(validTabs.length > 0 ? validTabs : [nextActive]);
        }
        if (saved.themeId) {
          setThemeId(getAcodeTheme(saved.themeId).id);
        }
        if (typeof saved.quickToolsExpanded === 'boolean') {
          setQuickToolsExpanded(saved.quickToolsExpanded);
        }
        setToolchain(mergedToolchain);
        setApkConfig(mergedApk);
        if (saved.editorFontSize) setEditorFontSize(saved.editorFontSize);
        if (saved.passMode) setPassMode(saved.passMode);
        setDebugState((prev) => ({
          ...prev,
          breakpoints: saved.breakpoints ?? prev.breakpoints,
          watchExpressions: saved.watchExpressions ?? prev.watchExpressions,
        }));
        const res = runCompilePipeline(saved.files, mergedToolchain, 'run', tpl.geometry, tpl.crateName);
        setCompileResult(res);
        if (res.shader.ok) setLastGoodShader(res.shader.glslFragment);
      }
      document.documentElement.dataset.ferroHydrated = '1';
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Persist workspace to localStorage
  useEffect(() => {
    if (!hydrated) return;
    saveWorkspaceState({
      templateId,
      files,
      activeFilePath,
      openTabPaths,
      themeId,
      quickToolsExpanded,
      toolchain,
      apkConfig,
      editorFontSize,
      breakpoints: debugState.breakpoints,
      watchExpressions: debugState.watchExpressions,
      passMode,
    });
  }, [
    hydrated,
    templateId,
    files,
    activeFilePath,
    openTabPaths,
    themeId,
    quickToolsExpanded,
    toolchain,
    apkConfig,
    editorFontSize,
    debugState.breakpoints,
    debugState.watchExpressions,
    passMode,
  ]);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activeFilePath) ?? files[0],
    [files, activeFilePath]
  );

  const errorCount = useMemo(
    () => compileResult.diagnostics.filter((d) => d.severity === 'error').length,
    [compileResult.diagnostics]
  );

  const openFile = useCallback((path: string) => {
    setActiveFilePath(path);
    setOpenTabPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setNavSection('workspace');
    setMobileViewportFull(false);
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      if (openTabPaths.length <= 1) return;
      const next = openTabPaths.filter((p) => p !== path);
      setOpenTabPaths(next);
      if (path === activeFilePath && next.length > 0) {
        setActiveFilePath(next[next.length - 1]);
      }
    },
    [openTabPaths, activeFilePath]
  );

  const executeCompile = useCallback(
    (
      action: 'check' | 'build' | 'run' | 'test',
      overrideFiles?: ProjectFile[],
      overrideToolchain?: ToolchainConfig,
      overrideTemplateId?: string
    ) => {
      const targetFiles = overrideFiles ?? files;
      const targetTc = overrideToolchain ?? toolchain;
      const tpl =
        PROJECT_TEMPLATES.find((t) => t.id === (overrideTemplateId ?? templateId)) ?? activeTemplate;

      setIsCompiling(true);
      const res = runCompilePipeline(targetFiles, targetTc, action, tpl.geometry, tpl.crateName);
      setCompileResult(res);
      if (res.shader.ok && res.ok) {
        setLastGoodShader(res.shader.glslFragment);
      }
      const errCnt = res.diagnostics.filter((d) => d.severity === 'error').length;
      setLogcat(generateLogcatEntries(apkConfig, targetTc, tpl.crateName, res.ok, errCnt, res.sceneParams.label));
      if (!res.ok) {
        setDrawerTab('diagnostics');
        setDrawerCollapsed(false);
        setMobileConsoleOpen(true);
      } else if (action !== 'check') {
        setDrawerTab('output');
      }
      window.setTimeout(() => setIsCompiling(false), 120);
      return res;
    },
    [files, toolchain, templateId, activeTemplate, apkConfig]
  );

  const handleFileChange = useCallback(
    (newContent: string) => {
      setFiles((prev) =>
        prev.map((f) => (f.path === activeFilePath ? { ...f, content: newContent } : f))
      );
    },
    [activeFilePath]
  );

  const handleCreateFile = useCallback((path: string) => {
    const lang = inferLanguage(path);
    const starter =
      lang === 'rust'
        ? `pub fn helper(value: f32) -> f32 {\n    value * 1.0\n}\n`
        : lang === 'wgsl'
          ? `fn shade_accent(uv: vec2f) -> vec3f {\n    return vec3f(uv.x, uv.y, 0.5);\n}\n`
          : '';
    const newFile: ProjectFile = { path, language: lang, content: starter };
    setFiles((prev) => [...prev, newFile]);
    setOpenTabPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActiveFilePath(path);
    setNavSection('workspace');
    setMobileViewportFull(false);
  }, []);

  const handleRenameFile = useCallback(
    (oldPath: string, newPath: string) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.path === oldPath ? { ...f, path: newPath, language: inferLanguage(newPath) } : f
        )
      );
      setOpenTabPaths((prev) => prev.map((p) => (p === oldPath ? newPath : p)));
      if (activeFilePath === oldPath) {
        setActiveFilePath(newPath);
      }
    },
    [activeFilePath]
  );

  const handleDuplicateFile = useCallback(
    (path: string) => {
      const target = files.find((f) => f.path === path);
      if (!target) return;
      const dotIdx = path.lastIndexOf('.');
      const base = dotIdx === -1 ? path : path.slice(0, dotIdx);
      const ext = dotIdx === -1 ? '' : path.slice(dotIdx);
      let candidate = `${base}_copy${ext}`;
      let i = 2;
      while (files.some((f) => f.path === candidate)) {
        candidate = `${base}_copy${i}${ext}`;
        i++;
      }
      setFiles((prev) => [...prev, { ...target, path: candidate }]);
      setOpenTabPaths((prev) => [...prev, candidate]);
      setActiveFilePath(candidate);
    },
    [files]
  );

  const handleDeleteFile = useCallback(
    (path: string) => {
      const nextFiles = files.filter((f) => f.path !== path);
      if (nextFiles.length === 0) return;
      setFiles(nextFiles);
      const nextTabs = openTabPaths.filter((p) => p !== path);
      const fallbackActive = nextTabs.length > 0 ? nextTabs[nextTabs.length - 1] : nextFiles[0].path;
      setOpenTabPaths(nextTabs.length > 0 ? nextTabs : [fallbackActive]);
      if (path === activeFilePath) {
        setActiveFilePath(fallbackActive);
      }
    },
    [files, openTabPaths, activeFilePath]
  );

  const handleFormat = useCallback(() => {
    if (!activeFile) return;
    if (activeFile.language === 'rust' || activeFile.language === 'wgsl') {
      handleFileChange(formatCode(activeFile.content));
    }
  }, [activeFile, handleFileChange]);

  const handleApplyUniformsToCode = useCallback(
    (overrides: { metallic: number; roughness: number; rotationSpeed: number; scale: number }) => {
      const patched = applyUniformsToSource(files, overrides) as ProjectFile[];
      setFiles(patched);
      executeCompile('run', patched);
    },
    [files, executeCompile]
  );

  const handleSyncApkToFiles = useCallback(() => {
    const manifestXml = generateAndroidManifestXml(apkConfig, activeTemplate.crateName);
    const updated = files.map((f) => {
      if (f.path === 'android/AndroidManifest.xml') {
        return { ...f, content: manifestXml };
      }
      if (f.path === 'Cargo.toml') {
        return { ...f, content: syncCargoTomlWithApk(f.content, apkConfig) };
      }
      return f;
    });
    setFiles(updated);
    executeCompile('check', updated);
  }, [apkConfig, activeTemplate.crateName, files, executeCompile]);

  const handleSelectTemplate = useCallback(
    (nextId: string) => {
      const tpl = PROJECT_TEMPLATES.find((t) => t.id === nextId);
      if (!tpl) return;
      setTemplateId(tpl.id);
      setFiles(tpl.files);
      setActiveFilePath('src/main.rs');
      setOpenTabPaths(['src/main.rs', 'src/shaders/scene.wgsl', 'Cargo.toml'].filter((p) => tpl.files.some((f) => f.path === p)));
      setDebugState((prev) => ({
        ...prev,
        status: 'idle',
        activeFile: null,
        activeLine: null,
        breakpoints: { 'src/main.rs': [Math.min(18, tpl.files[0].content.split('\n').length)] },
      }));
      executeCompile('run', tpl.files, toolchain, tpl.id);
      setNavSection('workspace');
      setMobileSplit(true);
      setMobileViewportFull(false);
    },
    [toolchain, executeCompile]
  );

  const handleResetTemplate = useCallback(() => {
    setFiles(activeTemplate.files);
    setActiveFilePath('src/main.rs');
    setOpenTabPaths(
      ['src/main.rs', 'src/shaders/scene.wgsl', 'Cargo.toml'].filter((p) =>
        activeTemplate.files.some((f) => f.path === p)
      )
    );
    setDebugState((prev) => ({
      ...prev,
      status: 'idle',
      activeFile: null,
      activeLine: null,
      stepCount: 0,
    }));
    executeCompile('run', activeTemplate.files, toolchain, activeTemplate.id);
  }, [activeTemplate, toolchain, executeCompile]);

  const handleToggleBreakpoint = useCallback(
    (line: number) => {
      setDebugState((prev) => ({
        ...prev,
        breakpoints: toggleBreakpoint(prev.breakpoints, activeFilePath, line),
      }));
    },
    [activeFilePath]
  );

  const handleDebugStart = useCallback(() => {
    const res = executeCompile('build');
    if (!res.ok) return;
    const next = startDebugSession(
      debugState,
      res.executableLines,
      res.sceneParams,
      toolchain,
      latestViewportTimeRef.current.elapsed
    );
    setDebugState(next);
    if (next.activeFile && next.activeLine) {
      setActiveFilePath(next.activeFile);
      setOpenTabPaths((tabs) => (tabs.includes(next.activeFile!) ? tabs : [...tabs, next.activeFile!]));
      setJumpTarget({ line: next.activeLine, nonce: Date.now() });
    }
    setDrawerTab('debug');
    setDrawerCollapsed(false);
    setMobileConsoleOpen(true);
  }, [executeCompile, debugState, toolchain]);

  const handleDebugStep = useCallback(() => {
    const next = stepDebugSession(debugState, compileResult.executableLines, compileResult.sceneParams, toolchain);
    setDebugState(next);
    if (next.activeFile && next.activeLine) {
      setActiveFilePath(next.activeFile);
      setOpenTabPaths((tabs) => (tabs.includes(next.activeFile!) ? tabs : [...tabs, next.activeFile!]));
      setJumpTarget({ line: next.activeLine, nonce: Date.now() });
    }
  }, [debugState, compileResult.executableLines, compileResult.sceneParams, toolchain]);

  const handleDebugContinue = useCallback(() => {
    setDebugState((prev) => ({ ...prev, status: 'running', activeLine: null }));
  }, []);

  const handleDebugStop = useCallback(() => {
    setDebugState((prev) => ({
      ...prev,
      status: 'idle',
      activeFile: null,
      activeLine: null,
      stepCount: 0,
    }));
  }, []);

  const handleJumpToLocation = useCallback(
    (file: string, line: number) => {
      if (files.some((f) => f.path === file)) {
        openFile(file);
        setJumpTarget({ line, nonce: Date.now() });
      }
    },
    [files, openFile]
  );

  const handleRunTerminalCommand = useCallback(
    (raw: string): string[] => {
      const cmd = raw.trim();
      if (cmd === 'help') {
        return [
          'Available local commands:',
          '  cargo check | cargo build | cargo run | cargo test | cargo fmt | cargo apk',
          '  naga src/shaders/scene.wgsl',
          '  adb logcat',
          '  rustc --version | rustup target list',
          '  ls | cat <path> | clear',
        ];
      }
      if (cmd === 'ls') return files.map((f) => f.path);
      if (cmd.startsWith('cat ')) {
        const target = cmd.slice(4).trim();
        const found = files.find((f) => f.path === target);
        return found ? found.content.split('\n') : [`cat: ${target}: No such file`];
      }
      if (cmd === 'rustc --version') {
        return [`rustc 1.84.0 (${toolchain.rustupToolchain} · host aarch64-linux-android)`];
      }
      if (cmd === 'rustup target list') {
        return Object.keys(TARGET_METADATA).map((t) =>
          t === toolchain.target ? `${t} (installed, active)` : `${t} (available)`
        );
      }
      if (cmd === 'cargo fmt') {
        if (activeFile.language === 'rust' || activeFile.language === 'wgsl') {
          handleFormat();
          return [`Formatted ${activeFilePath}`];
        }
        return [`Skipped ${activeFilePath} (formatter supports .rs and .wgsl files)`];
      }
      if (cmd === 'adb logcat') {
        return logcat.map((l) => `${l.time} ${l.level}/${l.tag}: ${l.message}`);
      }
      if (cmd.startsWith('cargo apk')) {
        const res = executeCompile('build');
        return [
          ...res.logs.map((l) => l.text),
          `APK metadata: ${apkConfig.packageId} v${apkConfig.versionName} (${apkConfig.abis.join(', ')})`,
          'Export ready in APK / Toolchain view -> Download .zip',
        ];
      }
      if (cmd.startsWith('naga')) {
        const wgsl = files.find((f) => f.language === 'wgsl');
        if (!wgsl) return ['error: no WGSL shader found'];
        const res = executeCompile('check');
        const errs = res.shader.diagnostics.filter((d) => d.severity === 'error');
        return errs.length === 0
          ? [`Validation passed: ${wgsl.path} (${res.shader.entryPoints.join(', ') || 'entry points ok'})`]
          : errs.map((e) => `error[${e.code}]: ${e.message} (${e.file}:${e.line}:${e.column})`);
      }
      if (cmd.startsWith('cargo check')) return executeCompile('check').logs.map((l) => l.text);
      if (cmd.startsWith('cargo build')) return executeCompile('build').logs.map((l) => l.text);
      if (cmd.startsWith('cargo run')) return executeCompile('run').logs.map((l) => l.text);
      if (cmd.startsWith('cargo test')) return executeCompile('test').logs.map((l) => l.text);
      return [`Unknown command: ${cmd}. Type \`help\` for available commands.`];
    },
    [files, toolchain, handleFormat, activeFilePath, activeFile.language, executeCompile, logcat, apkConfig]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault();
        handleDebugStart();
      } else if (e.key === 'F10' && debugState.status === 'paused') {
        e.preventDefault();
        handleDebugStep();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleDebugStart, handleDebugStep, debugState.status]);

  const handleViewportTimeUpdate = useCallback((elapsed: number, frame: number) => {
    latestViewportTimeRef.current.elapsed = elapsed;
    latestViewportTimeRef.current.frame = frame;
  }, []);

  const paletteCommands: PaletteCommand[] = useMemo(
    () => [
      { id: 'run', label: 'Run & Preview in wgpu Viewport', category: 'Build', shortcut: 'Ctrl+Enter', icon: Play, run: () => { executeCompile('run'); setNavSection('workspace'); } },
      { id: 'check', label: 'Cargo Check & Naga Shader Validation', category: 'Build', icon: ShieldCheck, run: () => { executeCompile('check'); setMobileConsoleOpen(true); } },
      { id: 'build', label: 'Cargo Build (Android NDK)', category: 'Build', icon: Hammer, run: () => { executeCompile('build'); setMobileConsoleOpen(true); } },
      { id: 'fmt', label: 'Format Active File', category: 'Editor', shortcut: 'Ctrl+Shift+F', icon: Sparkles, run: handleFormat },
      { id: 'find', label: 'Find & Replace in File', category: 'Editor', shortcut: 'Ctrl+F', icon: Search, run: () => { setNavSection('workspace'); setFindOpenSignal((n) => n + 1); } },
      { id: 'search-all', label: 'Global Search in Workspace', category: 'Navigation', icon: Search, run: () => { setSidebarApp('search'); setDrawerOpen(true); } },
      { id: 'split', label: 'Toggle Mobile Split wgpu Viewport', category: 'View', icon: SplitSquareVertical, run: () => { setNavSection('workspace'); setMobileViewportFull(false); setMobileSplit((s) => !s); } },
      { id: 'terminal', label: 'Open Terminal Console', category: 'Console', icon: Terminal, run: () => { setNavSection('workspace'); setDrawerTab('terminal'); setDrawerCollapsed(false); setMobileConsoleOpen(true); } },
      { id: 'logcat', label: 'Open Android Logcat', category: 'Console', icon: Terminal, run: () => { setNavSection('workspace'); setDrawerTab('logcat'); setDrawerCollapsed(false); setMobileConsoleOpen(true); } },
      { id: 'debug', label: 'Open Frame Debugger', category: 'Navigation', shortcut: 'F5', icon: Bug, run: () => setNavSection('debugger') },
      { id: 'apk', label: 'Open APK Packaging & Toolchain', category: 'Navigation', icon: Cpu, run: () => setNavSection('toolchain') },
      { id: 'templates', label: 'Browse Starter Templates', category: 'Navigation', icon: LayoutGrid, run: () => setNavSection('templates') },
      { id: 'themes', label: 'Switch Acode Theme & Settings', category: 'Appearance', icon: Palette, run: () => { setSidebarApp('settings'); setDrawerOpen(true); } },
      { id: 'new-file', label: 'Open Files Drawer', category: 'Files', icon: FilePlus2, run: () => { setSidebarApp('files'); setDrawerOpen(true); } },
      { id: 'reset', label: 'Reset Active Template Files', category: 'Workspace', icon: RotateCcw, run: handleResetTemplate },
    ],
    [executeCompile, handleFormat, handleResetTemplate]
  );

  const openTabs = useMemo(() => {
    const existing = openTabPaths
      .map((p) => files.find((f) => f.path === p))
      .filter(Boolean) as ProjectFile[];
    return existing.length > 0 ? existing : activeFile ? [activeFile] : [];
  }, [openTabPaths, files, activeFile]);

  const activeFileName = activeFile.path.split('/').pop() ?? activeFile.path;
  const activeFileDir = activeFile.path.includes('/')
    ? activeFile.path.slice(0, activeFile.path.lastIndexOf('/'))
    : activeTemplate.crateName;

  return (
    <div
      className="h-[100dvh] w-full flex flex-col overflow-hidden"
      style={{
        ...getThemeStyleObject(activeTheme),
        backgroundColor: 'var(--acode-bg)',
        color: 'var(--acode-text)',
      }}
    >
      {/* Acode Authentic Top App Bar (48px) */}
      <header
        className="h-12 px-2 lg:px-3 flex items-center justify-between gap-2 border-b shrink-0 z-30 relative"
        style={{
          backgroundColor: 'var(--acode-primary)',
          borderColor: 'var(--acode-border)',
        }}
      >
        {/* Left: Hamburger menu (mobile) + Stacked active filename title (classic Acode!) */}
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-label="Open Acode navigation drawer"
            className="lg:hidden w-10 h-10 flex items-center justify-center rounded-md active:bg-white/10 shrink-0"
            style={{ color: 'var(--acode-text)' }}
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (navSection !== 'workspace') {
                setNavSection('workspace');
              } else {
                setSidebarApp('files');
                setDrawerOpen(true);
              }
            }}
            className="flex flex-col items-start min-w-0 px-1.5 py-0.5 rounded hover:bg-white/[0.05] text-left"
          >
            <span className="font-display text-sm font-semibold leading-tight truncate max-w-[165px] lg:max-w-none">
              <span className="lg:hidden">{navSection === 'workspace' ? activeFileName : navSection === 'debugger' ? 'Debugger' : navSection === 'toolchain' ? 'APK & Toolchain' : 'Templates'}</span>
              <span className="hidden lg:inline">FerroIDE</span>
            </span>
            <span
              className="lg:hidden text-[10px] editor-font leading-tight truncate max-w-[165px]"
              style={{ color: 'var(--acode-text-muted)' }}
            >
              {navSection === 'workspace' ? activeFileDir : activeTemplate.crateName}
            </span>
          </button>
        </div>

        {/* Center: Desktop Cargo Action Strip */}
        <div className="hidden lg:flex items-center gap-1">
          <button
            type="button"
            onClick={() => { setNavSection('workspace'); executeCompile('check'); }}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded text-xs font-medium hover:bg-white/[0.06]"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--acode-active)' }} />
            Check
          </button>
          <button
            type="button"
            onClick={() => { setNavSection('workspace'); executeCompile('build'); }}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded text-xs font-medium hover:bg-white/[0.06]"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <Hammer className="w-3.5 h-3.5" style={{ color: 'var(--acode-warn)' }} />
            Build
          </button>
          <button
            type="button"
            onClick={() => { setNavSection('workspace'); executeCompile('test'); }}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded text-xs font-medium hover:bg-white/[0.06]"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <TestTube2 className="w-3.5 h-3.5" style={{ color: 'var(--acode-ok)' }} />
            Test
          </button>
          <button
            type="button"
            onClick={handleDebugStart}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded text-xs font-medium hover:bg-white/[0.06]"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <Bug className="w-3.5 h-3.5" style={{ color: 'var(--acode-err)' }} />
            Debug
          </button>
          <span className="h-4 w-px mx-1" style={{ backgroundColor: 'var(--acode-border)' }} aria-hidden="true" />
          <span className="inline-flex items-center gap-1.5 text-[11px] editor-font px-1.5" style={{ color: 'var(--acode-text-muted)' }}>
            {errorCount === 0 ? (
              <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--acode-ok)' }} />
            ) : (
              <X className="w-3 h-3" style={{ color: 'var(--acode-err)' }} />
            )}
            <span style={{ color: errorCount > 0 ? 'var(--acode-err)' : 'var(--acode-text-secondary)' }}>
              {errorCount === 0 ? `ok · ${compileResult.durationMs}ms` : `${errorCount} err`}
            </span>
            <span aria-hidden="true">·</span>
            <span title={buildCargoCommand(toolchain, 'build')}>
              {TARGET_METADATA[toolchain.target].abi}
            </span>
          </span>
        </div>

        {/* Right: Acode Play, Split/Viewport, Command Palette (desktop), Overflow Three-Dots */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            title="Command Palette (Ctrl+Shift+P)"
            className="hidden lg:flex w-9 h-9 items-center justify-center rounded-md hover:bg-white/[0.06]"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <Command className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setNavSection('workspace');
              setMobileViewportFull(false);
              setMobileSplit((s) => !s);
            }}
            aria-label={mobileSplit ? 'Hide split viewport' : 'Show split wgpu viewport'}
            title="Split wgpu Viewport"
            className="lg:hidden w-10 h-10 flex items-center justify-center rounded-md active:bg-white/10"
            style={{
              color: mobileSplit ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
              backgroundColor: mobileSplit ? 'var(--acode-active-soft)' : 'transparent',
            }}
          >
            <SplitSquareVertical className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              executeCompile('run');
              if (navSection === 'templates') setNavSection('workspace');
            }}
            disabled={isCompiling}
            aria-label="Build and run project in wgpu viewport"
            className="inline-flex items-center justify-center gap-1.5 w-10 h-10 lg:w-auto lg:h-8 lg:px-3.5 rounded-md active:scale-[0.97] disabled:opacity-60 text-xs font-semibold whitespace-nowrap transition-all"
            style={{
              backgroundColor: 'var(--acode-active)',
              color: 'var(--acode-active-text)',
            }}
          >
            <Play className="w-4 h-4 lg:w-3.5 lg:h-3.5 fill-current" />
            <span className="hidden lg:inline">{isCompiling ? 'Building' : 'Run'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((m) => !m)}
            aria-label="Open more actions menu"
            className="w-10 h-10 lg:w-9 lg:h-9 flex items-center justify-center rounded-md hover:bg-white/[0.06] active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Acode Overflow Three-Dots Dropdown Menu */}
        <AnimatePresence>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.12 }}
                role="menu"
                aria-label="Acode overflow menu"
                className="absolute right-2 top-11 w-56 rounded-lg border shadow-2xl py-1 z-50"
                style={{
                  backgroundColor: 'var(--acode-primary)',
                  borderColor: 'var(--acode-border)',
                  color: 'var(--acode-text)',
                }}
              >
                {[
                  { label: 'Find & Replace', icon: Search, action: () => { setNavSection('workspace'); setFindOpenSignal((n) => n + 1); } },
                  { label: 'Format Active File', icon: Sparkles, action: handleFormat },
                  { label: 'Command Palette', icon: Command, action: () => setPaletteOpen(true) },
                  { label: 'Console & Logcat', icon: Terminal, action: () => { setNavSection('workspace'); setDrawerTab('logcat'); setDrawerCollapsed(false); setMobileConsoleOpen((o) => !o); } },
                  { label: mobileViewportFull ? 'Back to Code Editor' : 'Full wgpu Viewport', icon: Eye, action: () => { setNavSection('workspace'); setMobileViewportFull((v) => !v); } },
                  { label: 'Frame Debugger', icon: Bug, action: () => setNavSection('debugger') },
                  { label: 'APK & Toolchain', icon: Cpu, action: () => setNavSection('toolchain') },
                  { label: 'Starter Templates', icon: LayoutGrid, action: () => setNavSection('templates') },
                  { label: 'Themes & Settings', icon: Palette, action: () => { setSidebarApp('settings'); setDrawerOpen(true); } },
                  { label: 'Reset Template', icon: RotateCcw, action: handleResetTemplate },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        item.action();
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center gap-3 text-xs text-left hover:bg-white/[0.06] active:bg-white/[0.1]"
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </header>

      {/* Non-intrusive offline indicator */}
      {!isOnline && (
        <div
          className="px-3 py-1.5 border-b text-[11px] flex items-center gap-2 shrink-0"
          style={{
            backgroundColor: '#332412',
            borderColor: 'rgba(240, 180, 41, 0.35)',
            color: '#f6d591',
          }}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode — local Rust/WGSL editing and preview active.</span>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Desktop Persistent Acode Icon Rail + Sidebar */}
        <aside
          className="hidden lg:flex w-[280px] xl:w-[300px] border-r shrink-0 min-h-0"
          style={{ borderColor: 'var(--acode-border)' }}
        >
          <AcodeSidebar
            activeApp={sidebarApp}
            onSelectApp={setSidebarApp}
            projectName={activeTemplate.crateName}
            files={files}
            openTabPaths={openTabs.map((t) => t.path)}
            activeFilePath={activeFile.path}
            diagnostics={compileResult.diagnostics}
            themeId={themeId}
            onThemeChange={setThemeId}
            editorFontSize={editorFontSize}
            onFontSizeChange={setEditorFontSize}
            quickToolsExpanded={quickToolsExpanded}
            onToggleQuickTools={() => setQuickToolsExpanded((v) => !v)}
            mobileSplit={mobileSplit}
            onToggleMobileSplit={() => setMobileSplit((s) => !s)}
            onSelectFile={openFile}
            onCloseTab={closeTab}
            onCreateFile={handleCreateFile}
            onDeleteFile={handleDeleteFile}
            onRenameFile={handleRenameFile}
            onDuplicateFile={handleDuplicateFile}
            onJumpToLocation={handleJumpToLocation}
            onOpenTemplates={() => setNavSection('templates')}
            onOpenViewport={() => { setNavSection('workspace'); setViewportExpanded((e) => !e); }}
            onOpenDebug={() => setNavSection('debugger')}
            onOpenToolchain={() => setNavSection('toolchain')}
          />
        </aside>

        {/* Active Center + Right Area */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            {navSection === 'workspace' && (
              <motion.div
                key="workspace"
                initial={{ opacity: 0.94 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0.94 }}
                transition={{ duration: 0.12 }}
                className="flex-1 min-h-0 flex"
              >
                {/* Center Editor Pane */}
                {!viewportExpanded && (
                  <section
                    className="flex-1 min-w-0 min-h-0 flex flex-col lg:border-r"
                    style={{ borderColor: 'var(--acode-border)' }}
                  >
                    {/* Acode Open File List Header Tabs (Mobile & Desktop!) */}
                    {!mobileViewportFull && (
                      <div
                        className="flex items-center h-9 border-b overflow-x-auto shrink-0"
                        style={{
                          backgroundColor: 'var(--acode-secondary)',
                          borderColor: 'var(--acode-border)',
                        }}
                        role="tablist"
                        aria-label="Open files"
                      >
                        {openTabs.map((tab) => {
                          const isActive = tab.path === activeFile.path;
                          const label = tab.path.split('/').pop() ?? tab.path;
                          return (
                            <div
                              key={tab.path}
                              className="flex items-center h-full border-r shrink-0 transition-colors"
                              style={{
                                borderColor: 'var(--acode-border)',
                                backgroundColor: isActive ? 'var(--acode-bg)' : 'transparent',
                                borderBottom: isActive ? '2px solid var(--acode-active)' : '2px solid transparent',
                              }}
                            >
                              <button
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => openFile(tab.path)}
                                className="h-full pl-3 pr-1.5 editor-font text-[11px] whitespace-nowrap"
                                style={{
                                  color: isActive ? 'var(--acode-text)' : 'var(--acode-text-secondary)',
                                }}
                              >
                                {label}
                              </button>
                              {openTabs.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => closeTab(tab.path)}
                                  aria-label={`Close tab ${label}`}
                                  className="w-6 h-6 mr-1 flex items-center justify-center rounded opacity-60 hover:opacity-100"
                                  style={{ color: 'var(--acode-text-muted)' }}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => { setSidebarApp('files'); setDrawerOpen(true); }}
                          aria-label="Open file list"
                          className="w-9 h-full flex items-center justify-center shrink-0 hover:bg-white/[0.05]"
                          style={{ color: 'var(--acode-text-muted)' }}
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Mobile Live Split wgpu Viewport */}
                    {mobileSplit && !mobileViewportFull && (
                      <div
                        className="lg:hidden h-[36%] min-h-[180px] border-b shrink-0"
                        style={{ borderColor: 'var(--acode-border)' }}
                      >
                        <WgpuViewport
                          glslFragment={lastGoodShader}
                          shaderOk={compileResult.shader.ok && compileResult.ok}
                          sceneParams={compileResult.sceneParams}
                          passMode={passMode}
                          onPassModeChange={setPassMode}
                          backend={toolchain.backend}
                          pausedByDebugger={debugState.status === 'paused'}
                          onTimeUpdate={handleViewportTimeUpdate}
                          onApplyUniformsToCode={handleApplyUniformsToCode}
                          compact
                        />
                      </div>
                    )}

                    {/* Mobile Full Viewport Mode */}
                    {mobileViewportFull ? (
                      <div className="lg:hidden flex-1 min-h-0 flex flex-col">
                        <div className="flex-1 min-h-0">
                          <WgpuViewport
                            glslFragment={lastGoodShader}
                            shaderOk={compileResult.shader.ok && compileResult.ok}
                            sceneParams={compileResult.sceneParams}
                            passMode={passMode}
                            onPassModeChange={setPassMode}
                            backend={toolchain.backend}
                            pausedByDebugger={debugState.status === 'paused'}
                            onTimeUpdate={handleViewportTimeUpdate}
                            onApplyUniformsToCode={handleApplyUniformsToCode}
                            onBackToEditor={() => setMobileViewportFull(false)}
                            compact
                          />
                        </div>
                        <BottomDrawer
                          activeTab={drawerTab}
                          onTabChange={setDrawerTab}
                          collapsed={drawerCollapsed}
                          onToggleCollapsed={() => setDrawerCollapsed((c) => !c)}
                          logs={compileResult.logs}
                          diagnostics={compileResult.diagnostics}
                          logcat={logcat}
                          debugState={debugState}
                          toolchain={toolchain}
                          onJumpToDiagnostic={handleJumpToLocation}
                          onRunCommand={handleRunTerminalCommand}
                          onClearLogs={() => setCompileResult((prev) => ({ ...prev, logs: [] }))}
                          onClearLogcat={() => setLogcat([])}
                          onDebugStart={handleDebugStart}
                          onDebugStep={handleDebugStep}
                          onDebugContinue={handleDebugContinue}
                          onDebugStop={handleDebugStop}
                        />
                      </div>
                    ) : (
                      <div className="flex-1 min-h-0 flex flex-col">
                        <div className="flex-1 min-h-0">
                          <CodeEditor
                            file={activeFile}
                            onChange={handleFileChange}
                            diagnostics={compileResult.diagnostics}
                            breakpoints={debugState.breakpoints[activeFile.path] ?? []}
                            onToggleBreakpoint={handleToggleBreakpoint}
                            activeDebugLine={
                              debugState.status === 'paused' && debugState.activeFile === activeFile.path
                                ? debugState.activeLine
                                : null
                            }
                            jumpTarget={jumpTarget}
                            findOpenSignal={findOpenSignal}
                            onFormat={handleFormat}
                            onRunShortcut={() => executeCompile('run')}
                            onOpenCommandPalette={() => setPaletteOpen(true)}
                            fontSize={editorFontSize}
                            onFontSizeChange={setEditorFontSize}
                            quickToolsExpanded={quickToolsExpanded}
                            onToggleQuickTools={() => setQuickToolsExpanded((v) => !v)}
                          />
                        </div>

                        {/* Mobile toggleable console drawer (hidden by default for max Acode editor height) */}
                        {mobileConsoleOpen && (
                          <div className="lg:hidden shrink-0">
                            <BottomDrawer
                              activeTab={drawerTab}
                              onTabChange={setDrawerTab}
                              collapsed={false}
                              onToggleCollapsed={() => setMobileConsoleOpen(false)}
                              logs={compileResult.logs}
                              diagnostics={compileResult.diagnostics}
                              logcat={logcat}
                              debugState={debugState}
                              toolchain={toolchain}
                              onJumpToDiagnostic={handleJumpToLocation}
                              onRunCommand={handleRunTerminalCommand}
                              onClearLogs={() => setCompileResult((prev) => ({ ...prev, logs: [] }))}
                              onClearLogcat={() => setLogcat([])}
                              onDebugStart={handleDebugStart}
                              onDebugStep={handleDebugStep}
                              onDebugContinue={handleDebugContinue}
                              onDebugStop={handleDebugStop}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Desktop Persistent Bottom Console Drawer */}
                    <div className="hidden lg:block shrink-0">
                      <BottomDrawer
                        activeTab={drawerTab}
                        onTabChange={setDrawerTab}
                        collapsed={drawerCollapsed}
                        onToggleCollapsed={() => setDrawerCollapsed((c) => !c)}
                        logs={compileResult.logs}
                        diagnostics={compileResult.diagnostics}
                        logcat={logcat}
                        debugState={debugState}
                        toolchain={toolchain}
                        onJumpToDiagnostic={handleJumpToLocation}
                        onRunCommand={handleRunTerminalCommand}
                        onClearLogs={() => setCompileResult((prev) => ({ ...prev, logs: [] }))}
                        onClearLogcat={() => setLogcat([])}
                        onDebugStart={handleDebugStart}
                        onDebugStep={handleDebugStep}
                        onDebugContinue={handleDebugContinue}
                        onDebugStop={handleDebugStop}
                      />
                    </div>
                  </section>
                )}

                {/* Desktop Live wgpu Viewport Pane */}
                <section
                  className={`hidden lg:flex ${
                    viewportExpanded ? 'flex-1' : 'w-[400px] xl:w-[460px]'
                  } shrink-0 min-h-0 flex-col`}
                >
                  <WgpuViewport
                    glslFragment={lastGoodShader}
                    shaderOk={compileResult.shader.ok && compileResult.ok}
                    sceneParams={compileResult.sceneParams}
                    passMode={passMode}
                    onPassModeChange={setPassMode}
                    backend={toolchain.backend}
                    pausedByDebugger={debugState.status === 'paused'}
                    onTimeUpdate={handleViewportTimeUpdate}
                    onApplyUniformsToCode={handleApplyUniformsToCode}
                    onToggleExpand={() => setViewportExpanded((e) => !e)}
                    expanded={viewportExpanded}
                  />
                </section>
              </motion.div>
            )}

            {navSection === 'debugger' && (
              <motion.div
                key="debugger"
                initial={{ opacity: 0.94 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0.94 }}
                transition={{ duration: 0.12 }}
                className="flex-1 min-h-0 flex flex-col"
              >
                <DebuggerView
                  debugState={debugState}
                  glslFragment={lastGoodShader}
                  shaderOk={compileResult.shader.ok && compileResult.ok}
                  sceneParams={compileResult.sceneParams}
                  passMode={passMode}
                  onPassModeChange={setPassMode}
                  toolchain={toolchain}
                  onStart={handleDebugStart}
                  onStep={handleDebugStep}
                  onContinue={handleDebugContinue}
                  onStop={handleDebugStop}
                  onRemoveBreakpoint={(f, l) =>
                    setDebugState((prev) => ({
                      ...prev,
                      breakpoints: toggleBreakpoint(prev.breakpoints, f, l),
                    }))
                  }
                  onJumpToLocation={handleJumpToLocation}
                  onAddWatch={(expr) =>
                    setDebugState((prev) => ({
                      ...prev,
                      watchExpressions: prev.watchExpressions.includes(expr)
                        ? prev.watchExpressions
                        : [...prev.watchExpressions, expr],
                    }))
                  }
                  onRemoveWatch={(expr) =>
                    setDebugState((prev) => ({
                      ...prev,
                      watchExpressions: prev.watchExpressions.filter((w) => w !== expr),
                    }))
                  }
                />
              </motion.div>
            )}

            {navSection === 'toolchain' && (
              <motion.div
                key="toolchain"
                initial={{ opacity: 0.94 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0.94 }}
                transition={{ duration: 0.12 }}
                className="flex-1 min-h-0 flex flex-col"
              >
                <ToolchainView
                  projectName={activeTemplate.name}
                  crateName={activeTemplate.crateName}
                  files={files}
                  config={toolchain}
                  apkConfig={apkConfig}
                  onChange={setToolchain}
                  onApkChange={setApkConfig}
                  onSyncApkToFiles={handleSyncApkToFiles}
                  onTriggerBuild={() => {
                    executeCompile('build');
                    setNavSection('workspace');
                    setDrawerTab('output');
                    setDrawerCollapsed(false);
                    setMobileConsoleOpen(true);
                  }}
                />
              </motion.div>
            )}

            {navSection === 'templates' && (
              <motion.div
                key="templates"
                initial={{ opacity: 0.94 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0.94 }}
                transition={{ duration: 0.12 }}
                className="flex-1 min-h-0 flex flex-col"
              >
                <TemplatesView
                  templates={PROJECT_TEMPLATES}
                  activeTemplateId={templateId}
                  onSelectTemplate={handleSelectTemplate}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Mobile Slide-Over Acode Navigation Drawer */}
        <AnimatePresence>
          {drawerOpen && (
            <div className="lg:hidden fixed inset-0 z-50 flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setDrawerOpen(false)}
                className="absolute inset-0 bg-black/60"
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-[84vw] max-w-[330px] h-full shadow-2xl border-r"
                style={{ borderColor: 'var(--acode-border)' }}
              >
                <AcodeSidebar
                  activeApp={sidebarApp}
                  onSelectApp={setSidebarApp}
                  onClose={() => setDrawerOpen(false)}
                  projectName={activeTemplate.crateName}
                  files={files}
                  openTabPaths={openTabs.map((t) => t.path)}
                  activeFilePath={activeFile.path}
                  diagnostics={compileResult.diagnostics}
                  themeId={themeId}
                  onThemeChange={setThemeId}
                  editorFontSize={editorFontSize}
                  onFontSizeChange={setEditorFontSize}
                  quickToolsExpanded={quickToolsExpanded}
                  onToggleQuickTools={() => setQuickToolsExpanded((v) => !v)}
                  mobileSplit={mobileSplit}
                  onToggleMobileSplit={() => setMobileSplit((s) => !s)}
                  onSelectFile={openFile}
                  onCloseTab={closeTab}
                  onCreateFile={handleCreateFile}
                  onDeleteFile={handleDeleteFile}
                  onRenameFile={handleRenameFile}
                  onDuplicateFile={handleDuplicateFile}
                  onJumpToLocation={handleJumpToLocation}
                  onOpenTemplates={() => setNavSection('templates')}
                  onOpenViewport={() => { setNavSection('workspace'); setMobileViewportFull(true); }}
                  onOpenDebug={() => setNavSection('debugger')}
                  onOpenToolchain={() => setNavSection('toolchain')}
                />
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Acode Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={paletteCommands}
      />
    </div>
  );
}
