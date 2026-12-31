import type { CapacitorConfig } from '@capacitor/cli';
import type {} from '@capacitor/splash-screen';
import type {} from '@capacitor/status-bar';

const config: CapacitorConfig = {
  appId: 'com.javadjz.footballmanager',
  appName: 'Football Manager',
  webDir: 'dist',
  backgroundColor: '#0B1725',
  android: { backgroundColor: '#0B1725' },
  plugins: {
    SplashScreen: {
      backgroundColor: '#0B1725',
      launchAutoHide: true,
      launchShowDuration: 500,
      showSpinner: false,
    },
    StatusBar: { style: 'DARK', backgroundColor: '#0B1725', overlaysWebView: false },
  },
};
export default config;
