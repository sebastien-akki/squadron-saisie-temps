macro_rules! t {
    ($fr:literal, $en:literal) => {
        if crate::en() { format!($en) } else { format!($fr) }
    };
}

mod agents;
mod dates;
mod format;
mod google;
mod jira;
mod meetings;
mod model;
mod sheets;
mod slack;
mod tools;

use model::{AppConfig, Referentiel, TimeEntry, TimerState, TimerStopResult};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use squadron_extension_api::{Account, Agent, Extension, host, squadron_extension};
use std::cell::Cell;
use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

struct SaisieTemps;

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn get<T: DeserializeOwned>(key: &str) -> Option<T> {
    host::state_get(key).and_then(|s| serde_json::from_str(&s).ok())
}

fn put<T: Serialize>(key: &str, value: &T) -> Result<(), String> {
    let saved = serde_json::to_string(value).map_err(|e| e.to_string())?;
    host::state_set(key, Some(&saved));
    // Read back, so that a write Squadron refused never passes for saved.
    if host::state_get(key).as_deref() != Some(saved.as_str()) {
        return Err(t!("Non enregistré : l’espace de 1 Mo que Squadron garde pour Saisie de temps est plein.", "Not saved: the 1 MB Squadron keeps for Time sheet is full."));
    }
    Ok(())
}

fn config() -> AppConfig {
    get("config").unwrap_or_default()
}

fn referentiel() -> Referentiel {
    get("referentiel").unwrap_or_default()
}

// The WebAssembly has no time zone: the panel gives its offset with each call.
fn offset() -> i64 {
    get("tz").unwrap_or(60)
}

fn today() -> i64 {
    dates::local(now(), offset()).0
}

thread_local! {
    static COUNTER: Cell<u64> = const { Cell::new(0) };
}

#[cfg(not(test))]
pub fn en() -> bool {
    host::lang() != "fr"
}

#[cfg(test)]
thread_local! {
    pub static EN: Cell<bool> = const { Cell::new(false) };
}

#[cfg(test)]
pub fn en() -> bool {
    EN.with(Cell::get)
}

// No randomness in the WebAssembly: an id is the time and a counter.
fn new_id() -> String {
    let n = COUNTER.with(|c| {
        c.set(c.get() + 1);
        c.get()
    });
    format!("{:x}-{n:x}", now())
}

fn year(week: &str) -> String {
    week.get(..4).unwrap_or("0000").to_string()
}

fn years() -> Vec<String> {
    get("years").unwrap_or_default()
}

fn year_entries(year: &str) -> Vec<TimeEntry> {
    get(&format!("entries:{year}")).unwrap_or_default()
}

fn save_year(year: &str, list: &[TimeEntry]) -> Result<(), String> {
    put(&format!("entries:{year}"), &list)?;
    let mut known = years();
    if !known.iter().any(|y| y == year) {
        known.push(year.to_string());
        known.sort();
        put("years", &known)?;
    }
    Ok(())
}

fn week_entries(week: &str) -> Vec<TimeEntry> {
    year_entries(&year(week)).into_iter().filter(|e| e.week_start == week).collect()
}

fn all_entries() -> Vec<TimeEntry> {
    years().iter().flat_map(|y| year_entries(y)).collect()
}

fn upsert(entry: TimeEntry, base: Option<TimeEntry>) -> Result<TimeEntry, String> {
    if dates::parse(&entry.week_start).is_none() {
        let week = &entry.week_start;
        return Err(t!("Semaine invalide : {week}.", "Invalid week: {week}."));
    }
    let y = year(&entry.week_start);
    let mut list = year_entries(&y);
    let saved = save_row(&mut list, entry, base.as_ref());
    save_year(&y, &list)?;
    Ok(saved)
}

