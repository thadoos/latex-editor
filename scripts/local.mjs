import { execFileSync } from "node:child_process";
import console from "node:console";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { platform, arch } = process;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options) {
  execFileSync(command, args, { cwd: root, stdio: "inherit", ...options });
}

function dist() {
  const target = platform === "darwin" ? ["--mac", "dir"] : ["--win", "nsis"];
  const builder = createRequire(import.meta.url).resolve("electron-builder/cli.js");
  run(process.execPath, [builder, ...target, `--${arch}`, "--publish", "never"]);
}

function installOnWindows() {
  const config = readFileSync(join(root, "electron-builder.yml"), "utf8");
  const productName = /^productName: (.+?)\r?$/m.exec(config)?.[1];
  if (productName === undefined) {
    fail("productName missing from electron-builder.yml");
  }
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const installer = join(root, "release", `${productName}-${version}-win-${arch}.exe`);
  if (!existsSync(installer)) {
    fail(`No installer at ${installer}. Run npm run dist:local first.`);
  }
  console.log(`Installing ${productName}, closing it first if it is running`);
  run(installer, ["/S", "--force-run"], { stdio: "ignore" });
  console.log(`Installed ${productName}`);
}

function install() {
  if (platform === "darwin") {
    run("bash", ["scripts/install-local.sh"]);
  } else {
    installOnWindows();
  }
}

const step = { dist, install }[process.argv[2]];
if (step === undefined) {
  fail("Usage: node scripts/local.mjs <dist|install>");
}
if (platform !== "darwin" && platform !== "win32") {
  fail(`Local builds support macOS and Windows only, not ${platform}.`);
}
step();
