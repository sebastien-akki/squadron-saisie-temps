use crate::format::{fr_number, is_person_recipient, normalize_mention, normalize_recipient, sort_subjects};
use crate::model::{AppConfig, Referentiel, SlackMessage, SlackPlan, SlackPostRef, TimeEntry};
use serde_json::{Value, json};
use squadron_extension_api::{Request, host};
use std::collections::BTreeMap;

struct Project {
    key: String,
    label: String,
    total: f64,
    subjects: Vec<(String, f64)>,
}

struct Client {
    name: String,
    total: f64,
    projects: Vec<Project>,
}

struct Channel {
    id: String,
    clients: Vec<Client>,
}

fn find<'a, T>(list: &'a mut Vec<T>, matches: impl Fn(&T) -> bool, make: impl FnOnce() -> T) -> &'a mut T {
    let i = list.iter().position(matches).unwrap_or_else(|| {
        list.push(make());
        list.len() - 1
    });
    &mut list[i]
}

pub fn build_plan(entries: &[TimeEntry], referentiel: &Referentiel, config: &AppConfig) -> SlackPlan {
    let by_code = |code: &str| referentiel.projects.iter().find(|p| p.project_code == code);
    let mapping = |code: &str| config.project_channels.iter().find(|m| m.project_code == code);
    let chiffrage = config.chiffrage_project_code.as_str();
    let mut channels: Vec<Channel> = vec![];
    let mut unrouted: Vec<String> = vec![];
    for e in entries {
        let total: f64 = e.days.iter().sum();
        if total <= 0.0 || e.project_code.is_empty() {
            continue;
        }
        let (client, key, label, channel) = if config.absence_project_codes.contains(&e.project_code) {
            let label = by_code(&e.project_code).map_or(e.project_code.clone(), |r| r.project.clone());
            (config.absence_client_label.clone(), e.project_code.clone(), label, config.absence_channel_id.clone())
        } else if !chiffrage.is_empty() && e.project_code == chiffrage {
            let target = e.chiffrage_for_project_code.as_deref();
            let target_ref = target.and_then(by_code);
            let (ch_ref, ch_map) = (by_code(chiffrage), mapping(chiffrage));
            let client = target_ref.or(ch_ref).map_or(chiffrage.to_string(), |r| r.client.clone());
            let label = ch_map.and_then(|m| m.project_label.clone()).or(ch_ref.map(|r| r.project.clone())).unwrap_or("Chiffrage".into());
            let channel = target.and_then(mapping).or(ch_map).map(|m| m.channel_id.clone()).unwrap_or_default();
            (client, chiffrage.to_string(), label, channel)
        } else {
            let (r, m) = (by_code(&e.project_code), mapping(&e.project_code));
            let client = m.and_then(|m| m.client_label.clone()).or(r.map(|r| r.client.clone())).unwrap_or("?".into());
            let label = m.and_then(|m| m.project_label.clone()).or(r.map(|r| r.project.clone())).unwrap_or(e.project_code.clone());
            (client, e.project_code.clone(), label, m.map(|m| m.channel_id.clone()).unwrap_or_default())
        };
        if channel.is_empty() {
            if !unrouted.contains(&e.project_code) {
                unrouted.push(e.project_code.clone());
            }
            continue;
        }
        let ch = find(&mut channels, |c| c.id == channel, || Channel { id: channel.clone(), clients: vec![] });
        let cl = find(&mut ch.clients, |c| c.name == client, || Client { name: client.clone(), total: 0.0, projects: vec![] });
        cl.total += total;
        let pr = find(&mut cl.projects, |p| p.key == key, || Project { key: key.clone(), label, total: 0.0, subjects: vec![] });
        pr.total += total;
        let subject = if e.subject.is_empty() { "(sans sujet)".to_string() } else { e.subject.clone() };
        find(&mut pr.subjects, |s| s.0 == subject, || (subject.clone(), 0.0)).1 += total;
    }
    let mention = normalize_mention(&config.slack.default_mention);
    let messages = channels
        .into_iter()
        .map(|ch| {
            let dest = config.channels.iter().find(|c| c.id == ch.id);
            let intro = dest.map_or(String::new(), |d| d.intro.replace("{mention}", &mention));
            let (blocks, text) = render(&ch, &intro);
            let mut recipients: Vec<String> = vec![];
            for r in dest.map(|d| d.recipients.as_slice()).unwrap_or_default() {
                let r = normalize_recipient(r);
                if !r.is_empty() && !recipients.contains(&r) {
                    recipients.push(r);
                }
            }
            SlackMessage { channel_id: ch.id, recipients, intro, blocks, text }
        })
        .collect();
    SlackPlan { messages, unrouted, warnings: vec![] }
}

