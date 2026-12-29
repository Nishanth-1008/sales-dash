import { Capacitor } from '@capacitor/core';
import { api } from './api';

let initialized = false;

export async function initPushSync(onSync: () => void): Promise<void> {
  if (initialized || !Capacitor.isNativePlatform()) return;
  initialized = true;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') return;

    await PushNotifications.createChannel({
      id: 'sales_updates',
      name: 'Sales Updates',
      description: 'Notifications when sales data or views are updated',
      importance: 4,
      visibility: 1,
    }).catch(() => {});

    PushNotifications.addListener('registration', (token) => {
      api.registerPushToken(token.value).catch((e) => console.warn('Push register failed:', e));
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.warn('FCM registration error:', err);
    });

    PushNotifications.addListener('pushNotificationReceived', () => {
      onSync();
    });

    PushNotifications.addListener('pushNotificationActionPerformed', () => {
      onSync();
    });

    await PushNotifications.register();
  } catch {}
}
