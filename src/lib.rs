//! wasm-bindgen bindings for `eikomatrix`: the Eikomatrix Matrix Symbol
//! super-model — the format-free 2-D matrix-symbol model (the module grid
//! plus its quiet zone, and the projection `LossReport`).
//!
//! The public TypeScript entry point is the wrapper in `src/index.ts`; this
//! crate is the raw wasm surface it loads.

use eikomatrix::{LossReport as CoreLossReport, Matrix as CoreMatrix};
use js_sys::{Array, Object, Reflect, TypeError};
use wasm_bindgen::prelude::*;

/// Sets a property on a plain JS object; the objects built here are fresh,
/// extensible objects, so the set cannot fail for a reason worth reporting.
fn object_set(object: &Object, key: &str, value: JsValue) {
    let _ = Reflect::set(object, &JsValue::from_str(key), &value);
}

/// Builds the JS error payload for a crate `LossReport`:
/// `{name: "EikomatrixError", code, detail, report: {faithful, entries}}`.
/// The TypeScript wrapper turns it into an `EikomatrixError` instance.
fn loss_error_value(report: &CoreLossReport) -> JsValue {
    let entries = Array::new();
    for entry in report.entries() {
        let item = Object::new();
        object_set(&item, "code", JsValue::from_str(&entry.code));
        object_set(&item, "detail", JsValue::from_str(&entry.detail));
        entries.push(&item);
    }
    let payload_report = Object::new();
    object_set(
        &payload_report,
        "faithful",
        JsValue::from_bool(report.is_faithful()),
    );
    object_set(&payload_report, "entries", entries.into());

    let first = report.entries().first();
    let payload = Object::new();
    object_set(&payload, "name", JsValue::from_str("EikomatrixError"));
    object_set(&payload, "message", JsValue::from_str(&report.to_string()));
    object_set(
        &payload,
        "code",
        first.map_or(JsValue::UNDEFINED, |entry| JsValue::from_str(&entry.code)),
    );
    object_set(
        &payload,
        "detail",
        first.map_or(JsValue::UNDEFINED, |entry| JsValue::from_str(&entry.detail)),
    );
    object_set(&payload, "report", payload_report.into());
    payload.into()
}

fn type_error(message: String) -> JsValue {
    TypeError::new(&message).into()
}

/// A short type name for error messages: `null`, `undefined`, `array`, or
/// the JS `typeof` result.
fn type_name(value: &JsValue) -> String {
    if value.is_null() {
        return "null".to_string();
    }
    if value.is_undefined() {
        return "undefined".to_string();
    }
    if Array::is_array(value) {
        return "array".to_string();
    }
    value
        .js_typeof()
        .as_string()
        .unwrap_or_else(|| "object".to_string())
}

/// The value formatted as an exact integer when that is what it holds.
fn integer_text(value: f64) -> String {
    if value >= 0.0 && value <= u64::MAX as f64 {
        format!("{}", value as u64)
    } else if value < 0.0 && value >= i64::MIN as f64 {
        format!("{}", value as i64)
    } else {
        format!("{value}")
    }
}

/// The value formatted for a `TypeError` message: `NaN`, `Infinity`,
/// `-Infinity`, an integer, or a decimal number.
fn number_text(number: f64) -> String {
    if number.is_nan() {
        "NaN".to_string()
    } else if number.is_infinite() {
        if number.is_sign_positive() {
            "Infinity".to_string()
        } else {
            "-Infinity".to_string()
        }
    } else if number.fract() == 0.0 {
        integer_text(number)
    } else {
        format!("{number}")
    }
}

/// Parses an integer-valued JS number argument; non-numbers, non-finite
/// values and fractional numbers are `TypeError`s.
fn integer_arg(value: &JsValue, name: &str) -> Result<f64, JsValue> {
    let Some(number) = value.as_f64() else {
        return Err(type_error(format!(
            "{name}: expected an integer, got {}",
            type_name(value)
        )));
    };
    if !number.is_finite() || number.fract() != 0.0 {
        return Err(type_error(format!(
            "{name}: expected an integer, got {}",
            number_text(number)
        )));
    }
    Ok(number)
}

