import {
  DebugFrame,
  DebugState,
  DebugVariable,
  GpuBindingSnapshot,
  SceneParameters,
  ToolchainConfig,
} from './types';

export function createInitialDebugState(): DebugState {
  return {
    status: 'idle',
    activeFile: null,
    activeLine: null,
    breakpoints: {
      'src/main.rs': [35],
    },
    callStack: [],
    variables: [],
    gpuBindings: [],
    stepCount: 0,
    frameIndex: 1,
    elapsedSeconds: 0,
    watchExpressions: ['uniforms.time', 'state.rotation_speed', 'config.clear_color'],
  };
}

export function toggleBreakpoint(
  breakpoints: Record<string, number[]>,
  file: string,
  line: number
): Record<string, number[]> {
  const current = breakpoints[file] ?? [];
  const exists = current.includes(line);
  const next = exists
    ? current.filter((l) => l !== line)
    : [...current, line].sort((a, b) => a - b);
  return { ...breakpoints, [file]: next };
}

export function buildDebugSnapshot(
  file: string,
  line: number,
  frameIndex: number,
  elapsedSeconds: number,
  params: SceneParameters,
  toolchain: ToolchainConfig,
  stepCount: number
): {
  callStack: DebugFrame[];
  variables: DebugVariable[];
  gpuBindings: GpuBindingSnapshot[];
} {
  const callStack: DebugFrame[] = [
    { id: 'f0', fnName: 'render_frame', file, line, module: 'ferro_wgpu_app::renderer' },
    { id: 'f1', fnName: 'submit_command_buffer', file: 'src/pipeline.rs', line: 42, module: 'ferro_wgpu_app::pipeline' },
    { id: 'f2', fnName: 'android_main', file: 'src/main.rs', line: 18, module: 'ferro_wgpu_app' },
    { id: 'f3', fnName: 'native_activity_entry', file: 'android-activity', line: 214, module: 'android_activity::native' },
  ];

  const variables: DebugVariable[] = [
    { name: 'frame_index', type: 'u64', value: `${frameIndex}`, scope: 'local', changed: stepCount > 0 },
    { name: 'elapsed_s', type: 'f32', value: `${elapsedSeconds.toFixed(3)}`, scope: 'local', changed: true },
    { name: 'dt_ms', type: 'f32', value: `${(16.4 + Math.sin(frameIndex * 0.7) * 0.8).toFixed(2)}`, scope: 'local' },
    { name: 'state.rotation_speed', type: 'f32', value: `${params.rotationSpeed.toFixed(2)}`, scope: 'local' },
    { name: 'state.metallic', type: 'f32', value: `${params.metallic.toFixed(2)}`, scope: 'local' },
    { name: 'state.roughness', type: 'f32', value: `${params.roughness.toFixed(2)}`, scope: 'local' },
    {
      name: 'config.clear_color',
      type: '[f32; 3]',
      value: `[${params.clearColor.map((c) => c.toFixed(2)).join(', ')}]`,
      scope: 'local',
    },
    { name: 'uniforms.time', type: 'f32', value: `${(elapsedSeconds * params.timeScale).toFixed(3)}`, scope: 'uniform', changed: true },
    { name: 'uniforms.fov_deg', type: 'f32', value: `${params.fov.toFixed(1)}`, scope: 'uniform' },
    { name: 'uniforms.scale', type: 'f32', value: `${params.scale.toFixed(2)}`, scope: 'uniform' },
    { name: 'backend', type: 'wgpu::Backend', value: toolchain.backend.toUpperCase(), scope: 'register' },
    { name: 'target_abi', type: '&str', value: `"${toolchain.target}"`, scope: 'register' },
  ];

  const gpuBindings: GpuBindingSnapshot[] = [
    {
      group: 0,
      binding: 0,
      name: 'uniforms',
      resourceType: 'Buffer<Uniform>',
      sizeBytes: 64,
      visibility: 'VERTEX | FRAGMENT',
      preview: `time=${elapsedSeconds.toFixed(2)}, scale=${params.scale.toFixed(2)}`,
    },
    {
      group: 0,
      binding: 1,
      name: 'material',
      resourceType: 'Buffer<Uniform>',
      sizeBytes: 32,
      visibility: 'FRAGMENT',
      preview: `metal=${params.metallic.toFixed(2)}, rough=${params.roughness.toFixed(2)}`,
    },
    {
      group: 1,
      binding: 0,
      name: 'depth_attachment',
      resourceType: 'Texture<Depth32Float>',
      sizeBytes: 3686400,
      visibility: 'RENDER_PASS',
      preview: `${params.sampleCount}x MSAA`,
    },
  ];

  return { callStack, variables, gpuBindings };
}

export function startDebugSession(
  state: DebugState,
  executableLines: Record<string, number[]>,
  params: SceneParameters,
  toolchain: ToolchainConfig,
  elapsedSeconds: number
): DebugState {
  // Find first breakpoint in any file, else default to first executable line in src/main.rs
  let targetFile = 'src/main.rs';
  let targetLine = 1;

  const bpFiles = Object.keys(state.breakpoints).filter(
    (f) => (state.breakpoints[f]?.length ?? 0) > 0 && (f in executableLines)
  );
  if (bpFiles.length > 0) {
    targetFile = bpFiles[0];
    targetLine = state.breakpoints[targetFile][0];
  } else if ((executableLines['src/main.rs']?.length ?? 0) > 0) {
    targetLine = executableLines['src/main.rs'][0];
  }

  const snap = buildDebugSnapshot(targetFile, targetLine, state.frameIndex, elapsedSeconds, params, toolchain, 0);
  return {
    ...state,
    status: 'paused',
    activeFile: targetFile,
    activeLine: targetLine,
    stepCount: 0,
    elapsedSeconds,
    ...snap,
  };
}

export function stepDebugSession(
  state: DebugState,
  executableLines: Record<string, number[]>,
  params: SceneParameters,
  toolchain: ToolchainConfig
): DebugState {
  if (state.status !== 'paused' || !state.activeFile || !state.activeLine) return state;

  const lines = executableLines[state.activeFile] ?? [state.activeLine];
  const currentIdx = lines.findIndex((l) => l >= (state.activeLine ?? 1));
  const nextLine = currentIdx >= 0 && currentIdx < lines.length - 1
    ? lines[currentIdx + 1]
    : lines[0] ?? state.activeLine;

  const nextFrame = nextLine <= state.activeLine ? state.frameIndex + 1 : state.frameIndex;
  const nextElapsed = state.elapsedSeconds + 0.0166;
  const nextStep = state.stepCount + 1;
  const snap = buildDebugSnapshot(state.activeFile, nextLine, nextFrame, nextElapsed, params, toolchain, nextStep);

  return {
    ...state,
    activeLine: nextLine,
    frameIndex: nextFrame,
    elapsedSeconds: nextElapsed,
    stepCount: nextStep,
    ...snap,
  };
}

export function evaluateWatchExpression(expr: string, variables: DebugVariable[]): string {
  const trimmed = expr.trim();
  if (!trimmed) return 'empty expression';
  const exact = variables.find((v) => v.name === trimmed);
  if (exact) return `${exact.value} (${exact.type})`;
  const partial = variables.find((v) => v.name.endsWith(`.${trimmed}`));
  if (partial) return `${partial.value} (${partial.type})`;
  if (trimmed === 'frame_index + 1') {
    const f = variables.find((v) => v.name === 'frame_index');
    if (f) return `${parseInt(f.value, 10) + 1} (u64)`;
  }
  return 'not in current stack frame';
}
