pub fn days(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m as i64 + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + if m <= 2 { 1 } else { 0 }, m, d)
}

pub fn iso(z: i64) -> String {
    let (y, m, d) = civil(z);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn parse(iso: &str) -> Option<i64> {
    let mut parts = iso.trim().splitn(3, '-');
    let y = parts.next()?.parse().ok()?;
    let m = parts.next()?.parse().ok()?;
    let d = parts.next()?.get(..2)?.parse().ok()?;
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then(|| days(y, m, d))
}

pub fn weekday(z: i64) -> usize {
    (z + 3).rem_euclid(7) as usize
}

pub fn monday_of(z: i64) -> i64 {
    z - weekday(z) as i64
}

pub fn week_dates(monday: &str) -> Vec<String> {
    let start = parse(monday).unwrap_or(0);
    (0..5).map(|i| iso(start + i)).collect()
}

pub fn serial(iso: &str) -> i64 {
    parse(iso).unwrap_or(0) - days(1899, 12, 30)
}

pub fn iso_time(ms: u64) -> String {
    let (day, rest) = local(ms, 0);
    let s = rest / 1000;
    format!("{}T{:02}:{:02}:{:02}.{:03}Z", iso(day), s / 3600, s / 60 % 60, s % 60, rest % 1000)
}

pub fn local(ms: u64, offset_minutes: i64) -> (i64, i64) {
    let local = ms as i64 + offset_minutes * 60_000;
    (local.div_euclid(86_400_000), local.rem_euclid(86_400_000))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip() {
        for z in [-800_000, -1, 0, 1, 19_000, 20_412, 60_000] {
            let (y, m, d) = civil(z);
            assert_eq!(days(y, m, d), z);
        }
        assert_eq!(iso(0), "1970-01-01");
        assert_eq!(parse("2026-11-20"), Some(days(2026, 11, 20)));
        assert_eq!(parse("2026-13-01"), None);
    }

    #[test]
    fn weeks_start_on_monday() {
        let friday = parse("2026-11-20").unwrap();
        assert_eq!(weekday(friday), 4);
        assert_eq!(iso(monday_of(friday)), "2026-11-16");
        assert_eq!(iso(monday_of(parse("2026-11-22").unwrap())), "2026-11-16");
        assert_eq!(week_dates("2026-12-28"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]);
    }

    #[test]
    fn sheets_serial() {
        assert_eq!(serial("1899-12-31"), 1);
        assert_eq!(serial("2026-06-22"), 46_195);
    }

    #[test]
    fn local_day_follows_the_offset() {
        let ms = (days(2026, 11, 19) * 86_400 + 23 * 3600 + 1800) as u64 * 1000;
        assert_eq!(iso(local(ms, 60).0), "2026-11-20");
        assert_eq!(iso(local(ms, 0).0), "2026-11-19");
    }
}
