use crate::model::AppConfig;
use crate::{dates, format, get, offset, put};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use squadron_extension_api::host;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Live {
    status: String,
    since: u64,
}

pub type Interval = (String, u64, u64, u8);

const KEEP_DAYS: i64 = 42;

fn kind(status: &str) -> Option<u8> {
    match status {
        "working" => Some(0),
        "waiting" => Some(1),
        _ => None,
    }
}

fn day_key(day: i64) -> String {
    format!("activity:{}", dates::iso(day))
}

fn days_kept() -> Vec<i64> {
    get("activity-days").unwrap_or_default()
}

fn close(id: &str, prev: &Live, end: u64) {
    let Some(k) = kind(&prev.status) else { return };
    if end <= prev.since {
        return;
    }
    let day = dates::local(prev.since, offset()).0;
    let key = day_key(day);
    let mut list: Vec<Interval> = get(&key).unwrap_or_default();
    list.push((id.to_string(), prev.since, end, k));
    let _ = put(&key, &list);
    let mut days = days_kept();
    if !days.contains(&day) {
        days.push(day);
        let _ = put("activity-days", &days);
    }
}

fn remember_name(id: &str, project: &str, name: &str) {
    let mut names: BTreeMap<String, (String, String)> = get("names").unwrap_or_default();
    let known = names.get(id).cloned().unwrap_or_default();
    let next = (if project.is_empty() { known.0.clone() } else { project.into() }, if name.is_empty() { known.1.clone() } else { name.into() });
    if next != known {
        names.insert(id.into(), next);
        let _ = put("names", &names);
    }
}

pub fn status(data: &str, now: u64) {
    let v: Value = serde_json::from_str(data).unwrap_or_default();
    let a = if v["agent"].is_object() { &v["agent"] } else { &v };
    let Some(id) = a["id"].as_str() else { return };
    remember_name(id, a["project"].as_str().unwrap_or_default(), a["name"].as_str().unwrap_or_default());
    let status = a["status"].as_str().unwrap_or_default();
    let archived = a["archived"].as_bool().unwrap_or(false);
    let since = a["since"].as_u64().unwrap_or(now).min(now);
    let mut live: BTreeMap<String, Live> = get("live").unwrap_or_default();
    if let Some(prev) = live.get(id) {
        if prev.status == status && !archived {
            return;
        }
        close(id, prev, since.max(prev.since));
    }
    if archived {
        live.remove(id);
    } else {
        live.insert(id.into(), Live { status: status.into(), since });
    }
    let _ = put("live", &live);
}

pub fn tick(now: u64) {
    let _ = put("seen", &now);
}

pub fn started(now: u64) {
    let seen: u64 = get("seen").unwrap_or(now);
    let live: BTreeMap<String, Live> = get("live").unwrap_or_default();
    for (id, l) in &live {
        close(id, l, seen);
    }
    let mut next = BTreeMap::new();
    if let Ok(all) = host::all_agents() {
        for a in all.into_iter().filter(|a| !a.archived) {
            remember_name(&a.id, &a.project, &a.name);
            next.insert(a.id, Live { status: a.status, since: a.since.max(seen).min(now) });
        }
    }
    let _ = put("live", &next);
    tick(now);
    let today = dates::local(now, offset()).0;
    let (old, kept): (Vec<i64>, Vec<i64>) = days_kept().into_iter().partition(|d| *d < today - KEEP_DAYS);
    if !old.is_empty() {
        for d in old {
            host::state_set(&day_key(d), None);
        }
        let _ = put("activity-days", &kept);
    }
}

pub fn stored_bytes() -> usize {
    let mut keys: Vec<String> = ["live", "seen", "names", "activity-days"].map(String::from).to_vec();
    keys.extend(days_kept().into_iter().map(day_key));
    keys.iter().filter_map(|k| host::state_get(k)).map(|s| s.len()).sum()
}

pub fn subject_of(name: &str) -> String {
    for word in name.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')) {
        if let Some((prefix, num)) = word.split_once('-') {
            let key_prefix = prefix.chars().next().is_some_and(|c| c.is_ascii_uppercase()) && prefix.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
            if key_prefix && !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                return word.to_string();
            }
        }
    }
    let name = name.trim();
    if name.is_empty() { "(agent sans nom)".into() } else { name.chars().take(60).collect() }
}

