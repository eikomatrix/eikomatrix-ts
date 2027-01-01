//! TypeScript wrapper around the `eikomatrix` wasm engine: the Eikomatrix
//! Matrix Symbol super-model — the format-free 2-D matrix-symbol model (the
//! module grid plus its quiet zone, and the projection `LossReport`).
//!
//! The wasm build lives in `vendor/eikomatrix-wasm/` (wasm-bindgen nodejs
//! target, built from the `eikomatrix` crate version — see `BUILT_FROM`).
//! This module loads it lazily and exposes the package API: `Matrix`,
//! `LossReport`, `LossEntry`, `EikomatrixError` and the `VERSION` constant.

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The package version (`"0.1.0"`), matching the `eikomatrix` crate it binds. */
export const VERSION = "0.1.0";

/**
 * The module grid a {@link Matrix} is built from: either a flat iterable of
 * booleans in row-major order (`width * height` entries) or an iterable of
 * `height` rows of `width` booleans each. `true` is a dark module.
 */
export type MatrixModules = Iterable<boolean> | Iterable<Iterable<boolean>>;

// Node.js's custom-inspect key (util.inspect.custom). Declared as a local
// unique symbol so the emitted .d.ts stays free of a node:util type import.
const customInspect: unique symbol = Symbol.for("nodejs.util.inspect.custom") as any;

function lossEntryRepr(entry: LossEntry): string {
  return `LossEntry(code=${JSON.stringify(entry.code)}, detail=${JSON.stringify(entry.detail)})`;
}

