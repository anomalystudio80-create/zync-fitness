const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativewind } = require("nativewind/metro");

/** @type {import('expo/metro-config').MetroConfig} */
const config = withNativewind(getDefaultConfig(__dirname));

/**
 * three@0.186's CJS entry is `module.exports = require('./three.module.js')`.
 * Metro/Hermes turns that into a namespace without `LoaderUtils`, and R3F
 * native then throws in `THREE.LoaderUtils.extractUrlBase.bind(...)`.
 */
const threeEsm = path.resolve(
  __dirname,
  "node_modules/three/build/three.module.js",
);
const previousResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "three") {
    return { filePath: threeEsm, type: "sourceFile" };
  }
  if (previousResolveRequest) {
    return previousResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