pub fn share(intervals: &[Interval], key_of: impl Fn(&str) -> String, monday: i64, offset_minutes: i64, waiting_cap_ms: u64) -> BTreeMap<String, [f64; 5]> {
    let spans: Vec<(String, u64, u64)> = intervals
        .iter()
        .map(|(id, start, end, k)| (key_of(id), *start, if *k == 1 { (*end).min(start + waiting_cap_ms) } else { *end }))
        .filter(|(_, s, e)| e > s)
        .collect();
    let mut points: BTreeSet<u64> = spans.iter().flat_map(|(_, s, e)| [*s, *e]).collect();
    for d in -1..=7 {
        let midnight = (monday + d) * 86_400_000 - offset_minutes * 60_000;
        if midnight > 0 {
            points.insert(midnight as u64);
        }
    }
    let points: Vec<u64> = points.into_iter().collect();
    let mut out: BTreeMap<String, [f64; 5]> = BTreeMap::new();
    for w in points.windows(2) {
        let (a, b) = (w[0], w[1]);
        let active: BTreeSet<&String> = spans.iter().filter(|(_, s, e)| *s <= a && *e >= b).map(|(k, _, _)| k).collect();
        if active.is_empty() {
            continue;
        }
        let index = dates::local(a, offset_minutes).0 - monday;
        if !(0..7).contains(&index) {
            continue;
        }
        let each = (b - a) as f64 / active.len() as f64;
        for key in active {
            out.entry(key.clone()).or_insert([0.0; 5])[index.min(4) as usize] += each;
        }
    }
    out
}

fn applied_all(week: &str) -> BTreeMap<String, [f64; 5]> {
    get(&format!("applied:{week}")).unwrap_or_default()
}

pub fn applied(week: &str, code: &str, subject: &str, days: [f64; 5]) -> Result<(), String> {
    let mut all = applied_all(week);
    let line = all.entry(format!("{code}|{subject}")).or_insert([0.0; 5]);
    for d in 0..5 {
        line[d] += days[d];
    }
    put(&format!("applied:{week}"), &all)
}

pub fn week(config: &AppConfig, week: &str, offset_minutes: i64) -> Result<Value, String> {
    let monday = dates::parse(week).ok_or_else(|| t!("Semaine invalide.", "Invalid week."))?;
    let now = crate::now();
    let mut intervals: Vec<Interval> = vec![];
    for d in monday - 1..monday + 7 {
        intervals.extend(get::<Vec<Interval>>(&day_key(d)).unwrap_or_default());
    }
    let live: BTreeMap<String, Live> = get("live").unwrap_or_default();
    for (id, l) in live {
        if let Some(k) = kind(&l.status) {
            intervals.push((id, l.since, now, k));
        }
    }
    let names: BTreeMap<String, (String, String)> = get("names").unwrap_or_default();
    let code_of = |project: &str| config.squadron_projects.iter().find(|m| m.project == project).map(|m| m.project_code.clone()).unwrap_or_default();
    let key_of = |id: &str| {
        let (project, name) = names.get(id).cloned().unwrap_or_default();
        format!("{}|{}|{}", code_of(&project), subject_of(&name), project)
    };
    let cap = (config.squadron_waiting_minutes.max(0.0) * 60_000.0) as u64;
    let shares = share(&intervals, key_of, monday, offset_minutes, cap);
    let day_ms = config.hours_per_day.max(1.0) * 3_600_000.0;
    let step = if config.min_step > 0.0 { config.min_step } else { format::STEP };
    let done = applied_all(week);
    let project_names: BTreeMap<String, String> = host::projects().map(|l| l.into_iter().map(|p| (p.id, p.name)).collect()).unwrap_or_default();
    let mut lines: BTreeMap<(String, String), ([f64; 5], f64, BTreeSet<String>)> = BTreeMap::new();
    let mut unmapped: BTreeMap<String, [f64; 5]> = BTreeMap::new();
    for (key, ms) in &shares {
        let mut parts = key.splitn(3, '|');
        let (code, subject, project) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
        let minutes = ms.iter().sum::<f64>() / 60_000.0;
        if code.is_empty() {
            let u = unmapped.entry(project.to_string()).or_insert([0.0; 5]);
            for d in 0..5 {
                u[d] += ms[d];
            }
            continue;
        }
        let line = lines.entry((code.to_string(), subject.to_string())).or_insert(([0.0; 5], 0.0, BTreeSet::new()));
        for d in 0..5 {
            line.0[d] += ms[d];
        }
        line.1 += minutes;
        line.2.insert(project_names.get(project).cloned().unwrap_or_default());
    }
    let suggestions: Vec<Value> = lines
        .into_iter()
        .filter_map(|((code, subject), (ms, minutes, projects))| {
            let taken = done.get(&format!("{code}|{subject}")).copied().unwrap_or_default();
            let days: Vec<f64> = (0..5).map(|d| format::round_to_step((ms[d] / day_ms - taken[d]).max(0.0), step)).collect();
            days.iter().any(|v| *v > 0.0).then(|| json!({ "projectCode": code, "subject": subject, "days": days, "minutes": minutes.round(), "projects": projects }))
        })
        .collect();
    let unmapped: Vec<Value> = unmapped
        .into_iter()
        .filter_map(|(project, ms)| {
            let rest = left(ms, done.get(&format!("|{project}")).copied().unwrap_or_default(), day_ms);
            let minutes = rest.iter().sum::<f64>() / 60_000.0;
            (minutes >= 1.0).then(|| json!({ "project": project, "name": project_names.get(&project).cloned().unwrap_or_default(), "minutes": minutes.round(), "days": rest.map(|v| v / day_ms) }))
        })
        .collect();
    Ok(json!({ "suggestions": suggestions, "unmapped": unmapped }))
}

