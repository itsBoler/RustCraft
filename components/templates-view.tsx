'use client';

import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ProjectTemplate, SceneGeometry } from '@/lib/types';

interface TemplatesViewProps {
  templates: ProjectTemplate[];
  activeTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
}

function GeometryPreviewGraphic({ geometry }: { geometry: SceneGeometry }) {
  if (geometry === 'canyon_sdf') {
    return (
      <svg viewBox="0 0 320 140" className="w-full h-full" aria-hidden="true">
        <rect width="320" height="140" fill="#12141a" />
        <path d="M0 105 Q60 52 120 82 T240 60 T320 88 L320 140 L0 140 Z" fill="#3a231c" />
        <path d="M0 118 Q85 74 160 102 T320 84 L320 140 L0 140 Z" fill="#7c422a" />
        <path d="M0 128 Q110 96 205 118 T320 104 L320 140 L0 140 Z" fill="#c96b42" fillOpacity="0.65" />
        <circle cx="238" cy="38" r="18" fill="#e6a66c" fillOpacity="0.4" />
      </svg>
    );
  }
  if (geometry === 'crystal_sdf') {
    return (
      <svg viewBox="0 0 320 140" className="w-full h-full" aria-hidden="true">
        <rect width="320" height="140" fill="#0f141c" />
        <ellipse cx="160" cy="72" rx="82" ry="18" fill="none" stroke="#e08f54" strokeWidth="1.5" strokeOpacity="0.6" />
        <polygon points="160,18 206,68 160,122 114,68" fill="#3a7ca5" fillOpacity="0.55" stroke="#85c4e8" strokeWidth="1.2" />
        <polygon points="160,18 206,68 160,72" fill="#9fd3f0" fillOpacity="0.5" />
        <polygon points="160,18 114,68 160,72" fill="#529ec7" fillOpacity="0.4" />
      </svg>
    );
  }
  if (geometry === 'wave_lattice') {
    return (
      <svg viewBox="0 0 320 140" className="w-full h-full" aria-hidden="true">
        <rect width="320" height="140" fill="#10151c" />
        {[0, 1, 2, 3, 4].map((row) => {
          const y = 48 + row * 18;
          return (
            <path
              key={row}
              d={`M0 ${y} Q40 ${y - 16 + row * 2} 80 ${y} T160 ${y} T240 ${y} T320 ${y}`}
              fill="none"
              stroke={row % 2 === 0 ? '#e06c3a' : '#58a4c9'}
              strokeWidth="1.8"
              strokeOpacity={0.35 + row * 0.14}
            />
          );
        })}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 140" className="w-full h-full" aria-hidden="true">
      <rect width="320" height="140" fill="#10141b" />
      <g stroke="#2a3240" strokeWidth="1">
        <line x1="0" y1="112" x2="320" y2="112" />
        <line x1="40" y1="140" x2="115" y2="92" />
        <line x1="280" y1="140" x2="205" y2="92" />
      </g>
      <circle cx="160" cy="64" r="34" fill="none" stroke="#e06c3a" strokeWidth="14" strokeOpacity="0.82" />
      <circle cx="160" cy="64" r="34" fill="none" stroke="#6db5d9" strokeWidth="3" strokeDasharray="36 48" strokeLinecap="round" />
    </svg>
  );
}

export function TemplatesView({
  templates,
  activeTemplateId,
  onSelectTemplate,
}: TemplatesViewProps) {
  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6"
      style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text)' }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-4 border-b" style={{ borderColor: 'var(--acode-border)' }}>
          <h1 className="font-display text-xl font-semibold">Rust &amp; wgpu Starter Templates</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--acode-text-secondary)' }}>
            Each template bundles a working Android NativeActivity entry point, Cargo manifest, build-time Naga validator, and live WGSL shader.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {templates.map((tpl) => {
            const isActive = tpl.id === activeTemplateId;
            return (
              <div
                key={tpl.id}
                className="flex flex-col rounded-xl border overflow-hidden transition-colors"
                style={{
                  backgroundColor: 'var(--acode-primary)',
                  borderColor: isActive ? 'var(--acode-active)' : 'var(--acode-border)',
                }}
              >
                <div className="h-36 w-full border-b overflow-hidden" style={{ borderColor: 'var(--acode-border)' }}>
                  <GeometryPreviewGraphic geometry={tpl.geometry} />
                </div>

                <div className="flex-1 flex flex-col p-5 gap-3">
                  <div>
                    <div className="text-[11px] editor-font" style={{ color: 'var(--acode-text-muted)' }}>
                      {tpl.crateName} · {tpl.difficulty} · {tpl.files.length} files
                    </div>
                    <h2 className="font-display text-base font-semibold mt-1">{tpl.name}</h2>
                    <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--acode-text-secondary)' }}>
                      {tpl.description}
                    </p>
                  </div>

                  <div className="text-[11px] editor-font" style={{ color: 'var(--acode-text-muted)' }}>
                    {tpl.crates.join(' · ')}
                  </div>

                  <div className="mt-auto pt-2 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id)}
                      className="inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                      style={{
                        backgroundColor: isActive ? 'var(--acode-active-soft)' : 'var(--acode-active)',
                        color: isActive ? 'var(--acode-active)' : 'var(--acode-active-text)',
                      }}
                    >
                      {isActive ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Loaded
                        </>
                      ) : (
                        <>
                          Load Template
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
