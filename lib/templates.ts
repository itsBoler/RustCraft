import { ProjectTemplate } from './types';

function makeCargoToml(crateName: string, features: string[] = []): string {
  return `[package]
name = "${crateName}"
version = "0.1.0"
edition = "2021"
rust-version = "1.80"

[lib]
name = "${crateName}"
crate-type = ["cdylib", "rlib"]

[dependencies]
wgpu = "22.1"
winit = { version = "0.30", features = ["android-native-activity"] }
android-activity = { version = "0.6", features = ["native-activity"] }
bytemuck = { version = "1.18", features = ["derive"] }
pollster = "0.3"
log = "0.4"
${features.map((f) => `# enabled feature: ${f}`).join('\n')}

[build-dependencies]
naga = { version = "22.1", features = ["wgsl-in", "validate"] }

[profile.release]
opt-level = "s"
lto = "thin"
strip = true
`;
}

const ANDROID_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="dev.ferroide.app"
    android:versionCode="1"
    android:versionName="0.1.0">

    <uses-feature android:glEsVersion="0x00030002" android:required="true" />
    <uses-feature android:name="android.hardware.vulkan.level" android:version="1" android:required="false" />

    <application
        android:label="FerroIDE Preview"
        android:hasCode="false"
        android:hardwareAccelerated="true">
        <activity
            android:name="android.app.NativeActivity"
            android:exported="true"
            android:configChanges="orientation|keyboardHidden|screenSize">
            <meta-data
                android:name="android.app.lib_name"
                android:value="ferro_wgpu_app" />
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

const BUILD_RS = `use std::fs;
use std::path::Path;

fn main() {
    let shader_path = Path::new("src/shaders/scene.wgsl");
    println!("cargo:rerun-if-changed={}", shader_path.display());

    let wgsl = fs::read_to_string(shader_path)
        .expect("Failed to read WGSL shader source");

    let module = naga::front::wgsl::parse_str(&wgsl)
        .expect("WGSL parse failed during build validation");

    naga::valid::Validator::new(
        naga::valid::ValidationFlags::all(),
        naga::valid::Capabilities::all(),
    )
    .validate(&module)
    .expect("WGSL validation error");
}
`;

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'pbr-torus',
    name: 'PBR Torus Knot',
    crateName: 'ferro_torus',
    subtitle: 'Physically-based surface shading on Vulkan & GLES 3.2',
    description:
      'Procedural torus knot raymarched inside a WGSL fragment pass with dual-light PBR specular response, ambient occlusion, and ground grid.',
    geometry: 'torus_knot',
    crates: ['wgpu 22.1', 'winit 0.30', 'android-activity 0.6', 'bytemuck 1.18'],
    difficulty: 'Starter',
    files: [
      {
        path: 'src/main.rs',
        language: 'rust',
        content: `mod pipeline;

use android_activity::AndroidApp;
use wgpu::{Device, Queue, Surface};

pub struct SceneConfig {
    pub geometry: &'static str,
    pub clear_color: [f32; 3],
    pub accent_color: [f32; 3],
    pub rotation_speed: f32,
    pub metallic: f32,
    pub roughness: f32,
    pub mesh_scale: f32,
    pub fov_deg: f32,
    pub sample_count: u32,
}

#[no_mangle]
fn android_main(_app: AndroidApp) {
    let config = SceneConfig {
        geometry: "torus_knot",
        clear_color: [0.05, 0.065, 0.085],
        accent_color: [0.88, 0.42, 0.23],
        rotation_speed: 1.0,
        metallic: 0.72,
        roughness: 0.28,
        mesh_scale: 1.0,
        fov_deg: 52.0,
        sample_count: 4,
    };

    log::info!("Initialized wgpu surface for {}", config.geometry);
    let _pipeline_cfg = pipeline::build_render_config(&config);
}

pub fn render_frame(device: &Device, queue: &Queue, surface: &Surface, time_s: f32) {
    let frame = surface.get_current_texture().expect("next swapchain texture");
    let view = frame.texture.create_view(&wgpu::TextureViewDescriptor::default());
    let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
        label: Some("ferro_render_encoder"),
    });

    let _uniform_time = time_s * 1.0;
    pipeline::record_main_pass(&mut encoder, &view, [0.05, 0.065, 0.085]);
    queue.submit(std::iter::once(encoder.finish()));
    frame.present();
}
`,
      },
      {
        path: 'src/shaders/scene.wgsl',
        language: 'wgsl',
        content: `struct Uniforms {
    resolution: vec2f,
    time: f32,
    scale: f32,
    camera: vec2f,
    metallic: f32,
    roughness: f32,
};

