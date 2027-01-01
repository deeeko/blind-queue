import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../vercel.json' with { type: 'json' }
import { checkPolicy, checkFiles, checkEncryption } from './site.mjs'

test('unsafe output roots, changed destinations and weakened headers stop verification', () => {
  checkPolicy(config)
  for (const change of [
    c => { c.outputDirectory = '.' },
    c => { c.rewrites[0].destination = '/index.html' },
    c => { c.redirects = [] },
    c => { c.headers[0].headers = [] },
    c => { c.headers[0].headers.find(h => h.key === 'Content-Security-Policy').value += '; connect-src *' },
  ]) {
    const altered = structuredClone(config)
    change(altered)
    assert.throws(() => checkPolicy(altered))
  }
})

test('a build that lost the encryption setup cannot be released', () => {
  checkEncryption('let a;function b(){if(!c())throw new Error("Call setFhevmRuntimeConfig first.");return d()}')
  checkEncryption("function b() {\n    if (!hasConfig()) {\n        throw new Error('Call setFhevmRuntimeConfig first.');\n    }\n}")
  checkEncryption('nothing to encrypt here')
  for (const lost of ['function b(){throw new Error("Call setFhevmRuntimeConfig first.")}',
    "function b() {\n    {\n        throw new Error('Call setFhevmRuntimeConfig first.');\n    }\n}",
    'if(!c())throw new Error("Call setFhevmRuntimeConfig first.");function b(){throw Error("Call setFhevmRuntimeConfig first.")}'])
    assert.throws(() => checkEncryption(lost), /encryption setup is missing/)
})

test('private documents, debug maps and accidental build inputs cannot enter the release', () => {
  const files = ['index.html','privacy.html','terms.html','risks.html','404.html','notices.txt','dashboard.html',
    'styles.css','main.js','fonts/OFL.txt','fonts/rethink-sans.woff2','img/mark.svg','img/rail.svg',
    'img/share.png','img/touch-icon.png','assets/index-example.js']
  checkFiles(files)
  for (const extra of ['internal.md', 'docs/AUDIT.md', '.git/config', 'config.json', 'assets/index-example.js.map', 'test/test.js']) {
    assert.throws(() => checkFiles([...files, extra]), /Unexpected public file/)
  }
})