fn render(ch: &Channel, intro: &str) -> (Value, String) {
    let txt = |text: &str, style: Option<Value>| match style {
        Some(s) => json!({ "type": "text", "text": text, "style": s }),
        None => json!({ "type": "text", "text": text }),
    };
    let sec = |elements: Vec<Value>| json!({ "type": "rich_text_section", "elements": elements });
    let blank = || sec(vec![txt("\n", None)]);
    let mut blocks = vec![];
    let mut lines: Vec<String> = vec![];
    if !intro.is_empty() {
        blocks.push(json!({ "type": "section", "text": { "type": "mrkdwn", "text": intro } }));
        lines.extend([intro.to_string(), String::new()]);
    }
    let mut rich = vec![];
    for (ci, client) in ch.clients.iter().enumerate() {
        let head = format!("{} => {}", client.name, fr_number(client.total));
        rich.push(sec(vec![txt(&head, Some(json!({ "code": true })))]));
        rich.push(blank());
        lines.extend([head, String::new()]);
        for p in &client.projects {
            let head = format!("{} => {}", p.label, fr_number(p.total));
            rich.push(sec(vec![txt(&head, Some(json!({ "bold": true, "italic": true, "underline": true })))]));
            lines.push(head);
            let subjects = sort_subjects(p.subjects.iter().collect(), |s| s.0.as_str());
            rich.push(json!({ "type": "rich_text_list", "style": "bullet", "elements": subjects.iter().map(|s| sec(vec![txt(&format!("{} => {}", s.0, fr_number(s.1)), None)])).collect::<Vec<_>>() }));
            lines.extend(subjects.iter().map(|s| format!("• {} => {}", s.0, fr_number(s.1))));
            rich.push(blank());
            lines.push(String::new());
        }
        if ci + 1 < ch.clients.len() {
            rich.push(blank());
            lines.push(String::new());
        }
    }
    blocks.push(json!({ "type": "rich_text", "elements": rich }));
    let mut text = lines.join("\n");
    while text.contains("\n\n\n") {
        text = text.replace("\n\n\n", "\n\n");
    }
    (Value::Array(blocks), text.trim().to_string())
}

const FATAL: [&str; 5] = ["not_authed", "invalid_auth", "account_inactive", "token_revoked", "token_expired"];

fn explain(error: &str, needed: Option<&str>) -> String {
    if error == "missing_scope" {
        let scope = needed.map(|n| t!(" « {n} »", " “{n}”")).unwrap_or_default();
        return t!(
            "portée manquante{scope} — ajoutez-la dans les User Token Scopes de votre app Slack, puis réinstallez-la (missing_scope)",
            "missing scope{scope} — add it to the User Token Scopes of your Slack app, then reinstall the app (missing_scope)"
        );
    }
    let label = match error {
        "not_authed" => t!("jeton absent", "no token"),
        "invalid_auth" => t!("jeton invalide", "invalid token"),
        "account_inactive" => t!("compte désactivé", "account deactivated"),
        "token_revoked" => t!("jeton révoqué", "token revoked"),
        "token_expired" => t!("jeton expiré", "token expired"),
        "not_in_channel" => t!("vous n’êtes pas membre de ce canal", "you are not a member of this channel"),
        "channel_not_found" => t!("canal introuvable — ID erroné, ou canal privé dont vous n’êtes pas membre", "channel not found — wrong ID, or a private channel you are not a member of"),
        "user_not_found" => t!("personne introuvable — ID erroné", "person not found — wrong ID"),
        "cannot_dm_bot" => t!("impossible d’écrire en privé à un bot", "a bot cannot get a direct message"),
        "is_archived" => t!("canal archivé", "channel archived"),
        "ratelimited" => t!("trop de requêtes — réessayez dans une minute", "too many requests — try again in a minute"),
        "edit_window_closed" => t!("message trop ancien pour être modifié — réglage de l’espace de travail", "message too old to be edited — a workspace setting"),
        _ => return error.to_string(),
    };
    format!("{label} ({error})")
}

pub struct SlackError(pub String, pub String);

impl From<SlackError> for String {
    fn from(e: SlackError) -> String {
        e.1
    }
}

