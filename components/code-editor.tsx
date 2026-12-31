'use client';

import React, { useMemo, useRef, useEffect, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Search,
  Undo2,
  Redo2,
  X,
  Minus,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Command,
} from 'lucide-react';
import { Diagnostic, ProjectFile } from '@/lib/types';
import { TOKEN_CLASS_MAP, tokenizeLine } from '@/lib/syntax-highlight';

interface CodeEditorProps {
  file: ProjectFile;
  onChange: (newContent: string) => void;
  diagnostics: Diagnostic[];
  breakpoints: number[];
  onToggleBreakpoint: (line: number) => void;
  activeDebugLine: number | null;
  jumpTarget: { line: number; nonce: number } | null;
  findOpenSignal?: number;
  onFormat: () => void;
  onRunShortcut: () => void;
  onOpenCommandPalette?: () => void;
  fontSize?: number;
  onFontSizeChange?: (size: number) => void;
  quickToolsExpanded?: boolean;
  onToggleQuickTools?: () => void;
}

const QUICK_SYMBOLS = [
  '->',
  '::',
  '=>',
  '{',
  '}',
  '(',
  ')',
  '[',
  ']',
  ';',
  '&',
  "'a",
  '"',
  '_',
  '<',
  '>',
  '=',
  'f32',
  'vec3f',
  'let ',
  'fn ',
];

