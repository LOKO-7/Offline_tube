import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ro.personal.oflinetube',
  appName: 'Offline Tube',
  webDir: 'dist',
  ios: {
    // Let media keep playing and allow inline <video>.
    allowsLinkPreview: false,
    contentInset: 'never',
  },
  plugins: {
    // We call CapacitorHttp explicitly (see src/native-http.ts) instead of patching window.fetch.
    CapacitorHttp: { enabled: false },
  },
};

export default config;
