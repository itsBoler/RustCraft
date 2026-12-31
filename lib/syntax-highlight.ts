import { FileLanguage } from './types';

export type TokenKind =
  | 'plain'
  | 'keyword'
  | 'type'
  | 'fn'
  | 'string'
  | 'number'
  | 'comment'
  | 'macro'
  | 'attr'
  | 'operator';

export interface HighlightToken {
  kind: TokenKind;
  text: string;
}

const RUST_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
  'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop',
  'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self',
  'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while',
]);

const RUST_TYPES = new Set([
  'bool', 'char', 'f32', 'f64', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
  'str', 'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'String', 'Vec', 'Option',
  'Result', 'Box', 'Arc', 'Rc', 'Cow', 'Some', 'None', 'Ok', 'Err', 'Color',
  'Device', 'Queue', 'Surface', 'RenderPipeline', 'ShaderModule', 'Buffer',
  'Uniforms', 'AppState', 'AndroidApp', 'ControlFlow', 'Instant',
]);

const WGSL_KEYWORDS = new Set([
  'alias', 'break', 'case', 'const', 'continue', 'continuing', 'default',
  'discard', 'else', 'enable', 'false', 'fn', 'for', 'if', 'let', 'loop',
  'override', 'return', 'struct', 'switch', 'true', 'var', 'while', 'uniform',
  'storage', 'read', 'write', 'read_write', 'private', 'workgroup', 'function',
]);

const WGSL_TYPES = new Set([
  'bool', 'f16', 'f32', 'i32', 'u32', 'vec2', 'vec3', 'vec4', 'vec2f', 'vec3f', 'vec4f',
  'vec2u', 'vec3u', 'vec4u', 'vec2i', 'vec3i', 'vec4i', 'mat2x2', 'mat3x3', 'mat4x4',
  'mat2x2f', 'mat3x3f', 'mat4x4f', 'texture_2d', 'sampler', 'VertexOutput', 'Uniforms',
]);

export function inferLanguage(path: string): FileLanguage {
  const lower = path.toLowerCase();
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.wgsl')) return 'wgsl';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.md')) return 'markdown';
  return 'text';
}

export function tokenizeLine(line: string, language: FileLanguage): HighlightToken[] {
  if (!line) return [];
  if (language === 'toml') return tokenizeToml(line);
  if (language === 'xml') return tokenizeXml(line);
  if (language === 'text' || language === 'markdown') {
    return [{ kind: 'plain', text: line }];
  }

  const keywords = language === 'wgsl' ? WGSL_KEYWORDS : RUST_KEYWORDS;
  const types = language === 'wgsl' ? WGSL_TYPES : RUST_TYPES;
  const tokens: HighlightToken[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    // Line comment
    if (ch === '/' && line[i + 1] === '/') {
      tokens.push({ kind: 'comment', text: line.slice(i) });
      break;
    }

    // Attributes (#[...] in Rust, @... in WGSL)
    if (language === 'rust' && ch === '#' && (line[i + 1] === '[' || (line[i + 1] === '!' && line[i + 2] === '['))) {
      const end = line.indexOf(']', i);
      if (end !== -1) {
        tokens.push({ kind: 'attr', text: line.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }
    if (language === 'wgsl' && ch === '@') {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      tokens.push({ kind: 'attr', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Strings
    if (ch === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ kind: 'string', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[0-9._a-fA-FxXuif]/.test(line[j])) j++;
      tokens.push({ kind: 'number', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers, keywords, types, macros, function calls
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (language === 'rust' && line[j] === '!' && line[j + 1] !== '=') {
        tokens.push({ kind: 'macro', text: `${word}!` });
        i = j + 1;
        continue;
      }
      if (keywords.has(word)) {
        tokens.push({ kind: 'keyword', text: word });
      } else if (types.has(word)) {
        tokens.push({ kind: 'type', text: word });
      } else if (line[j] === '(') {
        tokens.push({ kind: 'fn', text: word });
      } else if (word[0] === word[0].toUpperCase() && /[a-z]/.test(word)) {
        tokens.push({ kind: 'type', text: word });
      } else {
        tokens.push({ kind: 'plain', text: word });
      }
      i = j;
      continue;
    }

    // Operators
    if (/[+\-*/%=&|!<>?:;,(){}\[\].]/.test(ch)) {
      tokens.push({ kind: 'operator', text: ch });
      i++;
      continue;
    }

    // Whitespace / other
    let j = i + 1;
    while (j < line.length && !/[a-zA-Z0-9_"/@#+\-*/%=&|!<>?:;,(){}\[\].]/.test(line[j])) j++;
    tokens.push({ kind: 'plain', text: line.slice(i, j) });
    i = j;
  }

  return tokens;
}

function tokenizeToml(line: string): HighlightToken[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('#')) return [{ kind: 'comment', text: line }];
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) return [{ kind: 'attr', text: line }];
  const eq = line.indexOf('=');
  if (eq === -1) return [{ kind: 'plain', text: line }];
  const key = line.slice(0, eq);
  const val = line.slice(eq + 1);
  return [
    { kind: 'keyword', text: key },
    { kind: 'operator', text: '=' },
    ...tokenizeTomlValue(val),
  ];
}

function tokenizeTomlValue(val: string): HighlightToken[] {
  const trimmed = val.trim();
  if (trimmed === 'true' || trimmed === 'false') return [{ kind: 'type', text: val }];
  if (/^[0-9.]+$/.test(trimmed)) return [{ kind: 'number', text: val }];
  if (val.includes('"')) return [{ kind: 'string', text: val }];
  return [{ kind: 'plain', text: val }];
}

function tokenizeXml(line: string): HighlightToken[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('<!--')) return [{ kind: 'comment', text: line }];
  const tokens: HighlightToken[] = [];
  const regex = /(<\/?[a-zA-Z0-9_.:-]+|\/?>|[a-zA-Z0-9_.:-]+(?==)|"[^"]*")/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'plain', text: line.slice(lastIndex, match.index) });
    }
    const text = match[0];
    if (text.startsWith('<') || text === '>' || text === '/>') {
      tokens.push({ kind: 'keyword', text });
    } else if (text.startsWith('"')) {
      tokens.push({ kind: 'string', text });
    } else {
      tokens.push({ kind: 'attr', text });
    }
    lastIndex = match.index + text.length;
  }
  if (lastIndex < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(lastIndex) });
  }
  return tokens;
}

export const TOKEN_CLASS_MAP: Record<TokenKind, string> = {
  plain: 'text-[#e2e6ec]',
  keyword: 'text-[#c678dd]',
  type: 'text-[#e5c07b]',
  fn: 'text-[#61afef]',
  string: 'text-[#98c379]',
  number: 'text-[#d19a66]',
  comment: 'text-[#6c7583] italic',
  macro: 'text-[#56b6c2]',
  attr: 'text-[#8c9db5]',
  operator: 'text-[#abb2bf]',
};
