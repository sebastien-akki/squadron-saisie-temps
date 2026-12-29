## 0.9.1 · 2026-12-29

- One click is enough again: after typing in a field, the first click on a button, a checkbox, a list or another field was lost.
- In Settings, a field no longer loses the cursor after the first character.
- What you are typing in a cell is no longer erased when the panel refreshes at the same moment.

## 0.9.0 · 2026-12-15

- On the current week, Meetings offers two buttons: Today loads only today's meetings, Week loads the whole week. After Today, Whole week brings the rest of the week without losing the times you already changed.
- In To charge, a line of a Squadron project with no timesheet project yet can be dismissed with its cross: it comes back only when your agents spend time on that project again, with only the new time.

## 0.8.0 · 2026-12-14

- Each day's total is colored as soon as the day is started: copper below 1, darker the more is missing; green at 1; red above 1, darker the further above. The same colors show in the Month view.
- The totals stand out more: day totals and the week total in the left column, the Σ column and the project subtotals of the week table, set apart from the cells you type in.
- Loaded meetings come with a proposed project: the one you charged that same meeting to before, otherwise the client or project named in the title, or the participants' companies. When a client has several lines, its TMA line is preferred.

## 0.7.0 · 2026-12-14

- In To charge, the days of an agent line can be changed before you add it, in hours or in days. The new cross dismisses a line: it comes back only when your agents spend time on it again.
- Meetings stay in the Meetings box on the left once loaded: pick a project, change the time if needed, then Add, or dismiss with the cross. A meeting added or dismissed is not offered again for that week.

## 0.6.1 · 2026-12-11

- The right-click menu on a line opens again when the week list or the left column is scrolled; before, it closed as soon as it opened.

## 0.6.0 · 2026-12-11

- A right click on a line opens its actions: duplicate, same subject with empty days, move to a project, delete. It acts on the selected lines, and selects the clicked line first when it was not.
- Meetings have their own box in the left column, on every tab; the loaded meetings come first in To charge.
- The project and estimate fields, the Add time bar and the right-hand columns widen with the window: long project names are no longer cut.
- Google's access token now stays in the system keyring too. Squadron asks you to allow the Google account to reach sheets.googleapis.com and www.googleapis.com.

## 0.5.0 · 2026-12-09

- A new layout: tabs on top (Week, Month, Export, Import, Settings), the timer and the five days on the left, the week grouped by project in the middle, what waits to be charged on the right.
- The week is a grid you fill from the keyboard: arrows, Enter, Ctrl D to duplicate, Ctrl Del to delete then Undo. Select lines to duplicate, move or delete them together.
- To charge gathers your agents' time and your meetings with their split per day; Add all takes them in one click.
- A day not at 1, a forgotten timer and a week not sent show in copper, without a window opening over the page.
- Export shows the last five weeks and what was sent, then one table of what leaves with its preview; Send all writes, posts and sends after a single confirmation.
- Google sign-in opens your browser and Squadron receives the answer: nothing to paste. Google's access now stays in the system keyring: sign in to Google once more after the update.
- The panel and the notifications follow Squadron's language. Requires Squadron 0.86.0.

## 0.4.0 · 2026-12-03

- Agents can read a week of your time sheet and, when you ask them, add time to it: a weekday, a project, a subject and a value in the same formats as the panel.
- A line you edit in the panel now only writes the cells you changed: time added meanwhile by an agent, the timer or a suggestion is kept.

## 0.3.0 · 2026-11-30

- A Time sheet page in the header’s Extensions menu: the whole time sheet without opening an agent, or in its own window with the page’s Window button. Requires Squadron 0.71.0.

## 0.2.0 · 2026-11-24

- Weekly export › Jira sends the week's time on Jira tickets as worklogs, one per ticket and day; a second send updates or deletes them.
- Jira sites are accounts in the extension's settings, next to the Google client, whose server is now `oauth2.googleapis.com`.

## 0.1.0 · 2026-11-20

- First version in Squadron: the week's entries, the timer, the Google Sheets timesheet export and import, and the Slack report, as in the desktop app.
- The time your Squadron agents spent on each subject is proposed for the week; nothing is charged until you click Add.
- Your Google Calendar meetings of the week, to charge in one click.
- A day takes `1h30`, `45min` or `9h-10h30` as well as a fraction of a day.
- A Month page: the calendar of your daily totals and the month's summary by project and subject.
- Optional timesheet export every Friday at the hour you choose.
- Takes over the desktop app's data from its files.
- The panel, its messages and the notifications follow the system language: English or French.