// `base` is the row as the panel loaded it: only what the panel changed since overwrites a tool's, the timer's or a suggestion's write.
fn save_row(list: &mut Vec<TimeEntry>, next: TimeEntry, base: Option<&TimeEntry>) -> TimeEntry {
    let Some(stored) = list.iter_mut().find(|e| e.id == next.id) else {
        list.push(next.clone());
        return next;
    };
    let Some(base) = base else {
        *stored = next;
        return stored.clone();
    };
    if next.project_code != base.project_code {
        stored.project_code = next.project_code;
    }
    if next.subject != base.subject {
        stored.subject = next.subject;
    }
    if next.chiffrage_for_project_code != base.chiffrage_for_project_code {
        stored.chiffrage_for_project_code = next.chiffrage_for_project_code;
    }
    for d in 0..5 {
        if next.days[d] != base.days[d] {
            stored.days[d] = next.days[d];
        }
    }
    stored.clone()
}

fn delete(id: &str) -> Result<(), String> {
    for y in years() {
        let mut list = year_entries(&y);
        let before = list.len();
        list.retain(|e| e.id != id);
        if list.len() != before {
            return save_year(&y, &list);
        }
    }
    Ok(())
}

fn replace_week(week: &str, entries: Vec<TimeEntry>) -> Result<usize, String> {
    let y = year(week);
    let count = entries.len();
    let mut list: Vec<TimeEntry> = year_entries(&y).into_iter().filter(|e| e.week_start != week).collect();
    list.extend(entries.into_iter().map(|e| TimeEntry { week_start: week.to_string(), ..e }));
    save_year(&y, &list)?;
    Ok(count)
}

fn same_line(e: &TimeEntry, week: &str, project: &str, subject: &str) -> bool {
    e.week_start == week && e.project_code == project && e.subject.trim().to_lowercase() == subject.trim().to_lowercase()
}

fn add_to(list: &mut Vec<TimeEntry>, week: &str, project: &str, subject: &str, days: [f64; 5], step: f64) -> (TimeEntry, bool) {
    match list.iter_mut().find(|e| same_line(e, week, project, subject)) {
        Some(e) => {
            for d in 0..5 {
                if days[d] > 0.0 {
                    e.days[d] = format::round_to_step(e.days[d] + days[d], step);
                }
            }
            (e.clone(), true)
        }
        None => {
            let e = TimeEntry { id: new_id(), week_start: week.into(), project_code: project.into(), subject: subject.into(), chiffrage_for_project_code: None, days };
            list.push(e.clone());
            (e, false)
        }
    }
}

fn add_days(week: &str, project: &str, subject: &str, days: [f64; 5], step: f64) -> Result<(TimeEntry, bool), String> {
    let y = year(week);
    let mut list = year_entries(&y);
    let added = add_to(&mut list, week, project, subject, days, step);
    save_year(&y, &list)?;
    Ok(added)
}

fn add_tool(input: &Value) -> Result<String, String> {
    let field = |k: &str| match &input[k] {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    };
    let date = field("date");
    let day = tools::day(&date)?;
    let index = dates::weekday(day);
    if index > 4 {
        return Err(format!("{date} is a {}: the time sheet only has Monday to Friday.", if index == 5 { "Saturday" } else { "Sunday" }));
    }
    let projects = referentiel().projects;
    let project = tools::find_project(&projects, &field("project"))?;
    let subject = field("subject");
    if subject.is_empty() {
        return Err("Give the subject: a Jira key such as RM-2169, or a short label.".into());
    }
    let subject = format::jira_key(&subject).unwrap_or(subject);
    let c = config();
    let step = if c.min_step > 0.0 { c.min_step } else { format::STEP };
    let raw = field("value");
    let value = format::round_to_step(format::parse_day_input(&raw, c.hours_per_day, step), step);
    if !(value > 0.0 && value <= 1.0) {
        return Err(format!("“{raw}” is not a time for one day of one line: give a fraction of a day (0,25), a duration (1h30, 45min) or a time range (9h-10h30), a full day at most."));
    }
    let week = dates::iso(dates::monday_of(day));
    let mut days = [0.0; 5];
    days[index] = value;
    let (line, merged) = add_days(&week, &project.project_code, &subject, days, step)?;
    refresh();
    let total: f64 = week_entries(&week).iter().map(|e| e.days[index]).sum();
    let over = if total > 1.0 + 1e-9 { ", more than a full day" } else { "" };
    Ok(format!(
        "Added {} day on {} {date} to {}, subject {subject}, {}. The line now holds: {}. Total of {date}: {}{over}.",
        format::fr_number(value),
        tools::DAYS[index],
        tools::label(project),
        if merged { "on its existing line" } else { "on a new line" },
        tools::days_text(&line.days),
        format::fr_number(total),
    ))
}

