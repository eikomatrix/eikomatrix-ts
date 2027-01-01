import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EikomatrixError, LossEntry, LossReport, Matrix, VERSION } from "../src/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  name: string;
  version: string;
  license: string;
  main: string;
  types: string;
  exports: Record<string, { types: string; default: string }>;
  files: string[];
};
const cargo = readFileSync(join(root, "Cargo.toml"), "utf8");
const lock = readFileSync(join(root, "Cargo.lock"), "utf8");

describe("package", () => {
  it("declares the npm entry points and ships the wasm vendor tree", () => {
    assert.equal(pkg.name, "eikomatrix");
    assert.equal(pkg.version, "0.1.0");
    assert.equal(pkg.license, "BSD-2-Clause");
    assert.equal(pkg.main, "dist/index.js");
    assert.equal(pkg.types, "dist/index.d.ts");
    assert.deepEqual(pkg.exports["."], {
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
    assert.ok(pkg.files.includes("dist/"));
    assert.ok(pkg.files.includes("vendor/eikomatrix-wasm/"));

    // The build output the entry points name is present.
    assert.ok(existsSync(join(root, pkg.main)));
    assert.ok(existsSync(join(root, pkg.types)));

    // The version constant mirrors package.json.
    assert.equal(VERSION, pkg.version);
  });

  it("exports the super-model API", () => {
    for (const value of [Matrix, LossReport, LossEntry, EikomatrixError]) {
      assert.equal(typeof value, "function");
    }
    assert.equal(VERSION, "0.1.0");
  });

  it("vendors the wasm build from the eikomatrix version in Cargo.toml", () => {
    const vendor = join(root, "vendor", "eikomatrix-wasm");
    for (const file of [
      "eikomatrix_wasm.cjs",
      "eikomatrix_wasm_bg.wasm",
      "eikomatrix_wasm.d.ts",
      "eikomatrix_wasm_bg.wasm.d.ts",
      "LICENSE",
      "BUILT_FROM",
    ]) {
      assert.ok(existsSync(join(vendor, file)), `missing vendor/eikomatrix-wasm/${file}`);
    }
    const pinned = /^eikomatrix\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
    assert.ok(pinned, "Cargo.toml must depend on an eikomatrix crate version");
    assert.equal(pinned, "0.1.0");
    const builtFrom = readFileSync(join(vendor, "BUILT_FROM"), "utf8").trim().split("\n");
    assert.equal(builtFrom[0], pinned);
    assert.match(builtFrom[1] ?? "", new RegExp(`eikomatrix ${pinned} from crates\\.io`));
  });

  it("declares the wasm-bindgen crate and pins the eikomatrix / wasm-bindgen crates", () => {
    assert.match(cargo, /^name = "eikomatrix-wasm"$/m);
    assert.match(cargo, /^crate-type = \["cdylib", "rlib"\]$/m);
    assert.match(cargo, /^wasm-bindgen = "0\.2\.132"$/m);
    assert.match(lock, /name = "eikomatrix"\nversion = "0\.1\.0"/);
    assert.match(lock, /name = "wasm-bindgen"\nversion = "0\.2\.132"/);
  });
});
