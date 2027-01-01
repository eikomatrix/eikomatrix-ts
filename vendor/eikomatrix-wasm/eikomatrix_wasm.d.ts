/* tslint:disable */
/* eslint-disable */

/**
 * A 2-D matrix symbol: the module grid plus its quiet zone.
 *
 * `Matrix(width, height, modules, quiet_zone = 0)`; `modules` is either a
 * flat iterable of booleans in row-major order (`width * height` entries)
 * or an iterable of `height` rows of `width` booleans each; `true` is a
 * dark module. The quiet zone is metadata — it is not part of the grid;
 * projections apply it.
 */
export class Matrix {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The module grid height in modules.
     */
    height(): number;
    /**
     * Whether the module at `(row, column)` is dark; out-of-bounds reads are
     * light (`false`).
     */
    isDark(row: number, column: number): boolean;
    /**
     * Whether the module at `(row, column)` is dark; `undefined` when the
     * index is out of bounds.
     */
    module(row: number, column: number): boolean | undefined;
    /**
     * The raw module grid in row-major order, `1` = dark, `0` = light.
     */
    modules(): Uint8Array;
    /**
     * Builds a matrix symbol from its module grid.
     *
     * Throws a `TypeError` when an argument has the wrong type, and the
     * `EikomatrixError` payload carrying the crate's `LossReport` when the
     * matrix cannot be constructed.
     */
    constructor(width: any, height: any, modules: any, quiet_zone: any);
    /**
     * The quiet zone width in modules (metadata, not part of the grid).
     */
    quietZone(): number;
    /**
     * The module grid as an array of boolean rows, `matrix[row][column]`.
     */
    rows(): any;
    /**
     * Compact ASCII rendering: `#` dark, `.` light, one line per row.
     */
    toAscii(): string;
    /**
     * The module grid width in modules.
     */
    width(): number;
}
