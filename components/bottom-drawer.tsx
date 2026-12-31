'use client';

import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  Play,
  SkipForward,
  Square,
  Terminal as TerminalIcon,
  Trash2,
} from 'lucide-react';
import {
  BottomDrawerTab,
  BuildLogEntry,
  DebugState,
  Diagnostic,
  LogcatEntry,
  ToolchainConfig,
} from '@/lib/types';

interface BottomDrawerProps {
  activeTab: BottomDrawerTab;
  onTabChange: (tab: BottomDrawerTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  logs: BuildLogEntry[];
  diagnostics: Diagnostic[];
  logcat: LogcatEntry[];
  debugState: DebugState;
  toolchain: ToolchainConfig;
  onJumpToDiagnostic: (file: string, line: number) => void;
  onRunCommand: (cmd: string) => string[];
  onClearLogs: () => void;
  onClearLogcat: () => void;
  onDebugStart: () => void;
  onDebugStep: () => void;
  onDebugContinue: () => void;
  onDebugStop: () => void;
}

const LOGCAT_COLORS: Record<LogcatEntry['level'], string> = {
  V: 'text-[#8793a4]',
  D: 'text-[#6db5d9]',
  I: 'text-[#7ec495]',
  W: 'text-[#e5b557]',
  E: 'text-[#f18c8c]',
};

export function BottomDrawer({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapsed,
  logs,
  diagnostics,
  logcat,
  debugState,
  toolchain,
  onJumpToDiagnostic,
  onRunCommand,
  onClearLogs,
  onClearLogcat,
  onDebugStart,
  onDebugStep,
  onDebugContinue,
  onDebugStop,
}: BottomDrawerProps) {
  const [diagFilter, setDiagFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [logcatLevel, setLogcatLevel] = useState<'ALL' | LogcatEntry['level']>('ALL');
  const [logcatTag, setLogcatTag] = useState('');
  const [termInput, setTermInput] = useState('');
  const [termHistory, setTermHistory] = useState<string[]>([
    'FerroIDE local shell — type `help` for cargo, naga, rustup, apk, and file commands.',
  ]);
  const outputEndRef = useRef<HTMLDivElement | null>(null);
  const termEndRef = useRef<HTMLDivElement | null>(null);

  const errorCount = useMemo(() => diagnostics.filter((d) => d.severity === 'error').length, [diagnostics]);
  const warnCount = useMemo(() => diagnostics.filter((d) => d.severity === 'warning').length, [diagnostics]);

  const filteredDiags = useMemo(() => {
    if (diagFilter === 'all') return diagnostics;
    return diagnostics.filter((d) => d.severity === diagFilter);
  }, [diagnostics, diagFilter]);

  const filteredLogcat = useMemo(() => {
    const q = logcatTag.trim().toLowerCase();
    return logcat.filter((entry) => {
      if (logcatLevel !== 'ALL' && entry.level !== logcatLevel) return false;
      if (q && !entry.tag.toLowerCase().includes(q) && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logcat, logcatLevel, logcatTag]);

  const prevLogsLenRef = useRef(logs.length);
  useEffect(() => {
    if (!collapsed && activeTab === 'output' && logs.length > prevLogsLenRef.current) {
      outputEndRef.current?.scrollIntoView({ block: 'end' });
    }
    prevLogsLenRef.current = logs.length;
  }, [logs.length, collapsed, activeTab]);

  useEffect(() => {
    if (!collapsed && activeTab === 'terminal') {
      termEndRef.current?.scrollIntoView({ block: 'end' });
    }
  }, [termHistory.length, collapsed, activeTab]);

  const submitTerminal = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = termInput.trim();
    if (!cmd) return;
    setTermInput('');
    if (cmd === 'clear') {
      setTermHistory([]);
      return;
    }
    const output = onRunCommand(cmd);
    setTermHistory((prev) => [...prev, `$ ${cmd}`, ...output]);
  };

  return (
    <div
      className={`flex flex-col border-t shrink-0 transition-none ${
        collapsed ? 'h-9' : 'h-[212px]'
      }`}
      style={{
        backgroundColor: 'var(--acode-secondary)',
        borderColor: 'var(--acode-border)',
        color: 'var(--acode-text)',
      }}
    >
      {/* Drawer Tab Header */}
      <div
        className="flex items-center justify-between gap-2 px-2 h-9 border-b shrink-0 overflow-x-auto"
        style={{
          backgroundColor: 'var(--acode-primary)',
          borderColor: 'var(--acode-border)',
        }}
      >
        <div className="flex items-center gap-0.5" role="tablist" aria-label="Bottom console tabs">
          {(
            [
              { id: 'output', label: 'Output' },
              {
                id: 'diagnostics',
                label:
                  errorCount > 0
                    ? `Diagnostics (${errorCount})`
                    : warnCount > 0
                      ? `Diagnostics (${warnCount}w)`
                      : 'Diagnostics',
              },
              {
                id: 'debug',
                label: debugState.status === 'paused' ? 'Debug (Paused)' : 'Debug',
              },
              { id: 'logcat', label: 'Logcat' },
              { id: 'terminal', label: 'Terminal' },
            ] as { id: BottomDrawerTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => {
                onTabChange(t.id);
                if (collapsed) onToggleCollapsed();
              }}
              className="px-2.5 h-7 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.05]"
              style={{
                backgroundColor: activeTab === t.id ? 'var(--acode-active-soft)' : 'transparent',
                color: activeTab === t.id ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'output' && !collapsed && (
            <button
              type="button"
              onClick={onClearLogs}
              aria-label="Clear build output"
              className="w-7 h-7 flex items-center justify-center rounded text-[#707c8e] hover:text-[#e6ebf1] hover:bg-white/[0.06]"
              title="Clear output"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {activeTab === 'logcat' && !collapsed && (
            <button
              type="button"
              onClick={onClearLogcat}
              aria-label="Clear logcat entries"
              className="w-7 h-7 flex items-center justify-center rounded text-[#707c8e] hover:text-[#e6ebf1] hover:bg-white/[0.06]"
              title="Clear logcat"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand console drawer' : 'Collapse console drawer'}
            className="w-7 h-7 flex items-center justify-center rounded text-[#98a3b3] hover:text-[#e6ebf1] hover:bg-white/[0.06]"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Drawer Content */}
      {!collapsed && (
        <div className="flex-1 min-h-0 overflow-y-auto editor-font text-[11px]">
          {activeTab === 'output' && (
            <div className="px-3 py-2 space-y-1">
              {logs.length === 0 ? (
                <p className="text-[#707c8e]">No compiler output yet. Press Run or Check to compile.</p>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-2.5 leading-relaxed ${
                      entry.level === 'error'
                        ? 'text-[#f18c8c]'
                        : entry.level === 'warn'
                          ? 'text-[#e5b557]'
                          : entry.level === 'success'
                            ? 'text-[#5cd19a]'
                            : entry.level === 'cmd'
                              ? 'text-[#e6ebf1] font-medium'
                              : entry.level === 'step'
                                ? 'text-[#9cb4d1]'
                                : 'text-[#98a3b3]'
                    }`}
                  >
                    <span className="text-[#596475] shrink-0">{entry.timestamp}</span>
                    <span className="break-all whitespace-pre-wrap">{entry.text}</span>
                  </div>
                ))
              )}
              <div ref={outputEndRef} />
            </div>
          )}

          {activeTab === 'diagnostics' && (
            <div className="flex flex-col h-full">
              <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-white/[0.05] shrink-0">
                {(['all', 'error', 'warning'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDiagFilter(f)}
                    className={`px-2 py-0.5 rounded text-[11px] font-sans-body capitalize transition-colors ${
                      diagFilter === f
                        ? 'bg-white/[0.1] text-[#e6ebf1]'
                        : 'text-[#8793a4] hover:text-[#e6ebf1]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
                <span className="ml-auto text-[11px] text-[#707c8e]">
                  {errorCount} errors · {warnCount} warnings
                </span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
                {filteredDiags.length === 0 ? (
                  <p className="p-3 text-[#707c8e] font-sans-body text-xs">
                    Zero diagnostics match this filter.
                  </p>
                ) : (
                  filteredDiags.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onJumpToDiagnostic(d.file, d.line)}
                      className="w-full px-3 py-2 flex items-start gap-2.5 text-left hover:bg-white/[0.04] transition-colors"
                    >
                      {d.severity === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-[#e05252] mt-0.5 shrink-0" />
                      ) : d.severity === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#e5a93b] mt-0.5 shrink-0" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-[#6db5d9] mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
                          <span className="text-[#e6ebf1] font-medium">{d.file}:{d.line}:{d.column}</span>
                          <span className="text-[#707c8e]">{d.source} [{d.code}]</span>
                        </div>
                        <p className="text-xs text-[#c7d0dc] font-sans-body">{d.message}</p>
                        {d.help && (
                          <p className="text-[11px] text-[#707c8e] font-sans-body">Hint: {d.help}</p>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'debug' && (
            <div className="p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {debugState.status !== 'paused' ? (
                  <button
                    type="button"
                    onClick={onDebugStart}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-sans-body text-xs font-semibold"
                    style={{ backgroundColor: 'var(--acode-active)', color: 'var(--acode-active-text)' }}
                  >
                    <Play className="w-3 h-3" />
                    Attach &amp; Break
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onDebugStep}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1b2028] hover:bg-[#242b36] text-[#e6ebf1] font-sans-body text-xs font-medium"
                    >
                      <SkipForward className="w-3 h-3" />
                      Step Over
                    </button>
                    <button
                      type="button"
                      onClick={onDebugContinue}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#34b27b]/20 hover:bg-[#34b27b]/30 text-[#6ddca9] font-sans-body text-xs font-medium"
                    >
                      <Play className="w-3 h-3" />
                      Continue
                    </button>
                    <button
                      type="button"
                      onClick={onDebugStop}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.1] text-[#c7d0dc] font-sans-body text-xs"
                    >
                      <Square className="w-3 h-3" />
                      Stop
                    </button>
                  </>
                )}
                <span className="ml-auto text-[11px] text-[#707c8e]">
                  {debugState.status === 'paused'
                    ? `Paused at ${debugState.activeFile}:${debugState.activeLine} · frame ${debugState.frameIndex}`
                    : `Target ${toolchain.target}`}
                </span>
              </div>

              {debugState.status !== 'paused' ? (
                <p className="text-[#707c8e] font-sans-body text-xs">
                  Click any line number in the editor gutter to set a breakpoint, then click Attach &amp; Break to inspect Rust locals and GPU uniform buffers.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] font-sans-body font-semibold text-[#98a3b3] mb-1">Locals &amp; Uniforms</p>
                    <div className="divide-y divide-white/[0.05] border border-white/[0.06] rounded-md">
                      {debugState.variables.slice(0, 6).map((v) => (
                        <div key={v.name} className="px-2.5 py-1 flex items-center justify-between gap-2 text-[11px]">
                          <span className={v.changed ? 'text-[#f29568]' : 'text-[#c7d0dc]'}>{v.name}</span>
                          <span className="text-[#88d4ab] truncate">{v.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans-body font-semibold text-[#98a3b3] mb-1">Call Stack</p>
                    <div className="divide-y divide-white/[0.05] border border-white/[0.06] rounded-md">
                      {debugState.callStack.map((frame, i) => (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() => {
                            if (frame.file.startsWith('src/')) {
                              onJumpToDiagnostic(frame.file, frame.line);
                            }
                          }}
                          className={`w-full px-2.5 py-1 flex items-center justify-between gap-2 text-[11px] text-left hover:bg-white/[0.04] ${
                            i === 0 ? 'text-[#f29568]' : 'text-[#aeb8c7]'
                          }`}
                        >
                          <span className="truncate">{frame.fnName}</span>
                          <span className="text-[#6f7b8d] shrink-0">{frame.file}:{frame.line}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'logcat' && (
            <div className="flex flex-col h-full">
              <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-white/[0.05] shrink-0 overflow-x-auto">
                {(['ALL', 'V', 'D', 'I', 'W', 'E'] as const).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLogcatLevel(lv)}
                    className="px-2 py-0.5 rounded text-[11px] transition-colors shrink-0"
                    style={{
                      backgroundColor: logcatLevel === lv ? 'var(--acode-active-soft)' : 'transparent',
                      color: logcatLevel === lv ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
                    }}
                  >
                    {lv}
                  </button>
                ))}
                <input
                  type="text"
                  value={logcatTag}
                  onChange={(e) => setLogcatTag(e.target.value)}
                  placeholder="Filter tag..."
                  aria-label="Filter Android logcat by tag"
                  className="ml-auto w-32 h-6 px-2 rounded bg-[#0d1014] border border-white/[0.08] text-[11px] text-[#e6ebf1] placeholder:text-[#596475] outline-none focus:border-[#e06c3a]"
                />
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-1.5 space-y-1">
                {filteredLogcat.length === 0 ? (
                  <p className="text-[#707c8e] py-2 font-sans-body text-xs">No logcat lines match this filter.</p>
                ) : (
                  filteredLogcat.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
                      <span className="text-[#596475] shrink-0">{entry.time}</span>
                      <span className={`font-semibold w-3 shrink-0 ${LOGCAT_COLORS[entry.level]}`}>{entry.level}</span>
                      <span className="text-[#9cb4d1] shrink-0">{entry.tag}:</span>
                      <span className="text-[#c7d0dc] break-all">{entry.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'terminal' && (
            <div className="flex flex-col h-full">
              <div className="flex-1 overflow-y-auto p-3 space-y-1">
                {termHistory.map((line, i) => (
                  <div
                    key={i}
                    className={`whitespace-pre-wrap break-all ${
                      line.startsWith('$ ') ? 'text-[#e6ebf1] font-medium' : 'text-[#98a3b3]'
                    }`}
                  >
                    {line}
                  </div>
                ))}
                <div ref={termEndRef} />
              </div>
              <form
                onSubmit={submitTerminal}
                className="flex items-center gap-2 px-3 py-2 border-t shrink-0"
                style={{ backgroundColor: 'var(--acode-bg)', borderColor: 'var(--acode-border)' }}
              >
                <TerminalIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--acode-active)' }} />
                <input
                  type="text"
                  value={termInput}
                  onChange={(e) => setTermInput(e.target.value)}
                  placeholder="cargo check, cargo apk, naga, adb logcat, ls, help..."
                  aria-label="Local compiler terminal command input"
                  className="flex-1 bg-transparent text-xs text-[#e6ebf1] placeholder:text-[#596475] outline-none editor-font"
                />
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
