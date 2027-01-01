import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { EikomatrixError, LossEntry, LossReport, Matrix } from "../src/index.js";

function lossReportFromBadMatrix(): LossReport {
  try {
    new Matrix(2, 2, [true, true, true]);
  } catch (error) {
    assert.ok(error instanceof EikomatrixError);
    return error.report;
  }
  assert.fail("expected the Matrix constructor to throw");
}

describe("LossReport", () => {
  it("constructs the faithful report", () => {
    const report = new LossReport();
    const faithful = LossReport.faithful();
    assert.equal(report.isFaithful(), true);
    assert.equal(faithful.isFaithful(), true);
    assert.deepEqual(report.entries, []);
    assert.deepEqual(faithful.entries, []);
    assert.equal(report.equals(faithful), true);
    assert.equal(faithful.equals(report), true);
    assert.equal(report.toString(), "faithful projection");
    assert.equal(inspect(report), "LossReport(faithful)");
    assert.equal(inspect(faithful), "LossReport(faithful)");
    assert.equal(Object.isFrozen(report), true);
  });

  it("records losses in order and merges reports without mutating them", () => {
    const report = LossReport.loss("unsupported-symbol", "symbology dropped");
    assert.equal(report.isFaithful(), false);
    assert.equal(report.entries.length, 1);
    assert.equal(report.entries[0]?.code, "unsupported-symbol");
    assert.equal(report.entries[0]?.detail, "symbology dropped");

    const merged = report.merge(LossReport.loss("mask", "mask unresolved"));
    assert.equal(merged.entries.length, 2);
    assert.equal(merged.entries[0]?.code, "unsupported-symbol");
    assert.equal(merged.entries[1]?.detail, "mask unresolved");
    assert.equal(merged.toString(), "unsupported-symbol: symbology dropped; mask: mask unresolved");
    assert.equal(report.entries.length, 1);

    const other = LossReport.faithful();
    assert.equal(report.merge(other).equals(report), true);
    assert.throws(() => report.merge("nope" as unknown as LossReport), {
      name: "TypeError",
      message: "merge expects a LossReport",
    });
  });

  it("returns a fresh entries array and keeps the report immutable", () => {
    const report = lossReportFromBadMatrix();
    const entries = report.entries;
    entries.length = 0;
    assert.equal(report.entries.length, 1);
    assert.notEqual(report.entries, report.entries);
    assert.equal(Object.isFrozen(report), true);
  });

  it("rejects non-LossEntry entries", () => {
    assert.throws(() => new LossReport(["nope" as unknown as LossEntry]), {
      name: "TypeError",
      message: "LossReport entries must be LossEntry values",
    });
  });
});

describe("LossEntry", () => {
  it("exposes code and detail and renders as code: detail", () => {
    const entry = new LossEntry("module-count", "matrix 2x2 expects 4 modules, got 3");
    assert.equal(entry.code, "module-count");
    assert.equal(entry.detail, "matrix 2x2 expects 4 modules, got 3");
    assert.equal(String(entry), "module-count: matrix 2x2 expects 4 modules, got 3");
    assert.equal(
      inspect(entry),
      'LossEntry(code="module-count", detail="matrix 2x2 expects 4 modules, got 3")',
    );
    assert.equal(Object.isFrozen(entry), true);
  });

  it("compares by value with equals()", () => {
    const entry = new LossEntry("module-count", "detail");
    assert.equal(entry.equals(new LossEntry("module-count", "detail")), true);
    assert.equal(entry.equals(new LossEntry("module-count", "other")), false);
    assert.equal(entry.equals(new LossEntry("other", "detail")), false);
    assert.equal(entry.equals("module-count"), false);
    assert.equal(entry.equals(null), false);
  });

  it("requires string code and detail", () => {
    assert.throws(() => new LossEntry(1 as unknown as string, "detail"), {
      name: "TypeError",
      message: "LossEntry code and detail must be strings",
    });
    assert.throws(() => new LossEntry("code", 2 as unknown as string), {
      name: "TypeError",
      message: "LossEntry code and detail must be strings",
    });
  });
});

describe("EikomatrixError report payload", () => {
  it("carries the LossReport from a failed construction", () => {
    const error = (() => {
      try {
        new Matrix(2, 2, [true, true, true]);
      } catch (caught) {
        assert.ok(caught instanceof EikomatrixError);
        return caught;
      }
      assert.fail("expected the Matrix constructor to throw");
    })();
    const report = error.report;
    assert.ok(report instanceof LossReport);
    assert.equal(report.isFaithful(), false);
    assert.equal(report.entries.length, 1);
    const entry = report.entries[0];
    assert.ok(entry instanceof LossEntry);
    assert.equal(entry.code, "module-count");
    assert.equal(entry.detail, "matrix 2x2 expects 4 modules, got 3");
    assert.equal(String(entry), "module-count: matrix 2x2 expects 4 modules, got 3");
    assert.equal(
      inspect(entry),
      'LossEntry(code="module-count", detail="matrix 2x2 expects 4 modules, got 3")',
    );
    assert.equal(error.code, entry.code);
    assert.equal(error.detail, entry.detail);
    assert.equal(error.message, "module-count: matrix 2x2 expects 4 modules, got 3");
    assert.equal(error.message, String(report));
    assert.equal(String(error), "EikomatrixError: module-count: matrix 2x2 expects 4 modules, got 3");
    assert.equal(
      inspect(report),
      'LossReport(entries=[LossEntry(code="module-count", detail="matrix 2x2 expects 4 modules, got 3")])',
    );
    assert.equal(errorsEqual(report), true);
  });

  it("reports from separate failures compare by value", () => {
    const first = lossReportFromBadMatrix();
    const second = lossReportFromBadMatrix();
    assert.equal(first.equals(second), true);
    assert.equal(second.equals(first), true);
    assert.deepEqual(first.entries, second.entries);
    assert.equal(first.entries[0]?.equals(second.entries[0]), true);
    assert.equal(first.entries[0]?.equals("module-count"), false);
    assert.equal(first.equals(LossReport.faithful()), false);
    assert.equal(LossReport.faithful().equals(first), false);
  });
});

function errorsEqual(report: LossReport): boolean {
  return LossReport.loss("module-count", "matrix 2x2 expects 4 modules, got 3").equals(report);
}