/// Converts a non-negative integer-valued JS number to `usize`, or `None`
/// when it does not fit the platform's `usize` (32-bit on wasm32).
fn usize_from_integer(value: f64) -> Option<usize> {
    if value < 0.0 || value > usize::MAX as f64 {
        return None;
    }
    Some(value as usize)
}

/// Collects the items of a JS iterable, reporting a `TypeError` when the
/// value is not iterable.
fn items_of(value: &JsValue, what: &str) -> Result<Vec<JsValue>, JsValue> {
    let iterable = match js_sys::try_iter(value) {
        Ok(Some(iterable)) => iterable,
        _ => {
            return Err(type_error(format!(
                "{what}: expected an iterable, got {}",
                type_name(value)
            )))
        }
    };
    let mut items = Vec::new();
    for item in iterable {
        items.push(item?);
    }
    Ok(items)
}

fn is_iterable(value: &JsValue) -> bool {
    matches!(js_sys::try_iter(value), Ok(Some(_)))
}

/// Parses `modules` — either a flat iterable of booleans in row-major order
/// (length `width * height`) or an iterable of `height` row iterables of
/// `width` booleans each — into the flat row-major buffer `Matrix::new`
/// takes.
fn parse_modules(width: f64, height: f64, modules: &JsValue) -> Result<Vec<bool>, JsValue> {
    if modules.is_string() {
        return Err(type_error(format!(
            "modules: expected an iterable of bool or an iterable of rows of bool, got {}",
            type_name(modules)
        )));
    }
    let items = items_of(modules, "modules")?;
    let is_flat = match items.first() {
        None => true,
        Some(first) => first.as_bool().is_some(),
    };
    if is_flat {
        let mut buffer = Vec::with_capacity(items.len());
        for (index, item) in items.iter().enumerate() {
            let Some(dark) = item.as_bool() else {
                return Err(type_error(format!(
                    "modules[{index}]: expected a bool, got {}",
                    type_name(item)
                )));
            };
            buffer.push(dark);
        }
        return Ok(buffer);
    }
    if let Some(first) = items.first() {
        if !is_iterable(first) {
            return Err(type_error(format!(
                "modules[0]: expected a bool or a row (iterable of bool), got {}",
                type_name(first)
            )));
        }
    }
    if items.len() as f64 != height {
        return Err(loss_error_value(&CoreLossReport::loss(
            "module-count",
            format!(
                "matrix {}x{} expects {} rows, got {}",
                integer_text(width),
                integer_text(height),
                integer_text(height),
                items.len()
            ),
        )));
    }
    let mut buffer = Vec::new();
    for (row_index, row) in items.iter().enumerate() {
        let row_items = items_of(row, &format!("modules[{row_index}] row"))?;
        if row_items.len() as f64 != width {
            return Err(loss_error_value(&CoreLossReport::loss(
                "module-count",
                format!(
                    "matrix {}x{} row {row_index} expects {} modules, got {}",
                    integer_text(width),
                    integer_text(height),
                    integer_text(width),
                    row_items.len()
                ),
            )));
        }
        for (column_index, cell) in row_items.iter().enumerate() {
            let Some(dark) = cell.as_bool() else {
                return Err(type_error(format!(
                    "modules[{row_index}][{column_index}]: expected a bool, got {}",
                    type_name(cell)
                )));
            };
            buffer.push(dark);
        }
    }
    Ok(buffer)
}

/// A 2-D matrix symbol: the module grid plus its quiet zone.
///
/// `Matrix(width, height, modules, quiet_zone = 0)`; `modules` is either a
/// flat iterable of booleans in row-major order (`width * height` entries)
/// or an iterable of `height` rows of `width` booleans each; `true` is a
/// dark module. The quiet zone is metadata — it is not part of the grid;
/// projections apply it.
#[wasm_bindgen]
pub struct Matrix {
    inner: CoreMatrix,
}