fn timer() -> Option<TimerState> {
    get("timer")
}

fn show_timer() {
    match timer() {
        Some(t) => {
            host::set_badge("timer", Some("●"));
            let subject = if t.subject.is_empty() { t!("sans sujet", "no subject") } else { t.subject };
            host::set_label("timer", Some(&t!("Arrêter le chrono ({subject})", "Stop the timer ({subject})")));
        }
        None => {
            host::set_badge("timer", None);
            host::set_label("timer", None);
        }
    }
}

fn start_timer(project: &str, subject: &str) -> Result<TimerState, String> {
    let t = TimerState { project_code: project.into(), subject: subject.trim().into(), started_at: now() };
    put("timer", &t)?;
    show_timer();
    Ok(t)
}

fn cancel_timer() {
    host::state_set("timer", None);
    host::state_set("timer-notified", None);
    show_timer();
}

fn stop_timer() -> Result<Option<TimerStopResult>, String> {
    let Some(t) = timer() else { return Ok(None) };
    let c = config();
    let mut value = format::elapsed_to_value(now().saturating_sub(t.started_at) as f64, c.hours_per_day, c.min_step);
    let capped = c.timer_cap_days > 0.0 && value > c.timer_cap_days;
    if capped {
        value = c.timer_cap_days;
    }
    let day = today();
    let week = dates::iso(dates::monday_of(day));
    let weekend = dates::weekday(day) > 4;
    let day_index = dates::weekday(day).min(4);
    let mut days = [0.0; 5];
    days[day_index] = value;
    let (_, merged) = add_days(&week, &t.project_code, &t.subject, days, c.min_step)?;
    cancel_timer();
    Ok(Some(TimerStopResult { value, day_index, week_start: week, weekend, project_code: t.project_code, subject: t.subject, merged, capped }))
}

fn watch_timer() {
    let (Some(t), c) = (timer(), config()) else { return };
    let hours = (now().saturating_sub(t.started_at)) as f64 / 3_600_000.0;
    if c.timer_notify_after_hours <= 0.0 || hours < c.timer_notify_after_hours || get::<u64>("timer-notified") == Some(t.started_at) {
        return;
    }
    let _ = put("timer-notified", &t.started_at);
    let subject = if t.subject.is_empty() { t!("sans sujet", "no subject") } else { t.subject };
    let hours = hours.floor();
    host::notify(&t!("Chrono toujours en cours", "Timer still running"), &t!("« {subject} » tourne depuis {hours} h. Pensez à l’arrêter.", "“{subject}” has been running for {hours} h. Remember to stop it."));
}

fn post(message: Value) {
    host::panel_post("main", &message.to_string());
}

fn refresh() {
    post(json!({ "type": "event", "to": "*", "action": { "type": "refresh" } }));
}

fn arg<T: DeserializeOwned>(args: &[Value], i: usize) -> Result<T, String> {
    serde_json::from_value(args.get(i).cloned().unwrap_or(Value::Null)).map_err(|e| t!("Argument {i} invalide : {e}", "Invalid argument {i}: {e}"))
}

fn text(args: &[Value], i: usize) -> String {
    args.get(i).and_then(Value::as_str).unwrap_or_default().to_string()
}

