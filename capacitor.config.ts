import type { CapacitorConfig } from '@capacitor/cli';
import type {} from '@capacitor/splash-screen';
import type {} from '@capacitor/status-bar';

const config: CapacitorConfig = {
  appId: 'com.javadjz.footballmanager',
  appName: 'Football Manager',
  webDir: 'dist',
  backgroundColor: '#0D0D10',
  android: { backgroundColor: '#0D0D10' },
  plugins: {
    SplashScreen: {
      backgroundColor: '#0D0D10',
      launchAutoHide: true,
      launchShowDuration: 500,
      showSpinner: false,
    },
    StatusBar: { style: 'DARK', backgroundColor: '#0D0D10', overlaysWebView: false },
  },
};
export default config;
