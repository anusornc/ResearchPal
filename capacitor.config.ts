import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.anusornc.researchpal',
  appName: 'ResearchPal',
  webDir: 'dist-tablet',
  loggingBehavior: 'none',
  android: { minWebViewVersion: 124, allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: 'automatic', webContentsDebuggingEnabled: false },
  // Capacitor generates .iOS(.v18) from the deployment target on every sync.
  experimental: { ios: { spm: { swiftToolsVersion: '6.0' } } },
}

export default config