fn writes() -> BTreeMap<String, Vec<String>> {
    get("writes").unwrap_or_default()
}

fn write_week(week: &str) -> Result<(usize, usize), String> {
    let mut all = writes();
    let previously = all.get(week).cloned().unwrap_or_default();
    let (written, cleared, codes) = sheets::write(&config(), week, &week_entries(week), &referentiel(), &previously)?;
    all.insert(week.to_string(), codes);
    put("writes", &all)?;
    Ok((written, cleared))
}

fn auto_export() {
    let c = config();
    let (day, ms) = dates::local(now(), offset());
    if !c.auto_export || dates::weekday(day) != 4 || ms < c.auto_export_hour as i64 * 3_600_000 {
        return;
    }
    let week = dates::iso(dates::monday_of(day));
    if get::<String>("auto-exported").as_deref() == Some(week.as_str()) {
        return;
    }
    // Marked before writing: a failure is notified once, not retried every minute.
    let _ = put("auto-exported", &week);
    match write_week(&week) {
        Ok((written, cleared)) => host::notify(
            &t!("Timesheet écrite", "Timesheet written"),
            &t!("Semaine du {week} : {written} cellule(s) écrite(s), {cleared} vidée(s).", "Week of {week}: {written} cell(s) written, {cleared} cleared."),
        ),
        Err(e) => host::notify(&t!("Export automatique bloqué", "Automatic export blocked"), &e),
    }
}

fn slack_posted(week: &str) -> BTreeMap<String, Vec<String>> {
    let posts: BTreeMap<String, slack::Posts> = get("slack-posts").unwrap_or_default();
    posts.get(week).cloned().unwrap_or_default().into_iter().map(|(dest, refs)| (dest, refs.into_keys().collect())).collect()
}

fn jira_items(week: &str) -> Vec<jira::Item> {
    let sent: BTreeMap<String, jira::Sent> = get("jira-sent").unwrap_or_default();
    jira::plan(&week_entries(week), week, &sent, config().hours_per_day)
}

