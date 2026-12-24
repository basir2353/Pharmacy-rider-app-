const upstream = require('@react-native/metro-babel-transformer');
const crypto = require('node:crypto');
const fs = require('node:fs');

module.exports = {
  ...upstream,
  getCacheKey() {
    return crypto.createHash('sha256').update(upstream.getCacheKey())
      .update(fs.readFileSync(__filename)).digest('hex');
  },
  transform(input) {
    const filename = input.filename.replace(/\\/g, '/');
    if (filename.endsWith('Libraries/Core/Devtools/getDevServer.js')) {
      // Release must never contact the React Native development server.
      const fallback = "const FALLBACK = 'http://localhost:8081/';";
      if (!input.src.includes(fallback)) throw new Error('React Native dev server configuration changed');
      return upstream.transform({ ...input, src: input.src.replace(fallback, "const FALLBACK = 'about:blank';") });
    }
    if (filename.includes('react-native-worklets/') &&
        /bundleMode\/lazyBundles\.native\.[jt]s$/.test(filename)) {
      const fallback = "const FALLBACK_DEV_SERVER_URL = 'http://localhost:8081/';";
      if (!input.src.includes(fallback)) throw new Error('Worklets dev server configuration changed');
      return upstream.transform({ ...input, src: input.src.replace(fallback, "const FALLBACK_DEV_SERVER_URL = 'about:blank';") });
    }
    return upstream.transform(input);
  },
};
