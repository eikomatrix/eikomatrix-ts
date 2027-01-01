import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { Matrix } from "../src/index.js";

// The 3x2 grid from eikomatrix's own matrix.rs unit test.
const FLAT = [true, false, false, false, false, true];
const ROWS = [
  [true, false, false],
  [false, false, true],
];

// A 4x3 grid whose pattern differs at every row boundary.
const GRID = [
  [true, false, true, false],
  [false, true, false, true],
  [true, true, false, false],
];
const GRID_FLAT = [
  true,
  false,
  true,
  false,
  false,
  true,
  false,
  true,
  true,
  true,
  false,
  false,
];

describe("Matrix construction", () => {
  it("constructs from a flat row-major bool buffer", () => {
    const matrix = new Matrix(3, 2, FLAT, 2);
    assert.equal(matrix.width, 3);
    assert.equal(matrix.height, 2);
    assert.equal(matrix.quietZone, 2);
    assert.deepEqual(matrix.modules, FLAT);
    assert.deepEqual(matrix.rows(), ROWS);
    matrix.free();
  });

  it("constructs from rows and matches the flat construction", () => {
    const fromRows = new Matrix(3, 2, ROWS, 2);
    const fromFlat = new Matrix(3, 2, FLAT, 2);
    assert.equal(fromRows.equals(fromFlat), true);
    assert.equal(fromFlat.equals(fromRows), true);
    assert.deepEqual(fromRows.rows(), ROWS);
    assert.deepEqual(fromRows.modules, FLAT);
    fromRows.free();
    fromFlat.free();
  });

  it("accepts arbitrary iterables (generators, iterables of iterables)", () => {
    function* flatGenerator(): Generator<boolean> {
      yield* FLAT;
    }
    function* rowGenerator(): Generator<boolean[]> {
      yield* ROWS;
    }
    const flat = new Matrix(3, 2, flatGenerator());
    const rows = new Matrix(3, 2, rowGenerator());
    const tuples = new Matrix(
      3,
      2,
      ROWS.map((row) => [...row]),
    );
    assert.equal(flat.equals(rows), true);
    assert.equal(rows.equals(tuples), true);
    assert.equal(flat.quietZone, 0);
    assert.equal(rows.quietZone, 0);
    assert.equal(tuples.quietZone, 0);
    flat.free();
    rows.free();
    tuples.free();
  });

  it("defaults quietZone to zero and keeps it as metadata only", () => {
    const matrix = new Matrix(1, 1, [true]);
    assert.equal(matrix.quietZone, 0);
    assert.equal(matrix.width, 1);
    assert.equal(matrix.height, 1);
    assert.deepEqual(matrix.modules, [true]);
    assert.equal(new Matrix(1, 1, [true], 255).quietZone, 255);
    matrix.free();
  });

  it("accepts undefined quietZone as the default", () => {
    const matrix = new Matrix(3, 2, FLAT, undefined);
    assert.equal(matrix.quietZone, 0);
    matrix.free();
  });
});

describe("Matrix accessors", () => {
  it("module() and isDark() follow the crate semantics", () => {
    const matrix = new Matrix(3, 2, FLAT, 2);
    assert.equal(matrix.module(0, 0), true);
    assert.equal(matrix.module(0, 2), false);
    assert.equal(matrix.module(1, 2), true);
    assert.equal(matrix.module(2, 0), undefined);
    assert.equal(matrix.module(0, 3), undefined);
    assert.equal(matrix.module(-1, 0), undefined);
    assert.equal(matrix.module(0, -1), undefined);
    assert.equal(matrix.module(2 ** 32, 0), undefined);
    assert.equal(matrix.module(1.5, 0), undefined);
    assert.equal(matrix.isDark(1, 2), true);
    assert.equal(matrix.isDark(0, 1), false);
    assert.equal(matrix.isDark(2, 0), false);
    assert.equal(matrix.isDark(0, 3), false);
    assert.equal(matrix.isDark(-1, 0), false);
    assert.equal(matrix.isDark(2 ** 32, 0), false);
    matrix.free();
  });

  it("keeps row-major order across row boundaries", () => {
    const matrix = new Matrix(4, 3, GRID);
    assert.deepEqual(matrix.modules, GRID_FLAT);
    assert.deepEqual(matrix.rows(), GRID);
    for (let row = 0; row < GRID.length; row++) {
      for (let column = 0; column < GRID[row].length; column++) {
        const dark = GRID[row][column];
        assert.equal(matrix.module(row, column), dark, `module(${row}, ${column})`);
        assert.equal(matrix.isDark(row, column), dark, `isDark(${row}, ${column})`);
      }
    }
    assert.equal(matrix.toAscii(), "#.#.\n.#.#\n##..\n");
    matrix.free();
  });

  it("returns fresh copies from modules and rows()", () => {
    const matrix = new Matrix(3, 2, FLAT);
    const modules = matrix.modules;
    modules[0] = false;
    const rows = matrix.rows();
    rows[0][0] = false;
    assert.deepEqual(matrix.modules, FLAT);
    assert.deepEqual(matrix.rows(), ROWS);
    assert.notEqual(matrix.modules, matrix.modules);
    assert.notEqual(matrix.rows(), matrix.rows());
    matrix.free();
  });
});

describe("Matrix rendering and value equality", () => {
  it("renders ASCII via toAscii() and toString()", () => {
    const matrix = new Matrix(3, 2, FLAT, 2);
    assert.equal(matrix.toAscii(), "#..\n..#\n");
    assert.equal(String(matrix), "#..\n..#\n");
    assert.equal(matrix.toString(), "#..\n..#\n");
    matrix.free();
  });

  it("has a developer repr with width, height and quiet zone", () => {
    const matrix = new Matrix(3, 2, FLAT, 2);
    assert.equal(inspect(matrix), "Matrix(width=3, height=2, quietZone=2)");
    matrix.free();
  });

  it("compares by value with equals()", () => {
    const matrix = new Matrix(3, 2, FLAT, 2);
    const same = new Matrix(3, 2, ROWS, 2);
    const otherQuietZone = new Matrix(3, 2, FLAT, 4);
    const otherGrid = new Matrix(3, 2, [true, true, true, true, true, true], 2);
    assert.equal(matrix.equals(same), true);
    assert.equal(matrix.equals(otherQuietZone), false);
    assert.equal(matrix.equals(otherGrid), false);
    assert.equal(matrix.equals(FLAT), false);
    assert.equal(matrix.equals(null), false);
    assert.equal(matrix.equals(undefined), false);
    matrix.free();
    same.free();
    otherQuietZone.free();
    otherGrid.free();
  });

  it("is immutable", () => {
    const matrix = new Matrix(3, 2, FLAT);
    assert.equal(Object.isFrozen(matrix), true);
    assert.equal(Reflect.set(matrix, "width", 4), false);
    assert.equal(Reflect.set(matrix, "quietZone", 4), false);
    assert.equal(matrix.width, 3);
    assert.equal(matrix.quietZone, 0);
    matrix.free();
  });
});