fn call(method: &str, args: &[Value], agent: Option<&Agent>) -> Result<Value, String> {
    Ok(match method {
        "config.get" => to(&config()),
        "config.set" => {
            let c: AppConfig = arg(args, 0)?;
            put("config", &c)?;
            to(&c)
        }
        "referentiel.get" => to(&referentiel()),
        "referentiel.refresh" => {
            let r = sheets::read_referentiel(&config(), now())?;
            put("referentiel", &r)?;
            to(&r)
        }
        "google.status" => google::status(),
        "google.signIn" => google::sign_in()?,
        "google.disconnect" => google::disconnect(),
        "app.openAccount" => {
            let prefill = if google::account().is_some() { json!({}) } else { json!({ "host": google::HOST }) };
            json!({ "form": host::open_account(None, &prefill.to_string())? })
        }
        "export.status" => {
            let week = text(args, 0);
            let jira = jira_items(&week);
            json!({
                "timesheet": if week_entries(&week).is_empty() { Value::Null } else { json!(writes().contains_key(&week)) },
                "slack": slack_posted(&week),
                "jiraTotal": jira.len(),
                "jiraTodo": jira.iter().filter(|i| i.status != "sent").count(),
            })
        }
        "entries.get" => match args.first().and_then(Value::as_str) {
            Some(week) => to(&week_entries(week)),
            None => to(&all_entries()),
        },
        "entries.range" => {
            let (from, until) = (text(args, 0), text(args, 1));
            to(&all_entries().into_iter().filter(|e| e.week_start >= from && e.week_start <= until).collect::<Vec<_>>())
        }
        "entries.upsert" => to(&upsert(arg(args, 0)?, arg(args, 1)?)?),
        "entries.add" => {
            add_days(&text(args, 0), &text(args, 1), &text(args, 2), arg(args, 3)?, config().min_step)?;
            refresh();
            Value::Null
        }
        "entries.delete" => {
            delete(&text(args, 0))?;
            Value::Null
        }
        "timesheet.prepare" => {
            let week = text(args, 0);
            let previously = writes().remove(&week).unwrap_or_default();
            to(&sheets::prepare(&config(), &week, &week_entries(&week), &referentiel(), &previously)?)
        }
        "timesheet.write" => {
            let (written, cleared) = write_week(&text(args, 0))?;
            json!({ "written": written, "cleared": cleared })
        }
        "jira.prepare" => json!({ "items": jira_items(&text(args, 0)), "accounts": jira::accounts().len(), "hoursPerDay": config().hours_per_day }),
        "jira.send" => {
            let week = text(args, 0);
            let mut sent: BTreeMap<String, jira::Sent> = get("jira-sent").unwrap_or_default();
            let mut sites: BTreeMap<String, String> = get("jira-sites").unwrap_or_default();
            let items = jira::plan(&week_entries(&week), &week, &sent, config().hours_per_day);
            let out = jira::send(&items, &week, &mut sent, &mut sites);
            put("jira-sent", &sent)?;
            put("jira-sites", &sites)?;
            json!({ "posted": out.posted, "updated": out.updated, "deleted": out.deleted, "errors": out.errors })
        }
        "timesheet.importPreview" => to(&sheets::import(&config(), &text(args, 0), &referentiel(), new_id)?),
        "timesheet.importApply" => json!({ "count": replace_week(&text(args, 0), arg(args, 1)?)? }),
        "slack.prepare" => {
            let week = text(args, 0);
            to(&slack::build_plan(&week_entries(&week), &referentiel(), &config()))
        }
        "slack.post" => {
            let week = text(args, 0);
            let only: Option<BTreeMap<String, Vec<String>>> = arg(args, 1)?;
            let plan = slack::build_plan(&week_entries(&week), &referentiel(), &config());
            let mut posts: BTreeMap<String, slack::Posts> = get("slack-posts").unwrap_or_default();
            let existing = posts.get(&week).cloned().unwrap_or_default();
            let r = slack::post(&plan, only.as_ref(), &existing, |dest, to, posted| {
                posts.entry(week.clone()).or_default().entry(dest.into()).or_default().insert(to.into(), posted.clone());
                put("slack-posts", &posts)
            })?;
            json!({ "posted": r.posted, "updated": r.updated, "channels": r.channels, "errors": r.errors })
        }
        "slack.posted" => to(&slack_posted(&text(args, 0))),
        "slack.testToken" => slack::test_token()?,
        "slack.testRecipient" => slack::test_recipient(&text(args, 0))?,
        "timer.get" => to(&timer()),
        "timer.start" => {
            let t = start_timer(&text(args, 0), &text(args, 1))?;
            refresh();
            to(&t)
        }
        "timer.stop" => {
            let r = stop_timer()?;
            refresh();
            to(&r)
        }
        "timer.cancel" => {
            cancel_timer();
            refresh();
            Value::Null
        }
        "app.version" => json!(env!("CARGO_PKG_VERSION")),
        "app.pending" => {
            let action: Option<Value> = get("pending");
            host::state_set("pending", None);
            to(&action)
        }
        "app.storage" => {
            let keys = ["config", "referentiel", "years", "writes", "slack-posts", "timer", "google", "applied", "agents", "live"];
            let mut used: usize = keys.iter().filter_map(|k| host::state_get(k)).map(|s| s.len()).sum();
            used += years().iter().filter_map(|y| host::state_get(&format!("entries:{y}"))).map(|s| s.len()).sum::<usize>();
            used += agents::stored_bytes();
            json!({ "used": used, "max": 1_048_576 })
        }
        "app.migrate" => migrate(args.first().cloned().unwrap_or_default())?,
        "squadron.week" => agents::week(&config(), &text(args, 0), offset())?,
        "squadron.projects" => agents::projects()?,
        "squadron.apply" => {
            let week = text(args, 0);
            let c = config();
            let days: [f64; 5] = arg(args, 3)?;
            let taken: [f64; 5] = if args.len() > 4 { arg(args, 4)? } else { days };
            if days.iter().any(|v| *v > 0.0) {
                add_days(&week, &text(args, 1), &text(args, 2), days, c.min_step)?;
            }
            agents::applied(&week, &text(args, 1), &text(args, 2), taken)?;
            refresh();
            Value::Null
        }
        "calendar.week" => {
            let week = text(args, 0);
            let monday = dates::parse(&week).ok_or(t!("Semaine invalide.", "Invalid week."))?;
            let from = (monday * 86_400_000 - offset() * 60_000).max(0) as u64;
            let done: Vec<String> = get(&format!("meetings:{week}")).unwrap_or_default();
            let refs = referentiel().projects;
            let y = year(&week);
            let mut history = year_entries(&y.parse::<i32>().map(|n| (n - 1).to_string()).unwrap_or_default());
            history.extend(year_entries(&y));
            let mut events = google::events(from, from + 5 * 86_400_000)?;
            events.retain(|e| !done.iter().any(|id| e["id"] == id.as_str()));
            for e in &mut events {
                if let Some((code, why)) = meetings::guess(e["summary"].as_str().unwrap_or_default(), &meetings::domains(e), &refs, &history) {
                    e["guess"] = json!({ "projectCode": code, "why": why });
                }
            }
            to(&events)
        }
        "calendar.done" => {
            let (week, id) = (text(args, 0), text(args, 1));
            let days: [f64; 5] = arg(args, 4)?;
            if days.iter().any(|v| *v > 0.0) {
                add_days(&week, &text(args, 2), &text(args, 3), days, config().min_step)?;
            }
            let key = format!("meetings:{week}");
            let mut done: Vec<String> = get(&key).unwrap_or_default();
            if !done.contains(&id) {
                done.push(id);
                put(&key, &done)?;
            }
            refresh();
            Value::Null
        }
        "agent.insert" => {
            let a = agent.ok_or(t!("Aucun agent à l’écran.", "No agent on screen."))?;
            host::insert_prompt(&a.id, &text(args, 0));
            Value::Null
        }
        _ => return Err(t!("Méthode inconnue : {method}.", "Unknown method: {method}.")),
    })
}

