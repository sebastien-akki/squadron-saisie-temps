use crate::dates;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use squadron_extension_api::{Account, Request, host};
use std::cell::RefCell;

pub const REDIRECT: &str = "http://127.0.0.1:47213";
const SCOPES: &str = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.readonly";
const TOKEN: &str = "https://oauth2.googleapis.com/token";

// The refresh token stays in the state: Squadron only puts secrets in headers and Google wants it in the body.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Saved {
    pub refresh_token: String,
    pub email: Option<String>,
}

thread_local! {
    static ACCESS: RefCell<Option<(String, u64)>> = const { RefCell::new(None) };
}

pub fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn dec(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = vec![];
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => match std::str::from_utf8(&bytes[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()).ok_or(()) {
                Ok(b) => {
                    out.push(b);
                    i += 2;
                }
                Err(_) => out.push(b'%'),
            },
            b'+' => out.push(b' '),
            b => out.push(b),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn code_of(pasted: &str) -> Option<String> {
    let s = pasted.trim();
    if let Some(at) = s.find("code=") {
        let value = s[at + 5..].split(['&', '#']).next().unwrap_or_default();
        return (!value.is_empty()).then(|| dec(value));
    }
    (!s.is_empty() && !s.contains(char::is_whitespace) && !s.contains('/') || s.starts_with("4/")).then(|| s.to_string())
}

pub const HOST: &str = "oauth2.googleapis.com";

// Google's OAuth client and Jira sites share one kind of account: the server tells them apart.
pub fn account() -> Option<Account> {
    host::accounts().into_iter().find(|a| field(a, "host") == HOST)
}

pub fn field(account: &Account, name: &str) -> String {
    account.fields.iter().find(|(k, _)| k == name).map(|(_, v)| v.trim().to_string()).unwrap_or_default()
}

pub fn auth_url(account: &Account) -> String {
    format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=offline&prompt=consent",
        enc(&field(account, "login")),
        enc(REDIRECT),
        enc(SCOPES)
    )
}

fn token_request(account: &Account, form: &str) -> Result<(u16, Value), String> {
    let res = host::fetch(&Request {
        method: "POST".into(),
        url: TOKEN.into(),
        headers: vec![
            ("Content-Type".into(), "application/x-www-form-urlencoded".into()),
            ("Authorization".into(), format!("Basic {{{{base64:{0}.login:{0}.secret}}}}", account.id)),
        ],
        body: Some(form.into()),
    })?;
    Ok((res.status, serde_json::from_str(&res.body).unwrap_or_default()))
}

fn token_error(body: &Value) -> String {
    let code = body["error"].as_str().unwrap_or("?");
    let detail = body["error_description"].as_str().unwrap_or_default();
    match code {
        "invalid_client" => t!(
            "Google refuse l’ID ou le secret client du compte Google (Réglages › Extensions › Saisie de temps).",
            "Google refuses the client ID or secret of the Google account (Settings › Extensions › Time sheet)."
        ),
        "invalid_grant" => t!("Google refuse l’autorisation : elle a expiré ou a été révoquée. Reconnectez Google.", "Google refuses the authorization: it expired or was revoked. Reconnect Google."),
        _ => t!("Google : {code} {detail}", "Google: {code} {detail}").trim().to_string(),
    }
}

fn remember(body: &Value, now: u64) -> Option<String> {
    let token = body["access_token"].as_str()?.to_string();
    let expires = now + body["expires_in"].as_u64().unwrap_or(3600) * 1000;
    ACCESS.with(|a| *a.borrow_mut() = Some((token.clone(), expires)));
    Some(token)
}

pub fn forget() {
    ACCESS.with(|a| *a.borrow_mut() = None);
}

pub fn connect(account: &Account, pasted: &str, now: u64) -> Result<Saved, String> {
    let code = code_of(pasted).ok_or_else(|| t!("Collez l’adresse complète de la page où Google vous a renvoyé (elle contient « code= »).", "Paste the full address of the page Google sent you back to (it contains “code=”)."))?;
    let form = format!("grant_type=authorization_code&code={}&redirect_uri={}", enc(&code), enc(REDIRECT));
    let (status, body) = token_request(account, &form)?;
    if status != 200 {
        return Err(token_error(&body));
    }
    let refresh_token = body["refresh_token"]
        .as_str()
        .ok_or_else(|| {
            t!(
                "Google n’a pas donné de jeton de renouvellement : retirez l’accès de l’app sur myaccount.google.com › Sécurité, puis reconnectez Google.",
                "Google gave no refresh token: remove the app’s access in myaccount.google.com › Security, then reconnect Google."
            )
        })?
        .to_string();
    remember(&body, now);
    let email = get("https://www.googleapis.com/oauth2/v2/userinfo").ok().and_then(|u| u["email"].as_str().map(String::from));
    Ok(Saved { refresh_token, email })
}

// A made-up refresh token: Google answers invalid_grant when the client is right, invalid_client when it is wrong.
pub fn check(account: &Account) -> Result<String, String> {
    let fail = |title: (&str, &str), detail: (&str, &str), field: Option<&str>| {
        json!({ "title": { "en": title.0, "fr": title.1 }, "detail": { "en": detail.0, "fr": detail.1 }, "field": field }).to_string()
    };
    let (status, body) = token_request(account, "grant_type=refresh_token&refresh_token=check").map_err(|_| {
        fail(("Could not reach Google", "Impossible de joindre Google"), ("Check your connection, then test again.", "Vérifiez votre connexion, puis testez à nouveau."), None)
    })?;
    match body["error"].as_str() {
        Some("invalid_grant") => Ok(json!({ "text": { "en": "Google knows this client", "fr": "Google reconnaît ce client" }, "detail": { "en": "Connect your account in the extension's panel.", "fr": "Connectez votre compte dans le panneau de l’extension." } }).to_string()),
        Some("invalid_client") | Some("unauthorized_client") => Err(fail(
            ("Google refused this client id or secret", "Google refuse cet ID ou ce secret client"),
            ("Copy them from the OAuth client of type Desktop app in Google Cloud.", "Copiez-les depuis le client OAuth de type Application de bureau dans Google Cloud."),
            Some("secret"),
        )),
        _ => Err(t!("Google a répondu {status}.", "Google answered {status}.")),
    }
}

fn saved() -> Option<Saved> {
    host::state_get("google").and_then(|s| serde_json::from_str::<Saved>(&s).ok()).filter(|s| !s.refresh_token.is_empty())
}

fn access_token() -> Result<String, String> {
    let now = crate::now();
    if let Some(token) = ACCESS.with(|a| a.borrow().as_ref().filter(|(_, exp)| *exp > now + 60_000).map(|(t, _)| t.clone())) {
        return Ok(token);
    }
    let account = account().ok_or_else(|| t!("Ajoutez votre client Google dans Réglages › Extensions › Saisie de temps.", "Add your Google client in Settings › Extensions › Time sheet."))?;
    let saved = saved().ok_or_else(|| t!("Google n’est pas connecté (Paramètres › Google).", "Google is not connected (Settings › Google connection)."))?;
    let (status, body) = token_request(&account, &format!("grant_type=refresh_token&refresh_token={}", enc(&saved.refresh_token)))?;
    if status != 200 {
        return Err(token_error(&body));
    }
    remember(&body, now).ok_or_else(|| t!("Google n’a pas donné de jeton d’accès.", "Google gave no access token."))
}

fn call(method: &str, url: &str, body: Option<&Value>) -> Result<Value, String> {
    for attempt in 0..2 {
        let token = access_token()?;
        let mut headers = vec![("Authorization".to_string(), format!("Bearer {token}"))];
        if body.is_some() {
            headers.push(("Content-Type".into(), "application/json".into()));
        }
        let res = host::fetch(&Request { method: method.into(), url: url.into(), headers, body: body.map(Value::to_string) })?;
        if res.status == 401 && attempt == 0 {
            forget();
            continue;
        }
        let data: Value = serde_json::from_str(&res.body).unwrap_or_default();
        if !(200..300).contains(&res.status) {
            let message = data["error"]["message"].as_str().map(String::from).unwrap_or(format!("HTTP {}", res.status));
            return Err(t!("Google : {message}", "Google: {message}"));
        }
        return Ok(data);
    }
    Err(t!("Google refuse l’accès : reconnectez Google.", "Google refuses access: reconnect Google."))
}

pub fn get(url: &str) -> Result<Value, String> {
    call("GET", url, None)
}

pub fn post(url: &str, body: &Value) -> Result<Value, String> {
    call("POST", url, Some(body))
}

pub fn status() -> Value {
    let saved = saved();
    json!({ "hasSecret": account().is_some(), "connected": saved.is_some(), "email": saved.and_then(|s| s.email) })
}

pub fn events(from_ms: u64, to_ms: u64) -> Result<Vec<Value>, String> {
    let url = format!(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin={}&timeMax={}",
        enc(&dates::iso_time(from_ms)),
        enc(&dates::iso_time(to_ms))
    );
    Ok(get(&url)?["items"].as_array().cloned().unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_and_decodes() {
        assert_eq!(enc("detail!A1:Z5 é"), "detail%21A1%3AZ5%20%C3%A9");
        assert_eq!(dec("4%2F0Ab+c%zz"), "4/0Ab c%zz");
    }

    #[test]
    fn finds_the_code() {
        assert_eq!(code_of("http://127.0.0.1:47213/?code=4%2F0AbC&scope=x").as_deref(), Some("4/0AbC"));
        assert_eq!(code_of(" 4/0AbC ").as_deref(), Some("4/0AbC"));
        assert_eq!(code_of("http://127.0.0.1:47213/?error=access_denied"), None);
        assert_eq!(code_of(""), None);
    }
}
