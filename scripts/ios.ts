import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'

// An iPad Simulator build needs no development team or device provisioning profile.
const derived = resolve('tmp/ios-derived')
execFileSync('xcodebuild', [
  '-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug',
  '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator',
  '-derivedDataPath', derived, '-quiet', 'build',
], { stdio: 'inherit' })

const app = join(derived, 'Build/Products/Debug-iphonesimulator/App.app')
const archive = 'output/ResearchPal-iPad-Simulator.zip'
const temporary = join(derived, 'ResearchPal-iPad-Simulator.zip')
mkdirSync('output', { recursive: true })
execFileSync('ditto', ['-c', '-k', '--keepParent', app, temporary], { stdio: 'inherit' })
renameSync(temporary, archive)
console.log('Built ' + archive + ' for iPad Simulator')
