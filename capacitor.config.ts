import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.dietamacro.app',
  appName: 'DietaMacro',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
