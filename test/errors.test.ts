import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EikomatrixError, LossEntry, LossReport, Matrix } from "../src/index.js";
import type { MatrixModules } from "../src/index.js";

function constructionError(run: () => unknown): EikomatrixError {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof EikomatrixError, `expected EikomatrixError, got ${String(error)}`);
    return error;
  }
  assert.fail("expected the Matrix constructor to throw");
}

describe("construction errors", () => {
  it("rejects zero extents with empty-matrix", () => {
    const cases: [number, number, MatrixModules][] = [
      [0, 1, []],
      [1, 0, []],
      [0, 0, []],
      [0, 2, [[], []]],
    ];
    for (const [width, height, modules] of cases) {
      const error = constructionError(() => new Matrix(width, height, modules));
      assert.equal(error instanceof Error, true);
      assert.equal(error.name, "EikomatrixError");
      assert.equal(error.code, "empty-matrix");
      assert.equal(error.detail, `matrix extent ${width}x${height} must be non-zero`);
      assert.equal(error.message, `empty-matrix: matrix extent ${width}x${height} must be non-zero`);
      assert.equal(error.report.isFaithful(), false);
      assert.equal(error.report.entries[0]?.code, "empty-matrix");
    }
  });

  it("rejects a flat buffer whose module count does not match the extent", () => {
    const error = constructionError(() => new Matrix(2, 2, [true, true, true], 4));
    assert.equal(error.code, "module-count");
    assert.equal(error.detail, "matrix 2x2 expects 4 modules, got 3");
    assert.equal(error.report.entries[0]?.code, "module-count");
  });

  it("rejects a row count or row length that does not match the extent", () => {
    const rows = constructionError(() => new Matrix(2, 2, [[true, false]]));
    assert.equal(rows.code, "module-count");
    assert.equal(rows.detail, "matrix 2x2 expects 2 rows, got 1");

    const row = constructionError(() => new Matrix(2, 2, [[true, false], [true]]));
    assert.equal(row.code, "module-count");
    assert.equal(row.detail, "matrix 2x2 row 1 expects 2 modules, got 1");
  });

  it("rejects dimension overflow", () => {
    const huge = constructionError(() => new Matrix(2 ** 62, 2 ** 62, []));
    assert.equal(huge.code, "dimension-overflow");
    assert.equal(
      huge.detail,
      "matrix extent 4611686018427387904x4611686018427387904 overflows",
    );
    assert.match(huge.detail, /overflows/);

    // wasm32 usize is 32-bit: 65536 * 65536 overflows the extent product.
    const wide = constructionError(() => new Matrix(65536, 65536, []));
    assert.equal(wide.code, "dimension-overflow");
    assert.equal(wide.detail, "matrix extent 65536x65536 overflows");
  });

  it("rejects negative dimensions", () => {
    const width = constructionError(() => new Matrix(-1, 2, []));
    assert.equal(width.code, "negative-dimension");
    assert.equal(width.detail, "matrix extent -1x2 must be non-negative");

    const height = constructionError(() => new Matrix(2, -1, []));
    assert.equal(height.code, "negative-dimension");
    assert.equal(height.detail, "matrix extent 2x-1 must be non-negative");
  });

  it("rejects a quiet zone outside 0-255", () => {
    for (const value of [-1, 256]) {
      const error = constructionError(() => new Matrix(1, 1, [true], value));
      assert.equal(error.code, "quiet-zone");
      assert.equal(error.detail, `quiet zone ${value} must be in 0..=255`);
    }
  });

  it("throws TypeError for invalid modules", () => {
    assert.throws(() => new Matrix(2, 2, 42 as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules: expected an iterable, got number",
    });
    assert.throws(() => new Matrix(2, 2, [1, 0, 1, 0] as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules[0]: expected a bool or a row (iterable of bool), got number",
    });
    assert.throws(() => new Matrix(2, 2, [true, false, 1, 0] as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules[2]: expected a bool, got number",
    });
    assert.throws(() => new Matrix(2, 2, [[true, false], true] as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules[1] row: expected an iterable, got boolean",
    });
    assert.throws(() => new Matrix(2, 2, [[true, false], [1, 0]] as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules[1][0]: expected a bool, got number",
    });
    assert.throws(() => new Matrix(1, 1, "ab" as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules: expected an iterable of bool or an iterable of rows of bool, got string",
    });
    assert.throws(() => new Matrix(1, 1, new Uint8Array([0]) as unknown as MatrixModules), {
      name: "TypeError",
    });
    assert.throws(() => new Matrix(2, 2, null as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules: expected an iterable, got null",
    });
    assert.throws(() => new Matrix(2, 2, undefined as unknown as MatrixModules), {
      name: "TypeError",
      message: "modules: expected an iterable, got undefined",
    });
  });

  it("throws TypeError for non-integer arguments", () => {
    assert.throws(() => new Matrix("2" as unknown as number, 2, []), {
      name: "TypeError",
      message: "width: expected an integer, got string",
    });
    assert.throws(() => new Matrix(2.5, 2, []), {
      name: "TypeError",
      message: "width: expected an integer, got 2.5",
    });
    assert.throws(() => new Matrix(Number.NaN, 2, []), {
      name: "TypeError",
      message: "width: expected an integer, got NaN",
    });
    assert.throws(() => new Matrix(Number.POSITIVE_INFINITY, 2, []), {
      name: "TypeError",
      message: "width: expected an integer, got Infinity",
    });
    assert.throws(() => new Matrix(undefined as unknown as number, 1, [true]), {
      name: "TypeError",
      message: "width: expected an integer, got undefined",
    });
    assert.throws(() => new Matrix(1, 1, [true], "4" as unknown as number), {
      name: "TypeError",
      message: "quietZone: expected an integer, got string",
    });
    assert.throws(() => new Matrix(1, 1, [true], 1.5), {
      name: "TypeError",
      message: "quietZone: expected an integer, got 1.5",
    });
    assert.throws(() => new Matrix(1, 1, [true], null as unknown as number), {
      name: "TypeError",
      message: "quietZone: expected an integer, got null",
    });
  });
});

describe("EikomatrixError shape", () => {
  it("is an Error carrying code, detail and a LossReport", () => {
    const error = constructionError(() => new Matrix(2, 2, [true, true, true]));
    assert.equal(error instanceof Error, true);
    assert.equal(error instanceof EikomatrixError, true);
    assert.equal(error.name, "EikomatrixError");
    assert.equal(error.code, "module-count");
    assert.equal(error.detail, "matrix 2x2 expects 4 modules, got 3");
    assert.ok(error.report instanceof LossReport);
    assert.equal(error.report.isFaithful(), false);
    assert.equal(error.report.entries.length, 1);
    assert.ok(error.report.entries[0] instanceof LossEntry);
    assert.equal(error.message, error.report.toString());
    assert.equal(error.message, String(error.report));
  });

  it("requires a LossReport", () => {
    assert.throws(() => new EikomatrixError("nope" as unknown as LossReport), {
      name: "TypeError",
      message: "EikomatrixError requires a LossReport",
    });
  });
});
