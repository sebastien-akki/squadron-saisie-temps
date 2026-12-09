use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectRef {
    pub status: String,
    pub client: String,
    pub client_code: String,
    pub project: String,
    pub project_code: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Referentiel {
    pub fetched_at: Option<String>,
    pub projects: Vec<ProjectRef>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimeEntry {
    pub id: String,
    pub week_start: String,
    pub project_code: String,
    pub subject: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chiffrage_for_project_code: Option<String>,
    pub days: [f64; 5],
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ColumnMap {
    pub status: usize,
    pub client: usize,
    pub client_code: usize,
    pub project: usize,
    pub project_code: usize,
}

impl Default for ColumnMap {
    fn default() -> Self {
        ColumnMap { status: 3, client: 4, client_code: 5, project: 6, project_code: 7 }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SlackChannelDest {
    pub id: String,
    pub recipients: Vec<String>,
    pub intro: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectChannelMap {
    pub project_code: String,
    pub channel_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_label: Option<String>,
}

// The Slack token is a Squadron secret: never store it here.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SlackSettings {
    pub default_mention: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub timesheet_url: String,
    pub detail_sheet_name: String,
    pub columns: ColumnMap,
    pub header_date_row: usize,
    pub grid_start_col: usize,
    pub active_status: String,
    pub chiffrage_project_code: String,
    pub hours_per_day: f64,
    pub min_step: f64,
    pub timer_prompt_after_hours: f64,
    pub timer_notify_after_hours: f64,
    pub timer_cap_days: f64,
    pub absence_client_label: String,
    pub absence_project_codes: Vec<String>,
    pub absence_channel_id: String,
    pub slack: SlackSettings,
    pub channels: Vec<SlackChannelDest>,
    pub project_channels: Vec<ProjectChannelMap>,
    pub squadron_projects: Vec<SquadronProjectMap>,
    pub squadron_waiting_minutes: f64,
    pub auto_export: bool,
    pub auto_export_hour: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SquadronProjectMap {
    pub project: String,
    pub project_code: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        AppConfig {
            timesheet_url: String::new(),
            detail_sheet_name: "detail".into(),
            columns: ColumnMap::default(),
            header_date_row: 2,
            grid_start_col: 61,
            active_status: "en cours".into(),
            chiffrage_project_code: String::new(),
            hours_per_day: 8.0,
            min_step: 0.0125,
            timer_prompt_after_hours: 6.0,
            timer_notify_after_hours: 4.0,
            timer_cap_days: 1.0,
            absence_client_label: "Divers / Absences".into(),
            absence_project_codes: vec![],
            absence_channel_id: String::new(),
            slack: SlackSettings::default(),
            channels: vec![],
            project_channels: vec![],
            squadron_projects: vec![],
            squadron_waiting_minutes: 5.0,
            auto_export: false,
            auto_export_hour: 17,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    pub project_code: String,
    pub subject: String,
    pub started_at: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimerStopResult {
    pub value: f64,
    pub day_index: usize,
    pub week_start: String,
    pub weekend: bool,
    pub project_code: String,
    pub subject: String,
    pub merged: bool,
    pub capped: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExportCell {
    pub project_code: String,
    pub client_label: String,
    pub project_label: String,
    pub day_index: usize,
    pub date: String,
    pub a1: String,
    pub value: f64,
    pub note: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub clearing: bool,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct TimesheetPlan {
    pub week_start: String,
    pub cells: Vec<ExportCell>,
    pub missing_codes: Vec<String>,
    pub missing_dates: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SlackMessage {
    pub channel_id: String,
    pub recipients: Vec<String>,
    pub intro: String,
    pub blocks: Value,
    pub text: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SlackPlan {
    pub messages: Vec<SlackMessage>,
    pub unrouted: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SlackPostRef {
    pub channel: String,
    pub ts: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportPlan {
    pub week_start: String,
    pub entries: Vec<TimeEntry>,
    pub warnings: Vec<String>,
}

#[cfg(test)]
pub fn sample_projects() -> Vec<ProjectRef> {
    let p = |status: &str, client: &str, project: &str, code: &str| ProjectRef {
        status: status.into(),
        client: client.into(),
        client_code: String::new(),
        project: project.into(),
        project_code: code.into(),
    };
    let on = "en cours";
    vec![
        p(on, "Lumen", "Chiffrage", "LUM.CHI.23"),
        p(on, "Lumen", "Interne", "LUM.INT.20"),
        p(on, "Maison Bléo", "Boutique Sylius", "BLE.SHO.24"),
        p(on, "Maison Bléo", "Maison Bléo - TMA 2025", "BLE.TMA.25"),
        p(on, "Transports Vallée", "Portail clients", "TRV.POR.25"),
        p(on, "Transports Vallée", "API flotte", "TRV.API.26"),
        p("absence", "Divers / Absences", "RTT", "LUM.RTT.22"),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_the_old_app_files() {
        let config = json!({
            "timesheetUrl": "https://docs.google.com/spreadsheets/d/x", "detailSheetName": "detail",
            "columns": { "status": 3, "client": 4, "clientCode": 5, "project": 6, "projectCode": 7 },
            "headerDateRow": 2, "gridStartCol": 61, "activeStatus": "en cours", "chiffrageProjectCode": "LUM.CHI.23",
            "slack": { "botToken": "xoxb-not-kept", "defaultMention": "U1" }, "channels": [], "projectChannels": []
        });
        let c: AppConfig = serde_json::from_value(config).unwrap();
        assert_eq!((c.hours_per_day, c.min_step, c.slack.default_mention.as_str()), (8.0, 0.0125, "U1"));
        assert!(!serde_json::to_string(&c).unwrap().contains("xoxb"));
        let entries: Vec<TimeEntry> = serde_json::from_value(json!([{ "id": "a", "weekStart": "2026-06-22", "projectCode": "X", "subject": "s", "days": [0, 0.5, 0.25, 0, 1] }])).unwrap();
        assert_eq!(entries[0].days, [0.0, 0.5, 0.25, 0.0, 1.0]);
    }
}
