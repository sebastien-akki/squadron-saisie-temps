use std::cmp::Ordering;

pub const STEP: f64 = 0.0125;

pub fn round_to_step(value: f64, step: f64) -> f64 {
    ((value / step).round() * step * 10_000.0).round() / 10_000.0
}

pub fn elapsed_to_value(elapsed_ms: f64, hours_per_day: f64, step: f64) -> f64 {
    if elapsed_ms <= 0.0 {
        return 0.0;
    }
    let step = if step > 0.0 { step } else { STEP };
    let day = if hours_per_day > 0.0 { hours_per_day } else { 8.0 };
    let rounded = round_to_step(elapsed_ms / 3_600_000.0 / day, step);
    if rounded > 0.0 { rounded } else { step }
}

pub fn fr_number(value: f64) -> String {
    if !value.is_finite() {
        return "0".into();
    }
    let s = format!("{:.4}", (value * 10_000.0).round() / 10_000.0);
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s.is_empty() || s == "-0" { "0".into() } else { s.replace('.', ",") }
}

fn is_user_id(s: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some('U' | 'W')) && s.len() >= 7 && chars.all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
}

fn is_wrapped(s: &str) -> bool {
    s.len() > 2 && s.starts_with('<') && s.ends_with('>') && !s[1..s.len() - 1].contains('>')
}

pub fn normalize_mention(raw: &str) -> String {
    let s = raw.trim();
    let parts: Vec<&str> = s.split([' ', '\t', '\n', ',', ';']).filter(|p| !p.is_empty()).collect();
    if parts.is_empty() || !parts.iter().all(|p| is_user_id(&p.to_uppercase()) || is_wrapped(p)) {
        return s.to_string();
    }
    parts
        .iter()
        .map(|p| if is_user_id(&p.to_uppercase()) { format!("<@{}>", p.to_uppercase()) } else { p.to_string() })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn normalize_recipient(raw: &str) -> String {
    let s = raw.trim();
    if (s.starts_with("<@") || s.starts_with("<#")) && s.ends_with('>') {
        let inner = &s[2..s.len() - 1];
        let id = inner.split('|').next().unwrap_or_default();
        if !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()) && !inner[id.len()..].contains('>') {
            return id.to_uppercase();
        }
    }
    let lower = s.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        for (at, _) in s.match_indices('/') {
            let rest = &s[at + 1..];
            let id: String = rest.chars().take_while(|c| c.is_ascii_uppercase() || c.is_ascii_digit()).collect();
            let after = rest[id.len()..].chars().next();
            if id.len() >= 7 && "CDGUW".contains(&id[..1]) && matches!(after, None | Some('/' | '?' | '#')) {
                return id;
            }
        }
    }
    s.to_string()
}

pub fn is_person_recipient(id: &str) -> bool {
    is_user_id(id)
}

fn jira_parts(subject: &str) -> Option<(String, u64)> {
    let (prefix, num) = subject.trim().split_once('-')?;
    let ok = !prefix.is_empty() && prefix.chars().all(|c| c.is_ascii_alphabetic()) && !num.is_empty() && num.chars().all(|c| c.is_ascii_digit());
    ok.then(|| (prefix.to_uppercase(), num.parse().unwrap_or(0)))
}

pub fn jira_key(subject: &str) -> Option<String> {
    jira_parts(subject).map(|(p, n)| format!("{p}-{n}"))
}

pub fn is_jira_ticket(subject: &str) -> bool {
    jira_parts(subject).is_some()
}

pub fn fr_cmp(a: &str, b: &str) -> Ordering {
    fn key(s: &str) -> String {
        s.chars()
            .flat_map(char::to_lowercase)
            .map(|c| match c {
                'à' | 'â' | 'ä' => 'a',
                'é' | 'è' | 'ê' | 'ë' => 'e',
                'î' | 'ï' => 'i',
                'ô' | 'ö' => 'o',
                'ù' | 'û' | 'ü' => 'u',
                'ç' => 'c',
                c => c,
            })
            .collect()
    }
    key(a).cmp(&key(b)).then_with(|| a.cmp(b))
}

pub fn sort_subjects<T>(items: Vec<T>, subject: impl Fn(&T) -> &str) -> Vec<T> {
    let (mut jira, mut other): (Vec<T>, Vec<T>) = items.into_iter().partition(|i| is_jira_ticket(subject(i)));
    other.sort_by(|a, b| {
        let (a, b) = (subject(a), subject(b));
        b.chars().count().cmp(&a.chars().count()).then_with(|| fr_cmp(a, b))
    });
    jira.sort_by(|a, b| {
        let (pa, pb) = (jira_parts(subject(a)).unwrap_or_default(), jira_parts(subject(b)).unwrap_or_default());
        pa.1.cmp(&pb.1).then_with(|| pa.0.cmp(&pb.0))
    });
    other.extend(jira);
    other
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steps() {
        assert_eq!(round_to_step(0.0187, STEP), 0.0125);
        assert_eq!(round_to_step(0.019, STEP), 0.025);
        assert_eq!(elapsed_to_value(3_600_000.0, 8.0, STEP), 0.125);
        assert_eq!(elapsed_to_value(60_000.0, 8.0, STEP), STEP);
        assert_eq!(elapsed_to_value(0.0, 8.0, STEP), 0.0);
    }

    #[test]
    fn french_numbers() {
        assert_eq!(fr_number(0.0625), "0,0625");
        assert_eq!(fr_number(1.0), "1");
        assert_eq!(fr_number(0.5), "0,5");
        assert_eq!(fr_number(0.0), "0");
        assert_eq!(fr_number(-0.00001), "0");
    }

    #[test]
    fn mentions() {
        assert_eq!(normalize_mention("u0123abc, W9876543"), "<@U0123ABC> <@W9876543>");
        assert_eq!(normalize_mention("<@U0123ABC> U7654321"), "<@U0123ABC> <@U7654321>");
        assert_eq!(normalize_mention("@seb"), "@seb");
        assert_eq!(normalize_mention(""), "");
    }

    #[test]
    fn recipients() {
        assert_eq!(normalize_recipient("<#c0123abc|general>"), "C0123ABC");
        assert_eq!(normalize_recipient("<@U0123ABC>"), "U0123ABC");
        assert_eq!(normalize_recipient("https://akki.slack.com/archives/C0123ABC/p123"), "C0123ABC");
        assert_eq!(normalize_recipient("https://app.slack.com/team/U0123ABC"), "U0123ABC");
        assert_eq!(normalize_recipient(" D0123ABC "), "D0123ABC");
        assert!(is_person_recipient("U0123ABC"));
        assert!(!is_person_recipient("C0123ABC"));
    }

    #[test]
    fn subjects_order() {
        let sorted = sort_subjects(vec!["RM-20", "Réunion", "RM-3", "Déploiement prod", "Appel", "ab-3"], |s| s);
        assert_eq!(sorted, ["Déploiement prod", "Réunion", "Appel", "ab-3", "RM-3", "RM-20"]);
    }
}