fn api(method: &str, body: Value) -> Result<Value, SlackError> {
    let res = host::fetch(&Request {
        method: "POST".into(),
        url: format!("https://slack.com/api/{method}"),
        headers: vec![
            ("Content-Type".into(), "application/json; charset=utf-8".into()),
            ("Authorization".into(), "Bearer {{slack-token}}".into()),
        ],
        body: Some(body.to_string()),
    })
    .map_err(|e| SlackError("network".into(), e))?;
    let data: Value = serde_json::from_str(&res.body).unwrap_or_default();
    if data["ok"].as_bool() == Some(true) {
        return Ok(data);
    }
    match data["error"].as_str() {
        Some(code) => {
            let why = explain(code, data["needed"].as_str());
            Err(SlackError(code.into(), t!("Slack : {why}", "Slack: {why}")))
        }
        None => Err(SlackError("http".into(), format!("Slack HTTP {}", res.status))),
    }
}

fn open_dm(user: &str) -> Result<String, SlackError> {
    let r = api("conversations.open", json!({ "users": user }))?;
    r["channel"]["id"].as_str().map(String::from).ok_or_else(|| SlackError("no_dm".into(), t!("Slack : conversation privée introuvable", "Slack: direct message conversation not found")))
}

fn publish(msg: &SlackMessage, recipient: &str, prev: Option<&SlackPostRef>) -> Result<(SlackPostRef, bool), SlackError> {
    if let Some(prev) = prev {
        match api("chat.update", json!({ "channel": prev.channel, "ts": prev.ts, "text": msg.text, "blocks": msg.blocks })) {
            Ok(_) => return Ok((prev.clone(), true)),
            Err(e) if e.0 == "message_not_found" => {}
            Err(e) => return Err(e),
        }
    }
    let channel = if is_person_recipient(recipient) { open_dm(recipient)? } else { recipient.to_string() };
    let r = api("chat.postMessage", json!({ "channel": channel, "text": msg.text, "blocks": msg.blocks, "unfurl_links": false }))?;
    let posted = SlackPostRef { channel: r["channel"].as_str().map_or(channel, String::from), ts: r["ts"].as_str().unwrap_or_default().into() };
    Ok((posted, false))
}

pub type Posts = BTreeMap<String, BTreeMap<String, SlackPostRef>>;

pub struct PostResult {
    pub posted: usize,
    pub updated: usize,
    pub channels: Vec<String>,
    pub errors: Vec<String>,
}

// `save` runs after each post, so a later failure never loses a message already sent.
pub fn post(plan: &SlackPlan, only: Option<&BTreeMap<String, Vec<String>>>, existing: &Posts, mut save: impl FnMut(&str, &str, &SlackPostRef) -> Result<(), String>) -> Result<PostResult, String> {
    if plan.messages.is_empty() {
        return Err(t!("Aucun message à publier pour cette semaine.", "No message to post for this week."));
    }
    let chosen = |m: &SlackMessage| -> Vec<String> {
        match only {
            Some(o) => m.recipients.iter().filter(|r| o.get(&m.channel_id).is_some_and(|l| l.contains(r))).cloned().collect(),
            None => m.recipients.clone(),
        }
    };
    if plan.messages.iter().all(|m| chosen(m).is_empty()) {
        return Err(t!("Aucun destinataire sélectionné.", "No recipient selected."));
    }
    let mut out = PostResult { posted: 0, updated: 0, channels: vec![], errors: vec![] };
    for msg in &plan.messages {
        let mut served = 0;
        for to in chosen(msg) {
            match publish(msg, &to, existing.get(&msg.channel_id).and_then(|m| m.get(&to))) {
                Ok((_, true)) => out.updated += 1,
                Ok((posted, false)) => {
                    save(&msg.channel_id, &to, &posted)?;
                    out.posted += 1;
                }
                Err(e) if FATAL.contains(&e.0.as_str()) || e.0 == "network" || e.0 == "http" => return Err(e.into()),
                Err(e) => {
                    let (dest, why) = (&msg.channel_id, &e.1);
                    out.errors.push(t!("{dest} → {to} : {why}", "{dest} → {to}: {why}"));
                    continue;
                }
            }
            served += 1;
        }
        if served > 0 {
            out.channels.push(msg.channel_id.clone());
        }
    }
    Ok(out)
}

pub fn test_token() -> Result<Value, String> {
    let r = api("auth.test", json!({}))?;
    Ok(json!({ "ok": true, "user": r["user"], "team": r["team"] }))
}

