const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const approved = 'https://hera-api-production-fd853786.up.railway.app';

function readHost(file) {
  const output = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports });
  return exports.API_HOST;
}

async function main() {
  const release = readHost('src/config/apiHost.ts');
  const debug = readHost('src/config/apiHost.debug.ts');
  assert.equal(release, approved);
  assert.match(debug, /^http:\/\/192\.168\.\d+\.\d+:4000$/);
  const metro = require(path.join(root, 'metro.config.js'));
  const debugMetro = require(path.join(root, 'metro.debug.config.js'));
  assert.ok(metro.resolver.resolveRequest == null);
  const originModulePath = path.join(root, 'src/config/apiConfig.ts');
  assert.equal(debugMetro.resolver.resolveRequest({ originModulePath }, './apiHost', 'android').filePath,
    path.join(root, 'src/config/apiHost.debug.ts'));
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /bundleConfig = file\("\.\.\/\.\.\/metro\.config\.js"\)/);
  assert.match(gradle, /tasks\.named\("createBundleDebugJsAndAssets"\)\.configure\s*{\s*bundleConfig\.set\(riderAppProject\.file\("\.\.\/\.\.\/metro\.debug\.config\.js"\)\)/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:usesCleartextTraffic="false"/);
  assert.match(read('android/app/src/debug/AndroidManifest.xml'), /android:usesCleartextTraffic="true"/);
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  for (const permission of ['INTERNET', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'POST_NOTIFICATIONS', 'CAMERA']) {
    assert.ok(manifest.includes('android.permission.' + permission), 'Missing permission ' + permission);
  }
  assert.match(manifest, /android:allowBackup="false"/);
  const api = read('src/lib/api.ts');
  assert.ok(api.includes('Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH'));
  assert.ok(api.includes("headers.set('Authorization', `Bearer ${requestToken}`)"));
  assert.ok(api.includes('response.status === 401 && requestToken && token === requestToken'));
  assert.ok(api.includes('new AbortController()') && api.includes('clearTimeout(timeout)'));
  console.log('Static configuration checks passed');
  console.log('Debug API: ' + debug);
  console.log('Release API: ' + release);

  if (!process.argv.includes('--graph') && !process.argv.includes('--bundle')) return;
  const Metro = require('metro');
  const { loadConfig } = require('metro-config');
  if (process.argv.includes('--bundle')) {
    const config = await loadConfig({ cwd: root, config: path.join(root, 'metro.config.js') });
    config.maxWorkers = 2;
    const { code } = await Metro.runBuild(config, {
      entry: path.join(root, 'index.js'), platform: 'android', dev: false, minify: true,
    });
    assert.ok(code.includes(approved), 'Approved API missing from release JavaScript');
    const localAddresses = [...new Set(code.match(/https?:\\?\/\\?\/(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+|[a-z0-9.-]+\.local|\[::1\])(?::\d+)?/gi) || [])];
    if (localAddresses.length) console.log('Local addresses in release JavaScript: ' + localAddresses.join(', '));
    assert.equal(localAddresses.length, 0, 'Development address found in release JavaScript');
    assert.ok(!/HERA_RIDER_TEST_PASSWORD|HERA_RIDER_TEST_API_BASE|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(code),
      'Test credential marker found in release JavaScript');
    console.log('In-memory release JavaScript validation passed');
    return;
  }
  for (const variant of ['release', 'debug']) {
    const config = await loadConfig({ cwd: root, config: path.join(root,
      variant === 'debug' ? 'metro.debug.config.js' : 'metro.config.js') });
    config.maxWorkers = 2;
    const graph = await Metro.buildGraph(config, {
      entries: [path.join(root, 'index.js')], platform: 'android', dev: false, minify: false,
    });
    const files = [...graph.dependencies.keys()].map(file => path.normalize(file));
    const host = path.join(root, 'src/config', variant === 'debug' ? 'apiHost.debug.ts' : 'apiHost.ts');
    const other = path.join(root, 'src/config', variant === 'debug' ? 'apiHost.ts' : 'apiHost.debug.ts');
    assert.ok(files.includes(host), variant + ' host missing from Metro graph');
    assert.ok(!files.includes(other), variant + ' graph includes the other host');
    for (const [file, module] of graph.dependencies) {
      if (!file.startsWith(path.join(root, 'src') + path.sep)) continue;
      const source = module.getSource().toString();
      assert.doesNotMatch(source, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/);
      assert.doesNotMatch(source, /HERA_RIDER_TEST_PASSWORD|HERA_RIDER_TEST_API_BASE/);
      if (variant === 'release') assert.doesNotMatch(source, /https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(?::\d+)?/);
    }
    console.log(variant + ' Android Metro dependency graph passed (' + files.length + ' modules)');
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
