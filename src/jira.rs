use crate::dates;
use crate::format;
use crate::google;
use crate::model::TimeEntry;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use squadron_extension_api::{Account, Request, host};
use std::collections::BTreeMap;

// What Jira already has, by "<entry id>:<day index>", so that a later send updates instead of adding.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Sent {
    pub account: String,
    pub key: String,
    pub id: String,
    pub seconds: u64,
    pub week: String,
    pub date: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub slot: String,
    pub key: String,
    pub date: String,
    pub seconds: u64,
    pub status: String,
}

pub fn seconds(days: f64, hours_per_day: f64) -> u64 {
    (days * hours_per_day * 3600.0 / 60.0).round().max(0.0) as u64 * 60
}

// One worklog per ticket and day: new, changed, already in Jira, or to remove because the day was emptied.
pub fn plan(entries: &[TimeEntry], week: &str, sent: &BTreeMap<String, Sent>, hours_per_day: f64) -> Vec<Item> {
    let days = dates::week_dates(week);
    let mut out = Vec::new();
    let mut seen = Vec::new();
    for e in entries.iter().filter(|e| e.week_start == week) {
        let Some(key) = format::jira_key(&e.subject) else { continue };
        for (i, d) in e.days.iter().enumerate() {
            let slot = format!("{}:{i}", e.id);
            let secs = seconds(*d, hours_per_day);
            let before = sent.get(&slot);
            let status = match (secs, before) {
                (0, None) => continue,
                (0, Some(_)) => "removed",
                (_, None) => "new",
                (s, Some(b)) if b.seconds == s && b.key == key => "sent",
                _ => "changed",
            };
            seen.push(slot.clone());
            out.push(Item { slot, key: key.clone(), date: days.get(i).cloned().unwrap_or_default(), seconds: secs, status: status.into() });
        }
    }
    for (slot, s) in sent.iter().filter(|(slot, s)| s.week == week && !seen.contains(slot)) {
        out.push(Item { slot: slot.clone(), key: s.key.clone(), date: s.date.clone(), seconds: 0, status: "removed".into() });
    }
    out.sort_by(|a, b| (&a.key, &a.date).cmp(&(&b.key, &b.date)));
    out
}

pub fn started(date: &str) -> String {
    format!("{date}T09:00:00.000+0000")
}

pub fn accounts() -> Vec<Account> {
    host::accounts().into_iter().filter(|a| google::field(a, "host") != google::HOST).collect()
}

fn call(account: &Account, method: &str, path: &str, body: Option<Value>) -> Result<(u16, Value), String> {
    let r = host::fetch(&Request {
        method: method.into(),
        url: format!("https://{}/rest/api/3/{path}", google::field(account, "host")),
        headers: vec![
            ("Authorization".into(), format!("Basic {{{{base64:{0}.login:{0}.secret}}}}", account.id)),
            ("Content-Type".into(), "application/json".into()),
            ("Accept".into(), "application/json".into()),
        ],
        body: body.map(|b| b.to_string()),
    })?;
    Ok((r.status, serde_json::from_str(&r.body).unwrap_or_default()))
}

fn why(status: u16, body: &Value) -> String {
    let messages: Vec<String> = body["errorMessages"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect();
    if messages.is_empty() { format!("Jira {status}") } else { format!("Jira {status}: {}", messages.join(" ")) }
}

// The site of a project key is the first account that can read the ticket, then remembered.
fn site<'a>(accounts: &'a [Account], key: &str, sites: &mut BTreeMap<String, String>) -> Result<&'a Account, String> {
    let prefix = key.split('-').next().unwrap_or_default().to_string();
    if let Some(a) = sites.get(&prefix).and_then(|id| accounts.iter().find(|a| &a.id == id)) {
        return Ok(a);
    }
    for a in accounts {
        if let Ok((200, _)) = call(a, "GET", &format!("issue/{key}?fields=summary"), None) {
            sites.insert(prefix, a.id.clone());
            return Ok(a);
        }
    }
    Err(t!("{key} introuvable sur vos sites Jira", "{key} not found on your Jira sites"))
}

pub struct Outcome {
    pub posted: usize,
    pub updated: usize,
    pub deleted: usize,
    pub errors: Vec<String>,
}

