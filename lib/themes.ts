import type { CSSProperties } from 'react';

export type AcodeThemeId = 'acode-dark' | 'acode-amoled' | 'acode-ocean' | 'acode-one-dark' | 'acode-rust';

export interface AcodeTheme {
  id: AcodeThemeId;
  name: string;
  subtitle: string;
  primaryColor: string; // Header, drawer bars, quicktools
  secondaryColor: string; // Sidebar, bottom drawer, elevated cards
  editorBg: string; // Main editor canvas
  gutterBg: string; // Line number gutter
  borderColor: string; // Hairline borders
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  activeColor: string; // Signature Acode accent (#3399ff etc.)
  activeSoft: string; // Translucent active tint
  activeText: string; // Text/icon color on top of solid activeColor
  hoverBg: string;
  okColor: string;
  warnColor: string;
  errColor: string;
  swatch: [string, string, string];
}

export const ACODE_THEMES: AcodeTheme[] = [
  {
    id: 'acode-dark',
    name: 'Acode Dark',
    subtitle: 'Signature charcoal & electric blue',
    primaryColor: '#212121',
    secondaryColor: '#1a1a1a',
    editorBg: '#141414',
    gutterBg: '#181818',
    borderColor: 'rgba(255, 255, 255, 0.09)',
    textPrimary: '#e8e8e8',
    textSecondary: '#a9a9a9',
    textMuted: '#787878',
    activeColor: '#3399ff',
    activeSoft: 'rgba(51, 153, 255, 0.16)',
    activeText: '#0a1420',
    hoverBg: 'rgba(255, 255, 255, 0.06)',
    okColor: '#38c172',
    warnColor: '#f0b429',
    errColor: '#f05252',
    swatch: ['#212121', '#141414', '#3399ff'],
  },
  {
    id: 'acode-amoled',
    name: 'AMOLED',
    subtitle: 'Pure black OLED battery saver',
    primaryColor: '#0b0b0b',
    secondaryColor: '#060606',
    editorBg: '#000000',
    gutterBg: '#070707',
    borderColor: 'rgba(255, 255, 255, 0.11)',
    textPrimary: '#efefef',
    textSecondary: '#a3a3a3',
    textMuted: '#6d6d6d',
    activeColor: '#3399ff',
    activeSoft: 'rgba(51, 153, 255, 0.18)',
    activeText: '#050e18',
    hoverBg: 'rgba(255, 255, 255, 0.07)',
    okColor: '#38c172',
    warnColor: '#f0b429',
    errColor: '#f05252',
    swatch: ['#0b0b0b', '#000000', '#3399ff'],
  },
  {
    id: 'acode-ocean',
    name: 'Ocean',
    subtitle: 'Deep navy & sky cyan accent',
    primaryColor: '#1b263b',
    secondaryColor: '#141d2e',
    editorBg: '#0d1522',
    gutterBg: '#111a2b',
    borderColor: 'rgba(148, 184, 232, 0.13)',
    textPrimary: '#e4ecf7',
    textSecondary: '#9cb0cc',
    textMuted: '#687e9e',
    activeColor: '#4cc9f0',
    activeSoft: 'rgba(76, 201, 240, 0.15)',
    activeText: '#061922',
    hoverBg: 'rgba(255, 255, 255, 0.06)',
    okColor: '#43d19a',
    warnColor: '#f5b942',
    errColor: '#f26b6b',
    swatch: ['#1b263b', '#0d1522', '#4cc9f0'],
  },
  {
    id: 'acode-one-dark',
    name: 'One Dark',
    subtitle: 'Atom-inspired slate & soft blue',
    primaryColor: '#21252b',
    secondaryColor: '#1e2227',
    editorBg: '#282c34',
    gutterBg: '#23272e',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    textPrimary: '#dcdfe4',
    textSecondary: '#9da5b4',
    textMuted: '#6f7785',
    activeColor: '#61afef',
    activeSoft: 'rgba(97, 175, 239, 0.16)',
    activeText: '#0c1a26',
    hoverBg: 'rgba(255, 255, 255, 0.06)',
    okColor: '#98c379',
    warnColor: '#e5c07b',
    errColor: '#e06c75',
    swatch: ['#21252b', '#282c34', '#61afef'],
  },
  {
    id: 'acode-rust',
    name: 'Ferro Copper',
    subtitle: 'Classic Rust studio warmth',
    primaryColor: '#1c1f24',
    secondaryColor: '#15181d',
    editorBg: '#0f1216',
    gutterBg: '#13161b',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    textPrimary: '#e6ebf1',
    textSecondary: '#98a3b3',
    textMuted: '#707c8e',
    activeColor: '#e06c3a',
    activeSoft: 'rgba(224, 108, 58, 0.16)',
    activeText: '#0d1014',
    hoverBg: 'rgba(255, 255, 255, 0.06)',
    okColor: '#34b27b',
    warnColor: '#e5a93b',
    errColor: '#e05252',
    swatch: ['#1c1f24', '#0f1216', '#e06c3a'],
  },
];

