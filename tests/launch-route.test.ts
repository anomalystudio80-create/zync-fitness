import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const PREVIEW_ROUTES = [
  "body-map-preview",
  "today-hero-preview",
  "routines-preview",
  "theme-rollout-preview",
] as const;

test("root / redirects into auth flow and never targets a preview screen", () => {
  const index = read("app/index.tsx");
  assert.match(index, /Redirect/);
  assert.match(index, /href="\/sign-in"/);
  assert.match(index, /href="\/onboarding"/);
  assert.match(index, /href="\/\(tabs\)"/);
  for (const route of PREVIEW_ROUTES) {
    assert.doesNotMatch(index, new RegExp(route));
  }
});

test("root Stack declares index + auth before any preview route", () => {
  const layout = read("app/_layout.tsx");
  const indexAt = layout.indexOf('name="index"');
  const signInAt = layout.indexOf('name="sign-in"');
  const tabsAt = layout.indexOf('name="(tabs)"');
  assert.ok(indexAt >= 0, "index screen must be declared");
  assert.ok(signInAt > indexAt, "sign-in must follow index");
  assert.ok(tabsAt > signInAt, "(tabs) must follow sign-in");

  for (const route of PREVIEW_ROUTES) {
    const previewAt = layout.indexOf(`name="${route}"`);
    assert.ok(previewAt > tabsAt, `${route} must be declared after (tabs)`);
  }

  // First Stack.Screen in the tree must be index, not a preview.
  const firstScreen = layout.match(/<Stack\.Screen\s+name="([^"]+)"/);
  assert.equal(firstScreen?.[1], "index");

  assert.match(layout, /initialRouteName:\s*"index"/);
  assert.match(layout, /anchor:\s*"index"/);
});

test("app store cut is 1.2.1 with iOS buildNumber 16", () => {
  const app = JSON.parse(read("app.json")).expo as {
    version: string;
    ios: { buildNumber: string };
  };
  assert.equal(app.version, "1.2.1");
  assert.equal(app.ios.buildNumber, "16");
});