#[wasm_bindgen]
impl Matrix {
    /// Builds a matrix symbol from its module grid.
    ///
    /// Throws a `TypeError` when an argument has the wrong type, and the
    /// `EikomatrixError` payload carrying the crate's `LossReport` when the
    /// matrix cannot be constructed.
    #[wasm_bindgen(constructor)]
    pub fn new(
        width: JsValue,
        height: JsValue,
        modules: JsValue,
        quiet_zone: JsValue,
    ) -> Result<Matrix, JsValue> {
        let width = integer_arg(&width, "width")?;
        let height = integer_arg(&height, "height")?;
        let quiet_zone = if quiet_zone.is_undefined() {
            0.0
        } else {
            integer_arg(&quiet_zone, "quietZone")?
        };
        if width < 0.0 || height < 0.0 {
            return Err(loss_error_value(&CoreLossReport::loss(
                "negative-dimension",
                format!(
                    "matrix extent {}x{} must be non-negative",
                    integer_text(width),
                    integer_text(height)
                ),
            )));
        }
        if !(0.0..=255.0).contains(&quiet_zone) {
            return Err(loss_error_value(&CoreLossReport::loss(
                "quiet-zone",
                format!("quiet zone {} must be in 0..=255", integer_text(quiet_zone)),
            )));
        }
        let flat = parse_modules(width, height, &modules)?;
        if width == 0.0 || height == 0.0 {
            return Err(loss_error_value(&CoreLossReport::loss(
                "empty-matrix",
                format!(
                    "matrix extent {}x{} must be non-zero",
                    integer_text(width),
                    integer_text(height)
                ),
            )));
        }
        let (Some(width_usize), Some(height_usize)) =
            (usize_from_integer(width), usize_from_integer(height))
        else {
            return Err(loss_error_value(&CoreLossReport::loss(
                "dimension-overflow",
                format!(
                    "matrix extent {}x{} overflows",
                    integer_text(width),
                    integer_text(height)
                ),
            )));
        };
        CoreMatrix::new(width_usize, height_usize, flat, quiet_zone as u8)
            .map(|inner| Matrix { inner })
            .map_err(|report| loss_error_value(&report))
    }

    /// The module grid width in modules.
    #[must_use]
    pub fn width(&self) -> u32 {
        self.inner.width as u32
    }

    /// The module grid height in modules.
    #[must_use]
    pub fn height(&self) -> u32 {
        self.inner.height as u32
    }

    /// The quiet zone width in modules (metadata, not part of the grid).
    #[wasm_bindgen(js_name = "quietZone")]
    #[must_use]
    pub fn quiet_zone(&self) -> u8 {
        self.inner.quiet_zone
    }

    /// The raw module grid in row-major order, `1` = dark, `0` = light.
    #[must_use]
    pub fn modules(&self) -> Vec<u8> {
        self.inner
            .modules
            .iter()
            .map(|&dark| u8::from(dark))
            .collect()
    }

    /// The module grid as an array of boolean rows, `matrix[row][column]`.
    #[must_use]
    pub fn rows(&self) -> JsValue {
        let rows = Array::new_with_length(self.inner.height as u32);
        for (r, row) in self.inner.rows().enumerate() {
            let cells = Array::new_with_length(row.len() as u32);
            for (c, &dark) in row.iter().enumerate() {
                cells.set(c as u32, JsValue::from_bool(dark));
            }
            rows.set(r as u32, cells.into());
        }
        rows.into()
    }

    /// Whether the module at `(row, column)` is dark; `undefined` when the
    /// index is out of bounds.
    pub fn module(&self, row: u32, column: u32) -> Option<bool> {
        self.inner.module(row as usize, column as usize)
    }

    /// Whether the module at `(row, column)` is dark; out-of-bounds reads are
    /// light (`false`).
    #[wasm_bindgen(js_name = "isDark")]
    pub fn is_dark(&self, row: u32, column: u32) -> bool {
        self.inner.is_dark(row as usize, column as usize)
    }

    /// Compact ASCII rendering: `#` dark, `.` light, one line per row.
    #[wasm_bindgen(js_name = "toAscii")]
    #[must_use]
    pub fn to_ascii(&self) -> String {
        self.inner.to_ascii()
    }
}
