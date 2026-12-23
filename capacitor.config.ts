import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.rackmark.gym',
  appName: 'RackMark',
  webDir: 'dist',
  backgroundColor: '#0A0D0E',
  server: {
    androidScheme: 'https',
    hostname: 'rackmark.local',
    appStartPath: '/app.html',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0A0D0E',
  },
  plugins: {
    SystemBars: {
      initialViewportFitValueHint: 'cover',
      insetsHandling: 'css',
    },
  },
};

export default config;