function sameBooleans(left: readonly boolean[], right: readonly boolean[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/**
 * One recorded loss: a stable machine-readable code and a human-readable
 * detail.
 *
 * Obtained from {@link LossReport.entries}; instances are immutable and
 * compare by value with {@link LossEntry.equals}.
 */
export class LossEntry {
  /** The stable machine-readable loss code (e.g. `"module-count"`). */
  readonly code: string;
  /** The human-readable loss detail. */
  readonly detail: string;

  constructor(code: string, detail: string) {
    if (typeof code !== "string" || typeof detail !== "string") {
      throw new TypeError("LossEntry code and detail must be strings");
    }
    this.code = code;
    this.detail = detail;
    Object.freeze(this);
  }

  /** `"code: detail"`. */
  toString(): string {
    return `${this.code}: ${this.detail}`;
  }

  /** Loss entries compare equal by code and detail. */
  equals(other: unknown): boolean {
    return other instanceof LossEntry && other.code === this.code && other.detail === this.detail;
  }

  /** Developer representation: `LossEntry(code="...", detail="...")`. */
  [customInspect](): string {
    return lossEntryRepr(this);
  }
}

/**
 * The report a projection carries: empty when faithful, one entry per loss
 * when loud. It doubles as the projection error: failures during
 * {@link Matrix} construction carry one as {@link EikomatrixError.report}.
 *
 * Instances are immutable and compare by value with
 * {@link LossReport.equals}.
 */
export class LossReport {
  private readonly lossEntries: readonly LossEntry[];

  /**
   * The faithful report (same as {@link LossReport.faithful}) when `entries`
   * is omitted; otherwise a report carrying those losses in order.
   */
  constructor(entries: Iterable<LossEntry> = []) {
    const list = Array.from(entries);
    for (const entry of list) {
      if (!(entry instanceof LossEntry)) {
        throw new TypeError("LossReport entries must be LossEntry values");
      }
    }
    this.lossEntries = Object.freeze(list);
    Object.freeze(this);
  }

  /** The faithful report: nothing was lost. */
  static faithful(): LossReport {
    return new LossReport();
  }

  /** A one-entry report recording one loss (mirrors `LossReport::loss`). */
  static loss(code: string, detail: string): LossReport {
    return new LossReport([new LossEntry(code, detail)]);
  }

  /** Whether the projection lost nothing. */
  isFaithful(): boolean {
    return this.lossEntries.length === 0;
  }

  /** The recorded losses in order, as a fresh array. */
  get entries(): LossEntry[] {
    return this.lossEntries.slice();
  }

  /**
   * A new report carrying this report's losses followed by `other`'s
   * (non-mutating counterpart of the crate's `LossReport::merge`).
   */
  merge(other: LossReport): LossReport {
    if (!(other instanceof LossReport)) {
      throw new TypeError("merge expects a LossReport");
    }
    return new LossReport([...this.lossEntries, ...other.lossEntries]);
  }

  /** Reports compare equal when their recorded losses are equal. */
  equals(other: unknown): boolean {
    if (!(other instanceof LossReport)) return false;
    return (
      other.lossEntries.length === this.lossEntries.length &&
      this.lossEntries.every((entry, index) => entry.equals(other.lossEntries[index]))
    );
  }

  /** `"faithful projection"`, or the losses joined by `"; "`. */
  toString(): string {
    if (this.lossEntries.length === 0) return "faithful projection";
    return this.lossEntries.map((entry) => entry.toString()).join("; ");
  }

  /**
   * Developer representation: `LossReport(faithful)` or
   * `LossReport(entries=[LossEntry(...), ...])`.
   */
  [customInspect](): string {
    if (this.lossEntries.length === 0) return "LossReport(faithful)";
    return `LossReport(entries=[${this.lossEntries.map(lossEntryRepr).join(", ")}])`;
  }
}

/**
 * An error from the Eikomatrix Matrix Symbol Model.
 *
 * Thrown when a matrix cannot be constructed: a zero or negative extent, a
 * module buffer whose length does not match the extent, a `width * height`
 * overflow, or a quiet zone outside 0–255. Carries the crate's
 * {@link LossReport} as {@link EikomatrixError.report}.
 */
export class EikomatrixError extends Error {
  /** The `code` of the first loss entry in `report.entries`, if any. */
  readonly code: string | undefined;
  /** The `detail` of the first loss entry in `report.entries`, if any. */
  readonly detail: string | undefined;
  /** The `LossReport` describing the failure. */
  readonly report: LossReport;

  constructor(report: LossReport) {
    if (!(report instanceof LossReport)) {
      throw new TypeError("EikomatrixError requires a LossReport");
    }
    super(report.toString());
    this.name = "EikomatrixError";
    this.report = report;
    const first = report.entries[0];
    this.code = first?.code;
    this.detail = first?.detail;
  }
}

// The vendored wasm glue is CommonJS and lives outside the compiled tree,
// so resolve it against the package root at runtime. Loading is deferred
// to the first `Matrix` construction: importing this module costs nothing.
interface WasmMatrix {
  width(): number;
  height(): number;
  quietZone(): number;
  modules(): Uint8Array;
  rows(): boolean[][];
  module(row: number, column: number): boolean | undefined;
  isDark(row: number, column: number): boolean;
  toAscii(): string;
  free(): void;
}

interface WasmModule {
  Matrix: new (
    width: unknown,
    height: unknown,
    modules: unknown,
    quietZone: unknown,
  ) => WasmMatrix;
}

interface WasmLossEntry {
  code: string;
  detail: string;
}

interface WasmLossReport {
  faithful: boolean;
  entries: WasmLossEntry[];
}

interface WasmEikomatrixError {
  name: "EikomatrixError";
  message: string;
  code: string | undefined;
  detail: string | undefined;
  report: WasmLossReport;
}

/** Walk up from this module to the package root (which holds package.json). */
const packageRoot = (() => {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (; !existsSync(join(dir, "package.json")); dir = dirname(dir)) {
    if (dir === dirname(dir)) throw new Error("package.json not found above the eikomatrix module");
  }
  return dir;
})();

const require = createRequire(import.meta.url);
let wasmModule: WasmModule | null = null;

function wasm(): WasmModule {
  if (wasmModule === null) {
    wasmModule = require(
      join(packageRoot, "vendor", "eikomatrix-wasm", "eikomatrix_wasm.cjs"),
    ) as WasmModule;
  }
  return wasmModule;
}

function isWasmEikomatrixError(error: unknown): error is WasmEikomatrixError {
  if (error === null || typeof error !== "object") return false;
  const candidate = error as Partial<WasmEikomatrixError>;
  if (candidate.name !== "EikomatrixError") return false;
  const report = candidate.report;
  if (report === null || typeof report !== "object" || !Array.isArray(report.entries)) {
    return false;
  }
  return report.entries.every(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      typeof entry.code === "string" &&
      typeof entry.detail === "string",
  );
}

/** Turns the raw wasm error payload into an {@link EikomatrixError}. */
function translateError(error: unknown): unknown {
  if (!isWasmEikomatrixError(error)) return error;
  const entries = error.report.entries.map((entry) => new LossEntry(entry.code, entry.detail));
  return new EikomatrixError(new LossReport(entries));
}

/**
 * A 2-D matrix symbol: the module grid plus its quiet zone.
 *
 * Build one with `new Matrix(width, height, modules, quietZone?)`. The
 * module grid is the raw matrix (row-major, `true` = dark); the quiet zone is
 * metadata — it is not part of the grid; projections apply it.
 *
 * Instances are immutable and compare by value with {@link Matrix.equals}.
 */
export class Matrix {
  private readonly inner: WasmMatrix;

  /**
   * Builds a matrix symbol from its module grid.
   *
   * `modules` is either a flat iterable of booleans in row-major order
   * (`width * height` entries) or an iterable of `height` rows of `width`
   * booleans each; `true` is a dark module. `quietZone` is the light border
   * in modules that projections apply around the grid (metadata, not part of
   * the grid; 0–255, default 0).
   *
   * @throws {EikomatrixError} when the extent is zero or negative, the module
   * count does not match the extent, `width * height` overflows, or the quiet
   * zone is outside 0–255.
   * @throws {TypeError} when `modules` is not booleans or rows of booleans,
   * or an extent / quiet zone is not an integer.
   */
  constructor(width: number, height: number, modules: MatrixModules, quietZone: number = 0) {
    let inner: WasmMatrix;
    try {
      inner = new (wasm().Matrix)(width, height, modules, quietZone);
    } catch (error) {
      throw translateError(error);
    }
    this.inner = inner;
    Object.freeze(this);
  }

  /** The module grid width in modules. */
  get width(): number {
    return this.inner.width();
  }

  /** The module grid height in modules. */
  get height(): number {
    return this.inner.height();
  }

  /** The quiet zone width in modules (metadata, not part of the grid). */
  get quietZone(): number {
    return this.inner.quietZone();
  }

  /**
   * The module buffer as a fresh flat array of booleans in row-major order
   * (`true` = dark module); `modules.length === width * height`.
   */
  get modules(): boolean[] {
    return Array.from(this.inner.modules(), (module) => module !== 0);
  }

  /**
   * The module grid as a fresh array of rows: `rows()[row][column]`,
   * `true` = dark. There are `height` rows of `width` entries each.
   */
  rows(): boolean[][] {
    return this.inner.rows();
  }

  /** Whether `(row, column)` is dark; `undefined` when out of bounds. */
  module(row: number, column: number): boolean | undefined {
    if (!this.contains(row, column)) return undefined;
    return this.inner.module(row, column);
  }

  /** Whether `(row, column)` is dark; out-of-bounds reads are light (`false`). */
  isDark(row: number, column: number): boolean {
    if (!this.contains(row, column)) return false;
    return this.inner.isDark(row, column);
  }

  /**
   * Compact ASCII rendering: `#` dark, `.` light, one line per row (each
   * line, including the last, ends with a newline).
   */
  toAscii(): string {
    return this.inner.toAscii();
  }

  /** The ASCII matrix rendering (same as {@link Matrix.toAscii}). */
  toString(): string {
    return this.inner.toAscii();
  }

  /**
   * Matrices compare equal when their width, height, modules and quiet zone
   * are equal.
   */
  equals(other: unknown): boolean {
    return (
      other instanceof Matrix &&
      other.width === this.width &&
      other.height === this.height &&
      other.quietZone === this.quietZone &&
      sameBooleans(this.modules, other.modules)
    );
  }

  /** Release the wasm memory backing this matrix. */
  free(): void {
    this.inner.free();
  }

  /** Developer representation: `Matrix(width=3, height=2, quietZone=2)`. */
  [customInspect](): string {
    return `Matrix(width=${this.width}, height=${this.height}, quietZone=${this.quietZone})`;
  }

  /** Whether `(row, column)` is an in-bounds integer index. */
  private contains(row: number, column: number): boolean {
    return (
      Number.isInteger(row) &&
      Number.isInteger(column) &&
      row >= 0 &&
      column >= 0 &&
      row < this.height &&
      column < this.width
    );
  }
}