fn to<T: Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap_or_default()
}

fn migrate(data: Value) -> Result<Value, String> {
    let meta = &data["meta"];
    let mut config = meta["config"].clone();
    if let Some(channels) = config["channels"].as_array_mut() {
        for ch in channels {
            if ch.get("recipients").is_none() {
                let id = ch["slackChannelId"].as_str().map(String::from);
                ch["recipients"] = json!(id.into_iter().collect::<Vec<_>>());
            }
        }
    }
    let had_token = ["userToken", "botToken"].iter().any(|k| config["slack"][k].as_str().is_some_and(|t| !t.is_empty()));
    if config.is_object() {
        let c: AppConfig = serde_json::from_value(config).map_err(|e| t!("Configuration illisible : {e}", "Unreadable configuration: {e}"))?;
        put("config", &c)?;
    }
    if meta["referentiel"].is_object() {
        let r: Referentiel = serde_json::from_value(meta["referentiel"].clone()).map_err(|e| e.to_string())?;
        put("referentiel", &r)?;
    }
    if meta["timesheetWrites"].is_object() {
        put("writes", &meta["timesheetWrites"])?;
    }
    if meta["slackPosts"].is_object() {
        put("slack-posts", &meta["slackPosts"])?;
    }
    if meta["timer"].is_object() {
        let t: TimerState = serde_json::from_value(meta["timer"].clone()).map_err(|e| e.to_string())?;
        put("timer", &t)?;
        show_timer();
    }
    let mut entries: Vec<TimeEntry> = vec![];
    for file in data["entries"].as_array().into_iter().flatten().chain(meta.get("entries")) {
        let list: Vec<TimeEntry> = serde_json::from_value(file.clone()).map_err(|e| t!("Saisies illisibles : {e}", "Unreadable entries: {e}"))?;
        entries.extend(list);
    }
    let mut by_year: BTreeMap<String, Vec<TimeEntry>> = BTreeMap::new();
    for e in &entries {
        by_year.entry(year(&e.week_start)).or_default().push(e.clone());
    }
    for (y, list) in by_year {
        let mut kept: Vec<TimeEntry> = year_entries(&y).into_iter().filter(|e| !list.iter().any(|n| n.id == e.id)).collect();
        kept.extend(list);
        save_year(&y, &kept)?;
    }
    refresh();
    Ok(json!({ "entries": entries.len(), "slackToken": had_token }))
}

