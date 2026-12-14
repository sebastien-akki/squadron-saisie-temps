use crate::model::{ProjectRef, TimeEntry};
use serde_json::Value;

const STOP: &[&str] = &["tma", "support", "maintenance", "evolutions", "projet", "project", "divers", "absences", "media", "magazines", "presse", "commerce", "groupe", "france", "and", "les", "des", "the", "pour"];
const MAIL: &[&str] = &["gmail", "googlemail", "google", "outlook", "hotmail", "live", "yahoo", "icloud"];

fn norm(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'à' | 'â' | 'ä' | 'á' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            c if c.is_alphanumeric() => c,
            _ => ' ',
        })
        .collect()
}

fn key(s: &str) -> String {
    norm(s).split_whitespace().collect::<Vec<_>>().join(" ")
}

fn words(s: &str) -> Vec<String> {
    norm(s).split_whitespace().filter(|w| w.chars().count() >= 3 && !w.chars().all(|c| c.is_ascii_digit()) && !STOP.contains(w)).map(String::from).collect()
}

fn is_tma(p: &ProjectRef) -> bool {
    p.project_code.to_uppercase().contains(".TMA.") || norm(&p.project).split_whitespace().any(|w| w == "tma")
}

fn label(email: &str) -> Option<String> {
    let parts: Vec<&str> = email.rsplit_once('@')?.1.split('.').collect();
    (parts.len() >= 2).then(|| norm(parts[parts.len() - 2]))
}

pub fn domains(event: &Value) -> Vec<String> {
    let list = event["attendees"].as_array().cloned().unwrap_or_default();
    let own = list.iter().find(|a| a["self"] == true).and_then(|a| a["email"].as_str()).and_then(label);
    list.iter().filter_map(|a| a["email"].as_str()).filter_map(label).filter(|d| Some(d) != own.as_ref() && !MAIL.contains(&d.as_str())).collect()
}

pub fn guess(title: &str, domains: &[String], projects: &[ProjectRef], history: &[TimeEntry]) -> Option<(String, &'static str)> {
    let wanted = key(title);
    if let Some(e) = history.iter().filter(|e| key(&e.subject) == wanted && projects.iter().any(|p| p.project_code == e.project_code)).max_by(|a, b| a.week_start.cmp(&b.week_start)) {
        return Some((e.project_code.clone(), "history"));
    }
    let raw: Vec<String> = norm(title).split_whitespace().map(String::from).collect();
    let t = words(title);
    let mut scored: Vec<(u32, &ProjectRef, &'static str)> = vec![];
    for p in projects.iter().filter(|p| p.status != "absence") {
        let client = words(&p.client);
        let prefix = norm(p.project_code.split('.').next().unwrap_or_default());
        let client_hit = client.iter().any(|w| t.contains(w)) || (!prefix.is_empty() && raw.contains(&prefix));
        let name_hit = words(&p.project).iter().any(|w| t.contains(w) && !client.contains(w));
        let domain_hit = domains.iter().any(|d| client.iter().any(|w| w.len() >= 4 && (d.contains(w.as_str()) || w.contains(d.as_str()))));
        if client_hit || name_hit || domain_hit {
            let score = 4 * name_hit as u32 + 2 * client_hit as u32 + domain_hit as u32 + is_tma(p) as u32;
            scored.push((score, p, if client_hit || name_hit { "title" } else { "attendees" }));
        }
    }
    let top = scored.iter().map(|s| s.0).max()?;
    let best: Vec<&(u32, &ProjectRef, &str)> = scored.iter().filter(|s| s.0 == top).collect();
    if best.iter().any(|s| s.1.client != best[0].1.client) {
        return None;
    }
    best.iter().max_by(|a, b| a.1.project_code.cmp(&b.1.project_code)).map(|s| (s.1.project_code.clone(), s.2))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn p(client: &str, project: &str, code: &str) -> ProjectRef {
        ProjectRef { status: "en cours".into(), client: client.into(), client_code: String::new(), project: project.into(), project_code: code.into() }
    }

    fn refs() -> Vec<ProjectRef> {
        vec![
            p("Maison Bléo", "Portail clients", "BLE.POR.26"),
            p("Maison Bléo", "TMA 2025", "BLE.TMA.25"),
            p("Maison Bléo", "TMA 2026", "BLE.TMA.26"),
            p("FILEAS", "Fileas 2026 (TMA & évolutions)", "FIL.TMA.26"),
            p("Reworld Media Magazines", "Sciences & Vie TMA 2026", "RWM.SVI.26"),
            p("Reworld Media Magazines", "KiosqueMag", "RWM.KMG.26"),
            ProjectRef { status: "absence".into(), ..p("Divers / Absences", "Congés", "AKK.VAC.20") },
        ]
    }

    fn g(title: &str, domains: &[&str], history: &[TimeEntry]) -> Option<(String, &'static str)> {
        guess(title, &domains.iter().map(|d| d.to_string()).collect::<Vec<_>>(), &refs(), history)
    }

    fn entry(week: &str, code: &str, subject: &str) -> TimeEntry {
        serde_json::from_value(json!({ "id": week, "weekStart": week, "projectCode": code, "subject": subject, "days": [0, 0, 0, 0, 0] })).unwrap()
    }

    #[test]
    fn client_goes_to_its_latest_tma_line() {
        assert_eq!(g("Démo de sprint Maison Bléo", &[], &[]), Some(("BLE.TMA.26".into(), "title")));
        assert_eq!(g("FIL-693 : revue du lien Jira", &[], &[]), Some(("FIL.TMA.26".into(), "title")));
    }

    #[test]
    fn a_named_project_beats_the_tma_line() {
        assert_eq!(g("Atelier recette portail clients", &[], &[]), Some(("BLE.POR.26".into(), "title")));
        assert_eq!(g("Point KiosqueMag", &[], &[]), Some(("RWM.KMG.26".into(), "title")));
    }

    #[test]
    fn attendees_history_and_ambiguity() {
        assert_eq!(g("Point hebdo", &["reworldmedia"], &[]), Some(("RWM.SVI.26".into(), "attendees")));
        assert_eq!(g("Point hebdo équipe", &[], &[]), None);
        assert_eq!(g("Fileas et Maison Bléo", &[], &[]), None);
        let history = [entry("2026-11-30", "BLE.POR.26", "Point hebdo équipe"), entry("2026-12-07", "FIL.TMA.26", "Point  hebdo Équipe")];
        assert_eq!(g("Point hebdo équipe", &[], &history), Some(("FIL.TMA.26".into(), "history")));
    }

    #[test]
    fn domains_skip_self_and_mail_providers() {
        let e = json!({ "attendees": [{ "email": "me@akki.fr", "self": true }, { "email": "a@akki.fr" }, { "email": "b@mail.reworldmedia.com" }, { "email": "c@gmail.com" }] });
        assert_eq!(domains(&e), vec!["reworldmedia".to_string()]);
    }
}
