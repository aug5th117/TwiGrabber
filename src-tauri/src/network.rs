use std::collections::HashMap;

pub fn client_builder(
    enable_proxy: bool,
    proxy_url: &str,
) -> Result<reqwest::ClientBuilder, String> {
    let builder = reqwest::Client::builder();
    if !enable_proxy {
        return Ok(builder.no_proxy());
    }
    if proxy_url.is_empty() {
        return Ok(builder);
    }
    let http =
        reqwest::Proxy::http(proxy_url).map_err(|_| "Failed to set proxy url".to_string())?;
    let https =
        reqwest::Proxy::https(proxy_url).map_err(|_| "Failed to set proxy url".to_string())?;
    Ok(builder.proxy(http).proxy(https))
}

#[tauri::command]
pub async fn network_get_system_proxy_url() -> Result<HashMap<String, String>, ()> {
    let proxies = reqwest::get_system_proxy_map();
    let mut mapped_proxies: HashMap<String, String> = HashMap::with_capacity(proxies.len());

    for (key, value) in proxies {
        mapped_proxies.insert(
            key.clone(),
            match value {
                reqwest::ProxyScheme::Http { host, .. } => host.to_string(),
                reqwest::ProxyScheme::Https { host, .. } => host.to_string(),
            },
        );
    }

    Ok(mapped_proxies)
}
