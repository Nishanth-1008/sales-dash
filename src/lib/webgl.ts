/* WebGL capability detection — used to decide whether to render the 3D scene or the SVG fallback */

let webglResult: boolean | null = null;

export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (webglResult !== null) return webglResult;

  const canvas = document.createElement('canvas');
  let ok = false;
  try {
    const gl =
      canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    ok = Boolean(gl);
  } catch {
    ok = false;
  }
  webglResult = ok;
  return ok;
}

export function getWebGLError(): string | null {
  if (isWebGLAvailable()) return null;
  return 'WebGL is not available in this browser.';
}
