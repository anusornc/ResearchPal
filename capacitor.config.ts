import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.anusornc.researchpal',
  appName: 'ResearchPal',
  webDir: 'dist-tablet',
  loggingBehavior: 'none',
  android: { minWebViewVersion: 124, allowMixedContent: false, webContentsDebuggingEnabled: false },
  // The reader handles safe areas in CSS so the keyboard cannot scroll the header under the status bar.
  ios: { contentInset: 'never', webContentsDebuggingEnabled: false },
  // Capacitor generates .iOS(.v18) from the deployment target on every sync.
  experimental: { ios: { spm: { swiftToolsVersion: '6.0' } } },
}

export default config
