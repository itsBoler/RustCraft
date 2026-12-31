'use client';

import React, { useMemo, useState } from 'react';
import {
  Bug,
  Check,
  Cpu,
  Eye,
  FileCode2,
  FolderOpen,
  LayoutGrid,
  Minus,
  Palette,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Diagnostic, ProjectFile, SidebarAppId } from '@/lib/types';
import { ACODE_THEMES, AcodeThemeId, searchAcrossFiles } from '@/lib/themes';
import { FileExplorer } from './file-explorer';

interface AcodeSidebarProps {
  activeApp: SidebarAppId;
  onSelectApp: (app: SidebarAppId) => void;
  onClose?: () => void;
  projectName: string;
  files: ProjectFile[];
  openTabPaths: string[];
  activeFilePath: string;
  diagnostics: Diagnostic[];
  themeId: AcodeThemeId;
  onThemeChange: (id: AcodeThemeId) => void;
  editorFontSize: number;
  onFontSizeChange: (size: number) => void;
  quickToolsExpanded: boolean;
  onToggleQuickTools: () => void;
  mobileSplit: boolean;
  onToggleMobileSplit: () => void;
  onSelectFile: (path: string) => void;
  onCloseTab: (path: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onDuplicateFile: (path: string) => void;
  onJumpToLocation: (file: string, line: number) => void;
  onOpenTemplates: () => void;
  onOpenViewport: () => void;
  onOpenDebug: () => void;
  onOpenToolchain: () => void;
}

const RAIL_ITEMS: {
  id: SidebarAppId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: 'viewport' | 'debug' | 'toolchain' | 'templates';
}[] = [
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'viewport', label: 'Viewport', icon: Eye, action: 'viewport' },
  { id: 'debug', label: 'Debug', icon: Bug, action: 'debug' },
  { id: 'toolchain', label: 'APK', icon: Cpu, action: 'toolchain' },
  { id: 'templates', label: 'Templates', icon: LayoutGrid, action: 'templates' },
  { id: 'settings', label: 'Themes', icon: Palette },
];