impl Extension for SaisieTemps {
    fn on_event(name: String, agent: Option<Agent>, data: String) {
        match name.as_str() {
            "started" => {
                host::state_set("lang", None);
                google::drop_old_token();
                show_timer();
                agents::started(now());
                host::set_timer(60);
            }
            "timer" => {
                watch_timer();
                auto_export();
                agents::tick(now());
                host::set_timer(60);
            }
            "agent.status" | "agent.started" | "agent.archived" => agents::status(&data, now()),
            "accounts.changed" => refresh(),
            "account.form" | "account.authorized" => {
                let data: Value = serde_json::from_str(&data).unwrap_or_default();
                let Some(account) = data["account"].as_str() else { return };
                let done = if !data["error"].is_null() {
                    Ok(())
                } else if name == "account.form" {
                    google::on_form(account)
                } else {
                    google::on_authorized(account)
                };
                if let Err(e) = done {
                    host::notify("Google", &e);
                    post(json!({ "type": "event", "to": "*", "action": { "type": "google", "error": e } }));
                }
                refresh();
            }
            "panel.message" => {
                let data: Value = serde_json::from_str(&data).unwrap_or_default();
                let m = &data["message"];
                if let Some(tz) = m["tz"].as_i64().filter(|tz| tz.abs() <= 14 * 60) {
                    if get::<i64>("tz") != Some(tz) {
                        let _ = put("tz", &tz);
                    }
                }
                if m["type"] != "call" {
                    return;
                }
                let args = m["args"].as_array().cloned().unwrap_or_default();
                let mut reply = match call(m["method"].as_str().unwrap_or_default(), &args, agent.as_ref()) {
                    Ok(value) => json!({ "type": "result", "id": m["id"], "ok": true, "value": value }),
                    Err(error) => json!({ "type": "result", "id": m["id"], "ok": false, "error": error }),
                };
                reply["to"] = m["to"].clone();
                post(reply);
            }
            _ => {}
        }
    }

    fn run(action: String, _agent: Option<Agent>) -> Result<(), String> {
        match action.as_str() {
            "open" => host::panel_open("main"),
            "timer" => match stop_timer()? {
                Some(r) => {
                    let subject = if r.subject.is_empty() { t!("sans sujet", "no subject") } else { r.subject };
                    let capped = if r.capped { t!(" (plafonné)", " (capped)") } else { String::new() };
                    let value = format::fr_number(r.value);
                    let value_en = value.replace(',', ".");
                    host::notify(&t!("Chrono arrêté", "Timer stopped"), &t!("+{value} j{capped} sur « {subject} »", "+{value_en} d{capped} on “{subject}”"));
                    refresh();
                    Ok(())
                }
                None => {
                    put("pending", &json!({ "type": "quick-timer" }))?;
                    post(json!({ "type": "event", "to": "*", "action": { "type": "quick-timer" } }));
                    host::panel_open("main")
                }
            },
            _ => Err(t!("Action inconnue : {action}.", "Unknown action: {action}.")),
        }
    }

