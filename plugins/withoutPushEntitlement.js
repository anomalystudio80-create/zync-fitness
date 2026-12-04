const { withBaseMod, createRunOncePlugin } = require("expo/config-plugins");

/**
 * expo-notifications always writes aps-environment (and therefore the Push
 * Notifications capability). This app only uses local notifications, so strip
 * that entitlement after the other iOS entitlements mods have run.
 *
 * withEntitlementsPlist actions run before nextMod, so a later plugin using
 * that helper would run first and get overwritten. withBaseMod + nextMod-first
 * applies this delete after expo-notifications.
 */
function withoutPushEntitlement(config) {
  return withBaseMod(config, {
    platform: "ios",
    mod: "entitlements",
    skipEmptyMod: false,
    isProvider: false,
    async action({ modRequest, ...cfg }) {
      const { nextMod, ...rest } = modRequest;
      const results = await nextMod({
        ...cfg,
        modRequest: rest,
      });
      if (results.modResults && Object.prototype.hasOwnProperty.call(results.modResults, "aps-environment")) {
        delete results.modResults["aps-environment"];
      }
      if (results.ios && results.ios.entitlements && Object.prototype.hasOwnProperty.call(results.ios.entitlements, "aps-environment")) {
        const entitlements = { ...results.ios.entitlements };
        delete entitlements["aps-environment"];
        results.ios.entitlements = entitlements;
      }
      return results;
    },
  });
}

module.exports = createRunOncePlugin(
  withoutPushEntitlement,
  "without-push-entitlement",
  "1.0.0"
);
