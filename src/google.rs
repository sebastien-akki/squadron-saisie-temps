use crate::dates;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use squadron_extension_api::{Account, Request, host};
use std::cell::RefCell;

const SCOPES: &str = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.readonly";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
pub const HOST: &str = "oauth2.googleapis.com";
const CODE: &str = "code";
const REFRESH: &str = "refresh-token";

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Saved {
    email: Option<String>,
    redirect: Option<String>,
}

// An account's fields only go to its own host, oauth2.googleapis.com: the access token cannot be a captured field and lives in memory only.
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

// Google's OAuth client and Jira sites share one kind of account: the server tells them apart.
pub fn account() -> Option<Account> {
    host::accounts().into_iter().find(|a| field(a, "host") == HOST)
}

pub fn field(account: &Account, name: &str) -> String {
    account.fields.iter().find(|(k, _)| k == name).map(|(_, v)| v.trim().to_string()).unwrap_or_default()
}

fn saved() -> Saved {
    host::state_get("google").and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save(s: &Saved) {
    host::state_set("google", Some(&serde_json::to_string(s).unwrap_or_default()));
}

// 0.4.0 kept the refresh token in the state: it goes, and the user signs in once more.
pub fn drop_old_token() {
    if host::state_get("google").is_some_and(|s| s.contains("refreshToken")) {
        save(&Saved { email: saved().email, redirect: None });
    }
}

fn signed_in(account: &Account) -> bool {
    host::account_secrets(&account.id).is_ok_and(|s| s.iter().any(|f| f == REFRESH))
}

fn client_auth(account: &Account) -> (String, String) {
    ("Authorization".into(), format!("Basic {{{{base64:{0}.login:{0}.secret}}}}", account.id))
}

fn token_request(account: &Account, form: String) -> Result<(u16, Value), String> {
    let request = Request {
        method: "POST".into(),
        url: TOKEN.into(),
        headers: vec![("Content-Type".into(), "application/x-www-form-urlencoded".into()), client_auth(account)],
        body: Some(form),
    };
    let res = host::fetch_capture(&request, &account.id, &[("refresh_token".into(), REFRESH.into())])?;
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
        "invalid_grant" => t!("Google refuse l’autorisation : elle a expiré ou a été révoquée. Reconnectez Google.", "Google refuses the authorization: it expired or was revoked. Sign in to Google again."),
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

// No Google account yet: the form opens prefilled, and `account.form` signs in once it is saved.
pub fn sign_in() -> Result<Value, String> {
    let Some(account) = account() else {
        host::open_account(None, &json!({ "host": HOST }).to_string())?;
        return Ok(json!({ "form": true }));
    };
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={{{{redirect}}}}&state={{{{state}}}}&response_type=code&scope={}&access_type=offline&prompt=consent",
        enc(&field(&account, "login")),
        enc(SCOPES)
    );
    let redirect = host::authorize(&account.id, &url, CODE)?;
    save(&Saved { email: saved().email, redirect: Some(redirect) });
    Ok(json!({ "waiting": true }))
}

pub fn on_form(account_id: &str) -> Result<(), String> {
    match account().filter(|a| a.id == account_id) {
        Some(a) if !signed_in(&a) => sign_in().map(|_| ()),
        _ => Ok(()),
    }
}

pub fn on_authorized(account_id: &str, now: u64) -> Result<(), String> {
    let account = account().filter(|a| a.id == account_id).ok_or_else(|| t!("Le compte Google a disparu.", "The Google account is gone."))?;
    let redirect = saved().redirect.ok_or_else(|| t!("Connexion Google interrompue : recommencez.", "Google sign-in interrupted: start again."))?;
    let form = format!("grant_type=authorization_code&code={{{{{}.{CODE}}}}}&redirect_uri={}", account.id, enc(&redirect));
    let answer = token_request(&account, form);
    let _ = host::forget(&account.id, CODE);
    let (status, body) = answer?;
    if status != 200 {
        return Err(token_error(&body));
    }
    if !signed_in(&account) {
        return Err(t!(
            "Google n’a pas donné de jeton de renouvellement : retirez l’accès de l’app sur myaccount.google.com › Sécurité, puis reconnectez Google.",
            "Google gave no refresh token: remove the app’s access in myaccount.google.com › Security, then sign in again."
        ));
    }
    remember(&body, now);
    let email = get("https://www.googleapis.com/oauth2/v2/userinfo").ok().and_then(|u| u["email"].as_str().map(String::from));
    save(&Saved { email, redirect: None });
    Ok(())
}

pub fn disconnect() -> Value {
    if let Some(a) = account() {
        let _ = host::forget(&a.id, REFRESH);
    }
    forget();
    save(&Saved::default());
    status()
}

// A made-up refresh token: Google answers invalid_grant when the client is right, invalid_client when it is wrong.
pub fn check(account: &Account) -> Result<String, String> {
    let fail = |title: (&str, &str), detail: (&str, &str), field: Option<&str>| {
        json!({ "title": { "en": title.0, "fr": title.1 }, "detail": { "en": detail.0, "fr": detail.1 }, "field": field }).to_string()
    };
    let unreachable = || fail(("Could not reach Google", "Impossible de joindre Google"), ("Check your connection, then test again.", "Vérifiez votre connexion, puis testez à nouveau."), None);
    let res = host::fetch(&Request {
        method: "POST".into(),
        url: TOKEN.into(),
        headers: vec![("Content-Type".into(), "application/x-www-form-urlencoded".into()), client_auth(account)],
        body: Some("grant_type=refresh_token&refresh_token=check".into()),
    })
    .map_err(|_| unreachable())?;
    let body: Value = serde_json::from_str(&res.body).unwrap_or_default();
    let status = res.status;
    match body["error"].as_str() {
        Some("invalid_grant") => Ok(json!({ "text": { "en": "Google knows this client", "fr": "Google reconnaît ce client" }, "detail": { "en": "Then sign in from the Settings tab of Time sheet.", "fr": "Connectez-vous ensuite depuis l’onglet Réglages de Saisie de temps." } }).to_string()),
        Some("invalid_client") | Some("unauthorized_client") => Err(fail(
            ("Google refused this client id or secret", "Google refuse cet ID ou ce secret client"),
            ("Copy them from the OAuth client of type Desktop app in Google Cloud.", "Copiez-les depuis le client OAuth de type Application de bureau dans Google Cloud."),
            Some("secret"),
        )),
        _ => Err(t!("Google a répondu {status}.", "Google answered {status}.")),
    }
}

fn access_token() -> Result<String, String> {
    let now = crate::now();
    if let Some(token) = ACCESS.with(|a| a.borrow().as_ref().filter(|(_, exp)| *exp > now + 60_000).map(|(t, _)| t.clone())) {
        return Ok(token);
    }
    let account = account().ok_or_else(|| t!("Ajoutez votre client Google dans Réglages › Extensions › Saisie de temps.", "Add your Google client in Settings › Extensions › Time sheet."))?;
    if !signed_in(&account) {
        return Err(t!("Google n’est pas connecté (Réglages › Connexion Google).", "Google is not connected (Settings › Google connection)."));
    }
    let (status, body) = token_request(&account, format!("grant_type=refresh_token&refresh_token={{{{{}.{REFRESH}}}}}", account.id))?;
    if status == 400 && body["error"] == "invalid_grant" {
        let _ = host::forget(&account.id, REFRESH);
    }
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
    Err(t!("Google refuse l’accès : reconnectez Google.", "Google refuses access: sign in to Google again."))
}

pub fn get(url: &str) -> Result<Value, String> {
    call("GET", url, None)
}

pub fn post(url: &str, body: &Value) -> Result<Value, String> {
    call("POST", url, Some(body))
}

pub fn status() -> Value {
    let account = account();
    let connected = account.as_ref().is_some_and(signed_in);
    json!({ "hasSecret": account.is_some(), "connected": connected, "email": if connected { saved().email } else { None } })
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
    fn encodes() {
        assert_eq!(enc("detail!A1:Z5 é"), "detail%21A1%3AZ5%20%C3%A9");
    }
}
