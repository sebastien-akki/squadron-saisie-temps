use crate::dates;
use crate::format::{fr_number, sort_subjects};
use crate::model::{ProjectRef, TimeEntry};

pub const DAYS: [&str; 5] = ["Mon", "Tue", "Wed", "Thu", "Fri"];

pub fn day(date: &str) -> Result<i64, String> {
    dates::parse(date).filter(|d| dates::iso(*d) == date.trim()).ok_or_else(|| format!("“{date}” is not a date: give it as YYYY-MM-DD."))
}

pub fn label(p: &ProjectRef) -> String {
    format!("{} ({} › {})", p.project_code, p.client, p.project)
}

pub fn find_project<'a>(projects: &'a [ProjectRef], query: &str) -> Result<&'a ProjectRef, String> {
    let q = query.trim().to_lowercase();
    let exact: Vec<&ProjectRef> = projects.iter().filter(|p| p.project_code.to_lowercase() == q || p.project.to_lowercase() == q).collect();
    let found = if exact.is_empty() && !q.is_empty() {
        projects.iter().filter(|p| format!("{} {}", p.client, p.project).to_lowercase().contains(&q)).collect()
    } else {
        exact
    };
    if let [p] = found.as_slice() {
        return Ok(p);
    }
    let (why, list) = if found.is_empty() { ("is not a project of the user's time sheet", projects.iter().collect()) } else { ("matches several projects", found) };
    let list: Vec<String> = list.into_iter().map(|p| format!("- {}", label(p))).collect();
    Err(format!("“{}” {why}. Give the code of one of these:\n{}", query.trim(), list.join("\n")))
}

pub fn days_text(days: &[f64; 5]) -> String {
    let set: Vec<String> = (0..5).filter(|&d| days[d] != 0.0).map(|d| format!("{} {}", DAYS[d], fr_number(days[d]))).collect();
    if set.is_empty() { "nothing".into() } else { set.join(", ") }
}

pub fn week_text(week: &str, entries: &[TimeEntry], projects: &[ProjectRef]) -> String {
    let friday = dates::week_dates(week).pop().unwrap_or_default();
    let mut out = vec![format!("Week from Monday {week} to Friday {friday}, in days (1 = a full day):")];
    if entries.is_empty() {
        out.push("No entry yet.".into());
        return out.join("\n");
    }
    let mut codes: Vec<&str> = entries.iter().map(|e| e.project_code.as_str()).collect();
    codes.sort();
    codes.dedup();
    for code in codes {
        out.push(match projects.iter().find(|p| p.project_code == code) {
            Some(p) => label(p),
            None if code.is_empty() => "(no project)".into(),
            None => format!("{code} (not among the time sheet's projects)"),
        });
        for e in sort_subjects(entries.iter().filter(|e| e.project_code == code).collect(), |e| &e.subject) {
            let subject = if e.subject.trim().is_empty() { "(no subject)" } else { e.subject.as_str() };
            let estimate = e.chiffrage_for_project_code.as_deref().map(|c| format!(" (estimate for {c})")).unwrap_or_default();
            out.push(format!("  - {subject}{estimate}: {}", days_text(&e.days)));
        }
    }
    let totals: Vec<String> = (0..5).map(|d| format!("{} {}", DAYS[d], fr_number(entries.iter().map(|e| e.days[d]).sum()))).collect();
    out.push(format!("Totals: {}", totals.join(", ")));
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::seed_projects;

    #[test]
    fn dates_are_strict() {
        assert_eq!(day("2026-12-03").map(dates::iso).as_deref(), Ok("2026-12-03"));
        assert!(day("2026-02-31").is_err());
        assert!(day("03/12/2026").is_err());
        assert!(day("").is_err());
    }

    #[test]
    fn projects_by_code_name_or_unique_part() {
        let projects = seed_projects();
        let code = |q: &str| find_project(&projects, q).map(|p| p.project_code.clone());
        assert_eq!(code("uhp.tma.26").as_deref(), Ok("UHP.TMA.26"));
        assert_eq!(code("Unique Héritage - TMA 2026").as_deref(), Ok("UHP.TMA.26"));
        assert_eq!(code("unique héritage").as_deref(), Ok("UHP.TMA.26"));
        let several = code("Reworld").unwrap_err();
        assert!(several.contains("several") && several.contains("RWM.KME.26") && several.contains("RWM.SVI.26") && !several.contains("UHP"));
        let unknown = code("Nope").unwrap_err();
        assert_eq!(unknown.lines().count(), 1 + projects.len());
        assert!(code("").is_err());
    }

    #[test]
    fn a_week_for_the_agent() {
        let row = |code: &str, subject: &str, days: [f64; 5]| TimeEntry {
            id: subject.into(),
            week_start: "2026-11-30".into(),
            project_code: code.into(),
            subject: subject.into(),
            chiffrage_for_project_code: None,
            days,
        };
        let entries = [row("UHP.TMA.26", "UDM-1184", [0.0, 0.0, 0.0, 0.0125, 0.0]), row("UHP.TMA.26", "UDM-1183", [0.25, 0.0, 0.0, 0.0125, 0.0]), row("ZZZ", "", [0.0; 5])];
        assert_eq!(
            week_text("2026-11-30", &entries, &seed_projects()),
            "Week from Monday 2026-11-30 to Friday 2026-12-04, in days (1 = a full day):\n\
             UHP.TMA.26 (Unique Heritage Presse › Unique Héritage - TMA 2026)\n  - UDM-1183: Mon 0,25, Thu 0,0125\n  - UDM-1184: Thu 0,0125\n\
             ZZZ (not among the time sheet's projects)\n  - (no subject): nothing\n\
             Totals: Mon 0,25, Tue 0, Wed 0, Thu 0,025, Fri 0"
        );
        assert!(week_text("2026-11-30", &[], &[]).ends_with("No entry yet."));
    }
}
