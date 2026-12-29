import { Capacitor } from '@capacitor/core';

const BIO_ENABLED_KEY = 'dash.biometric.enabled';

export function isBiometricSupported(): boolean {
  return Capacitor.isNativePlatform();
}

export function isBiometricEnabled(): boolean {
  try {
    return localStorage.getItem(BIO_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBiometricEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(BIO_ENABLED_KEY, '1');
    else localStorage.removeItem(BIO_ENABLED_KEY);
  } catch {}
}

export async function promptBiometricUnlock(reason = 'Unlock Sales Dashboard'): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    const info = await BiometricAuth.checkBiometry();
    if (!info.isAvailable) return true;
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: 'Use Password',
      allowDeviceCredential: true,
      androidTitle: 'Sales Dashboard',
      androidSubtitle: 'Verify your identity to continue',
    });
    return true;
  } catch {
    return false;
  }
}
