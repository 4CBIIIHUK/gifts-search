
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf, time::Duration};
use tauri::{Manager, State};
use tokio::time::sleep;

#[derive(Clone, Serialize, Deserialize)]
struct Settings {
    swift_api_key: String,
    portals_api_key: String,
    max_price: f64,
    interval_seconds: u64,
}
impl Default for Settings {
    fn default() -> Self {
        Self { swift_api_key: String::new(), portals_api_key: String::new(), max_price: 10.0, interval_seconds: 30 }
    }
}

struct AppState { settings_path: PathBuf }

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}
fn read_settings(path: &PathBuf) -> Settings {
    fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Settings { read_settings(&state.settings_path) }

#[tauri::command]
fn save_settings(settings: Settings, state: State<AppState>) -> Result<(), String> {
    let raw = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(&state.settings_path, raw).map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct SearchResponse {
    items: Vec<Value>,
    sources: String,
    diagnostics: String,
}

fn number(v: Option<&Value>) -> Option<f64> {
    v.and_then(|x| x.as_f64().or_else(|| x.as_str().and_then(|s| s.trim().replace(',', ".").parse::<f64>().ok())))
}

fn price(v: &Value) -> f64 {
    number(v.get("price"))
        .or_else(|| number(v.get("totalPrice")))
        .or_else(|| number(v.pointer("/normalized/price")))
        .unwrap_or(f64::MAX)
}

fn extract_items(parsed: &Value) -> Vec<Value> {
    for path in ["/items", "/results", "/data/items", "/data/results", "/data"] {
        if let Some(items) = parsed.pointer(path).and_then(Value::as_array) {
            return items.clone();
        }
    }
    parsed.as_array().cloned().unwrap_or_default()
}

async fn swift_search(key: &str, max_price: f64) -> Result<(Vec<Value>, String), String> {
    if key.trim().is_empty() { return Err("Swift Gifts API key is missing".into()); }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(25)).build().map_err(|e| e.to_string())?;
    let mut body = json!({"sort_by":"price asc", "market":["mrkt","portals","swift","onchain"]});
    if max_price > 0.0 { body["to_price"] = json!(max_price); }
    let response = client.post("https://partners.swiftgifts.tg/api/aggregator?page=0&limit=200")
        .header("X-API-KEY", key)
        .json(&body)
        .send().await.map_err(|e| format!("Swift Gifts API: {e}"))?;
    let status = response.status();
    let retry_after = response.headers().get("Retry-After").and_then(|x| x.to_str().ok()).unwrap_or("");
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(if status.as_u16()==429 { format!("Swift Gifts rate limit (429). Retry-After: {retry_after}s") } else { format!("Swift Gifts API HTTP {status}: {text}") });
    }
    let parsed: Value = serde_json::from_str(&text).map_err(|e| format!("Invalid aggregator JSON: {e}"))?;
    let mut items = extract_items(&parsed);
    for item in &mut items {
        if item.get("currency").is_none() { item["currency"] = json!("TON"); }
    }
    let partial = parsed.pointer("/meta/partial").and_then(Value::as_bool).unwrap_or(false);
    let disabled = parsed.pointer("/meta/providers_disabled").map(|v| v.to_string()).unwrap_or_else(|| "none".into());
    Ok((items, format!("Swift Gifts aggregator · partial={partial} · disabled={disabled}")))
}

async fn portals_search(key: &str, max_price: f64) -> Result<(Vec<Value>, String), String> {
    if key.trim().is_empty() { return Err("Portals Partner API key is missing".into()); }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(25)).build().map_err(|e| e.to_string())?;
    let mut url = reqwest::Url::parse("https://portal-market.com/partners/nfts/search").unwrap();
    url.query_pairs_mut().append_pair("limit","100").append_pair("sort_by","price asc").append_pair("status","listed");
    if max_price > 0.0 { url.query_pairs_mut().append_pair("max_price",&max_price.to_string()); }
    let response = client.get(url).header("Authorization", format!("partners {}", key.trim()))
        .send().await.map_err(|e| format!("Portals API: {e}"))?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("Portals API HTTP {status}: {text}"));
    }
    let parsed: Value = serde_json::from_str(&text).map_err(|e| format!("Invalid Portals JSON: {e}"))?;
    let items = extract_items(&parsed).into_iter().map(|mut x| {
        if x.get("provider").is_none() { x["provider"] = json!("portals"); }
        // Portals documents listing prices in GRAM (not TON).
        x["currency"] = json!("GRAM");
        if x.get("slug").is_none() {
            if let Some(tg_id) = x.get("tg_id").and_then(Value::as_str) {
                x["slug"] = json!(tg_id);
            }
        }
        if x.get("link").is_none() {
            if let Some(slug) = x.get("slug").and_then(Value::as_str) {
                x["link"] = json!(format!("https://t.me/nft/{slug}"));
            }
        }
        x
    }).collect();
    Ok((items, "Portals Partner API direct".into()))
}

#[tauri::command]
async fn search_gifts(max_price: f64, source: String, state: State<'_, AppState>) -> Result<SearchResponse, String> {
    let settings = read_settings(&state.settings_path);
    let max = if max_price >= 0.0 { max_price } else { settings.max_price };
    let (mut items, diag) = if source == "portals" {
        portals_search(&settings.portals_api_key, max).await?
    } else {
        swift_search(&settings.swift_api_key, max).await?
    };
    items.retain(|x| price(x) <= max || max <= 0.0);
    items.sort_by(|a,b| price(a).partial_cmp(&price(b)).unwrap_or(std::cmp::Ordering::Equal));
    Ok(SearchResponse { items, sources: if source=="portals" {"Portals"} else {"Swift Gifts aggregator (providers depend on upstream availability; Tonnel has merged into MRKT)"}.into(), diagnostics: diag })
}

#[tauri::command]
async fn test_connections(state: State<'_, AppState>) -> Result<String, String> {
    let settings = read_settings(&state.settings_path);
    let client = reqwest::Client::builder().timeout(Duration::from_secs(10)).build().map_err(|e| e.to_string())?;
    let mut lines = Vec::new();
    if !settings.swift_api_key.is_empty() {
        let r = client.post("https://partners.swiftgifts.tg/api/aggregator?page=0&limit=1")
            .header("X-API-KEY", &settings.swift_api_key)
            .json(&json!({"market":["mrkt","portals","swift","onchain"]}))
            .send().await;
        lines.push(format!("Swift Gifts: {}", match r {
            Ok(x) if x.status().is_success() => "API key accepted".into(),
            Ok(x) => format!("HTTP {}", x.status()),
            Err(e) => format!("network error: {e}")
        }));
    } else { lines.push("Swift Gifts: API key missing".into()); }
    if !settings.portals_api_key.is_empty() {
        let r = client.get("https://portal-market.com/partners/market/config")
            .header("Authorization",format!("partners {}",settings.portals_api_key)).send().await;
        lines.push(format!("Portals: {}", match r { Ok(x) if x.status().is_success()=>"connected".into(), Ok(x)=>format!("HTTP {}",x.status()), Err(e)=>e.to_string() }));
    } else { lines.push("Portals: API key missing".into()); }
    Ok(lines.join("\n"))
}


#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let path = settings_path(app.handle()).map_err(std::io::Error::other)?;
            app.manage(AppState { settings_path: path });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_settings, save_settings, search_gifts, test_connections])
        .run(tauri::generate_context!())
        .expect("error while running Telegram Gifts Hunter");
}
