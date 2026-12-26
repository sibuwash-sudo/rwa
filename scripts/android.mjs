import { spawnSync } from "node:child_process";
import { mkdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const gradle = process.platform === "win32" ? "gradlew.bat" : "./gradlew";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function web() {
  run(npm, ["--prefix", "client", "run", "build"], {
    env: { ...process.env, VITE_SITE_BASE: "/", VITE_STATIC_DEMO: "true", VITE_NATIVE_APP: "true" },
  });
}

function sync() {
  run(npm, ["exec", "--", "cap", "sync", "android"]);
}

const command = process.argv[2];
if (command === "web") web();
else if (command === "sync") { web(); sync(); }
else if (command === "open") run(npm, ["exec", "--", "cap", "open", "android"]);
else if (command === "build") {
  web();
  sync();
  run(gradle, ["assembleDebug"], { cwd: resolve(root, "android") });
  const apk = resolve(root, "android/app/build/outputs/apk/debug/app-debug.apk");
  const out = resolve(root, "artifacts");
  mkdirSync(out, { recursive: true });
  copyFileSync(apk, resolve(out, "rwa-sewa.apk"));
  console.log(`Android APK: ${resolve(out, "rwa-sewa.apk")}`);
} else {
  console.error("Usage: node scripts/android.mjs <web|sync|build|open>");
  process.exit(1);
}
