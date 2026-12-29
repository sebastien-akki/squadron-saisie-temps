# Saisie de temps

The desktop time sheet app, rewritten as a Squadron extension: daily entries with a timer, the Google Sheets timesheet, Jira worklogs, the weekly Slack report, and the time your agents spent on each subject.

## Use

- **Open it** from the Squadron menu (**Time sheet**), the header's Extensions menu or an agent's toolbar. It opens in its own window.
- **Tabs**: Week, Month, Export, Import, Settings, under the week's arrows (Alt ← →). The Export tab shows a copper count when an earlier week still waits to be sent.
- **Left column**, on every tab: the timer, the five days with their total and a fill bar, then **Meetings**. Each day's total is colored once the day is started: copper below 1 (darker the more is missing, and for a past day left empty), green at 1, red above 1 (darker the further above). Click a day to light its column and add time to it. **Load my meetings** lists the week's Google Calendar meetings there (on the current week, **Today** loads only today's and **Week** the whole week), each with a proposed project: the one that meeting was charged to before, otherwise the client or project in its title or the participants' companies, the client's TMA line first. Check the project, change the time if needed, then **Add**, or dismiss one with its cross. A meeting added or dismissed is not offered again for that week.
- **Week**: the lines grouped by project, as in the timesheet, with each project's subtotals. A day takes a fraction (`0,25`), a duration (`1h30`, `45min`) or a time range (`9h-10h30`). The keyboard moves between cells (arrows, Enter, Esc, Ctrl Enter for a new line, Ctrl D to duplicate, Ctrl Del to delete then Undo); select lines to duplicate, move or delete them together, from the bar at the bottom or with a right click on a line, which selects it first when it was not. **Add time** on top adds to the line of the same project and subject.
- **To charge**, on the right: the time of your Squadron agents, with their split per day, which you can change before adding. Nothing is charged until you click **Add** or **Add all**. The cross dismisses a line, including a Squadron project with no timesheet project yet: it comes back only when your agents spend time on it again.
- **Timer**: start it in the left column, or from the Squadron menu (**Start a timer…**), which then stops it and charges its time to today. A timer older than the limit of Settings turns copper in place.
- **Agents** read a week (tool `week`) and, when you ask them, add time (tool `add`): a weekday, a project of the timesheet (its code or name), a subject and a value in the panel's formats. It adds to the line of the same project and subject. An open panel reloads its week, and saving a line there only writes the cells you changed.
- **Month**: the month's calendar of daily totals and its summary by project and subject.
- **Export**: the last five weeks with what was sent (timesheet, Slack, Jira), then one table of what leaves for the week shown, filtered by target, with the cell, message or worklog previewed on the right. Write, post, send, or **Send all**, after one confirmation. An option in Settings writes the timesheet every Friday at the hour you choose.
- **Jira**: each line whose subject is a Jira key (`RM-2169`) becomes one worklog per day, at 9:00, with a day worth the hours per day of Settings. A second send updates the worklogs it made, and deletes those of a day you emptied. The site of each key is the first of your Jira sites that can read the ticket.
- **Import**: rebuilds the week from the timesheet, values and notes, after a confirmation.
- **Google**: in the Settings tab, **Sign in with Google** opens Google's consent page in your browser; Squadron receives the answer itself. Without a Google client yet, it first opens the account form.
- **Accounts**, in Settings › Extensions › Time sheet: the Google client is the account whose server is `oauth2.googleapis.com` (login: the client ID of a Desktop app OAuth client, secret: the client secret); each Jira site is an account whose server is the site, such as `acme.atlassian.net` (login: your Atlassian email, secret: an API token, which works on all your sites).
- **Settings** › **Data**: takes over the desktop app's `saisie-temps.json` and `entries-YYYY.json`.
- **Language**: the panel, its messages and the notifications follow Squadron's language (Settings › Preferences), and change with it. What it writes in the timesheet and posts to Slack stays in French.

### Agents' time

An agent that works counts; one waiting for you counts 5 minutes at most (Settings); subjects active at the same moment share the time. A subject is the Jira key in the agent's name (`RM-2169`), or its name. Map each Squadron project to a timesheet project in Settings.

## What it asks Squadron for

- **Network**:
  - `accounts.google.com`: Google's consent page, opened in your browser to sign in.
  - `oauth2.googleapis.com`: trading the sign-in code and the refresh token for access tokens.
  - `sheets.googleapis.com`: reading the projects and writing or importing the week in the timesheet.
  - `www.googleapis.com`: the email of the Google account and the week's Google Calendar meetings.
  - `slack.com`: posting or editing the weekly report and testing the token and recipients.
  - each Jira site you add as an account: finding the tickets, and adding, updating or deleting your worklogs.
- **Agents: activity** and **Projects: read**: the status of every agent and the names of the projects, never their conversations or folders, to measure the time per subject.
- **Accounts**: the Google client (client id and secret) and your Jira sites (email and API token), and **a Slack secret** (user token `xoxp-…`), kept in the system keyring. Google's sign-in code, refresh token and access token are captured fields of the Google account: Squadron keeps them in the keyring and the extension never reads them.
- **Account hosts**: the fields of the account on `oauth2.googleapis.com` also go to `sheets.googleapis.com` and `www.googleapis.com`, where Google's APIs answer, so the access token reaches them without passing through the extension.

Everything else (entries, settings, the agents' activity of the last 6 weeks) is in the extension's storage, 1 MB at most; Settings shows how much is used.

## Build

```sh
rustup target add wasm32-wasip2
cargo test
python3 tests/clicks.py
cargo build --release --target wasm32-wasip2
```

The panel is plain HTML, CSS and JavaScript in `panel/`, with no build step. Then in Squadron: Settings › Extensions › Add an extension › A folder on this computer, and choose this folder.
