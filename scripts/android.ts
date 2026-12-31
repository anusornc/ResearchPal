import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const env = { ...process.env }
if (process.platform === 'darwin') {
  const sdk = join(homedir(), 'Library/Android/sdk')
  if (!env.ANDROID_HOME && existsSync(sdk)) env.ANDROID_HOME = sdk
  if (!env.JAVA_HOME || !existsSync(join(env.JAVA_HOME, 'bin/java'))) {
    const java = ['/opt/homebrew', '/usr/local'].map(prefix => prefix + '/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home')
    env.JAVA_HOME = java.find(home => existsSync(home)) ?? execFileSync('/usr/libexec/java_home', ['-v', '21'], { encoding: 'utf8' }).trim()
  }
}

execFileSync(process.platform === 'win32' ? 'gradlew.bat' : './gradlew', [':app:assembleDebug'], {
  cwd: 'android', env, stdio: 'inherit', shell: process.platform === 'win32',
})
mkdirSync('output', { recursive: true })
copyFileSync('android/app/build/outputs/apk/debug/app-debug.apk', 'output/ResearchPal-debug.apk')
console.log('Built output/ResearchPal-debug.apk')
