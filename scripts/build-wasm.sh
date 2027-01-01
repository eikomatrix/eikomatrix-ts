#!/usr/bin/env bash
# Rebuild the vendored wasm from the eikomatrix crate version in
# Cargo.toml and update BUILT_FROM. Requires the wasm32-unknown-unknown
# target and the wasm-bindgen CLI matching the wasm-bindgen crate in
# Cargo.lock (resolved from Cargo.toml).
#
# The eikomatrix dependency in Cargo.toml is a crates.io version; the
# version recorded in BUILT_FROM is read from that line.
#
# Tool selection: set WASM_BINDGEN / WASM_OPT to pin the binaries;
# otherwise the script searches PATH and the wasm-pack cache for a
# wasm-bindgen whose version matches Cargo.lock.
set -eu

HERE="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(sed -n 's/^eikomatrix = "\([^"]*\)"/\1/p' "$HERE/Cargo.toml" | head -1)"
if [ -z "$VERSION" ]; then
  echo "eikomatrix version not found in Cargo.toml" >&2
  exit 1
fi

export PATH="$HOME/.cargo/bin:$PATH"
cd "$HERE"

BINDGEN_VERSION="$(awk '/^name = "wasm-bindgen"$/{getline; gsub(/^version = "|"$/, "", $0); print; exit}' Cargo.lock)"
if [ -z "$BINDGEN_VERSION" ]; then
  echo "wasm-bindgen version not found in Cargo.lock" >&2
  exit 1
fi

find_bindgen() {
  if [ -n "${WASM_BINDGEN:-}" ]; then
    echo "$WASM_BINDGEN"
    return
  fi
  for candidate in "$(command -v wasm-bindgen 2>/dev/null || true)" \
      "$HOME"/Library/Caches/.wasm-pack/wasm-bindgen-*/wasm-bindgen \
      "$HOME"/.cache/.wasm-pack/wasm-bindgen-*/wasm-bindgen; do
    [ -x "$candidate" ] || continue
    if [ "$("$candidate" --version 2>/dev/null)" = "wasm-bindgen $BINDGEN_VERSION" ]; then
      echo "$candidate"
      return
    fi
  done
  return 1
}

WASM_BINDGEN_BIN="$(find_bindgen || true)"
if [ -z "$WASM_BINDGEN_BIN" ]; then
  echo "no wasm-bindgen CLI matching $BINDGEN_VERSION found; install it with:" >&2
  echo "  cargo install wasm-bindgen-cli --version $BINDGEN_VERSION --locked" >&2
  echo "or set WASM_BINDGEN=/path/to/wasm-bindgen" >&2
  exit 1
fi

cargo build --release --target wasm32-unknown-unknown --locked

rm -rf pkg
"$WASM_BINDGEN_BIN" --target nodejs --out-dir pkg \
  target/wasm32-unknown-unknown/release/eikomatrix_wasm.wasm

# Optional size pass with binaryen's wasm-opt when it is available.
WASM_OPT_BIN="${WASM_OPT:-}"
if [ -z "$WASM_OPT_BIN" ]; then
  for candidate in "$(command -v wasm-opt 2>/dev/null || true)" \
      "$HOME"/Library/Caches/.wasm-pack/wasm-opt-*/bin/wasm-opt \
      "$HOME"/.cache/.wasm-pack/wasm-opt-*/bin/wasm-opt; do
    [ -x "$candidate" ] || continue
    WASM_OPT_BIN="$candidate"
    break
  done
fi
BUILD_NOTE="wasm-bindgen $BINDGEN_VERSION --target nodejs"
if [ -n "$WASM_OPT_BIN" ]; then
  "$WASM_OPT_BIN" -Oz pkg/eikomatrix_wasm_bg.wasm -o pkg/eikomatrix_wasm_bg.wasm
  BUILD_NOTE="$BUILD_NOTE + wasm-opt -Oz"
fi

mkdir -p vendor/eikomatrix-wasm
cp pkg/eikomatrix_wasm_bg.wasm pkg/eikomatrix_wasm_bg.wasm.d.ts pkg/eikomatrix_wasm.d.ts vendor/eikomatrix-wasm/
cp pkg/eikomatrix_wasm.js vendor/eikomatrix-wasm/eikomatrix_wasm.cjs
cp LICENSE vendor/eikomatrix-wasm/LICENSE

{
  echo "$VERSION"
  echo "built with: $BUILD_NOTE (eikomatrix $VERSION from crates.io)"
} > vendor/eikomatrix-wasm/BUILT_FROM

rm -rf pkg

echo "vendored wasm built from eikomatrix $VERSION ($BUILD_NOTE)"