@group(0) @binding(0)
var<uniform> uniforms: Uniforms;

struct VertexOutput {
    @builtin(position) clip_position: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VertexOutput {
    var pos = array<vec2f, 3>(
        vec2f(-1.0, -1.0),
        vec2f(3.0, -1.0),
        vec2f(-1.0, 3.0),
    );
    var out: VertexOutput;
    out.clip_position = vec4f(pos[idx], 0.0, 1.0);
    out.uv = pos[idx] * 0.5 + 0.5;
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4f {
    // Edit these live shader constants and press Run to recompile
    let base_color = vec3f(0.86, 0.43, 0.23);
    let rim_color = vec3f(0.42, 0.72, 0.90);
    let detail: f32 = 3.2;

    let shimmer = 0.5 + 0.5 * sin(uniforms.time + in.uv.x * detail);
    let final_rgb = mix(base_color, rim_color, shimmer * 0.35);
    return vec4f(final_rgb, 1.0);
}
`,
      },
      {
        path: 'src/pipeline.rs',
        language: 'rust',
        content: `use crate::SceneConfig;
use wgpu::{CommandEncoder, LoadOp, Operations, RenderPassColorAttachment, TextureView};

pub struct RenderConfig {
    pub sample_count: u32,
    pub wireframe: bool,
    pub time_scale: f32,
}

pub fn build_render_config(cfg: &SceneConfig) -> RenderConfig {
    RenderConfig {
        sample_count: cfg.sample_count,
        wireframe: false,
        time_scale: cfg.rotation_speed,
    }
}

pub fn record_main_pass(encoder: &mut CommandEncoder, view: &TextureView, clear: [f32; 3]) {
    let _pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("primary_pbr_pass"),
        color_attachments: &[Some(RenderPassColorAttachment {
            view,
            resolve_target: None,
            ops: Operations {
                load: LoadOp::Clear(wgpu::Color {
                    r: clear[0] as f64,
                    g: clear[1] as f64,
                    b: clear[2] as f64,
                    a: 1.0,
                }),
                store: wgpu::StoreOp::Store,
            },
        })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
    });
}
`,
      },
      {
        path: 'Cargo.toml',
        language: 'toml',
        content: makeCargoToml('ferro_torus'),
      },
      {
        path: 'build.rs',
        language: 'rust',
        content: BUILD_RS,
      },
      {
        path: 'android/AndroidManifest.xml',
        language: 'xml',
        content: ANDROID_MANIFEST,
      },
    ],
  },
  {
    id: 'canyon-sdf',
    name: 'Raymarched Canyon',
    crateName: 'ferro_canyon',
    subtitle: 'Procedural terrain heightfield & atmospheric fog',
    description:
      'Multi-octave ridged noise canyon rendered on-device via WGSL sphere tracing, sandstone strata banding, and warm horizon scattering.',
    geometry: 'canyon_sdf',
    crates: ['wgpu 22.1', 'winit 0.30', 'android-activity 0.6', 'glam 0.29'],
    difficulty: 'Intermediate',
    files: [
      {
        path: 'src/main.rs',
        language: 'rust',
        content: `mod pipeline;

use android_activity::AndroidApp;

pub struct TerrainParams {
    pub geometry: &'static str,
    pub clear_color: [f32; 3],
    pub accent_color: [f32; 3],
    pub rotation_speed: f32,
    pub roughness: f32,
    pub mesh_scale: f32,
}

#[no_mangle]
fn android_main(_app: AndroidApp) {
    let params = TerrainParams {
        geometry: "canyon_sdf",
        clear_color: [0.09, 0.08, 0.11],
        accent_color: [0.95, 0.68, 0.42],
        rotation_speed: 0.75,
        roughness: 0.72,
        mesh_scale: 1.0,
    };

    log::info!("Terrain renderer ready: {}", params.geometry);
    let _pass = pipeline::configure_atmosphere(params.clear_color);
}
`,
      },
      {
        path: 'src/shaders/scene.wgsl',
        language: 'wgsl',
        content: `struct Uniforms {
    resolution: vec2f,
    time: f32,
    scale: f32,
};

@group(0) @binding(0)
var<uniform> uniforms: Uniforms;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    // Sandstone strata palette for the raymarched canyon pass
    let base_color = vec3f(0.78, 0.42, 0.25);
    let sky_color = vec3f(0.95, 0.72, 0.48);
    let detail: f32 = 3.0;

