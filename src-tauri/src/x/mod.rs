mod storage;

use std::{collections::HashMap, path::PathBuf, time::Duration};

use reqwest::{
    header::{HeaderValue, ACCEPT, AUTHORIZATION, COOKIE, LOCATION, REFERER, USER_AGENT},
    Client, RequestBuilder,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{async_runtime::Mutex, State};

use crate::network::client_builder;
use crate::portable::PortableStorage;

const ORIGIN: &str = "https://x.com";
const API_ORIGIN: &str = "https://api.x.com";
// Shared by the upstream X web client. Account authorization comes from the user's cookies.
const WEB_CLIENT_AUTHORIZATION: &str = "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum XError {
    InvalidCookie,
    Expired,
    SignedOut,
    Network,
    Timeout,
    ProxyConfiguration,
    Storage,
    AccessDenied,
    AuthorUnavailable,
    RateLimited,
    HttpStatus(u16),
    UnexpectedResponse,
    SessionChanged,
}

#[derive(Clone)]
struct Cookie {
    auth_token: String,
    ct0: String,
}

impl Cookie {
    fn new(auth_token: &str, ct0: &str) -> Result<Self, XError> {
        fn valid(value: &str) -> bool {
            !value.is_empty()
                && value.len() <= 4096
                && value.bytes().all(|byte| {
                    matches!(byte, 0x21 | 0x23..=0x2b | 0x2d..=0x3a | 0x3c..=0x5b | 0x5d..=0x7e)
                })
        }

        let (auth_token, ct0) = (auth_token.trim_matches(' '), ct0.trim_matches(' '));
        if !valid(auth_token) || !valid(ct0) {
            return Err(XError::InvalidCookie);
        }
        Ok(Self {
            auth_token: auth_token.to_string(),
            ct0: ct0.to_string(),
        })
    }

    fn parse(header: &str) -> Result<Self, XError> {
        let (auth_token, ct0) = header
            .strip_prefix("auth_token=")
            .and_then(|values| values.split_once("; ct0="))
            .ok_or(XError::InvalidCookie)?;
        Self::new(auth_token, ct0)
    }

    fn header(&self) -> String {
        format!("auth_token={}; ct0={}", self.auth_token, self.ct0)
    }
}

#[derive(Default)]
pub struct Session(Mutex<SessionData>);

#[derive(Default)]
struct SessionData {
    cookie: Option<Cookie>,
    account_id: Option<String>,
    generation: u64,
}

