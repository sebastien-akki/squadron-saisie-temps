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

fn number(s: &str, max_len: usize) -> Option<f64> {
    (!s.is_empty() && s.len() <= max_len && s.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten()
}

fn clock(s: &str) -> Option<f64> {
    let (h, m) = s.split_once(['h', ':']).unwrap_or((s, ""));
    let m = if m.is_empty() { 0.0 } else { number(m, 2).filter(|_| m.len() == 2)? };
    Some(number(h, 2)? * 60.0 + m)
}

fn minutes(s: &str) -> Option<f64> {
    let (h, rest) = s.split_once('h').map_or((None, s), |(h, rest)| (Some(h), rest));
    let (m, unit) = rest.strip_suffix("min").or_else(|| rest.strip_suffix('m')).map_or((rest, false), |m| (m, true));
    if h.is_none() && !unit {
        return None;
    }
    let h = h.map_or(Some(0.0), |h| number(h, 9))?;
    let m = if m.is_empty() { 0.0 } else { number(m, 9)? };
    Some(h * 60.0 + m)
}

// Same rules as parseDayInput in ui/src/shared/timer.ts: a fraction of a day, a duration or a time range.
pub fn parse_day_input(raw: &str, hours_per_day: f64, step: f64) -> f64 {
    let s: String = raw.trim().to_lowercase().chars().filter(|c| !c.is_whitespace()).collect();
    let to_day = |minutes: f64| if minutes > 0.0 { elapsed_to_value(minutes * 60_000.0, hours_per_day, step) } else { 0.0 };
    if let Some((from, to)) = s.split_once('-').and_then(|(a, b)| Some((clock(a)?, clock(b)?))) {
        return to_day(to - from);
    }
    if let Some(m) = minutes(&s) {
        return to_day(m);
    }
    s.replace(',', ".").parse::<f64>().ok().filter(|v| v.is_finite() && *v > 0.0).unwrap_or(0.0)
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
    fn day_inputs_like_the_panel() {
        let cases = [
            ("0,25", 0.25),
            ("0.05", 0.05),
            ("0,0125", 0.0125),
            ("1h", 0.125),
            ("1h30", 0.1875),
            ("45min", 0.1),
            ("2h 15", 0.2875),
            ("2h15min", 0.2875),
            ("9h-10h30", 0.1875),
            ("9:00-10:30", 0.1875),
            ("14-18", 0.5),
            ("10h-9h", 0.0),
            ("", 0.0),
            ("abc", 0.0),
            ("-0,5", 0.0),
            ("inf", 0.0),
        ];
        for (input, want) in cases {
            assert_eq!(parse_day_input(input, 8.0, STEP), want, "{input}");
        }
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
