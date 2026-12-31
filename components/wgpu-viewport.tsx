'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Layers,
  AlertTriangle,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Camera,
  Check,
  ArrowLeft,
} from 'lucide-react';
import { RenderPassMode, SceneParameters, WgpuBackend } from '@/lib/types';
import { downloadDataUrlNativeOrWeb } from '@/lib/native-bridge';

interface UniformOverrides {
  metallic: number;
  roughness: number;
  rotationSpeed: number;
  scale: number;
}

interface WgpuViewportProps {
  glslFragment: string;
  shaderOk: boolean;
  sceneParams: SceneParameters;
  passMode: RenderPassMode;
  onPassModeChange: (mode: RenderPassMode) => void;
  backend: WgpuBackend;
  pausedByDebugger: boolean;
  onTimeUpdate?: (elapsedSeconds: number, frameIndex: number) => void;
  onApplyUniformsToCode?: (overrides: UniformOverrides) => void;
  compact?: boolean;
  onToggleExpand?: () => void;
  expanded?: boolean;
  onBackToEditor?: () => void;
}

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const PASS_MODES: { id: RenderPassMode; label: string; index: number }[] = [
  { id: 'shaded', label: 'Shaded', index: 0 },
  { id: 'normals', label: 'Normals', index: 1 },
  { id: 'depth', label: 'Depth', index: 2 },
  { id: 'wireframe', label: 'Wire', index: 3 },
  { id: 'uv', label: 'UV', index: 4 },
];

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, fragSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export function WgpuViewport({
  glslFragment,
  shaderOk,
  sceneParams,
  passMode,
  onPassModeChange,
  backend,
  pausedByDebugger,
  onTimeUpdate,
  onApplyUniformsToCode,
  compact = false,
  onToggleExpand,
  expanded = false,
  onBackToEditor,
}: WgpuViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameReadoutRef = useRef<HTMLSpanElement | null>(null);
  const fpsReadoutRef = useRef<HTMLSpanElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [detectedApi, setDetectedApi] = useState<string>('WebGL2');
  const [uniformsOpen, setUniformsOpen] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [applied, setApplied] = useState(false);
  const [overrideEntry, setOverrideEntry] = useState<{ geometry: string; values: UniformOverrides } | null>(null);

  const overrides =
    overrideEntry && overrideEntry.geometry === sceneParams.geometry ? overrideEntry.values : null;

  const activeParams: SceneParameters = useMemo(
    () =>
      overrides
        ? {
            ...sceneParams,
            metallic: overrides.metallic,
            roughness: overrides.roughness,
            rotationSpeed: overrides.rotationSpeed,
            scale: overrides.scale,
          }
        : sceneParams,
    [overrides, sceneParams]
  );

  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const quadRef = useRef<WebGLBuffer | null>(null);
  const uniformsRef = useRef<Record<string, WebGLUniformLocation | null>>({});
  const isSoftwareRef = useRef(false);
  const latestFragRef = useRef(glslFragment);
  const latestShaderOkRef = useRef(shaderOk);

  const stateRef = useRef({
    isPlaying: true,
    pausedByDebugger: false,
    sceneParams: activeParams,
    passMode,
    cameraX: 0.35,
    cameraY: 0.18,
    zoom: 1.0,
    elapsed: 0.65,
    frame: 1,
    dragging: false,
    lastX: 0,
    lastY: 0,
    dirty: true,
    onTimeUpdate,
  });

  useEffect(() => {
    stateRef.current.isPlaying = isPlaying;
    stateRef.current.pausedByDebugger = pausedByDebugger;
    stateRef.current.sceneParams = activeParams;
    stateRef.current.passMode = passMode;
    stateRef.current.onTimeUpdate = onTimeUpdate;
    stateRef.current.dirty = true;
  }, [isPlaying, pausedByDebugger, activeParams, passMode, onTimeUpdate]);

  useEffect(() => {
    latestFragRef.current = glslFragment;
    latestShaderOkRef.current = shaderOk;
    const gl = glRef.current;
    if (!gl || !shaderOk || !glslFragment) return;

    const nextProgram = createProgram(gl, glslFragment);
    if (!nextProgram) {
      setWebglError('Shader link error — retaining last valid pipeline');
      return;
    }

    if (programRef.current) {
      gl.deleteProgram(programRef.current);
    }
    programRef.current = nextProgram;
    gl.useProgram(nextProgram);

    uniformsRef.current = {
      u_resolution: gl.getUniformLocation(nextProgram, 'u_resolution'),
      u_time: gl.getUniformLocation(nextProgram, 'u_time'),
      u_camera: gl.getUniformLocation(nextProgram, 'u_camera'),
      u_zoom: gl.getUniformLocation(nextProgram, 'u_zoom'),
      u_clear_color: gl.getUniformLocation(nextProgram, 'u_clear_color'),
      u_accent_color: gl.getUniformLocation(nextProgram, 'u_accent_color'),
      u_metallic: gl.getUniformLocation(nextProgram, 'u_metallic'),
      u_roughness: gl.getUniformLocation(nextProgram, 'u_roughness'),
      u_pass_mode: gl.getUniformLocation(nextProgram, 'u_pass_mode'),
      u_scale: gl.getUniformLocation(nextProgram, 'u_scale'),
    };
    const posLoc = gl.getAttribLocation(nextProgram, 'a_pos');
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    }

    setWebglError(null);
    stateRef.current.dirty = true;
  }, [glslFragment, shaderOk]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const rafApi = window.requestAnimationFrame(() => {
      setDetectedApi(hasWebGpu ? 'WebGPU / GL2' : 'WebGL2');
    });

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      powerPreference: 'default',
      preserveDrawingBuffer: true,
    });

    if (!gl) {
      window.requestAnimationFrame(() => setWebglError('WebGL2 unavailable in this browser context'));
      return () => window.cancelAnimationFrame(rafApi);
    }

    glRef.current = gl;

    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      isSoftwareRef.current = /swiftshader|llvmpipe|software|subzero/i.test(renderer);
    } catch {
      isSoftwareRef.current = false;
    }

    const setupPipeline = (fragSrc: string) => {
      const quad = gl.createBuffer();
      quadRef.current = quad;
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

      const prog = createProgram(gl, fragSrc);
      if (prog) {
        programRef.current = prog;
        gl.useProgram(prog);
        uniformsRef.current = {
          u_resolution: gl.getUniformLocation(prog, 'u_resolution'),
          u_time: gl.getUniformLocation(prog, 'u_time'),
          u_camera: gl.getUniformLocation(prog, 'u_camera'),
          u_zoom: gl.getUniformLocation(prog, 'u_zoom'),
          u_clear_color: gl.getUniformLocation(prog, 'u_clear_color'),
          u_accent_color: gl.getUniformLocation(prog, 'u_accent_color'),
          u_metallic: gl.getUniformLocation(prog, 'u_metallic'),
          u_roughness: gl.getUniformLocation(prog, 'u_roughness'),
          u_pass_mode: gl.getUniformLocation(prog, 'u_pass_mode'),
          u_scale: gl.getUniformLocation(prog, 'u_scale'),
        };
        const posLoc = gl.getAttribLocation(prog, 'a_pos');
        if (posLoc >= 0) {
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        }
        setWebglError(null);
      } else {
        programRef.current = null;
      }
    };

    const handleLost = (e: Event) => {
      e.preventDefault();
      programRef.current = null;
      quadRef.current = null;
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
      if (latestShaderOkRef.current && latestFragRef.current) {
        setupPipeline(latestFragRef.current);
      }
      stateRef.current.dirty = true;
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    setupPipeline(glslFragment);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = isSoftwareRef.current ? 0.65 : Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(240, Math.floor(rect.width * dpr));
      const h = Math.max(160, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        stateRef.current.dirty = true;
      }
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) {
      ro.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTs = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;
    let lastReadoutTs = 0;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawFrame = (now: number) => {
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const st = stateRef.current;
      const shouldAnimate = st.isPlaying && !st.pausedByDebugger && !prefersReduced;

      if (shouldAnimate) {
        st.elapsed += dt * st.sceneParams.rotationSpeed * st.sceneParams.timeScale;
        st.frame += 1;
        st.dirty = true;
      }

      if (st.dirty && programRef.current) {
        const u = uniformsRef.current;
        gl.useProgram(programRef.current);
        gl.uniform2f(u.u_resolution, canvas.width, canvas.height);
        gl.uniform1f(u.u_time, st.elapsed);
        gl.uniform2f(u.u_camera, st.cameraX, st.cameraY);
        gl.uniform1f(u.u_zoom, st.zoom);
        gl.uniform3f(u.u_clear_color, st.sceneParams.clearColor[0], st.sceneParams.clearColor[1], st.sceneParams.clearColor[2]);
        gl.uniform3f(u.u_accent_color, st.sceneParams.accentColor[0], st.sceneParams.accentColor[1], st.sceneParams.accentColor[2]);
        gl.uniform1f(u.u_metallic, st.sceneParams.metallic);
        gl.uniform1f(u.u_roughness, st.sceneParams.roughness);
        const passIdx = PASS_MODES.find((p) => p.id === st.passMode)?.index ?? 0;
        gl.uniform1i(u.u_pass_mode, passIdx);
        gl.uniform1f(u.u_scale, st.sceneParams.scale);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        st.dirty = false;

        fpsAccum += dt;
        fpsFrames += 1;
        if (now - lastReadoutTs > 350) {
          lastReadoutTs = now;
          const fps = fpsAccum > 0 ? Math.min(120, Math.round(fpsFrames / fpsAccum)) : 0;
          if (frameReadoutRef.current) frameReadoutRef.current.textContent = `f${st.frame}`;
          if (fpsReadoutRef.current) fpsReadoutRef.current.textContent = shouldAnimate ? `${fps} fps` : 'paused';
          fpsAccum = 0;
          fpsFrames = 0;
          if (st.onTimeUpdate) st.onTimeUpdate(st.elapsed, st.frame);
        }
      }

      if (isSoftwareRef.current) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(drawFrame);
        }, shouldAnimate ? 140 : 280);
      } else {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafApi);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (ro) {
        ro.disconnect();
      } else {
        window.removeEventListener('resize', resize);
      }
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      if (programRef.current) {
        gl.deleteProgram(programRef.current);
        programRef.current = null;
      }
      if (quadRef.current) {
        gl.deleteBuffer(quadRef.current);
        quadRef.current = null;
      }
      glRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    stateRef.current.dragging = true;
    stateRef.current.lastX = e.clientX;
    stateRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.dragging) return;
    const dx = e.clientX - stateRef.current.lastX;
    const dy = e.clientY - stateRef.current.lastY;
    stateRef.current.lastX = e.clientX;
    stateRef.current.lastY = e.clientY;
    stateRef.current.cameraX += dx * 0.0085;
    stateRef.current.cameraY = Math.max(-0.9, Math.min(1.0, stateRef.current.cameraY + dy * 0.006));
    stateRef.current.dirty = true;
  };

  const handlePointerUp = () => {
    stateRef.current.dragging = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const next = stateRef.current.zoom + e.deltaY * 0.0012;
    stateRef.current.zoom = Math.max(0.55, Math.min(2.2, next));
    stateRef.current.dirty = true;
  };

  const resetCamera = () => {
    stateRef.current.cameraX = 0.35;
    stateRef.current.cameraY = 0.18;
    stateRef.current.zoom = 1.0;
    stateRef.current.dirty = true;
  };

  const captureFramePng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL('image/png');
      const ok = downloadDataUrlNativeOrWeb(
        `ferroide-${sceneParams.geometry}-${passMode}.png`,
        url,
        'image/png'
      );
      if (ok) {
        setCaptured(true);
        window.setTimeout(() => setCaptured(false), 1600);
      }
    } catch {
      // Ignore capture errors in tainted contexts
    }
  };

  const updateOverride = (key: keyof UniformOverrides, val: number) => {
    const base = overrides ?? {
      metallic: sceneParams.metallic,
      roughness: sceneParams.roughness,
      rotationSpeed: sceneParams.rotationSpeed,
      scale: sceneParams.scale,
    };
    setOverrideEntry({ geometry: sceneParams.geometry, values: { ...base, [key]: val } });
  };

  const handleApplyToCode = () => {
    if (!overrides || !onApplyUniformsToCode) return;
    onApplyUniformsToCode(overrides);
    setOverrideEntry(null);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 1500);
  };

  const effectiveState = pausedByDebugger ? 'debug-paused' : !isPlaying ? 'paused' : 'rendering';

  return (
    <div
      className="flex flex-col h-full w-full select-none"
      style={{ backgroundColor: 'var(--acode-bg)', color: 'var(--acode-text)' }}
      data-testid="wgpu-viewport"
      data-render-state={effectiveState}
      data-shader-ok={shaderOk ? 'true' : 'false'}
      data-geometry={sceneParams.geometry}
      data-pass={passMode}
    >
      {/* Viewport Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 h-9 border-b shrink-0"
        style={{
          backgroundColor: 'var(--acode-primary)',
          borderColor: 'var(--acode-border)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {onBackToEditor && (
            <button
              type="button"
              onClick={onBackToEditor}
              aria-label="Back to code editor"
              className="inline-flex items-center gap-1 px-2 py-1 min-h-[28px] rounded-md text-[11px] font-medium whitespace-nowrap hover:bg-white/[0.08] transition-colors shrink-0"
              style={{
                backgroundColor: 'var(--acode-active-soft)',
                color: 'var(--acode-active)',
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Editor
            </button>
          )}
          <span className="text-xs font-semibold whitespace-nowrap">wgpu Viewport</span>
          <span style={{ color: 'var(--acode-text-muted)' }} className="text-xs" aria-hidden="true">·</span>
          <span className="text-[11px] editor-font truncate" style={{ color: 'var(--acode-text-secondary)' }}>
            {backend}
            <span className="hidden sm:inline"> ({detectedApi})</span>
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setUniformsOpen((o) => !o)}
            aria-label="Toggle live shader uniforms panel"
            className="min-w-[30px] min-h-[30px] md:min-w-[26px] md:min-h-[26px] flex items-center justify-center rounded-md transition-colors hover:bg-white/[0.06]"
            style={{
              backgroundColor: uniformsOpen ? 'var(--acode-active-soft)' : 'transparent',
              color: uniformsOpen ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
            }}
            title="Live uniforms"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={captureFramePng}
            aria-label="Capture viewport frame as PNG"
            className="min-w-[30px] min-h-[30px] md:min-w-[26px] md:min-h-[26px] flex items-center justify-center rounded-md hover:bg-white/[0.06] transition-colors"
            style={{ color: 'var(--acode-text-secondary)' }}
            title="Save frame PNG"
          >
            {captured ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--acode-ok)' }} /> : <Camera className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying && !pausedByDebugger ? 'Pause viewport rendering' : 'Resume viewport rendering'}
            className="min-w-[30px] min-h-[30px] md:min-w-[26px] md:min-h-[26px] flex items-center justify-center rounded-md hover:bg-white/[0.06] transition-colors"
            style={{ color: 'var(--acode-text-secondary)' }}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying && !pausedByDebugger ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={resetCamera}
            aria-label="Reset camera orbit"
            className="min-w-[30px] min-h-[30px] md:min-w-[26px] md:min-h-[26px] flex items-center justify-center rounded-md hover:bg-white/[0.06] transition-colors"
            style={{ color: 'var(--acode-text-secondary)' }}
            title="Reset camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? 'Restore split layout' : 'Expand viewport'}
              className="hidden lg:flex min-w-[26px] min-h-[26px] items-center justify-center rounded-md hover:bg-white/[0.06] transition-colors"
              style={{ color: 'var(--acode-text-secondary)' }}
              title={expanded ? 'Split view' : 'Expand'}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Render Pass Switcher */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-1 border-b shrink-0 overflow-x-auto"
        style={{
          backgroundColor: 'var(--acode-secondary)',
          borderColor: 'var(--acode-border)',
        }}
      >
        <div className="flex items-center gap-1" role="tablist" aria-label="Render pass inspection mode">
          <Layers className="w-3.5 h-3.5 mr-1 shrink-0" style={{ color: 'var(--acode-text-muted)' }} aria-hidden="true" />
          {PASS_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={passMode === m.id}
              onClick={() => onPassModeChange(m.id)}
              className="px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.05]"
              style={{
                backgroundColor: passMode === m.id ? 'var(--acode-active-soft)' : 'transparent',
                color: passMode === m.id ? 'var(--acode-active)' : 'var(--acode-text-secondary)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
        {!compact && (
          <div className="hidden sm:flex items-center gap-2 text-[11px] editor-font shrink-0" style={{ color: 'var(--acode-text-muted)' }}>
            <span ref={frameReadoutRef}>f1</span>
            <span aria-hidden="true">/</span>
            <span ref={fpsReadoutRef}>{pausedByDebugger ? 'paused' : 'live'}</span>
          </div>
        )}
      </div>

      {/* Collapsible Live Uniforms Drawer */}
      {uniformsOpen && (
        <div
          className="px-3 py-2.5 border-b space-y-2 shrink-0"
          style={{
            backgroundColor: 'var(--acode-secondary)',
            borderColor: 'var(--acode-border)',
          }}
        >
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
            {(
              [
                { key: 'metallic', label: 'Metallic', min: 0, max: 1, step: 0.02 },
                { key: 'roughness', label: 'Roughness', min: 0.05, max: 1, step: 0.02 },
                { key: 'rotationSpeed', label: 'Speed', min: 0, max: 3, step: 0.05 },
                { key: 'scale', label: 'Scale', min: 0.5, max: 1.6, step: 0.02 },
              ] as const
            ).map((s) => (
              <label key={s.key} className="space-y-1">
                <div className="flex items-center justify-between editor-font">
                  <span style={{ color: 'var(--acode-text-secondary)' }}>{s.label}</span>
                  <span>{activeParams[s.key].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={activeParams[s.key]}
                  onChange={(e) => updateOverride(s.key, parseFloat(e.target.value))}
                  style={{ accentColor: 'var(--acode-active)' }}
                  className="w-full h-1.5"
                />
              </label>
            ))}
          </div>
          {onApplyUniformsToCode && (
            <div className="flex items-center justify-end gap-2 pt-0.5">
              {overrides && (
                <button
                  type="button"
                  onClick={() => setOverrideEntry(null)}
                  className="px-2.5 py-1 rounded text-[11px] hover:bg-white/[0.06]"
                  style={{ color: 'var(--acode-text-secondary)' }}
                >
                  Revert
                </button>
              )}
              <button
                type="button"
                onClick={handleApplyToCode}
                disabled={!overrides}
                className="px-2.5 py-1 rounded disabled:opacity-40 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--acode-active)',
                  color: 'var(--acode-active-text)',
                }}
              >
                {applied ? 'Saved to main.rs' : 'Write to Code'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Canvas Container (zero backdrop-filter over canvas for software GL speed) */}
      <div ref={containerRef} className="relative flex-1 min-h-[150px] w-full overflow-hidden bg-[#0b0e12]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          aria-label={`Interactive wgpu viewport rendering ${sceneParams.label} in ${passMode} mode. Drag to orbit, scroll to zoom.`}
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
        />

        <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[11px] editor-font text-[#c9d2df]">
          <span className="px-2 py-0.5 rounded bg-[#0d1014]/82 border border-white/[0.08] truncate">
            {sceneParams.label} · Drag to orbit
          </span>
          {pausedByDebugger && (
            <span className="px-2 py-0.5 rounded bg-[#e06c3a]/90 text-[#0d1014] font-semibold whitespace-nowrap shrink-0">
              Breakpoint paused
            </span>
          )}
        </div>

        {(webglError || contextLost || !shaderOk) && (
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center gap-2 px-3 py-2 rounded-lg bg-[#2a1717]/95 border border-[#e05252]/40 text-xs text-[#f8c7c7]">
            <AlertTriangle className="w-4 h-4 text-[#e05252] shrink-0" />
            <span className="truncate">
              {contextLost
                ? 'GPU context lost — attempting restore'
                : !shaderOk
                  ? 'WGSL error — showing last compiled frame'
                  : webglError}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