impl SessionData {
    fn set(&mut self, cookie: Option<Cookie>, account_id: Option<String>) {
        self.cookie = cookie;
        self.account_id = account_id;
        self.generation += 1;
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    screen_name: String,
    #[serde(skip)]
    id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestConfig {
    enable_proxy: bool,
    use_system_proxy: bool,
    proxy_url: String,
    user_agent: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReadOperation {
    Author,
    Media,
    Tweets,
    Bookmarks,
    Likes,
    Friendship,
}

impl ReadOperation {
    fn endpoint(&self) -> (&'static str, &'static str) {
        match self {
            Self::Author => (ORIGIN, "/i/api/graphql/NimuplG1OB7Fd2btCLdBOw/UserByScreenName"),
            Self::Media => (ORIGIN, "/i/api/graphql/cEjpJXA15Ok78yO4TUQPeQ/UserMedia"),
            Self::Tweets => (ORIGIN, "/i/api/graphql/9zyyd1hebl7oNWIPdA8HRw/UserTweets"),
            Self::Bookmarks => (ORIGIN, "/i/api/graphql/fjf5b5Lu82lYMSBRhppK2g/Bookmarks"),
            Self::Likes => (ORIGIN, "/i/api/graphql/ZjyvI1V9gajq5eclHCObzA/Likes"),
            Self::Friendship => (API_ORIGIN, "/1.1/friendships/show.json"),
        }
    }
}

#[tauri::command]
pub fn prepare_x_storage(portable: State<'_, PortableStorage>) -> Result<PathBuf, XError> {
    storage::remove_legacy_cookie(&portable.data.join("app-state.json"))?;
    Ok(portable.downloads.clone())
}

#[tauri::command]
pub async fn restore_x_session(
    portable: State<'_, PortableStorage>,
    session: State<'_, Session>,
    config: RequestConfig,
) -> Result<Option<Account>, XError> {
    let mut data = session.0.lock().await;
    let Some(cookie) = storage::read(&portable.data)? else {
        data.set(None, None);
        return Ok(None);
    };
    match verify(&config, &cookie).await {
        Ok(account) => {
            data.set(Some(cookie), account.id.clone());
            Ok(Some(account))
        }
        Err(error) => {
            data.set(None, None);
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn import_x_session(
    portable: State<'_, PortableStorage>,
    session: State<'_, Session>,
    config: RequestConfig,
    auth_token: String,
    ct0: String,
) -> Result<Account, XError> {
    let cookie = Cookie::new(&auth_token, &ct0)?;
    let mut data = session.0.lock().await;
    let account = verify(&config, &cookie).await?;
    storage::save(&portable.data, &cookie)?;
    data.set(Some(cookie), account.id.clone());
    Ok(account)
}

#[tauri::command]
pub async fn clear_x_session(
    portable: State<'_, PortableStorage>,
    session: State<'_, Session>,
) -> Result<(), XError> {
    let mut data = session.0.lock().await;
    storage::remove(&portable.data)?;
    data.set(None, None);
    Ok(())
}

#[tauri::command]
pub async fn fetch_x_data(
    session: State<'_, Session>,
    config: RequestConfig,
    operation: ReadOperation,
    mut query: HashMap<String, String>,
) -> Result<Value, XError> {
    let (cookie, generation) = {
        let data = session.0.lock().await;
        let cookie = data.cookie.clone().ok_or(XError::SignedOut)?;
        if matches!(operation, ReadOperation::Likes) {
            bind_likes_account(&mut query, data.account_id.as_deref())?;
        }
        (cookie, data.generation)
    };
    let client = client(&config)?;
    let result = fetch(&client, &config, &cookie, operation.endpoint(), query, false).await;
    let mut data = session.0.lock().await;
    if data.generation != generation {
        return Err(XError::SessionChanged);
    }
    if result == Err(XError::Expired) {
        data.set(None, None);
    }
    let body = result?;
    if matches!(operation, ReadOperation::Friendship) {
        return body
            .pointer("/relationship/source/following")
            .and_then(Value::as_bool)
            .map(Value::Bool)
            .ok_or(XError::UnexpectedResponse);
    }
    body.get("data").cloned().ok_or(XError::UnexpectedResponse)
}

fn bind_likes_account(
    query: &mut HashMap<String, String>,
    account_id: Option<&str>,
) -> Result<(), XError> {
    let account_id = account_id.ok_or(XError::UnexpectedResponse)?;
    let variables = query
        .get_mut("variables")
        .ok_or(XError::UnexpectedResponse)?;
    let mut parsed: Value =
        serde_json::from_str(variables).map_err(|_| XError::UnexpectedResponse)?;
    let fields = parsed.as_object_mut().ok_or(XError::UnexpectedResponse)?;
    fields.insert("userId".to_owned(), Value::String(account_id.to_owned()));
    *variables = parsed.to_string();
    Ok(())
}

async fn verify(config: &RequestConfig, cookie: &Cookie) -> Result<Account, XError> {
    let client = client(config)?;
    let account_result = fetch(
        &client,
        config,
        cookie,
        (API_ORIGIN, "/1.1/account/verify_credentials.json"),
        HashMap::new(),
        true,
    )
    .await
    .and_then(|body| {
        account(
            &body["screen_name"],
            account_id(&body["id_str"]).or_else(|| account_id(&body["id"])),
        )
    });
    match account_result {
        Err(error) if can_verify_on_homepage(&error) => {
            match verify_homepage(&client, config, cookie).await {
                Err(XError::UnexpectedResponse) => Err(error),
                result => result,
            }
        }
        result => result,
    }
}

fn can_verify_on_homepage(error: &XError) -> bool {
    matches!(
        error,
        XError::UnexpectedResponse | XError::HttpStatus(403 | 404 | 405 | 410)
    )
}

async fn verify_homepage(
    client: &Client,
    config: &RequestConfig,
    cookie: &Cookie,
) -> Result<Account, XError> {
    let response = x_request(client, config, cookie, (ORIGIN, "/"))?
        .header(ACCEPT, "text/html")
        .send()
        .await
        .map_err(network_error)?;
    if response.status().is_redirection() {
        let destination = response.headers().get(LOCATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| response.url().join(value).ok());
        if destination.as_ref().is_some_and(|url| {
            url.origin() == response.url().origin()
                && matches!(url.path(), "/login" | "/i/flow/login")
        }) {
            return Err(XError::Expired);
        }
    }
    check_response(response.status().as_u16(), None, true)?;
    let html = response.text().await.map_err(network_error)?;
    account_from_homepage(&html)
}

fn account_from_homepage(html: &str) -> Result<Account, XError> {
    let json = html.split_once("window.__INITIAL_STATE__")
        .and_then(|(_, value)| value.trim_start().strip_prefix('='))
        .ok_or(XError::UnexpectedResponse)?;
    let state = serde_json::Deserializer::from_str(json)
        .into_iter::<Value>()
        .next()
        .and_then(Result::ok)
        .ok_or(XError::UnexpectedResponse)?;
    let id = account_id(&state["session"]["user_id"]).ok_or(XError::UnexpectedResponse)?;
    account(
        &state["entities"]["users"]["entities"][&id]["screen_name"],
        Some(id),
    )
}

fn account_id(value: &Value) -> Option<String> {
    match value {
        Value::String(id) if !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_digit()) => {
            Some(id.clone())
        }
        Value::Number(id) if id.is_u64() => Some(id.to_string()),
        _ => None,
    }
}

fn account(value: &Value, id: Option<String>) -> Result<Account, XError> {
    let screen_name = value
        .as_str()
        .filter(|name| {
            (1..=15).contains(&name.len())
                && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
        })
        .ok_or(XError::UnexpectedResponse)?;
    Ok(Account {
        screen_name: screen_name.to_string(),
        id,
    })
}

fn client(config: &RequestConfig) -> Result<Client, XError> {
    let proxy_url = if config.enable_proxy && !config.use_system_proxy {
        let address = config.proxy_url.trim();
        if address.is_empty() {
            return Err(XError::ProxyConfiguration);
        }
        address
    } else {
        ""
    };
    client_builder(config.enable_proxy, proxy_url)
        .map_err(|_| XError::ProxyConfiguration)?
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| XError::Network)
}

fn network_error(error: reqwest::Error) -> XError {
    if error.is_timeout() {
        XError::Timeout
    } else {
        XError::Network
    }
}

fn x_request(
    client: &Client,
    config: &RequestConfig,
    cookie: &Cookie,
    (origin, path): (&str, &str),
) -> Result<RequestBuilder, XError> {
    let mut header =
        HeaderValue::from_str(&cookie.header()).map_err(|_| XError::InvalidCookie)?;
    header.set_sensitive(true);
    Ok(client
        .get(format!("{origin}{path}"))
        .header(USER_AGENT, &config.user_agent)
        .header(REFERER, ORIGIN)
        .header(COOKIE, header))
}

async fn fetch(
    client: &Client,
    config: &RequestConfig,
    cookie: &Cookie,
    endpoint: (&str, &str),
    query: HashMap<String, String>,
    verifying: bool,
) -> Result<Value, XError> {
    let mut authorization = HeaderValue::from_static(WEB_CLIENT_AUTHORIZATION);
    authorization.set_sensitive(true);
    let mut csrf_header = HeaderValue::from_str(&cookie.ct0).map_err(|_| XError::InvalidCookie)?;
    csrf_header.set_sensitive(true);
    let response = x_request(client, config, cookie, endpoint)?
        .query(&query)
        .header(AUTHORIZATION, authorization)
        .header("x-csrf-token", csrf_header)
        .header("x-twitter-auth-type", "OAuth2Session")
        .header("x-twitter-active-user", "yes")
        .send()
        .await
        .map_err(network_error)?;
    let status = response.status().as_u16();
    let body = match response.json::<Value>().await {
        Ok(body) => Some(body),
        Err(error) if (200..300).contains(&status) && !error.is_decode() => {
            return Err(network_error(error));
        }
        Err(_) => None,
    };
    check_response(status, body.as_ref(), verifying)?;
    body.ok_or(XError::UnexpectedResponse)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_cookie_fields_before_network_access() {
        assert!(Cookie::new("fake_auth", "fake_csrf").is_ok());
        for field in ["", " ", "left;right", "line\r\nbreak", "中文"] {
            assert_eq!(Cookie::new(field, "fake_csrf").err(), Some(XError::InvalidCookie));
            assert_eq!(Cookie::new("fake_auth", field).err(), Some(XError::InvalidCookie));
        }
    }

    #[test]
    fn classifies_x_failures_without_returning_response_contents() {
        assert_eq!(check_response(401, None, true), Err(XError::Expired));
        assert_eq!(check_response(429, None, true), Err(XError::RateLimited));
        for (code, reason) in [
            (89, XError::Expired),
            (179, XError::AccessDenied),
            (50, XError::AuthorUnavailable),
        ] {
            let body = json!({"errors": [{"code": code, "message": "synthetic-response"}]});
            assert_eq!(check_response(200, Some(&body), false), Err(reason));
        }
        assert_eq!(check_response(403, None, false), Err(XError::HttpStatus(403)));
        assert_eq!(check_response(200, Some(&json!({"screen_name": "fixture"})), true), Ok(()));
    }

    #[test]
    fn keeps_proxy_failures_separate_from_authentication() {
        let config = RequestConfig {
            enable_proxy: true,
            use_system_proxy: false,
            proxy_url: " ".to_string(),
            user_agent: "fixture".to_string(),
        };
        assert!(matches!(client(&config), Err(XError::ProxyConfiguration)));
        for status in [403, 404, 407, 502, 504] {
            assert_eq!(check_response(status, None, true), Err(XError::HttpStatus(status)));
        }
        for error in [XError::Expired, XError::HttpStatus(407), XError::HttpStatus(502), XError::Timeout] {
            assert!(!can_verify_on_homepage(&error));
        }
        assert!(can_verify_on_homepage(&XError::HttpStatus(404)));
        assert!(can_verify_on_homepage(&XError::UnexpectedResponse));
    }

    #[test]
    fn homepage_login_requires_the_current_session_profile() {
        let html = r#"<script>window.__INITIAL_STATE__ = {"session":{"user_id":"2"},"entities":{"users":{"entities":{"1":{"screen_name":"someone_else"},"2":{"screen_name":"signed_in"}}}}};</script>"#;
        assert_eq!(account_from_homepage(html).ok().map(|a| a.screen_name).as_deref(), Some("signed_in"));
        let guest = html.replace(r#""user_id":"2""#, r#""user_id":null"#);
        let missing_profile = html.replace(r#""user_id":"2""#, r#""user_id":"3""#);
        for html in [&guest, &missing_profile, "an unrelated HTML page"] {
            assert!(matches!(account_from_homepage(html), Err(XError::UnexpectedResponse)));
        }
    }

    #[test]
    fn likes_request_uses_only_the_verified_account_id() {
        let mut query = HashMap::from([(
            "variables".to_owned(),
            json!({"count": 20, "cursor": "next", "userId": "different"}).to_string(),
        )]);
        assert_eq!(
            bind_likes_account(&mut query, None),
            Err(XError::UnexpectedResponse)
        );
        bind_likes_account(&mut query, Some("42")).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&query["variables"]).unwrap(),
            json!({"count": 20, "cursor": "next", "userId": "42"})
        );
    }
}

fn check_response(status: u16, body: Option<&Value>, verifying: bool) -> Result<(), XError> {
    let errors = body.and_then(|value| value["errors"].as_array());
    let has_code = |codes: &[i64]| {
        errors.into_iter().flatten().any(|error| {
            error["code"].as_i64().is_some_and(|code| codes.contains(&code))
        })
    };

    if status == 401 || has_code(&[32, 89, 99, 135, 215, 239, 353]) {
        return Err(XError::Expired);
    }
    if status == 429 || has_code(&[88]) {
        return Err(XError::RateLimited);
    }
    if !verifying {
        if has_code(&[50, 63]) {
            return Err(XError::AuthorUnavailable);
        }
        if has_code(&[179]) {
            return Err(XError::AccessDenied);
        }
    }
    if !(200..300).contains(&status) {
        return Err(XError::HttpStatus(status));
    }
    if errors.is_some_and(|errors| !errors.is_empty() && body.is_none_or(|v| v["data"].is_null())) {
        return Err(XError::UnexpectedResponse);
    }
    Ok(())
}
