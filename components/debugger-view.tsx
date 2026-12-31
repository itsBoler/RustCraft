'use client';

import React, { useState } from 'react';
import { Bug, Play, Plus, SkipForward, Square, Trash2, ArrowUpRight } from 'lucide-react';
import { DebugState, RenderPassMode, SceneParameters, ToolchainConfig } from '@/lib/types';
import { evaluateWatchExpression } from '@/lib/debugger-engine';
import { WgpuViewport } from './wgpu-viewport';

interface DebuggerViewProps {
  debugState: DebugState;
  glslFragment: string;
  shaderOk: boolean;
  sceneParams: SceneParameters;
  passMode: RenderPassMode;
  onPassModeChange: (mode: RenderPassMode) => void;
  toolchain: ToolchainConfig;
  onStart: () => void;
  onStep: () => void;
  onContinue: () => void;
  onStop: () => void;
  onRemoveBreakpoint: (file: string, line: number) => void;
  onJumpToLocation: (file: string, line: number) => void;
  onAddWatch: (expr: string) => void;
  onRemoveWatch: (expr: string) => void;
}

export function DebuggerView({
  debugState,
  glslFragment,
  shaderOk,
  sceneParams,
  passMode,
  onPassModeChange,
  toolchain,
  onStart,
  onStep,
  onContinue,
  onStop,
  onRemoveBreakpoint,
  onJumpToLocation,
  onAddWatch,
  onRemoveWatch,
}: DebuggerViewProps) {
  const [watchInput, setWatchInput] = useState('');

  const allBreakpoints = Object.entries(debugState.breakpoints).flatMap(([file, lines]) =>
    lines.map((line) => ({ file, line }))
  );

  const handleWatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = watchInput.trim();
    if (!trimmed) return;
    onAddWatch(trimmed);
    setWatchInput('');
  };

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6"
      style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text)' }}
    >
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Row */}
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b"
          style={{ borderColor: 'var(--acode-border)' }}
        >
          <div>
            <h1 className="font-display text-xl font-semibold">On-Device Frame Debugger</h1>
            <p className="text-xs mt-1" style={{ color: 'var(--acode-text-secondary)' }}>
              lldb-android · {toolchain.target} · {debugState.status === 'paused' ? `Paused at ${debugState.activeFile}:${debugState.activeLine}` : 'Ready to attach'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {debugState.status !== 'paused' ? (
              <button
                type="button"
                onClick={onStart}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                style={{ backgroundColor: 'var(--acode-active)', color: 'var(--acode-active-text)' }}
              >
                <Bug className="w-3.5 h-3.5" />
                Start Debug Session
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onStep}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#1b2028] hover:bg-[#252c37] border border-white/[0.08] text-[#e6ebf1] text-xs font-medium whitespace-nowrap"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Step Over
                </button>
                <button
                  type="button"
                  onClick={onContinue}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#34b27b]/20 hover:bg-[#34b27b]/30 text-[#6ddca9] text-xs font-medium whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Continue
                </button>
                <button
                  type="button"
                  onClick={onStop}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-[#c7d0dc] text-xs font-medium whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </button>
              </>
            )}
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Frozen / Live Render Frame */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="h-[320px] rounded-xl overflow-hidden border border-white/[0.08] bg-[#14181e]">
              <WgpuViewport
                glslFragment={glslFragment}
                shaderOk={shaderOk}
                sceneParams={sceneParams}
                passMode={passMode}
                onPassModeChange={onPassModeChange}
                backend={toolchain.backend}
                pausedByDebugger={debugState.status === 'paused'}
                compact
              />
            </div>

            {/* Breakpoints */}
            <div className="rounded-xl border border-white/[0.08] bg-[#14181e] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#e6ebf1]">Breakpoints</h2>
                <span className="text-[11px] editor-font text-[#707c8e]">{allBreakpoints.length} active</span>
              </div>
              {allBreakpoints.length === 0 ? (
                <p className="p-4 text-xs text-[#707c8e]">
                  No breakpoints set. Click a line number in the code editor gutter to add one.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {allBreakpoints.map((bp) => (
                    <div key={`${bp.file}:${bp.line}`} className="flex items-center justify-between px-4 py-2.5 gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpToLocation(bp.file, bp.line)}
                        className="flex items-center gap-2 text-xs editor-font text-[#e6ebf1] hover:text-[#f29568] truncate"
                      >
                        <span className="w-2 h-2 rounded-full bg-[#e05252] shrink-0" />
                        <span>{bp.file}:{bp.line}</span>
                        <ArrowUpRight className="w-3 h-3 text-[#707c8e]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveBreakpoint(bp.file, bp.line)}
                        aria-label={`Remove breakpoint at ${bp.file}:${bp.line}`}
                        className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded text-[#707c8e] hover:text-[#e05252] hover:bg-white/[0.05]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Inspection Tables */}
          <div className="lg:col-span-7 space-y-5">
            {/* Variables */}
            <div className="rounded-xl border border-white/[0.08] bg-[#14181e] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#e6ebf1]">Locals, Uniforms & Registers</h2>
                <span className="text-[11px] editor-font text-[#707c8e]">frame {debugState.frameIndex}</span>
              </div>
              {debugState.variables.length === 0 ? (
                <p className="p-4 text-xs text-[#707c8e]">Start a debug session to capture live frame variables.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-[11px] text-[#707c8e]">
                        <th className="py-2 px-4 font-medium">Symbol</th>
                        <th className="py-2 px-3 font-medium">Type</th>
                        <th className="py-2 px-3 font-medium">Scope</th>
                        <th className="py-2 px-4 font-medium text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] editor-font text-xs">
                      {debugState.variables.map((v) => (
                        <tr key={v.name} className="hover:bg-white/[0.03]">
                          <td className={`py-2 px-4 ${v.changed ? 'text-[#f29568]' : 'text-[#e6ebf1]'}`}>{v.name}</td>
                          <td className="py-2 px-3 text-[#6db5d9]">{v.type}</td>
                          <td className="py-2 px-3 text-[#707c8e] font-sans-body text-[11px]">{v.scope}</td>
                          <td className="py-2 px-4 text-right text-[#7ec495]">{v.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Watch Expressions */}
            <div className="rounded-xl border border-white/[0.08] bg-[#14181e] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/[0.06]">
                <h2 className="text-xs font-semibold text-[#e6ebf1]">Watch Expressions</h2>
              </div>
              <form onSubmit={handleWatchSubmit} className="flex items-center gap-2 px-4 py-2.5 border-b border-white/[0.06]">
                <input
                  type="text"
                  value={watchInput}
                  onChange={(e) => setWatchInput(e.target.value)}
                  placeholder="Add symbol (e.g. state.metallic)"
                  aria-label="Add watch expression"
                  className="flex-1 h-9 px-3 rounded-md bg-[#0d1014] border border-white/[0.08] editor-font text-xs text-[#e6ebf1] placeholder:text-[#596475] outline-none focus:border-[#e06c3a]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-md bg-[#1b2028] hover:bg-[#242b36] text-xs font-medium text-[#e6ebf1]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>
              <div className="divide-y divide-white/[0.05]">
                {debugState.watchExpressions.map((expr) => (
                  <div key={expr} className="flex items-center justify-between px-4 py-2 gap-3 text-xs editor-font">
                    <span className="text-[#c7d0dc] truncate">{expr}</span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[#7ec495]">
                        {debugState.variables.length > 0 ? evaluateWatchExpression(expr, debugState.variables) : '—'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveWatch(expr)}
                        aria-label={`Remove watch expression ${expr}`}
                        className="text-[#6f7b8d] hover:text-[#e05252]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* GPU Bindings */}
            <div className="rounded-xl border border-white/[0.08] bg-[#14181e] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/[0.06]">
                <h2 className="text-xs font-semibold text-[#e6ebf1]">wgpu Bind Group Snapshot</h2>
              </div>
              {debugState.gpuBindings.length === 0 ? (
                <p className="p-4 text-xs text-[#707c8e]">Uniform buffer bindings populate when paused at a breakpoint.</p>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {debugState.gpuBindings.map((b) => (
                    <div key={`${b.group}:${b.binding}`} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                      <div className="editor-font">
                        <span className="text-[#e06c3a]">@group({b.group}) @binding({b.binding})</span>
                        <span className="text-[#e6ebf1] ml-2">{b.name}</span>
                        <span className="text-[#707c8e] ml-2">{b.resourceType}</span>
                      </div>
                      <span className="editor-font text-[11px] text-[#98a3b3]">{b.sizeBytes} B · {b.preview}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
