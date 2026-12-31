export interface FerroNativeApi {
  isNativeAndroid?: () => boolean;
  getDeviceInfoJson?: () => string;
  saveBase64File?: (fileName: string, base64Data: string, mimeType?: string) => boolean;
  copyToClipboard?: (text: string) => void;
  shareText?: (title: string, text: string) => void;
  openTermux?: () => boolean;
}

export interface NativeDeviceInfo {
  platform: string;
  offlineBundle: boolean;
  sdkInt: number;
  release: string;
  manufacturer: string;
  model: string;
  primaryAbi: string;
  supportedAbis: string[];
  appVersion: string;
}

function getBridge(): FerroNativeApi | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { FerroNative?: FerroNativeApi }).FerroNative;
  if (!candidate) return null;
  return candidate;
}

export function isNativeAndroidApk(): boolean {
  try {
    return Boolean(getBridge()?.isNativeAndroid?.());
  } catch {
    return false;
  }
}

export function getNativeDeviceInfo(): NativeDeviceInfo | null {
  const bridge = getBridge();
  if (!bridge?.getDeviceInfoJson) return null;
  try {
    const raw = bridge.getDeviceInfoJson();
    return JSON.parse(raw) as NativeDeviceInfo;
  } catch {
    return null;
  }
}

export function openTermuxNative(): boolean {
  try {
    return Boolean(getBridge()?.openTermux?.());
  } catch {
    return false;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function downloadBytesNativeOrWeb(filename: string, bytes: Uint8Array, mimeType: string): boolean {
  const bridge = getBridge();
  if (bridge?.saveBase64File) {
    try {
      const b64 = bytesToBase64(bytes);
      return bridge.saveBase64File(filename, `data:${mimeType};base64,${b64}`, mimeType);
    } catch {
      // Fall through to web download
    }
  }
  try {
    const copyBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const blob = new Blob([copyBuffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Delay revoke so Android WebView download interceptors can read the blob safely
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

export function downloadTextNativeOrWeb(filename: string, content: string, mimeType = 'text/plain'): boolean {
  const encoded = new TextEncoder().encode(content);
  return downloadBytesNativeOrWeb(filename, encoded, mimeType);
}

export function downloadDataUrlNativeOrWeb(filename: string, dataUrl: string, mimeType = 'image/png'): boolean {
  const bridge = getBridge();
  if (bridge?.saveBase64File) {
    try {
      return bridge.saveBase64File(filename, dataUrl, mimeType);
    } catch {
      // Fall through
    }
  }
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}

export async function copyTextNativeOrWeb(text: string): Promise<boolean> {
  const bridge = getBridge();
  if (bridge?.copyToClipboard) {
    try {
      bridge.copyToClipboard(text);
      return true;
    } catch {
      // Fall through
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function shareTextNativeOrWeb(title: string, text: string): boolean {
  const bridge = getBridge();
  if (bridge?.shareText) {
    try {
      bridge.shareText(title, text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