export function AcodeSidebar({
  activeApp,
  onSelectApp,
  onClose,
  projectName,
  files,
  openTabPaths,
  activeFilePath,
  diagnostics,
  themeId,
  onThemeChange,
  editorFontSize,
  onFontSizeChange,
  quickToolsExpanded,
  onToggleQuickTools,
  mobileSplit,
  onToggleMobileSplit,
  onSelectFile,
  onCloseTab,
  onCreateFile,
  onDeleteFile,
  onRenameFile,
  onDuplicateFile,
  onJumpToLocation,
  onOpenTemplates,
  onOpenViewport,
  onOpenDebug,
  onOpenToolchain,
}: AcodeSidebarProps) {
  const [globalQuery, setGlobalQuery] = useState('');

  const matches = useMemo(
    () => searchAcrossFiles(files, globalQuery, 60),
    [files, globalQuery]
  );

  const handleRailClick = (item: (typeof RAIL_ITEMS)[number]) => {
    if (item.action === 'viewport') {
      onOpenViewport();
      onClose?.();
      return;
    }
    if (item.action === 'debug') {
      onOpenDebug();
      onClose?.();
      return;
    }
    if (item.action === 'toolchain') {
      onOpenToolchain();
      onClose?.();
      return;
    }
    if (item.action === 'templates') {
      onOpenTemplates();
      onClose?.();
      return;
    }
    onSelectApp(item.id);
  };

  const openTabs = useMemo(
    () => openTabPaths.map((p) => files.find((f) => f.path === p)).filter(Boolean) as ProjectFile[],
    [openTabPaths, files]
  );

  return (
    <div
      className="flex h-full w-full min-h-0 overflow-hidden"
      style={{ backgroundColor: 'var(--acode-secondary)', color: 'var(--acode-text)' }}
    >
      {/* Acode Left Icon Activity Rail */}
      <div
        className="w-12 shrink-0 flex flex-col items-center py-2 gap-1 border-r"
        style={{
          backgroundColor: 'var(--acode-primary)',
          borderColor: 'var(--acode-border)',
        }}
        role="tablist"
        aria-label="Sidebar apps"
      >
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeApp === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={item.label}
              title={item.label}
              onClick={() => handleRailClick(item)}
              className="relative w-10 h-10 flex items-center justify-center rounded-md transition-colors"
              style={{
                color: active ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
                backgroundColor: active ? 'var(--acode-active-soft)' : 'transparent',
              }}
            >
              <Icon className="w-[18px] h-[18px]" />
            </button>
          );
        })}
      </div>

      {/* Active Sidebar App Content */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {activeApp === 'files' && (
          <div className="flex flex-col h-full min-h-0">
            {/* Open Files List (signature Acode drawer section) */}
            {openTabs.length > 0 && (
              <div
                className="border-b shrink-0"
                style={{ borderColor: 'var(--acode-border)' }}
              >
                <div className="flex items-center justify-between px-3 h-9">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--acode-text-muted)' }}
                  >
                    Open files ({openTabs.length})
                  </span>
                  {onClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close drawer"
                      className="w-7 h-7 flex items-center justify-center rounded"
                      style={{ color: 'var(--acode-text-secondary)' }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="max-h-[140px] overflow-y-auto px-1.5 pb-1.5 space-y-0.5">
                  {openTabs.map((tab) => {
                    const isActive = tab.path === activeFilePath;
                    const name = tab.path.split('/').pop() ?? tab.path;
                    return (
                      <div
                        key={tab.path}
                        className="flex items-center gap-1 rounded px-1.5 min-h-[34px]"
                        style={{
                          backgroundColor: isActive ? 'var(--acode-active-soft)' : 'transparent',
                          color: isActive ? 'var(--acode-text)' : 'var(--acode-text-secondary)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectFile(tab.path);
                            onClose?.();
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left py-1"
                        >
                          <FileCode2
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: isActive ? 'var(--acode-active)' : 'var(--acode-text-muted)' }}
                          />
                          <span className="text-xs editor-font truncate">{name}</span>
                        </button>
                        {openTabs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onCloseTab(tab.path)}
                            aria-label={`Close ${tab.path}`}
                            className="w-6 h-6 flex items-center justify-center rounded opacity-70 hover:opacity-100"
                            style={{ color: 'var(--acode-text-muted)' }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0">
              <FileExplorer
                projectName={projectName}
                files={files}
                activeFilePath={activeFilePath}
                diagnostics={diagnostics}
                onSelectFile={(path) => {
                  onSelectFile(path);
                  onClose?.();
                }}
                onCreateFile={(path) => {
                  onCreateFile(path);
                  onClose?.();
                }}
                onDeleteFile={onDeleteFile}
                onRenameFile={onRenameFile}
                onDuplicateFile={onDuplicateFile}
              />
            </div>
          </div>
        )}

        {activeApp === 'search' && (
          <div className="flex flex-col h-full min-h-0">
            <div
              className="flex items-center justify-between px-3 h-10 border-b shrink-0"
              style={{
                backgroundColor: 'var(--acode-primary)',
                borderColor: 'var(--acode-border)',
              }}
            >
              <span className="text-xs font-semibold">Search in files</span>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close drawer"
                  className="w-7 h-7 flex items-center justify-center rounded"
                  style={{ color: 'var(--acode-text-secondary)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="p-2.5 border-b shrink-0" style={{ borderColor: 'var(--acode-border)' }}>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--acode-text-muted)' }}
                />
                <input
                  type="text"
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  placeholder="Search workspace..."
                  aria-label="Search across all project files"
                  autoFocus
                  className="w-full h-9 pl-8 pr-3 rounded-md border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--acode-bg)',
                    borderColor: 'var(--acode-border)',
                    color: 'var(--acode-text)',
                  }}
                />
              </div>
              {globalQuery.trim() && (
                <p className="text-[11px] editor-font mt-1.5" style={{ color: 'var(--acode-text-muted)' }}>
                  {matches.length} result{matches.length === 1 ? '' : 's'}
                </p>
              )}
            </div>
            <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--acode-border)' }}>
              {!globalQuery.trim() ? (
                <p className="p-4 text-xs" style={{ color: 'var(--acode-text-muted)' }}>
                  Search symbols, WGSL uniforms, or Cargo dependencies across all project files.
                </p>
              ) : matches.length === 0 ? (
                <p className="p-4 text-xs" style={{ color: 'var(--acode-text-muted)' }}>
                  No matches for &ldquo;{globalQuery}&rdquo;.
                </p>
              ) : (
                matches.map((m, idx) => (
                  <button
                    key={`${m.file}:${m.line}:${idx}`}
                    type="button"
                    onClick={() => {
                      onJumpToLocation(m.file, m.line);
                      onClose?.();
                    }}
                    className="w-full px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] editor-font">
                      <span className="truncate font-medium" style={{ color: 'var(--acode-active)' }}>
                        {m.file}
                      </span>
                      <span className="shrink-0" style={{ color: 'var(--acode-text-muted)' }}>
                        :{m.line}
                      </span>
                    </div>
                    <p
                      className="text-[11px] editor-font truncate mt-0.5"
                      style={{ color: 'var(--acode-text-secondary)' }}
                    >
                      {m.preview}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {activeApp === 'settings' && (
          <div className="flex flex-col h-full min-h-0">
            <div
              className="flex items-center justify-between px-3 h-10 border-b shrink-0"
              style={{
                backgroundColor: 'var(--acode-primary)',
                borderColor: 'var(--acode-border)',
              }}
            >
              <span className="text-xs font-semibold">Themes &amp; Editor</span>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close drawer"
                  className="w-7 h-7 flex items-center justify-center rounded"
                  style={{ color: 'var(--acode-text-secondary)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              <div className="space-y-1.5">
                <p
                  className="text-[11px] font-semibold uppercase tracking-wider px-0.5"
                  style={{ color: 'var(--acode-text-muted)' }}
                >
                  App Theme
                </p>
                <div className="space-y-1.5">
                  {ACODE_THEMES.map((t) => {
                    const selected = t.id === themeId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onThemeChange(t.id)}
                        className="w-full flex items-center gap-3 p-2.5 rounded-lg border text-left transition-colors"
                        style={{
                          backgroundColor: selected ? 'var(--acode-active-soft)' : 'var(--acode-bg)',
                          borderColor: selected ? 'var(--acode-active)' : 'var(--acode-border)',
                        }}
                      >
                        <div className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                          {t.swatch.map((hex, i) => (
                            <span
                              key={i}
                              className="w-4 h-4 rounded-full border border-white/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium truncate">{t.name}</div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--acode-text-muted)' }}>
                            {t.subtitle}
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--acode-active)' }} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--acode-border)' }}>
                <p
                  className="text-[11px] font-semibold uppercase tracking-wider px-0.5"
                  style={{ color: 'var(--acode-text-muted)' }}
                >
                  Editor Preferences
                </p>

                <div
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg border"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)' }}
                >
                  <span className="text-xs">Font size</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onFontSizeChange(Math.max(11, editorFontSize - 1))}
                      aria-label="Decrease font size"
                      className="w-7 h-7 flex items-center justify-center rounded border"
                      style={{ borderColor: 'var(--acode-border)' }}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs editor-font w-6 text-center">{editorFontSize}</span>
                    <button
                      type="button"
                      onClick={() => onFontSizeChange(Math.min(18, editorFontSize + 1))}
                      aria-label="Increase font size"
                      className="w-7 h-7 flex items-center justify-center rounded border"
                      style={{ borderColor: 'var(--acode-border)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <label
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg border cursor-pointer"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)' }}
                >
                  <span className="text-xs">Expand QuickTools (2 rows)</span>
                  <input
                    type="checkbox"
                    checked={quickToolsExpanded}
                    onChange={onToggleQuickTools}
                    style={{ accentColor: 'var(--acode-active)' }}
                    className="w-4 h-4"
                  />
                </label>

                <label
                  className="lg:hidden flex items-center justify-between px-3 py-2.5 rounded-lg border cursor-pointer"
                  style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)' }}
                >
                  <span className="text-xs">Split wgpu Viewport</span>
                  <input
                    type="checkbox"
                    checked={mobileSplit}
                    onChange={onToggleMobileSplit}
                    style={{ accentColor: 'var(--acode-active)' }}
                    className="w-4 h-4"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