    fn call_tool(name: String, input: String, _agent: Option<Agent>) -> Result<String, String> {
        let input: Value = serde_json::from_str(&input).unwrap_or_default();
        match name.as_str() {
            "add" => add_tool(&input),
            "week" => {
                let date = input["date"].as_str().unwrap_or_default().trim();
                let day = if date.is_empty() { today() } else { tools::day(date)? };
                let week = dates::iso(dates::monday_of(day));
                Ok(tools::week_text(&week, &week_entries(&week), &referentiel().projects))
            }
            _ => Err(format!("Unknown tool {name}.")),
        }
    }

    fn check_account(account: Account) -> Result<String, String> {
        if google::field(&account, "host") == google::HOST { google::check(&account) } else { jira::check(&account) }
    }
}

squadron_extension!(SaisieTemps);

#[cfg(test)]
mod tests {
    use super::*;
    use format::STEP;

    const WEEK: &str = "2026-11-30";

    fn row(id: &str, subject: &str, days: [f64; 5]) -> TimeEntry {
        TimeEntry { id: id.into(), week_start: WEEK.into(), project_code: "BLE.TMA.25".into(), subject: subject.into(), chiffrage_for_project_code: None, days }
    }

    #[test]
    fn a_stale_panel_row_never_undoes_what_a_tool_added() {
        let mut stored = vec![row("a", "BLE-183", [0.25, 0.0, 0.0, 0.0, 0.0])];
        let in_panel = stored[0].clone();

        let (_, merged) = add_to(&mut stored, WEEK, "BLE.TMA.25", "ble-183", [0.0, 0.0, 0.0, 0.0125, 0.0], STEP);
        assert!(merged);

        let edited = TimeEntry { days: [0.5, 0.0, 0.0, 0.0, 0.0], ..in_panel.clone() };
        for _ in 0..2 {
            save_row(&mut stored, edited.clone(), Some(&in_panel));
        }
        assert_eq!(stored, [row("a", "BLE-183", [0.5, 0.0, 0.0, 0.0125, 0.0])]);

        let renamed = TimeEntry { subject: "BLE-190".into(), ..in_panel.clone() };
        save_row(&mut stored, renamed, Some(&in_panel));
        assert_eq!(stored, [row("a", "BLE-190", [0.5, 0.0, 0.0, 0.0125, 0.0])]);
    }

    #[test]
    fn a_row_saved_without_its_base_replaces_the_stored_one() {
        let mut stored = vec![row("a", "BLE-183", [0.25, 0.0, 0.0, 0.0125, 0.0])];
        save_row(&mut stored, row("a", "BLE-183", [0.25, 0.0, 0.0, 0.0, 0.0]), None);
        save_row(&mut stored, row("b", "BLE-184", [0.0, 0.1, 0.0, 0.0, 0.0]), None);
        assert_eq!(stored, [row("a", "BLE-183", [0.25, 0.0, 0.0, 0.0, 0.0]), row("b", "BLE-184", [0.0, 0.1, 0.0, 0.0, 0.0])]);
    }

    #[test]
    fn adding_twice_to_a_subject_keeps_one_line() {
        let mut stored = vec![];
        let (first, merged) = add_to(&mut stored, WEEK, "BLE.TMA.25", "BLE-185", [0.0, 0.0, 0.0, 0.0125, 0.0], STEP);
        assert!(!merged);
        let (second, merged) = add_to(&mut stored, WEEK, "BLE.TMA.25", " ble-185 ", [0.0, 0.0, 0.0, 0.0125, 0.0], STEP);
        assert!(merged);
        assert_eq!((stored.len(), second.id, second.days), (1, first.id, [0.0, 0.0, 0.0, 0.025, 0.0]));
        add_to(&mut stored, "2026-12-07", "BLE.TMA.25", "BLE-185", [0.0125, 0.0, 0.0, 0.0, 0.0], STEP);
        add_to(&mut stored, WEEK, "ARP.WEB.25", "BLE-185", [0.0125, 0.0, 0.0, 0.0, 0.0], STEP);
        assert_eq!(stored.len(), 3);
    }
}