pub fn send(items: &[Item], week: &str, sent: &mut BTreeMap<String, Sent>, sites: &mut BTreeMap<String, String>) -> Outcome {
    let accounts = accounts();
    let mut out = Outcome { posted: 0, updated: 0, deleted: 0, errors: Vec::new() };
    for item in items.iter().filter(|i| i.status != "sent") {
        let before = sent.get(&item.slot).cloned();
        let result = (|| -> Result<(), String> {
            if let Some(b) = before.as_ref().filter(|b| item.status == "removed" || b.key != item.key) {
                let a = accounts.iter().find(|a| a.id == b.account).ok_or_else(|| t!("compte Jira retiré", "Jira account removed"))?;
                let (status, body) = call(a, "DELETE", &format!("issue/{}/worklog/{}", b.key, b.id), None)?;
                if status != 204 && status != 404 {
                    return Err(why(status, &body));
                }
                sent.remove(&item.slot);
                if item.status == "removed" {
                    out.deleted += 1;
                    return Ok(());
                }
            }
            let body = json!({ "started": started(&item.date), "timeSpentSeconds": item.seconds });
            match sent.get(&item.slot).cloned() {
                Some(b) => {
                    let a = accounts.iter().find(|a| a.id == b.account).ok_or_else(|| t!("compte Jira retiré", "Jira account removed"))?;
                    let (status, reply) = call(a, "PUT", &format!("issue/{}/worklog/{}", b.key, b.id), Some(body))?;
                    if status != 200 {
                        return Err(why(status, &reply));
                    }
                    sent.insert(item.slot.clone(), Sent { seconds: item.seconds, ..b });
                    out.updated += 1;
                }
                None => {
                    let a = site(&accounts, &item.key, sites)?;
                    let (status, reply) = call(a, "POST", &format!("issue/{}/worklog", item.key), Some(body))?;
                    if status != 201 {
                        return Err(why(status, &reply));
                    }
                    let id = reply["id"].as_str().unwrap_or_default().to_string();
                    sent.insert(item.slot.clone(), Sent { account: a.id.clone(), key: item.key.clone(), id, seconds: item.seconds, week: week.into(), date: item.date.clone() });
                    out.posted += 1;
                }
            }
            Ok(())
        })();
        if let Err(e) = result {
            out.errors.push(format!("{} {}: {e}", item.key, item.date));
        }
    }
    out
}

pub fn check(account: &Account) -> Result<String, String> {
    let (status, body) = call(account, "GET", "myself", None)?;
    match status {
        200 => Ok(json!({ "text": { "en": format!("Connected as {}", body["displayName"].as_str().unwrap_or("?")), "fr": format!("Connecté en tant que {}", body["displayName"].as_str().unwrap_or("?")) }, "detail": { "en": "Jira site", "fr": "Site Jira" } }).to_string()),
        401 | 403 => Err(json!({ "title": { "en": "Jira refused this email and token", "fr": "Jira refuse cet e-mail et ce jeton" }, "detail": { "en": "Use your Atlassian email and an API token from id.atlassian.com.", "fr": "Indiquez votre e-mail Atlassian et un jeton d’API créé sur id.atlassian.com." }, "field": "secret" }).to_string()),
        404 => Err(json!({ "title": { "en": "No Jira site at this address", "fr": "Aucun site Jira à cette adresse" }, "field": "host" }).to_string()),
        s => Err(format!("Jira answered {s}.")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, subject: &str, days: [f64; 5]) -> TimeEntry {
        TimeEntry { id: id.into(), week_start: "2026-11-23".into(), project_code: "P".into(), subject: subject.into(), chiffrage_for_project_code: None, days }
    }

    fn sent(key: &str, seconds: u64, date: &str) -> Sent {
        Sent { account: "a".into(), key: key.into(), id: "100".into(), seconds, week: "2026-11-23".into(), date: date.into() }
    }

    #[test]
    fn days_become_seconds_on_whole_minutes() {
        assert_eq!(seconds(0.5, 7.0), 12_600);
        assert_eq!(seconds(0.125, 7.0), 3_180);
        assert_eq!(seconds(0.0, 7.0), 0);
    }

    #[test]
    fn plan_per_ticket_and_day() {
        let entries = [entry("e1", "RING-128", [0.5, 0.0, 0.25, 0.0, 0.0]), entry("e2", "Réunion client", [1.0, 0.0, 0.0, 0.0, 0.0])];
        let mut done = BTreeMap::new();
        done.insert("e1:0".to_string(), sent("RING-128", 12_600, "2026-11-23"));
        done.insert("e1:1".to_string(), sent("RING-128", 3_600, "2026-11-24"));
        done.insert("gone:4".to_string(), sent("RING-9", 3_600, "2026-11-27"));
        let p = plan(&entries, "2026-11-23", &done, 7.0);
        let got: Vec<(&str, &str, &str, u64)> = p.iter().map(|i| (i.key.as_str(), i.date.as_str(), i.status.as_str(), i.seconds)).collect();
        assert_eq!(got, [("RING-128", "2026-11-23", "sent", 12_600), ("RING-128", "2026-11-24", "removed", 0), ("RING-128", "2026-11-25", "new", 6_300), ("RING-9", "2026-11-27", "removed", 0)]);
    }

    #[test]
    fn a_changed_amount_is_an_update() {
        let entries = [entry("e1", "ring-128", [0.75, 0.0, 0.0, 0.0, 0.0])];
        let mut done = BTreeMap::new();
        done.insert("e1:0".to_string(), sent("RING-128", 12_600, "2026-11-23"));
        assert_eq!(plan(&entries, "2026-11-23", &done, 7.0)[0].status, "changed");
        assert_eq!(started("2026-11-23"), "2026-11-23T09:00:00.000+0000");
    }
}