fn left(ms: [f64; 5], taken: [f64; 5], day_ms: f64) -> [f64; 5] {
    std::array::from_fn(|d| (ms[d] - taken[d] * day_ms).max(0.0))
}

pub fn projects() -> Result<Value, String> {
    let mut list: Vec<Value> = host::projects()?.into_iter().filter(|p| !p.archived).map(|p| json!({ "id": p.id, "name": p.name })).collect();
    list.sort_by(|a, b| format::fr_cmp(a["name"].as_str().unwrap_or_default(), b["name"].as_str().unwrap_or_default()));
    Ok(Value::Array(list))
}

#[cfg(test)]
mod tests {
    use super::*;

    const H: u64 = 3_600_000;

    fn at(day: i64, h: f64) -> u64 {
        ((dates::parse("2026-11-16").unwrap() + day) as f64 * 86_400_000.0 + h * H as f64) as u64
    }

    fn iv(id: &str, from: u64, to: u64, k: u8) -> Interval {
        (id.into(), from, to, k)
    }

    #[test]
    fn subjects_from_names() {
        assert_eq!(subject_of("RM-2169 fix login"), "RM-2169");
        assert_eq!(subject_of("Fix KM2-12: cache"), "KM2-12");
        assert_eq!(subject_of("pre-prod deploy"), "pre-prod deploy");
        assert_eq!(subject_of("  "), "(agent sans nom)");
    }

    #[test]
    fn parallel_subjects_share_and_same_subject_does_not() {
        let monday = dates::parse("2026-11-16").unwrap();
        let list = [iv("a", at(0, 9.0), at(0, 11.0), 0), iv("b", at(0, 10.0), at(0, 12.0), 0), iv("c", at(0, 10.0), at(0, 11.0), 0)];
        let got = share(&list, |id| if id == "b" { "Y".into() } else { "X".into() }, monday, 0, 5 * 60_000);
        assert_eq!(got["X"][0], 1.5 * H as f64);
        assert_eq!(got["Y"][0], 1.5 * H as f64);
    }

    #[test]
    fn waiting_is_capped_and_weekend_goes_to_friday() {
        let monday = dates::parse("2026-11-16").unwrap();
        let list = [iv("a", at(1, 9.0), at(1, 10.0), 1), iv("a", at(5, 9.0), at(5, 10.0), 0), iv("a", at(7, 9.0), at(7, 10.0), 0)];
        let got = share(&list, |_| "X".into(), monday, 0, 5 * 60_000);
        assert_eq!(got["X"], [0.0, 5.0 * 60_000.0, 0.0, 0.0, H as f64]);
    }

    #[test]
    fn a_dismissed_line_keeps_only_new_time() {
        let day = 8.0 * H as f64;
        assert_eq!(left([H as f64, 0.0, 0.0, 0.0, 0.0], [0.125, 0.0, 0.0, 0.0, 0.0], day), [0.0; 5]);
        assert_eq!(left([1.5 * H as f64, 0.0, 0.0, 0.0, H as f64], [0.125, 0.0, 0.0, 0.0, 0.0], day), [0.5 * H as f64, 0.0, 0.0, 0.0, H as f64]);
    }

    #[test]
    fn midnight_cuts_with_the_offset() {
        let monday = dates::parse("2026-11-16").unwrap();
        let got = share(&[iv("a", at(0, 22.5), at(0, 23.5), 0)], |_| "X".into(), monday, 60, 0);
        assert_eq!(got["X"][0], 0.5 * H as f64);
        assert_eq!(got["X"][1], 0.5 * H as f64);
    }
}