export function CodeEditor({
  file,
  onChange,
  diagnostics,
  breakpoints,
  onToggleBreakpoint,
  activeDebugLine,
  jumpTarget,
  findOpenSignal,
  onFormat,
  onRunShortcut,
  onOpenCommandPalette,
  fontSize = 13,
  onFontSizeChange,
  quickToolsExpanded = true,
  onToggleQuickTools,
}: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [ctrlArmed, setCtrlArmed] = useState(false);
  const [caretInfo, setCaretInfo] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  // Per-file undo/redo history stacks stored in React state (avoids reading refs during render)
  const [historyMap, setHistoryMap] = useState<
    Record<string, { undo: string[]; redo: string[] }>
  >({});

  const currentHistory = historyMap[file.path] ?? { undo: [], redo: [] };
  const canUndo = currentHistory.undo.length > 0;
  const canRedo = currentHistory.redo.length > 0;

  // Open Find bar when triggered externally (e.g. Overflow Menu / Command Palette)
  useEffect(() => {
    if (!findOpenSignal) return;
    const raf = window.requestAnimationFrame(() => setFindOpen(true));
    return () => window.cancelAnimationFrame(raf);
  }, [findOpenSignal]);

  const commitChange = (nextContent: string) => {
    if (nextContent === file.content) return;
    const prevContent = file.content;
    const path = file.path;
    setHistoryMap((prev) => {
      const existing = prev[path] ?? { undo: [], redo: [] };
      const nextUndo = [...existing.undo, prevContent];
      if (nextUndo.length > 50) nextUndo.shift();
      return {
        ...prev,
        [path]: { undo: nextUndo, redo: [] },
      };
    });
    onChange(nextContent);
  };

  const handleUndo = () => {
    const existing = historyMap[file.path];
    if (!existing || existing.undo.length === 0) return;
    const prevContent = existing.undo[existing.undo.length - 1];
    const currentContent = file.content;
    const path = file.path;
    setHistoryMap((prev) => {
      const h = prev[path] ?? { undo: [], redo: [] };
      if (h.undo.length === 0) return prev;
      return {
        ...prev,
        [path]: {
          undo: h.undo.slice(0, -1),
          redo: [...h.redo, currentContent],
        },
      };
    });
    onChange(prevContent);
    window.requestAnimationFrame(() => updateCaretInfo());
  };

  const handleRedo = () => {
    const existing = historyMap[file.path];
    if (!existing || existing.redo.length === 0) return;
    const nextContent = existing.redo[existing.redo.length - 1];
    const currentContent = file.content;
    const path = file.path;
    setHistoryMap((prev) => {
      const h = prev[path] ?? { undo: [], redo: [] };
      if (h.redo.length === 0) return prev;
      return {
        ...prev,
        [path]: {
          undo: [...h.undo, currentContent],
          redo: h.redo.slice(0, -1),
        },
      };
    });
    onChange(nextContent);
    window.requestAnimationFrame(() => updateCaretInfo());
  };

  const lines = useMemo(() => file.content.split('\n'), [file.content]);
  const lineHeight = Math.round(fontSize * 1.65);

  const matchCount = useMemo(() => {
    if (!findQuery) return 0;
    let count = 0;
    let idx = 0;
    const lowerContent = file.content.toLowerCase();
    const lowerQ = findQuery.toLowerCase();
    while ((idx = lowerContent.indexOf(lowerQ, idx)) !== -1) {
      count++;
      idx += lowerQ.length;
    }
    return count;
  }, [file.content, findQuery]);

  const diagByLine = useMemo(() => {
    const map = new Map<number, Diagnostic>();
    for (const d of diagnostics) {
      if (d.file === file.path) {
        const existing = map.get(d.line);
        if (!existing || d.severity === 'error') {
          map.set(d.line, d);
        }
      }
    }
    return map;
  }, [diagnostics, file.path]);

  const fileErrorCount = useMemo(
    () => diagnostics.filter((d) => d.file === file.path && d.severity === 'error').length,
    [diagnostics, file.path]
  );

  useEffect(() => {
    if (!jumpTarget || !textareaRef.current) return;
    const targetTop = Math.max(0, (jumpTarget.line - 4) * lineHeight);
    textareaRef.current.scrollTop = targetTop;
    if (preRef.current) preRef.current.scrollTop = targetTop;
    if (gutterRef.current) gutterRef.current.scrollTop = targetTop;
  }, [jumpTarget, lineHeight]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const updateCaretInfo = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const before = ta.value.slice(0, ta.selectionStart);
    const split = before.split('\n');
    setCaretInfo({
      line: split.length,
      col: split[split.length - 1].length + 1,
    });
  };

  const moveCaret = (direction: 'left' | 'right' | 'up' | 'down') => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const text = ta.value;
    let nextPos = pos;

    if (direction === 'left') {
      nextPos = Math.max(0, pos - 1);
    } else if (direction === 'right') {
      nextPos = Math.min(text.length, pos + 1);
    } else {
      const before = text.slice(0, pos);
      const lineStart = before.lastIndexOf('\n') + 1;
      const col = pos - lineStart;
      if (direction === 'up') {
        if (lineStart === 0) {
          nextPos = 0;
        } else {
          const prevLineEnd = lineStart - 1;
          const prevLineStart = text.lastIndexOf('\n', prevLineEnd - 1) + 1;
          nextPos = Math.min(prevLineEnd, prevLineStart + col);
        }
      } else {
        const curLineEnd = text.indexOf('\n', pos);
        if (curLineEnd === -1) {
          nextPos = text.length;
        } else {
          const nextLineStart = curLineEnd + 1;
          const nextLineEnd = text.indexOf('\n', nextLineStart);
          const actualEnd = nextLineEnd === -1 ? text.length : nextLineEnd;
          nextPos = Math.min(actualEnd, nextLineStart + col);
        }
      }
    }

    ta.focus();
    ta.setSelectionRange(nextPos, nextPos);
    updateCaretInfo();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (ctrlArmed) {
      const key = e.key.toLowerCase();
      setCtrlArmed(false);
      if (key === 'f') {
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (key === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (key === 's') {
        e.preventDefault();
        onFormat();
        return;
      }
      if (key === 'r' || key === 'enter') {
        e.preventDefault();
        onRunShortcut();
        return;
      }
      if (key === 'p' && onOpenCommandPalette) {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRunShortcut();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(true);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'p' && onOpenCommandPalette) {
      e.preventDefault();
      onOpenCommandPalette();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      onFormat();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (canUndo) {
        e.preventDefault();
        handleUndo();
      }
      return;
    }
    if (
      ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') ||
      ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'z')
    ) {
      if (canRedo) {
        e.preventDefault();
        handleRedo();
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = `${file.content.slice(0, start)}    ${file.content.slice(end)}`;
      commitChange(next);
      window.requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 4;
        updateCaretInfo();
      });
    }
  };

  const insertSymbol = (sym: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      commitChange(`${file.content}${sym}`);
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const next = `${file.content.slice(0, start)}${sym}${file.content.slice(end)}`;
    commitChange(next);
    window.requestAnimationFrame(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + sym.length;
      updateCaretInfo();
    });
  };

  const toggleCommentLine = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = file.content.slice(0, pos);
    const lineStart = before.lastIndexOf('\n') + 1;
    const nextNl = file.content.indexOf('\n', pos);
    const lineEnd = nextNl === -1 ? file.content.length : nextNl;
    const currentLine = file.content.slice(lineStart, lineEnd);
    const trimmed = currentLine.trimStart();
    let updatedLine: string;
    if (file.language === 'xml') {
      const indent = currentLine.slice(0, currentLine.length - trimmed.length);
      if (trimmed.startsWith('<!--') && trimmed.endsWith('-->')) {
        updatedLine = `${indent}${trimmed.slice(4, -3).trim()}`;
      } else {
        updatedLine = `${indent}<!-- ${trimmed} -->`;
      }
    } else {
      const prefix = file.language === 'toml' ? '# ' : '// ';
      updatedLine = trimmed.startsWith(prefix.trim())
        ? currentLine.replace(new RegExp(`^(\\s*)${prefix.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?`), '$1')
        : currentLine.replace(/^(\s*)/, `$1${prefix}`);
    }
    const next = `${file.content.slice(0, lineStart)}${updatedLine}${file.content.slice(lineEnd)}`;
    commitChange(next);
    window.requestAnimationFrame(() => {
      ta.focus();
    });
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const next = file.content.replace(new RegExp(escaped, 'gi'), () => replaceQuery);
    commitChange(next);
  };

  const handleFindJump = () => {
    if (!findQuery || !textareaRef.current) return;
    const ta = textareaRef.current;
    const from = ta.selectionEnd || 0;
    const lower = file.content.toLowerCase();
    const q = findQuery.toLowerCase();
    let idx = lower.indexOf(q, from);
    if (idx === -1) idx = lower.indexOf(q, 0);
    if (idx === -1) return;
    ta.focus();
    ta.setSelectionRange(idx, idx + findQuery.length);
    const lineNum = file.content.slice(0, idx).split('\n').length;
    const top = Math.max(0, (lineNum - 3) * lineHeight);
    ta.scrollTop = top;
    syncScroll();
    updateCaretInfo();
  };

  return (
    <div
      className="flex flex-col h-full w-full min-w-0"
      style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text)' }}
    >
      {/* Desktop Editor Status Strip (hidden on mobile for pure Acode full-height code view) */}
      <div
        className="hidden lg:flex items-center justify-between gap-2 px-3 h-8 border-b shrink-0"
        style={{
          backgroundColor: 'var(--acode-secondary)',
          borderColor: 'var(--acode-border)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 text-[11px] editor-font">
          <span className="font-medium truncate">{file.path}</span>
          <span style={{ color: 'var(--acode-text-muted)' }} aria-hidden="true">·</span>
          <span style={{ color: 'var(--acode-text-muted)' }}>
            Ln {caretInfo.line}, Col {caretInfo.col}
          </span>
          <span style={{ color: 'var(--acode-text-muted)' }} aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            {fileErrorCount > 0 ? (
              <>
                <AlertCircle className="w-3 h-3" style={{ color: 'var(--acode-err)' }} />
                <span style={{ color: 'var(--acode-err)' }}>{fileErrorCount} err</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--acode-ok)' }} />
                <span style={{ color: 'var(--acode-text-secondary)' }}>clean</span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setFindOpen((o) => !o)}
            aria-label="Toggle find and replace"
            className="w-6 h-6 flex items-center justify-center rounded transition-colors"
            style={{
              backgroundColor: findOpen ? 'var(--acode-active-soft)' : 'transparent',
              color: findOpen ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
            }}
            title="Find & replace (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          {onFontSizeChange && (
            <div className="flex items-center gap-0.5 px-1">
              <button
                type="button"
                onClick={() => onFontSizeChange(Math.max(11, fontSize - 1))}
                aria-label="Decrease editor font size"
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-white/[0.06]"
                style={{ color: 'var(--acode-text-secondary)' }}
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="text-[11px] editor-font w-5 text-center" style={{ color: 'var(--acode-text-muted)' }}>
                {fontSize}
              </span>
              <button
                type="button"
                onClick={() => onFontSizeChange(Math.min(18, fontSize + 1))}
                aria-label="Increase editor font size"
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-white/[0.06]"
                style={{ color: 'var(--acode-text-secondary)' }}
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onFormat}
            className="inline-flex items-center gap-1 px-2 h-6 rounded text-[11px] font-medium hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            style={{ color: 'var(--acode-text-secondary)' }}
            aria-label="Format current file"
          >
            <Sparkles className="w-3 h-3" />
            <span>Format</span>
          </button>
        </div>
      </div>

      {/* Acode-style Collapsible Find & Replace Bar */}
      {findOpen && (
        <div
          className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 border-b shrink-0"
          style={{
            backgroundColor: 'var(--acode-primary)',
            borderColor: 'var(--acode-border)',
          }}
        >
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleFindJump();
            }}
            placeholder="Find..."
            aria-label="Find text in file"
            className="flex-1 min-w-[100px] h-8 px-2.5 rounded border editor-font text-xs outline-none"
            style={{
              backgroundColor: 'var(--acode-bg)',
              borderColor: 'var(--acode-border)',
              color: 'var(--acode-text)',
            }}
            autoFocus
          />
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace..."
            aria-label="Replace text in file"
            className="flex-1 min-w-[100px] h-8 px-2.5 rounded border editor-font text-xs outline-none"
            style={{
              backgroundColor: 'var(--acode-bg)',
              borderColor: 'var(--acode-border)',
              color: 'var(--acode-text)',
            }}
          />
          <span className="text-[11px] editor-font whitespace-nowrap px-1" style={{ color: 'var(--acode-text-muted)' }}>
            {matchCount}
          </span>
          <button
            type="button"
            onClick={handleFindJump}
            className="px-2.5 h-8 rounded text-[11px] font-medium"
            style={{ backgroundColor: 'var(--acode-secondary)', color: 'var(--acode-text)' }}
          >
            Next
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            className="px-2.5 h-8 rounded text-[11px] font-medium"
            style={{ backgroundColor: 'var(--acode-active-soft)', color: 'var(--acode-active)' }}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close find bar"
            className="w-7 h-7 flex items-center justify-center rounded"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Editor Surface */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Acode-style Line Number & Breakpoint Gutter */}
        <div
          ref={gutterRef}
          className="w-11 shrink-0 overflow-hidden border-r pt-3 pb-10 select-none"
          style={{
            backgroundColor: 'var(--acode-gutter)',
            borderColor: 'var(--acode-border)',
          }}
          aria-label="Editor line numbers and breakpoints"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const hasBp = breakpoints.includes(lineNum);
            const isDebugActive = activeDebugLine === lineNum;
            const isCaretLine = caretInfo.line === lineNum;
            const diag = diagByLine.get(lineNum);
            return (
              <button
                key={lineNum}
                type="button"
                onClick={() => onToggleBreakpoint(lineNum)}
                style={{
                  height: `${lineHeight}px`,
                  color: isDebugActive
                    ? 'var(--acode-active)'
                    : diag?.severity === 'error'
                      ? 'var(--acode-err)'
                      : isCaretLine
                        ? 'var(--acode-text)'
                        : 'var(--acode-text-muted)',
                  backgroundColor: isDebugActive
                    ? 'var(--acode-active-soft)'
                    : diag?.severity === 'error'
                      ? 'rgba(240, 82, 82, 0.12)'
                      : 'transparent',
                }}
                title={hasBp ? `Remove breakpoint on line ${lineNum}` : `Toggle breakpoint on line ${lineNum}`}
                aria-label={`${hasBp ? 'Remove' : 'Set'} breakpoint on line ${lineNum}`}
                className="w-full px-1.5 flex items-center justify-end gap-1 editor-font text-[11px] transition-colors"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: hasBp ? 'var(--acode-err)' : 'transparent' }}
                  aria-hidden="true"
                />
                <span>{lineNum}</span>
              </button>
            );
          })}
        </div>

        {/* Highlighted Overlay + Native Textarea */}
        <div className="relative flex-1 min-w-0 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            style={{ fontSize: `${fontSize}px`, lineHeight: `${lineHeight}px` }}
            className="pointer-events-none absolute inset-0 m-0 pt-3 pb-10 px-3.5 overflow-hidden editor-font whitespace-pre"
          >
            {lines.map((line, idx) => {
              const lineNum = idx + 1;
              const isDebugActive = activeDebugLine === lineNum;
              const isCaretLine = caretInfo.line === lineNum;
              const diag = diagByLine.get(lineNum);
              const tokens = tokenizeLine(line, file.language);
              return (
                <div
                  key={lineNum}
                  style={{
                    height: `${lineHeight}px`,
                    backgroundColor: isDebugActive
                      ? 'var(--acode-active-soft)'
                      : diag?.severity === 'error'
                        ? 'rgba(240, 82, 82, 0.11)'
                        : diag?.severity === 'warning'
                          ? 'rgba(240, 180, 41, 0.08)'
                          : isCaretLine
                            ? 'rgba(255, 255, 255, 0.03)'
                            : 'transparent',
                  }}
                  className={`-mx-3.5 px-3.5 ${
                    diag?.severity === 'error'
                      ? 'underline decoration-[#f05252] decoration-wavy underline-offset-4'
                      : ''
                  }`}
                >
                  {tokens.length === 0 ? '\u00a0' : tokens.map((tok, ti) => (
                    <span key={ti} className={TOKEN_CLASS_MAP[tok.kind]}>
                      {tok.text}
                    </span>
                  ))}
                </div>
              );
            })}
          </pre>

          <textarea
            ref={textareaRef}
            value={file.content}
            onChange={(e) => {
              commitChange(e.target.value);
              updateCaretInfo();
            }}
            onClick={updateCaretInfo}
            onKeyUp={updateCaretInfo}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeight}px`,
              caretColor: 'var(--acode-active)',
            }}
            aria-label={`Code editor for ${file.path}`}
            className="absolute inset-0 w-full h-full pt-3 pb-10 px-3.5 bg-transparent text-transparent resize-none outline-none overflow-auto editor-font whitespace-pre selection:bg-[#3399ff]/30"
          />
        </div>
      </div>

      {/* Signature Acode QuickTools Bottom Toolbar (Mobile & Tablet) */}
      <div
        className="flex lg:hidden flex-col border-t shrink-0 pb-safe"
        style={{
          backgroundColor: 'var(--acode-primary)',
          borderColor: 'var(--acode-border)',
        }}
        aria-label="Acode QuickTools bar"
      >
        {/* Row 1: Ctrl, Tab, Cursor Arrows, Undo/Redo, Search, Command, Toggler */}
        <div className="flex items-center justify-between px-0.5 h-10 overflow-x-auto">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCtrlArmed((v) => !v)}
            aria-pressed={ctrlArmed}
            aria-label="Toggle sticky Ctrl modifier"
            className="min-w-[32px] h-8 px-1 rounded text-[11px] font-semibold editor-font shrink-0 transition-colors"
            style={{
              backgroundColor: ctrlArmed ? 'var(--acode-active)' : 'transparent',
              color: ctrlArmed ? 'var(--acode-active-text)' : 'var(--acode-text-secondary)',
            }}
          >
            ctrl
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertSymbol('    ')}
            aria-label="Insert tab indent"
            className="min-w-[30px] h-8 px-1 rounded text-[11px] font-medium editor-font shrink-0 active:bg-white/10"
            style={{ color: 'var(--acode-text-secondary)' }}
          >
            tab
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => moveCaret('left')}
            aria-label="Move cursor left"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => moveCaret('up')}
            aria-label="Move cursor up"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => moveCaret('down')}
            aria-label="Move cursor down"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => moveCaret('right')}
            aria-label="Move cursor right"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo edit"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 disabled:opacity-30 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo edit"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 disabled:opacity-30 active:bg-white/10"
            style={{ color: 'var(--acode-text)' }}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setFindOpen((o) => !o)}
            aria-label="Toggle find and replace"
            className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
            style={{ color: findOpen ? 'var(--acode-active)' : 'var(--acode-text)' }}
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          {onOpenCommandPalette && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onOpenCommandPalette}
              aria-label="Open command palette"
              className="min-w-[28px] flex-1 h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
              style={{ color: 'var(--acode-active)' }}
            >
              <Command className="w-3.5 h-3.5" />
            </button>
          )}
          {onToggleQuickTools && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleQuickTools}
              aria-label={quickToolsExpanded ? 'Collapse QuickTools symbols row' : 'Expand QuickTools symbols row'}
              className="min-w-[26px] h-8 flex items-center justify-center rounded shrink-0 active:bg-white/10"
              style={{ color: 'var(--acode-text-muted)' }}
            >
              {quickToolsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Row 2: Quick Symbols & Rust/WGSL tokens */}
        {quickToolsExpanded && (
          <div
            className="flex items-center gap-0.5 px-1 h-9 border-t overflow-x-auto"
            style={{ borderColor: 'var(--acode-border)' }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleCommentLine}
              aria-label="Toggle comment on current line"
              className="min-w-[34px] h-7 px-2 rounded editor-font text-xs font-medium shrink-0 active:bg-white/10"
              style={{ color: 'var(--acode-text-secondary)' }}
            >
              {file.language === 'toml' ? '#' : file.language === 'xml' ? '<!>' : '//'}
            </button>
            {QUICK_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertSymbol(sym)}
                className="min-w-[32px] h-7 px-2 rounded editor-font text-xs font-medium shrink-0 active:bg-white/10"
                style={{ color: 'var(--acode-text)' }}
                aria-label={`Insert ${sym}`}
              >
                {sym.trim() || sym}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
