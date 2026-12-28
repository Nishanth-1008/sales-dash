import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.southmt.dashboard',
  appName: 'Sales Dashboard',
  webDir: 'dist',
  server: {
    url: 'https://sales-dash-murex-nu.vercel.app/',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