    let horizon = smoothstep(0.0, 1.0, uv.y * detail * 0.35);
    let color = mix(base_color, sky_color, horizon);
    return vec4f(color, 1.0);
}
`,
      },
      {
        path: 'src/pipeline.rs',
        language: 'rust',
        content: `pub struct AtmosphereConfig {
    pub fog_density: f32,
    pub horizon_rgb: [f32; 3],
    pub wireframe: bool,
}

pub fn configure_atmosphere(horizon_rgb: [f32; 3]) -> AtmosphereConfig {
    AtmosphereConfig {
        fog_density: 0.095,
        horizon_rgb,
        wireframe: false,
    }
}
`,
      },
      {
        path: 'Cargo.toml',
        language: 'toml',
        content: makeCargoToml('ferro_canyon'),
      },
      {
        path: 'build.rs',
        language: 'rust',
        content: BUILD_RS,
      },
      {
        path: 'android/AndroidManifest.xml',
        language: 'xml',
        content: ANDROID_MANIFEST,
      },
    ],
  },
  {
    id: 'crystal-sdf',
    name: 'Refractive Crystal',
    crateName: 'ferro_crystal',
    subtitle: 'Faceted octahedron SDF with Fresnel dispersion',
    description:
      'Dual intersected octahedrons surrounded by an orbital halo ring, shaded with spectral dispersion and sharp studio specular highlights.',
    geometry: 'crystal_sdf',
    crates: ['wgpu 22.1', 'winit 0.30', 'android-activity 0.6'],
    difficulty: 'Intermediate',
    files: [
      {
        path: 'src/main.rs',
        language: 'rust',
        content: `mod pipeline;

use android_activity::AndroidApp;

pub struct CrystalConfig {
    pub geometry: &'static str,
    pub clear_color: [f32; 3],
    pub accent_color: [f32; 3],
    pub rotation_speed: f32,
    pub metallic: f32,
    pub roughness: f32,
    pub mesh_scale: f32,
}

#[no_mangle]
fn android_main(_app: AndroidApp) {
    let cfg = CrystalConfig {
        geometry: "crystal_sdf",
        clear_color: [0.04, 0.055, 0.08],
        accent_color: [0.36, 0.68, 0.85],
        rotation_speed: 0.9,
        metallic: 0.88,
        roughness: 0.14,
        mesh_scale: 1.05,
    };

    log::info!("Crystal pass initialized ({})", cfg.geometry);
    let _steps = pipeline::DEFAULT_MARCH_STEPS;
}
`,
      },
      {
        path: 'src/shaders/scene.wgsl',
        language: 'wgsl',
        content: `struct Uniforms {
    resolution: vec2f,
    time: f32,
    scale: f32,
};

