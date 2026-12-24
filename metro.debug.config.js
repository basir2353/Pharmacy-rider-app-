const path = require('path');
const base = require('./metro.config');

module.exports = {
  ...base,
  transformer: {
    ...base.transformer,
    babelTransformerPath: require.resolve('@react-native/metro-babel-transformer'),
  },
  resolver: {
    ...base.resolver,
    resolveRequest(context, moduleName, platform) {
      if (moduleName === './apiHost' &&
          path.resolve(context.originModulePath) === path.join(__dirname, 'src', 'config', 'apiConfig.ts')) {
        return { type: 'sourceFile', filePath: path.join(__dirname, 'src', 'config', 'apiHost.debug.ts') };
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};
