use crate::model::{AppConfig, ExportCell, ImportPlan, ProjectRef, Referentiel, TimeEntry, TimesheetPlan};
use crate::{dates, format, google};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const SHEETS: &str = "https://sheets.googleapis.com/v4/spreadsheets";

pub fn spreadsheet_id(url: &str) -> Result<String, String> {
    let rest = url.split_once("/spreadsheets/d/").map(|(_, r)| r).unwrap_or_default();
    let id: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect();
    if id.is_empty() { Err(t!("URL de timesheet invalide (ID introuvable).", "Invalid timesheet URL (no ID found).")) } else { Ok(id) }
}

pub fn col_to_letter(col: usize) -> String {
    let mut n = col;
    let mut s = Vec::new();
    while n > 0 {
        let r = (n - 1) % 26;
        s.push(b'A' + r as u8);
        n = (n - 1) / 26;
    }
    s.reverse();
    String::from_utf8(s).unwrap_or_default()
}

fn text(v: &Value) -> String {
    match v {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

fn cell(row: &[Value], col: usize) -> String {
    col.checked_sub(1).and_then(|i| row.get(i)).map(text).unwrap_or_default()
}

fn rows(v: &Value) -> Vec<Vec<Value>> {
    v.as_array().into_iter().flatten().map(|r| r.as_array().cloned().unwrap_or_default()).collect()
}

pub fn projects_from(rows: &[Vec<Value>], config: &AppConfig) -> Vec<ProjectRef> {
    let c = &config.columns;
    let mut out = vec![];
    for row in rows {
        let status = cell(row, c.status);
        let code = cell(row, c.project_code);
        if code.is_empty() {
            continue;
        }
        if config.absence_project_codes.contains(&code) {
            let label = [cell(row, c.client), cell(row, c.project)].into_iter().find(|s| !s.is_empty()).unwrap_or(code.clone());
            out.push(ProjectRef {
                status: if status.is_empty() { "absence".into() } else { status },
                client: config.absence_client_label.clone(),
                client_code: String::new(),
                project: label,
                project_code: code,
            });
            continue;
        }
        if status.to_lowercase() != config.active_status.to_lowercase() {
            continue;
        }
        out.push(ProjectRef { status, client: cell(row, c.client), client_code: cell(row, c.client_code), project: cell(row, c.project), project_code: code });
    }
    out
}

pub fn read_referentiel(config: &AppConfig, now: u64) -> Result<Referentiel, String> {
    let id = spreadsheet_id(&config.timesheet_url)?;
    let range = format!("{}!A1:Z500", config.detail_sheet_name);
    let res = google::get(&format!("{SHEETS}/{id}/values/{}", google::enc(&range)))?;
    Ok(Referentiel { fetched_at: Some(dates::iso_time(now)), projects: projects_from(&rows(&res["values"]), config) })
}

#[derive(Debug, Default)]
pub struct Resolved {
    pub sheet_id: i64,
    pub spreadsheet_id: String,
    pub row_by_code: BTreeMap<String, usize>,
    pub col_by_date: BTreeMap<String, usize>,
    pub missing_dates: Vec<String>,
}

pub fn locate(code_col: &[Vec<Value>], date_row: &[Value], config: &AppConfig, week_start: &str) -> Resolved {
    let mut r = Resolved::default();
    for (i, row) in code_col.iter().enumerate() {
        let code = row.first().map(text).unwrap_or_default();
        if !code.is_empty() {
            r.row_by_code.entry(code).or_insert(i);
        }
    }
    let mut serial_to_col = BTreeMap::new();
    for (i, v) in date_row.iter().enumerate() {
        if i + 1 < config.grid_start_col {
            continue;
        }
        if let Some(n) = v.as_f64() {
            serial_to_col.entry(n as i64).or_insert(i);
        }
    }
    for iso in dates::week_dates(week_start) {
        match serial_to_col.get(&dates::serial(&iso)) {
            Some(&col) => {
                r.col_by_date.insert(iso, col);
            }
            None => r.missing_dates.push(iso),
        }
    }
    r
}

fn resolve(config: &AppConfig, week_start: &str) -> Result<Resolved, String> {
    let id = spreadsheet_id(&config.timesheet_url)?;
    let meta = google::get(&format!("{SHEETS}/{id}?fields={}", google::enc("sheets.properties(sheetId,title)")))?;
    let sheet_id = meta["sheets"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|s| s["properties"]["title"].as_str() == Some(config.detail_sheet_name.as_str()))
        .and_then(|s| s["properties"]["sheetId"].as_i64())
        .ok_or_else(|| {
            let tab = &config.detail_sheet_name;
            t!("Onglet \"{tab}\" introuvable dans la timesheet.", "Tab \"{tab}\" not found in the timesheet.")
        })?;
    let code = col_to_letter(config.columns.project_code);
    let name = &config.detail_sheet_name;
    let row = config.header_date_row;
    let ranges = [format!("{name}!{code}1:{code}1000"), format!("{name}!{row}:{row}")];
    let query: Vec<String> = ranges.iter().map(|r| format!("ranges={}", google::enc(r))).collect();
    let res = google::get(&format!("{SHEETS}/{id}/values:batchGet?{}&valueRenderOption=UNFORMATTED_VALUE", query.join("&")))?;
    let code_col = rows(&res["valueRanges"][0]["values"]);
    let date_row = rows(&res["valueRanges"][1]["values"]).into_iter().next().unwrap_or_default();
    let mut r = locate(&code_col, &date_row, config, week_start);
    r.sheet_id = sheet_id;
    r.spreadsheet_id = id;
    Ok(r)
}

struct Agg {
    code: String,
    totals: [f64; 5],
    lines: [Vec<(String, f64)>; 5],
}

pub fn plan(config: &AppConfig, week_start: &str, entries: &[TimeEntry], referentiel: &Referentiel, previously: &[String], r: &Resolved) -> TimesheetPlan {
    let _ = config;
    let by_code: BTreeMap<&str, &ProjectRef> = referentiel.projects.iter().map(|p| (p.project_code.as_str(), p)).collect();
    let mut aggs: Vec<Agg> = vec![];
    for e in entries.iter().filter(|e| !e.project_code.is_empty()) {
        let i = match aggs.iter().position(|a| a.code == e.project_code) {
            Some(i) => i,
            None => {
                aggs.push(Agg { code: e.project_code.clone(), totals: [0.0; 5], lines: Default::default() });
                aggs.len() - 1
            }
        };
        for d in 0..5 {
            let v = e.days[d];
            if v > 0.0 {
                aggs[i].totals[d] += v;
                let subject = if e.subject.is_empty() { "(sans sujet)".to_string() } else { e.subject.clone() };
                aggs[i].lines[d].push((subject, v));
            }
        }
    }
    let week = dates::week_dates(week_start);
    let labels = |code: &str| match by_code.get(code) {
        Some(p) => (p.client.clone(), p.project.clone()),
        None => ("?".to_string(), code.to_string()),
    };
    let mut cells = vec![];
    let mut missing_codes = vec![];
    for a in &aggs {
        let Some(&row) = r.row_by_code.get(&a.code) else {
            missing_codes.push(a.code.clone());
            continue;
        };
        let (client, project) = labels(&a.code);
        for d in 0..5 {
            let Some(&col) = r.col_by_date.get(&week[d]) else { continue };
            let note = a.lines[d].iter().map(|(s, v)| format!("{s} => {}", format::fr_number(*v))).collect::<Vec<_>>().join("\n");
            cells.push(ExportCell {
                project_code: a.code.clone(),
                client_label: client.clone(),
                project_label: project.clone(),
                day_index: d,
                date: week[d].clone(),
                a1: format!("{}{}", col_to_letter(col + 1), row + 1),
                value: (a.totals[d] * 10_000.0).round() / 10_000.0,
                note,
                clearing: false,
            });
        }
    }
    for code in previously {
        if aggs.iter().any(|a| &a.code == code) {
            continue;
        }
        let Some(&row) = r.row_by_code.get(code) else { continue };
        let (client, project) = labels(code);
        for (d, iso) in week.iter().enumerate() {
            let Some(&col) = r.col_by_date.get(iso) else { continue };
            cells.push(ExportCell {
                project_code: code.clone(),
                client_label: client.clone(),
                project_label: project.clone(),
                day_index: d,
                date: iso.clone(),
                a1: format!("{}{}", col_to_letter(col + 1), row + 1),
                value: 0.0,
                note: String::new(),
                clearing: true,
            });
        }
    }
    cells.sort_by(|a, b| {
        format::fr_cmp(&a.client_label, &b.client_label)
            .then_with(|| format::fr_cmp(&a.project_label, &b.project_label))
            .then(a.day_index.cmp(&b.day_index))
    });
    let mut warnings = vec![];
    if !r.missing_dates.is_empty() {
        let missing = r.missing_dates.join(", ");
        warnings.push(t!(
            "Dates sans colonne dans la grille : {missing} (vérifiez « ligne des dates » et « 1re colonne grille »).",
            "Dates without a column in the grid: {missing} (check “Date row” and “First grid column”)."
        ));
    }
    TimesheetPlan { week_start: week_start.into(), cells, missing_codes, missing_dates: r.missing_dates.clone(), warnings }
}

pub fn requests(plan: &TimesheetPlan, r: &Resolved) -> (Vec<Value>, usize, usize) {
    let week = dates::week_dates(&plan.week_start);
    let (mut written, mut cleared) = (0, 0);
    let mut out = vec![];
    for c in &plan.cells {
        let (Some(&col), Some(&row)) = (r.col_by_date.get(&week[c.day_index]), r.row_by_code.get(&c.project_code)) else { continue };
        let has_value = c.value > 0.0;
        if has_value { written += 1 } else { cleared += 1 }
        out.push(json!({ "updateCells": {
            "start": { "sheetId": r.sheet_id, "rowIndex": row, "columnIndex": col },
            "rows": [{ "values": [{ "userEnteredValue": if has_value { json!({ "numberValue": c.value }) } else { json!({}) }, "note": c.note }] }],
            "fields": "userEnteredValue,note",
        }}));
    }
    (out, written, cleared)
}

pub fn prepare(config: &AppConfig, week_start: &str, entries: &[TimeEntry], referentiel: &Referentiel, previously: &[String]) -> Result<TimesheetPlan, String> {
    let r = resolve(config, week_start)?;
    Ok(plan(config, week_start, entries, referentiel, previously, &r))
}

pub fn write(config: &AppConfig, week_start: &str, entries: &[TimeEntry], referentiel: &Referentiel, previously: &[String]) -> Result<(usize, usize, Vec<String>), String> {
    let r = resolve(config, week_start)?;
    let p = plan(config, week_start, entries, referentiel, previously, &r);
    if !p.missing_codes.is_empty() {
        let codes = p.missing_codes.join(", ");
        return Err(t!("Codes projet introuvables dans la timesheet : {codes}.", "Project codes not found in the timesheet: {codes}."));
    }
    let (reqs, written, cleared) = requests(&p, &r);
    if !reqs.is_empty() {
        google::post(&format!("{SHEETS}/{}:batchUpdate", r.spreadsheet_id), &json!({ "requests": reqs }))?;
    }
    let mut codes: Vec<String> = vec![];
    for e in entries {
        if !e.project_code.is_empty() && r.row_by_code.contains_key(&e.project_code) && !codes.contains(&e.project_code) {
            codes.push(e.project_code.clone());
        }
    }
    Ok((written, cleared, codes))
}

fn parse_fr(s: &str) -> f64 {
    let s = s.trim().replacen(',', ".", 1);
    let end = s.char_indices().find(|(i, c)| !(c.is_ascii_digit() || *c == '.' || (*i == 0 && (*c == '-' || *c == '+')))).map_or(s.len(), |(i, _)| i);
    s[..end].parse().ok().filter(|v: &f64| v.is_finite()).unwrap_or(0.0)
}

pub fn parse_note(note: &str) -> Vec<(String, f64)> {
    note.lines()
        .filter_map(|l| l.trim().split_once("=>"))
        .map(|(s, v)| (s.trim().to_string(), parse_fr(v)))
        .collect()
}

pub fn import_plan(config: &AppConfig, week_start: &str, referentiel: &Referentiel, r: &Resolved, grid: &Value, min_col: usize, mut new_id: impl FnMut() -> String) -> ImportPlan {
    let week = dates::week_dates(week_start);
    let mut entries = vec![];
    let mut warnings = vec![];
    let (mut no_note, mut mismatch) = (0, 0);
    for p in &referentiel.projects {
        let Some(&row) = r.row_by_code.get(&p.project_code) else { continue };
        let values = &grid[row]["values"];
        let mut by_subject: Vec<(String, [f64; 5])> = vec![];
        let mut add = |subject: &str, d: usize, v: f64| match by_subject.iter_mut().find(|(s, _)| s == subject) {
            Some((_, days)) => days[d] += v,
            None => {
                let mut days = [0.0; 5];
                days[d] = v;
                by_subject.push((subject.to_string(), days));
            }
        };
        for (d, iso) in week.iter().enumerate() {
            let Some(&col) = r.col_by_date.get(iso) else { continue };
            let c = &values[col - min_col];
            let total = c["effectiveValue"]["numberValue"].as_f64().unwrap_or(0.0);
            let lines = parse_note(c["note"].as_str().unwrap_or_default());
            if !lines.is_empty() {
                let mut sum = 0.0;
                for (subject, v) in lines.iter().filter(|(_, v)| *v > 0.0) {
                    add(subject, d, *v);
                    sum += v;
                }
                if total > 0.0 && (sum - total).abs() > 1e-6 {
                    mismatch += 1;
                }
            } else if total > 0.0 {
                no_note += 1;
                add("(total importé)", d, total);
            }
        }
        let found = !by_subject.is_empty();
        for (subject, days) in by_subject {
            if days.iter().any(|v| *v > 0.0) {
                entries.push(TimeEntry { id: new_id(), week_start: week_start.into(), project_code: p.project_code.clone(), subject, chiffrage_for_project_code: None, days });
            }
        }
        if p.project_code == config.chiffrage_project_code && found {
            warnings.push(t!(
                "Chiffrage importé sans le projet d’imputation (cette information n’existe pas dans la timesheet).",
                "Estimate imported without the project it is for (the timesheet does not hold this information)."
            ));
        }
    }
    if no_note > 0 {
        warnings.push(t!(
            "{no_note} cellule(s) avec une valeur mais sans note : importées en « (total importé) » (détail par sujet indisponible).",
            "{no_note} cell(s) with a value but no note: imported as “(total importé)” (no detail by subject)."
        ));
    }
    if mismatch > 0 {
        warnings.push(t!(
            "{mismatch} cellule(s) où la somme des notes ≠ valeur de la cellule (vérifiez ces jours).",
            "{mismatch} cell(s) where the sum of the notes ≠ the cell’s value (check these days)."
        ));
    }
    if !r.missing_dates.is_empty() {
        let missing = r.missing_dates.join(", ");
        warnings.push(t!("Dates sans colonne dans la grille : {missing}.", "Dates without a column in the grid: {missing}."));
    }
    ImportPlan { week_start: week_start.into(), entries, warnings }
}

pub fn import(config: &AppConfig, week_start: &str, referentiel: &Referentiel, new_id: impl FnMut() -> String) -> Result<ImportPlan, String> {
    let r = resolve(config, week_start)?;
    let rows: Vec<usize> = referentiel.projects.iter().filter_map(|p| r.row_by_code.get(&p.project_code).copied()).collect();
    if rows.is_empty() || r.col_by_date.is_empty() {
        let mut warnings = vec![];
        if !r.missing_dates.is_empty() {
            let missing = r.missing_dates.join(", ");
            warnings.push(t!("Dates sans colonne dans la grille : {missing}.", "Dates without a column in the grid: {missing}."));
        }
        return Ok(ImportPlan { week_start: week_start.into(), entries: vec![], warnings });
    }
    let min_col = *r.col_by_date.values().min().unwrap_or(&0);
    let max_col = *r.col_by_date.values().max().unwrap_or(&0);
    let max_row = *rows.iter().max().unwrap_or(&0);
    let range = format!("{}!{}1:{}{}", config.detail_sheet_name, col_to_letter(min_col + 1), col_to_letter(max_col + 1), max_row + 1);
    let fields = "sheets.data.rowData.values(effectiveValue,note)";
    let res = google::get(&format!("{SHEETS}/{}?ranges={}&fields={}", r.spreadsheet_id, google::enc(&range), google::enc(fields)))?;
    Ok(import_plan(config, week_start, referentiel, &r, &res["sheets"][0]["data"][0]["rowData"], min_col, new_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> AppConfig {
        AppConfig { grid_start_col: 3, chiffrage_project_code: "LUM.CHI.23".into(), absence_project_codes: vec!["LUM.RTT.22".into()], ..AppConfig::default() }
    }

    fn entry(code: &str, subject: &str, days: [f64; 5]) -> TimeEntry {
        TimeEntry { id: subject.into(), week_start: "2026-11-16".into(), project_code: code.into(), subject: subject.into(), chiffrage_for_project_code: None, days }
    }

    fn referentiel() -> Referentiel {
        let p = |client: &str, project: &str, code: &str| ProjectRef { client: client.into(), project: project.into(), project_code: code.into(), ..Default::default() };
        Referentiel { fetched_at: None, projects: vec![p("Maison Bléo", "TMA", "BLE.TMA.25"), p("Lumen", "Chiffrage", "LUM.CHI.23"), p("Fondation Arpège", "Site Drupal 11", "ARP.WEB.25")] }
    }

    fn resolved() -> Resolved {
        let codes: Vec<Vec<Value>> = vec![vec![json!("code")], vec![json!("BLE.TMA.25")], vec![json!("LUM.CHI.23")], vec![json!("ARP.WEB.25")]];
        let monday = dates::serial("2026-11-16");
        let row = vec![json!("x"), json!(monday), json!("y"), json!(monday), json!(monday + 1), json!(monday + 2), json!(monday + 3)];
        locate(&codes, &row, &config(), "2026-11-16")
    }

    #[test]
    fn ids_letters_and_columns() {
        assert_eq!(spreadsheet_id("https://docs.google.com/spreadsheets/d/1AbC-_9/edit#gid=0").unwrap(), "1AbC-_9");
        assert!(spreadsheet_id("https://example.com").is_err());
        assert_eq!([1, 26, 27, 61].map(col_to_letter), ["A", "Z", "AA", "BI"]);
    }

    #[test]
    fn projects_keep_active_and_absences() {
        let row = |st: &str, client: &str, project: &str, code: &str| vec![json!(""), json!(""), json!(st), json!(client), json!(""), json!(project), json!(code)];
        let rows = vec![row("en cours", "Maison Bléo", "TMA", "BLE.TMA.25"), row("terminé", "Old", "Old", "OLD.1"), row("", "RTT", "", "LUM.RTT.22"), row("En Cours", "", "", "")];
        let got = projects_from(&rows, &config());
        assert_eq!(got.iter().map(|p| p.project_code.as_str()).collect::<Vec<_>>(), ["BLE.TMA.25", "LUM.RTT.22"]);
        assert_eq!(got[1].client, "Divers / Absences");
        assert_eq!(got[1].project, "RTT");
        assert_eq!(got[1].status, "absence");
    }

    #[test]
    fn locate_skips_columns_before_the_grid() {
        let r = resolved();
        assert_eq!(r.row_by_code["ARP.WEB.25"], 3);
        assert_eq!(r.col_by_date["2026-11-16"], 3);
        assert_eq!(r.missing_dates, ["2026-11-20"]);
    }

    #[test]
    fn plan_sums_days_notes_and_clears_old_projects() {
        let entries = [entry("BLE.TMA.25", "RM-1", [0.25, 0.0, 0.0, 0.0, 0.0]), entry("BLE.TMA.25", "", [0.125, 0.5, 0.0, 0.0, 0.0]), entry("NOPE", "x", [0.1, 0.0, 0.0, 0.0, 0.0])];
        let p = plan(&config(), "2026-11-16", &entries, &referentiel(), &["ARP.WEB.25".into()], &resolved());
        assert_eq!(p.missing_codes, ["NOPE"]);
        assert_eq!(p.warnings.len(), 1);
        let monday = p.cells.iter().find(|c| c.project_code == "BLE.TMA.25" && c.day_index == 0).unwrap();
        assert_eq!((monday.value, monday.a1.as_str(), monday.note.as_str()), (0.375, "D2", "RM-1 => 0,25\n(sans sujet) => 0,125"));
        assert_eq!(p.cells.iter().filter(|c| c.clearing).count(), 4);
        assert_eq!(p.cells.len(), 8);
        assert_eq!(monday.client_label, "Maison Bléo");
        let (reqs, written, cleared) = requests(&p, &resolved());
        assert_eq!((reqs.len(), written, cleared), (8, 2, 6));
        assert_eq!(reqs[0]["updateCells"]["start"]["rowIndex"], 3);
    }

    #[test]
    fn notes_parse_both_decimal_marks() {
        assert_eq!(parse_note("RM-1 => 0,25\n\n a => b => 0.5 \nno arrow"), [("RM-1".to_string(), 0.25), ("a".to_string(), 0.0)]);
        assert_eq!(parse_fr("0,825 j"), 0.825);
    }

    #[test]
    fn import_rebuilds_subjects() {
        let r = resolved();
        let cell = |v: f64, note: &str| json!({ "effectiveValue": { "numberValue": v }, "note": note });
        let grid = json!([
            {},
            { "values": [cell(0.375, "RM-1 => 0,25\nRM-2 => 0,125"), cell(0.5, ""), {}, cell(0.3, "RM-1 => 0,25")] },
            { "values": [cell(0.1, "Devis => 0,1")] },
        ]);
        let mut n = 0;
        let plan = import_plan(&config(), "2026-11-16", &referentiel(), &r, &grid, 3, || { n += 1; n.to_string() });
        let subjects: Vec<(&str, [f64; 5])> = plan.entries.iter().map(|e| (e.subject.as_str(), e.days)).collect();
        assert_eq!(subjects, [("RM-1", [0.25, 0.0, 0.0, 0.25, 0.0]), ("RM-2", [0.125, 0.0, 0.0, 0.0, 0.0]), ("(total importé)", [0.0, 0.5, 0.0, 0.0, 0.0]), ("Devis", [0.1, 0.0, 0.0, 0.0, 0.0])]);
        assert_eq!(plan.warnings.len(), 4, "{:?}", plan.warnings);
    }
}