@group(0) @binding(0)
var<uniform> uniforms: Uniforms;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    // Tune dispersion frequency and facet colors
    let base_color = vec3f(0.36, 0.68, 0.85);
    let glow_color = vec3f(0.92, 0.60, 0.34);
    let frequency: f32 = 4.2;

    let phase = 0.5 + 0.5 * sin(uv.x * frequency + uniforms.time);
    return vec4f(mix(base_color, glow_color, phase), 1.0);
}
`,
      },
      {
        path: 'src/pipeline.rs',
        language: 'rust',
        content: `pub const DEFAULT_MARCH_STEPS: u32 = 64;

pub fn dispersion_offset(ior: f32) -> [f32; 3] {
    [ior - 0.02, ior, ior + 0.025]
}
`,
      },
      {
        path: 'Cargo.toml',
        language: 'toml',
        content: makeCargoToml('ferro_crystal'),
      },
      {
        path: 'build.rs',
        language: 'rust',
        content: BUILD_RS,
      },
      {
        path: 'android/AndroidManifest.xml',
        language: 'xml',
        content: ANDROID_MANIFEST,
      },
    ],
  },
  {
    id: 'wave-lattice',
    name: 'Harmonic Wave Field',
    crateName: 'ferro_waves',
    subtitle: 'Interference lattice grid driven by uniform time',
    description:
      'Radial wave superposition across a tiled studio grid plane demonstrating real-time mobile shader math with low ALU overhead.',
    geometry: 'wave_lattice',
    crates: ['wgpu 22.1', 'winit 0.30', 'android-activity 0.6', 'bytemuck 1.18'],
    difficulty: 'Starter',
    files: [
      {
        path: 'src/main.rs',
        language: 'rust',
        content: `mod pipeline;

use android_activity::AndroidApp;

pub struct WaveConfig {
    pub geometry: &'static str,
    pub clear_color: [f32; 3],
    pub accent_color: [f32; 3],
    pub rotation_speed: f32,
    pub metallic: f32,
    pub roughness: f32,
    pub mesh_scale: f32,
}

#[no_mangle]
fn android_main(_app: AndroidApp) {
    let wave = WaveConfig {
        geometry: "wave_lattice",
        clear_color: [0.045, 0.06, 0.075],
        accent_color: [0.88, 0.44, 0.24],
        rotation_speed: 1.2,
        metallic: 0.45,
        roughness: 0.32,
        mesh_scale: 1.0,
    };

    log::info!("Wave field active ({})", wave.geometry);
    let _resolution = pipeline::GRID_CELLS;
}
`,
      },
      {
        path: 'src/shaders/scene.wgsl',
        language: 'wgsl',
        content: `struct Uniforms {
    resolution: vec2f,
    time: f32,
    scale: f32,
};

@group(0) @binding(0)
var<uniform> uniforms: Uniforms;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    // Harmonic wave crest and trough colors
    let base_color = vec3f(0.88, 0.44, 0.24);
    let accent_color = vec3f(0.35, 0.66, 0.82);
    let frequency: f32 = 3.8;

    let ripple = sin(length(uv - 0.5) * frequency - uniforms.time * 2.0);
    return vec4f(mix(accent_color, base_color, ripple * 0.5 + 0.5), 1.0);
}
`,
      },
      {
        path: 'src/pipeline.rs',
        language: 'rust',
        content: `pub const GRID_CELLS: u32 = 64;

pub fn harmonic_phase(time_s: f32, speed: f32) -> f32 {
    time_s * speed * std::f32::consts::TAU
}
`,
      },
      {
        path: 'Cargo.toml',
        language: 'toml',
        content: makeCargoToml('ferro_waves'),
      },
      {
        path: 'build.rs',
        language: 'rust',
        content: BUILD_RS,
      },
      {
        path: 'android/AndroidManifest.xml',
        language: 'xml',
        content: ANDROID_MANIFEST,
      },
    ],
  },
];
