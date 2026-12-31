'use client';

import React, { useMemo, useState } from 'react';
import {
  FileCode2,
  FileCog,
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Check,
  X,
  Pencil,
  Copy,
  Download,
  LayoutGrid,
} from 'lucide-react';
import { Diagnostic, ProjectFile } from '@/lib/types';
import { downloadTextNativeOrWeb } from '@/lib/native-bridge';

interface FileExplorerProps {
  projectName: string;
  files: ProjectFile[];
  activeFilePath: string;
  diagnostics: Diagnostic[];
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onRenameFile?: (oldPath: string, newPath: string) => void;
  onDuplicateFile?: (path: string) => void;
  onOpenTemplates?: () => void;
}

function getFileIcon(path: string) {
  if (path.endsWith('.rs') || path.endsWith('.wgsl')) {
    return <FileCode2 className="w-3.5 h-3.5 text-[#e06c3a] shrink-0" />;
  }
  if (path.endsWith('.toml') || path.endsWith('.xml')) {
    return <FileCog className="w-3.5 h-3.5 text-[#6db5d9] shrink-0" />;
  }
  return <FileText className="w-3.5 h-3.5 text-[#98a3b3] shrink-0" />;
}

export function FileExplorer({
  projectName,
  files,
  activeFilePath,
  diagnostics,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onRenameFile,
  onDuplicateFile,
  onOpenTemplates,
}: FileExplorerProps) {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState('src/math.rs');
  const [createError, setCreateError] = useState<string | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const errorCountByFile = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of diagnostics) {
      if (d.severity === 'error') {
        map.set(d.file, (map.get(d.file) ?? 0) + 1);
      }
    }
    return map;
  }, [diagnostics]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? files.filter((f) => f.path.toLowerCase().includes(q)) : files;
    return [...list].sort((a, b) => a.path.localeCompare(b.path));
  }, [files, search]);

  const sanitizePath = (raw: string): string =>
    raw.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');

  const submitNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePath(newPath);
    if (!cleaned || cleaned.includes('..')) {
      setCreateError('Enter a valid relative file path');
      return;
    }
    if (files.some((f) => f.path === cleaned)) {
      setCreateError('File already exists');
      return;
    }
    onCreateFile(cleaned);
    setCreating(false);
    setCreateError(null);
    setNewPath('src/utils.rs');
  };

  const submitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingPath || !onRenameFile) return;
    const cleaned = sanitizePath(renameValue);
    if (!cleaned || cleaned.includes('..') || cleaned === renamingPath || files.some((f) => f.path === cleaned)) {
      setRenamingPath(null);
      return;
    }
    onRenameFile(renamingPath, cleaned);
    setRenamingPath(null);
  };

  const downloadSingleFile = (file: ProjectFile) => {
    downloadTextNativeOrWeb(file.path.split('/').pop() ?? 'file.txt', file.content, 'text/plain');
  };

  return (
    <div
      className="flex flex-col h-full w-full select-none"
      style={{ backgroundColor: 'var(--acode-secondary)', color: 'var(--acode-text)' }}
    >
      {/* Explorer Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 h-9 border-b shrink-0"
        style={{ borderColor: 'var(--acode-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--acode-active)' }} />
          <span className="text-xs font-semibold truncate">{projectName}</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenTemplates && (
            <button
              type="button"
              onClick={onOpenTemplates}
              aria-label="Browse starter templates"
              className="lg:hidden min-w-[34px] min-h-[34px] px-2 flex items-center gap-1 rounded-md text-[11px] font-medium hover:bg-white/[0.06]"
              style={{ color: 'var(--acode-active)' }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Templates</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCreating((v) => !v);
              setCreateError(null);
            }}
            aria-label="Create new file"
            className="min-w-[32px] min-h-[32px] md:min-w-[26px] md:min-h-[26px] flex items-center justify-center rounded-md hover:bg-white/[0.06] transition-colors"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Input */}
      <div className="p-2 border-b shrink-0" style={{ borderColor: 'var(--acode-border)' }}>
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--acode-text-muted)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter files..."
            aria-label="Filter project files"
            className="w-full h-8 pl-8 pr-3 rounded-md border text-xs outline-none"
            style={{
              backgroundColor: 'var(--acode-bg)',
              borderColor: 'var(--acode-border)',
              color: 'var(--acode-text)',
            }}
          />
        </div>
      </div>

      {/* Inline New File Form */}
      {creating && (
        <form
          onSubmit={submitNewFile}
          className="p-2.5 border-b space-y-2 shrink-0"
          style={{
            backgroundColor: 'var(--acode-primary)',
            borderColor: 'var(--acode-border)',
          }}
        >
          <label className="block text-[11px] font-medium" style={{ color: 'var(--acode-text-secondary)' }} htmlFor="new-file-path">
            New file path
          </label>
          <input
            id="new-file-path"
            type="text"
            value={newPath}
            onChange={(e) => {
              setNewPath(e.target.value);
              setCreateError(null);
            }}
            placeholder="src/module.rs"
            className="w-full h-9 md:h-8 px-2.5 rounded-md border editor-font text-xs outline-none"
            style={{
              backgroundColor: 'var(--acode-bg)',
              borderColor: 'var(--acode-border)',
              color: 'var(--acode-text)',
            }}
            autoFocus
          />
          {createError && <p className="text-[11px]" style={{ color: 'var(--acode-err)' }}>{createError}</p>}
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1 h-8 rounded-md text-xs font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--acode-active)',
                color: 'var(--acode-active-text)',
              }}
            >
              <Check className="w-3.5 h-3.5" />
              Create
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="inline-flex items-center justify-center h-8 px-2.5 rounded-md hover:bg-white/[0.1] text-xs transition-colors"
              style={{ color: 'var(--acode-text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      )}

      {/* File List */}
      <div className="flex-1 overflow-y-auto py-1.5 px-1.5 space-y-0.5" role="list" aria-label="Project files">
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs" style={{ color: 'var(--acode-text-muted)' }}>
            No files match &ldquo;{search}&rdquo;
          </div>
        ) : (
          filtered.map((f) => {
            const isActive = f.path === activeFilePath;
            const errCount = errorCountByFile.get(f.path) ?? 0;
            const canModify = f.path !== 'Cargo.toml' && f.path !== 'src/main.rs';

            if (renamingPath === f.path) {
              return (
                <form key={f.path} onSubmit={submitRename} className="flex items-center gap-1 px-1.5 py-1">
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    aria-label="Rename file path"
                    className="flex-1 min-w-0 h-8 px-2 rounded border editor-font text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--acode-bg)',
                      borderColor: 'var(--acode-active)',
                      color: 'var(--acode-text)',
                    }}
                    autoFocus
                  />
                  <button
                    type="submit"
                    aria-label="Confirm rename"
                    className="w-7 h-7 flex items-center justify-center rounded"
                    style={{ backgroundColor: 'var(--acode-active)', color: 'var(--acode-active-text)' }}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingPath(null)}
                    aria-label="Cancel rename"
                    className="w-7 h-7 flex items-center justify-center rounded bg-white/[0.08]"
                    style={{ color: 'var(--acode-text-secondary)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={f.path}
                role="listitem"
                className="group flex items-center gap-0.5 rounded-md transition-colors hover:bg-white/[0.04]"
                style={{
                  backgroundColor: isActive ? 'var(--acode-active-soft)' : 'transparent',
                  color: isActive ? 'var(--acode-text)' : 'var(--acode-text-secondary)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(f.path)}
                  className="flex-1 min-w-0 flex items-center gap-2 px-2.5 min-h-[40px] md:min-h-[32px] text-left"
                >
                  {getFileIcon(f.path)}
                  <span className="text-xs editor-font truncate flex-1">{f.path}</span>
                  {errCount > 0 && (
                    <span className="text-[11px] editor-font font-semibold shrink-0" style={{ color: 'var(--acode-err)' }}>
                      {errCount}
                    </span>
                  )}
                </button>

                <div className={`${isActive ? 'flex' : 'hidden'} md:hidden md:group-hover:flex items-center pr-1 shrink-0`}>
                  <button
                    type="button"
                    onClick={() => downloadSingleFile(f)}
                    aria-label={`Download ${f.path}`}
                    title="Download"
                    className="min-w-[28px] min-h-[28px] md:min-w-[24px] md:min-h-[24px] flex items-center justify-center rounded opacity-70 hover:opacity-100"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                  {onDuplicateFile && (
                    <button
                      type="button"
                      onClick={() => onDuplicateFile(f.path)}
                      aria-label={`Duplicate ${f.path}`}
                      title="Duplicate"
                      className="min-w-[28px] min-h-[28px] md:min-w-[24px] md:min-h-[24px] flex items-center justify-center rounded opacity-70 hover:opacity-100"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}
                  {canModify && onRenameFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingPath(f.path);
                        setRenameValue(f.path);
                      }}
                      aria-label={`Rename ${f.path}`}
                      title="Rename"
                      className="min-w-[28px] min-h-[28px] md:min-w-[24px] md:min-h-[24px] flex items-center justify-center rounded opacity-70 hover:opacity-100"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  {canModify && files.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteFile(f.path)}
                      aria-label={`Delete ${f.path}`}
                      title="Delete"
                      className="min-w-[28px] min-h-[28px] md:min-w-[24px] md:min-h-[24px] flex items-center justify-center rounded opacity-70 hover:opacity-100"
                      style={{ color: 'var(--acode-err)' }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer summary */}
      <div
        className="px-3 py-2 border-t text-[11px] editor-font shrink-0"
        style={{ borderColor: 'var(--acode-border)', color: 'var(--acode-text-muted)' }}
      >
        {files.length} files · local workspace
      </div>
    </div>
  );
}
