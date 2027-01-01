# eikomatrix

TypeScript bindings for the Eikomatrix Matrix Symbol super-model — the
format-neutral 2-D matrix-symbol model: the module grid plus its quiet zone,
and the projection `LossReport` — via
[wasm-bindgen](https://github.com/rustwasm/wasm-bindgen).

The engine lives in [`eikomatrix/eikomatrix`](https://github.com/eikomatrix/eikomatrix)
(crate `eikomatrix`, published on crates.io) and lands here as a Cargo
dependency; this repository owns only the TypeScript surface, the committed
wasm build (`vendor/eikomatrix-wasm/`) and the npm packaging. It mirrors the
[`eikomatrix-py`](https://github.com/eikomatrix/eikomatrix-py) and
[`eikomatrix-qr-ts`](https://github.com/eikomatrix/eikomatrix-qr-ts) layouts.

## Install

    npm install eikomatrix

## Usage

```ts
import { EikomatrixError, LossEntry, LossReport, Matrix, VERSION } from "eikomatrix";

// Flat, row-major module buffer: width * height booleans (true = dark module).
const matrix = new Matrix(3, 2, [true, false, false, false, false, true], 2);
matrix.width;        // 3
matrix.height;       // 2
matrix.quietZone;    // 2
matrix.modules;      // [true, false, false, false, false, true]  (flat, row-major)
matrix.rows();       // [[true, false, false], [false, false, true]]
matrix.module(0, 0); // true (in bounds); undefined when out of bounds
matrix.module(2, 0); // undefined
matrix.isDark(1, 2); // true (out-of-bounds reads are false)
matrix.isDark(2, 0); // false
String(matrix);      // ASCII matrix: '#' dark, '.' light, one line per row
```

The constructor mirrors `eikomatrix::Matrix::new(width, height, modules, quiet_zone)`:

```ts
new Matrix(width, height, modules, quietZone = 0);
```

`modules` accepts either:

- a flat iterable of booleans in row-major order (`width * height` entries), or
- an iterable of `height` rows, each an iterable of `width` booleans.

```ts
// Same matrix, built from rows; quietZone defaults to 0.
const matrix = new Matrix(3, 2, [
  [true, false, false],
  [false, false, true],
]);
matrix.quietZone; // 0
```

Any iterable works (arrays, generators, sets), but the values must be real
booleans: numbers such as `0`/`1` or a `Uint8Array` are rejected with a
`TypeError`, and flat buffers and rows cannot be mixed.

`quietZone` is metadata — the light border in modules that projections apply
around the grid. It is not part of the grid: `width`, `height`, `modules`,
`module()`, `isDark()`, `rows()` and `toAscii()` all operate on the grid alone.

`Matrix` instances are immutable, compare by value with
`matrix.equals(other)` when their `width`, `height`, `modules` and
`quietZone` are equal, and `modules` / `rows()` return fresh arrays on every
access.

### ASCII rendering

```ts
matrix.toAscii(); // "#..\n..#\n"  (each line, including the last, ends with '\n')
String(matrix);   // same as toAscii()
matrix.toString(); // same as toAscii()
```

`#` is a dark module and `.` is a light module, one line per row.
`util.inspect(matrix)` shows `Matrix(width=3, height=2, quietZone=2)`.

### Errors

Every failure from matrix construction throws `eikomatrix.EikomatrixError`,
carrying the crate's `LossReport`:

```ts
import { EikomatrixError, Matrix } from "eikomatrix";

try {
  new Matrix(2, 2, [true, true, true]);
} catch (error) {
  if (error instanceof EikomatrixError) {
    console.log(error.message);         // module-count: matrix 2x2 expects 4 modules, got 3
    error.code;                         // "module-count"
    error.detail;                       // "matrix 2x2 expects 4 modules, got 3"
    error.report.isFaithful();          // false
    error.report.entries[0].code;       // "module-count"
  }
}
```

The `code` names the failure:

| Code | Meaning |
|---|---|
| `empty-matrix` | `width` or `height` is zero (from `Matrix::new`) |
| `dimension-overflow` | `width * height` overflows (or an extent exceeds wasm32 `usize`) |
| `module-count` | the module buffer, row count or row length does not match `width * height` |
| `negative-dimension` | `width` or `height` is negative |
| `quiet-zone` | `quietZone` is outside 0–255 |

Invalid types in `modules` (non-booleans, numbers, strings, non-iterables,
mixed booleans and rows) and non-integer `width` / `height` / `quietZone`
throw a `TypeError` instead.

### LossReport

`LossReport` and `LossEntry` mirror the crate's projection contract: a report
is empty when faithful and carries one entry per loss when loud. `Matrix`
construction failures carry one as `error.report`.

```ts
const report = LossReport.faithful(); // same as new LossReport()
report.isFaithful(); // true
report.entries;      // [] (LossEntry[])
String(report);      // "faithful projection"

const one = LossReport.loss("unsupported-symbol", "symbology dropped");
const merged = one.merge(LossReport.loss("mask", "mask unresolved"));
String(merged); // "unsupported-symbol: symbology dropped; mask: mask unresolved"
one.entries.length; // 1 — merge returns a new report
```

Each `LossEntry` exposes `code` (stable machine-readable string) and `detail`
(human-readable string); `String(entry)` is `"code: detail"`. `LossReport`,
`LossEntry` and `Matrix` are immutable and compare by value with `equals()`.

## API

| Member | Description |
|---|---|
| `new Matrix(width, height, modules, quietZone = 0)` | Build a matrix symbol from a flat row-major bool iterable or from rows of bools |
| `matrix.width`, `matrix.height` | Module grid size in modules (excluding the quiet zone) |
| `matrix.modules` | Flat `boolean[]` in row-major order, `length === width * height`; `true` = dark |
| `matrix.quietZone` | Quiet zone width in modules (metadata; not part of the grid) |
| `matrix.module(row, column)` | `true`/`false` in bounds, `undefined` out of bounds |
| `matrix.isDark(row, column)` | `true`/`false`; out-of-bounds reads `false` |
| `matrix.rows()` | `boolean[][]`, `height` rows of `width` entries; `true` = dark |
| `matrix.toAscii()`, `matrix.toString()` | ASCII rendering: `#` dark, `.` light, one line per row |
| `matrix.equals(other)` | Value equality on width, height, modules and quiet zone |
| `matrix.free()` | Release the wasm memory backing the matrix |
| `new LossReport()`, `LossReport.faithful()` | The faithful (empty) projection report |
| `LossReport.loss(code, detail)` | A one-entry report recording one loss |
| `report.isFaithful()` | Whether the projection lost nothing |
| `report.entries` | `LossEntry[]`, the recorded losses in order (fresh array) |
| `report.merge(other)` | A new report with this report's losses followed by `other`'s |
| `report.equals(other)`, `String(report)` | Value equality and `"code: detail; ..."` rendering |
| `entry.code`, `entry.detail` | Stable loss code and human-readable detail |
| `entry.equals(other)`, `String(entry)` | Value equality and `"code: detail"` rendering |
| `EikomatrixError` | `Error` subclass thrown for construction failures |
| `error.code`, `error.detail`, `error.report` | First loss entry's code and detail, and the full `LossReport` |
| `VERSION` | Package version (`"0.1.0"`), matching the `eikomatrix` crate |

## Typing

The package ships TypeScript declarations (`dist/index.d.ts`, generated by
`tsc` from `src/index.ts`), so editors and `tsc --strict` see the full API.

```sh
npm run typecheck
```

## Limitations

- **Node.js only.** The vendored wasm is built for the wasm-bindgen `nodejs`
  target and is loaded synchronously from `vendor/eikomatrix-wasm/` via
  `require`; there is no browser ESM bundle. Node.js >= 22 is required.
- **Super-model only.** This package carries the format-free matrix model (the
  module grid plus quiet zone). Symbology encoders/decoders and drawing/raster
  projections live in the format crates and their bindings (for example
  `eikomatrix-qr` for QR Code).
- **No serialization or I/O.** `Matrix` is constructed from modules in memory;
  the crate serializes nothing and reads/writes no files.
- **wasm32 extents.** `width * height` must fit wasm32's 32-bit `usize`; larger
  extents are rejected with `dimension-overflow`.
- **Wasm memory.** Each `Matrix` holds a wasm allocation; call `free()` when
  done if constructing many. A `FinalizationRegistry` also reclaims the
  allocation when the handle is garbage-collected.

## Development

```sh
npm install
npm test              # builds, typechecks the tests, runs node --test
npm run typecheck
npm run build
npm run build-wasm    # rebuilds vendor/eikomatrix-wasm/ from Cargo.toml

cargo fmt --all -- --check
cargo clippy --target wasm32-unknown-unknown -- -D warnings
```

Layout:

- `src/lib.rs` — the wasm-bindgen crate (`eikomatrix-wasm`, lib
  `eikomatrix_wasm`): the raw wasm surface the wrapper loads.
- `src/index.ts` — the TypeScript wrapper and package API.
- `vendor/eikomatrix-wasm/` — the committed wasm build (`eikomatrix_wasm.cjs`,
  `eikomatrix_wasm_bg.wasm`, the `.d.ts` files, `LICENSE`, `BUILT_FROM`).
- `scripts/build-wasm.sh` — builds the crate for `wasm32-unknown-unknown`
  with a wasm-bindgen CLI matching `Cargo.lock` (0.2.132), runs `wasm-opt -Oz`
  when available, and refreshes the vendor tree and `BUILT_FROM`.
- `test/` — `node:test` suites.

`eikomatrix` is a crates.io dependency in `Cargo.toml` (pinned to 0.1.0 in
`Cargo.lock`). To pick up a newer engine release, bump the version there,
refresh `Cargo.lock`, and rerun `npm run build-wasm`.

## License

BSD-2-Clause. Same as the engine.
