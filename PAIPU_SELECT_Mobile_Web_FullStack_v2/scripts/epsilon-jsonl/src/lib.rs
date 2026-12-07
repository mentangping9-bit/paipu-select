//! Build with `cargo build --locked --release --target wasm32-unknown-unknown`.
//! Run `wasm-bindgen --target web --out-name epsilon-convlog` on the release WASM.
//! Place the generated JS and WASM files in `public/`.

use convlog::{tenhou::Log, tenhou_to_mjai};
use wasm_bindgen::prelude::*;

const MAX_INPUT_BYTES: usize = 1024 * 1024;

#[wasm_bindgen]
pub fn to_mjai_jsonl(input: &str) -> Result<String, JsError> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(JsError::new("Replay is too large"));
    }
    let log = Log::from_json_str(input)?;
    if !(1..=120).contains(&log.kyokus.len()) {
        return Err(JsError::new("Expected one game with 1–120 rounds"));
    }
    let events = tenhou_to_mjai(&log)?;
    let mut output = String::new();
    for event in events {
        output.push_str(&serde_json::to_string(&event)?);
        output.push('\n');
    }
    Ok(output)
}