export const DEFAULT_ACODE_THEME_ID: AcodeThemeId = 'acode-dark';

export function getAcodeTheme(id?: string): AcodeTheme {
  return ACODE_THEMES.find((t) => t.id === id) ?? ACODE_THEMES[0];
}

export function applyThemeCssVars(theme: AcodeTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--acode-primary', theme.primaryColor);
  root.style.setProperty('--acode-secondary', theme.secondaryColor);
  root.style.setProperty('--acode-bg', theme.editorBg);
  root.style.setProperty('--acode-gutter', theme.gutterBg);
  root.style.setProperty('--acode-border', theme.borderColor);
  root.style.setProperty('--acode-text', theme.textPrimary);
  root.style.setProperty('--acode-text-secondary', theme.textSecondary);
  root.style.setProperty('--acode-text-muted', theme.textMuted);
  root.style.setProperty('--acode-active', theme.activeColor);
  root.style.setProperty('--acode-active-soft', theme.activeSoft);
  root.style.setProperty('--acode-active-text', theme.activeText);
  root.style.setProperty('--acode-hover', theme.hoverBg);
  root.style.setProperty('--acode-ok', theme.okColor);
  root.style.setProperty('--acode-warn', theme.warnColor);
  root.style.setProperty('--acode-err', theme.errColor);
}

export function getThemeStyleObject(theme: AcodeTheme): CSSProperties {
  return {
    '--acode-primary': theme.primaryColor,
    '--acode-secondary': theme.secondaryColor,
    '--acode-bg': theme.editorBg,
    '--acode-gutter': theme.gutterBg,
    '--acode-border': theme.borderColor,
    '--acode-text': theme.textPrimary,
    '--acode-text-secondary': theme.textSecondary,
    '--acode-text-muted': theme.textMuted,
    '--acode-active': theme.activeColor,
    '--acode-active-soft': theme.activeSoft,
    '--acode-active-text': theme.activeText,
    '--acode-hover': theme.hoverBg,
    '--acode-ok': theme.okColor,
    '--acode-warn': theme.warnColor,
    '--acode-err': theme.errColor,
  } as CSSProperties;
}

export interface GlobalSearchMatch {
  file: string;
  line: number;
  column: number;
  preview: string;
}

export function searchAcrossFiles(
  files: { path: string; content: string }[],
  query: string,
  maxMatches = 80
): GlobalSearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: GlobalSearchMatch[] = [];
  for (const file of files) {
    const lines = file.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const idx = lines[i].toLowerCase().indexOf(q);
      if (idx !== -1) {
        matches.push({
          file: file.path,
          line: i + 1,
          column: idx + 1,
          preview: lines[i].trim().slice(0, 96),
        });
        if (matches.length >= maxMatches) return matches;
      }
    }
  }
  return matches;
}