pub fn test_recipient(recipient: &str) -> Result<Value, String> {
    let to = normalize_recipient(recipient);
    if to.is_empty() {
        return Err(t!("Aucun destinataire renseigné.", "No recipient filled in."));
    }
    if is_person_recipient(&to) {
        open_dm(&to)?;
        return Ok(json!({ "ok": true, "dm": true }));
    }
    api("chat.postMessage", json!({ "channel": to, "text": "✅ Test de connexion depuis « Saisie de temps »." }))?;
    Ok(json!({ "ok": true, "dm": false }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ProjectChannelMap, ProjectRef, SlackChannelDest};

    fn entry(code: &str, subject: &str, total: f64, target: Option<&str>) -> TimeEntry {
        TimeEntry { id: subject.into(), week_start: "2026-11-16".into(), project_code: code.into(), subject: subject.into(), chiffrage_for_project_code: target.map(String::from), days: [total, 0.0, 0.0, 0.0, 0.0] }
    }

    fn setup() -> (Referentiel, AppConfig) {
        let p = |client: &str, project: &str, code: &str| ProjectRef { client: client.into(), project: project.into(), project_code: code.into(), ..Default::default() };
        let referentiel = Referentiel { fetched_at: None, projects: vec![p("Maison Bléo", "TMA", "BLE.TMA.25"), p("Lumen", "Chiffrage", "LUM.CHI.23"), p("Fondation Arpège", "Site Drupal 11", "ARP.WEB.25"), p("Divers / Absences", "RTT", "LUM.RTT.22")] };
        let map = |code: &str, channel: &str| ProjectChannelMap { project_code: code.into(), channel_id: channel.into(), ..Default::default() };
        let config = AppConfig {
            project_channels: vec![map("BLE.TMA.25", "km"), ProjectChannelMap { project_label: Some("Chiffrages".into()), ..map("LUM.CHI.23", "autres") }],
            channels: vec![SlackChannelDest { id: "km".into(), recipients: vec!["<#C0123ABC|tma>".into(), "C0123ABC".into(), "U7654321".into()], intro: "Hello {mention}".into() }],
            slack: crate::model::SlackSettings { default_mention: "U1234567".into() },
            absence_channel_id: "autres".into(),
            chiffrage_project_code: "LUM.CHI.23".into(),
            absence_project_codes: vec!["LUM.RTT.22".into()],
            ..AppConfig::default()
        };
        (referentiel, config)
    }

    #[test]
    fn routes_estimates_with_their_project_and_absences_apart() {
        let (r, c) = setup();
        let entries = [entry("BLE.TMA.25", "RM-12", 0.25, None), entry("BLE.TMA.25", "Réunion", 0.125, None), entry("LUM.CHI.23", "Devis", 0.1, Some("BLE.TMA.25")), entry("ARP.WEB.25", "x", 0.5, None), entry("LUM.RTT.22", "", 1.0, None), entry("BLE.TMA.25", "RM-12", 0.25, None)];
        let plan = build_plan(&entries, &r, &c);
        assert_eq!(plan.unrouted, ["ARP.WEB.25"]);
        let ids: Vec<&str> = plan.messages.iter().map(|m| m.channel_id.as_str()).collect();
        assert_eq!(ids, ["km", "autres"]);
        let km = &plan.messages[0];
        assert_eq!(km.recipients, ["C0123ABC", "U7654321"]);
        assert_eq!(km.intro, "Hello <@U1234567>");
        assert_eq!(km.text, "Hello <@U1234567>\n\nMaison Bléo => 0,725\n\nTMA => 0,625\n• Réunion => 0,125\n• RM-12 => 0,5\n\nChiffrages => 0,1\n• Devis => 0,1");
        assert_eq!(plan.messages[1].text, "Divers / Absences => 1\n\nRTT => 1\n• (sans sujet) => 1");
    }

    #[test]
    fn blocks_follow_slack_rich_text() {
        let (r, c) = setup();
        let plan = build_plan(&[entry("BLE.TMA.25", "RM-1", 0.5, None)], &r, &c);
        let blocks = &plan.messages[0].blocks;
        assert_eq!(blocks[0]["type"], "section");
        assert_eq!(blocks[1]["elements"][0]["elements"][0]["style"]["code"], true);
        assert_eq!(blocks[1]["elements"][3]["type"], "rich_text_list");
    }

    #[test]
    fn errors_read_in_french() {
        crate::EN.with(|e| e.set(false));
        assert_eq!(explain("invalid_auth", None), "jeton invalide (invalid_auth)");
        assert!(explain("missing_scope", Some("im:write")).contains("« im:write »"));
        assert_eq!(explain("weird", None), "weird");
    }

    #[test]
    fn errors_read_in_english() {
        crate::EN.with(|e| e.set(true));
        assert_eq!(explain("invalid_auth", None), "invalid token (invalid_auth)");
        assert!(explain("missing_scope", Some("im:write")).contains("“im:write”"));
        assert_eq!(explain("weird", None), "weird");
    }
}
