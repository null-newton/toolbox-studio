// Pwned Check tool: checks passwords against Pwned Passwords (k-anonymity, free), looks up breaches by name or domain (free), checks emails against XposedOrNot (free) and checks accounts against Have I Been Pwned breaches (needs an API key).
// Registered as the `pwned-check` plugin; the UI calls `plugin:pwned-check|check_password`, `check_breach`, `check_email_free` and `check_account`.
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use tauri::{plugin::{Builder, TauriPlugin}, Runtime};

/// Must match the name in build.rs, the permission in capabilities/default.json and the frontend's plugin prefix.
pub const NAME: &str = "pwned-check";
const UA: &str = "ToolboxStudio/1.0";
const API: &str = "https://haveibeenpwned.com/api/v3";

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
  Builder::new(NAME).invoke_handler(tauri::generate_handler![check_password, check_breach, check_email_free, check_account]).build()
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Breach { name: String, title: String, domain: String, breach_date: String, pwn_count: i64, description: String, data_classes: Vec<String>, verified: bool, sensitive: bool }
#[derive(Deserialize)]
struct RawBreach {
  #[serde(rename = "Name", default)] name: String, #[serde(rename = "Title", default)] title: String, #[serde(rename = "Domain", default)] domain: String,
  #[serde(rename = "BreachDate", default)] breach_date: String, #[serde(rename = "PwnCount", default)] pwn_count: i64, #[serde(rename = "Description", default)] description: String,
  #[serde(rename = "DataClasses", default)] data_classes: Vec<String>, #[serde(rename = "IsVerified", default)] verified: bool, #[serde(rename = "IsSensitive", default)] sensitive: bool,
}

impl From<RawBreach> for Breach {
  fn from(r: RawBreach) -> Self { Breach { name: r.name, title: r.title, domain: r.domain, breach_date: r.breach_date, pwn_count: r.pwn_count, description: r.description, data_classes: r.data_classes, verified: r.verified, sensitive: r.sensitive } }
}

fn client() -> Result<Client, String> { Client::builder().user_agent(UA).timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string()) }
fn enc(s: &str) -> String { percent_encoding::utf8_percent_encode(s, percent_encoding::NON_ALPHANUMERIC).to_string() }
fn sort_newest_first(mut v: Vec<Breach>) -> Vec<Breach> { v.sort_by(|a, b| b.breach_date.cmp(&a.breach_date)); v }

// Upper-case hex SHA-1 of the password, split into the 5-char prefix and 35-char suffix for k-anonymity.
fn pw_hash(pw: &str) -> (String, String) {
  let h = format!("{:X}", Sha1::digest(pw.as_bytes()));
  (h[..5].to_string(), h[5..].to_string())
}

// Find the suffix in a Pwned Passwords range body (`SUFFIX:COUNT` lines) and return its count, or 0.
fn parse_range(body: &str, suffix: &str) -> u64 {
  body.lines().find_map(|l| { let (s, c) = l.trim().split_once(':')?; s.eq_ignore_ascii_case(suffix).then(|| c.trim().parse().unwrap_or(0)) }).unwrap_or(0)
}

// Free password check: sends only the first 5 hash characters, then matches the suffix locally.
#[tauri::command]
async fn check_password(password: String) -> Result<u64, String> {
  if password.is_empty() { return Err("Type a password first.".into()) }
  let (prefix, suffix) = pw_hash(&password);
  let res = client()?.get(format!("https://api.pwnedpasswords.com/range/{prefix}")).send().await.map_err(|e| format!("No connection to Pwned Passwords: {e}"))?;
  let status = res.status();
  let body = res.text().await.map_err(|e| e.to_string())?;
  if !status.is_success() { return Err(format!("Pwned Passwords returned HTTP {}", status.as_u16())) }
  Ok(parse_range(&body, &suffix))
}

fn norm(s: &str) -> String { s.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect() }
fn levenshtein(a: &str, b: &str) -> usize {
  let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
  let mut row: Vec<usize> = (0..=b.len()).collect();
  for (i, ca) in a.iter().enumerate() {
    let (mut diag, mut left) = (row[0], i + 1);
    row[0] = left;
    for (j, cb) in b.iter().enumerate() {
      let next = (row[j + 1] + 1).min(left + 1).min(diag + usize::from(ca != cb));
      diag = row[j + 1]; row[j + 1] = next; left = next;
    }
  }
  row[b.len()]
}

// Find breaches in the catalogue by exact name/title/domain, then substring, then close spelling.
fn fuzzy_match(breaches: &[Breach], query: &str) -> Vec<Breach> {
  let q = norm(query);
  if q.is_empty() { return vec![] }
  let keys = |b: &Breach| [norm(&b.name), norm(&b.title), norm(&b.domain)];
  let exact: Vec<Breach> = breaches.iter().filter(|b| keys(b).contains(&q)).cloned().collect();
  if !exact.is_empty() { return sort_newest_first(exact) }
  if q.len() >= 3 {
    let sub: Vec<Breach> = breaches.iter().filter(|b| keys(b).iter().any(|k| k.contains(&q))).cloned().collect();
    if !sub.is_empty() { return sort_newest_first(sub) }
  }
  let max = (q.len() / 4).clamp(1, 3);
  let mut scored: Vec<(usize, Breach)> = breaches.iter().filter_map(|b| { let d = keys(b).iter().map(|k| levenshtein(&q, k)).min().unwrap_or(usize::MAX); (d <= max).then(|| (d, b.clone())) }).collect();
  scored.sort_by_key(|(d, b)| (*d, std::cmp::Reverse(b.breach_date.clone())));
  scored.into_iter().map(|(_, b)| b).collect()
}

// Free breach lookup: a query with a dot is treated as a domain (`/breaches?domain=`), anything else as a breach name (`/breach/{name}`), with a fuzzy fallback over the full catalogue (`/breaches`).
#[tauri::command]
async fn check_breach(query: String) -> Result<Vec<Breach>, String> {
  let q = query.trim();
  if q.is_empty() { return Err("Type a breach name or domain first.".into()) }
  let client = client()?;
  let get = |url: String| { let c = client.clone(); async move { let res = c.get(&url).send().await.map_err(|e| format!("No connection to Have I Been Pwned: {e}"))?; let status = res.status(); let body = res.text().await.map_err(|e| e.to_string())?; Ok::<(u16, String), String>((status.as_u16(), body)) } };
  let (status, body) = if q.contains('.') { get(format!("{API}/breaches?domain={}", enc(q))).await? } else {
    let (s, b) = get(format!("{API}/breach/{}", enc(q))).await?;
    if s == 200 { let raw: RawBreach = serde_json::from_str(&b).map_err(|e| format!("Bad response: {e}"))?; return Ok(vec![Breach::from(raw)]) }
    if s == 404 {
      let (cs, cb) = get(format!("{API}/breaches")).await?;
      if cs != 200 { return Err(format!("Have I Been Pwned returned HTTP {cs}: {}", cb.chars().take(160).collect::<String>())) }
      let raw: Vec<RawBreach> = serde_json::from_str(&cb).map_err(|e| format!("Bad response: {e}"))?;
      return Ok(fuzzy_match(&raw.into_iter().map(Breach::from).collect::<Vec<_>>(), q))
    }
    (s, b)
  };
  if status == 404 { return Ok(vec![]) }
  if !(200..300).contains(&status) { return Err(format!("Have I Been Pwned returned HTTP {status}: {}", body.chars().take(160).collect::<String>())) }
  let raw: Vec<RawBreach> = serde_json::from_str(&body).map_err(|e| format!("Bad response: {e}"))?;
  Ok(sort_newest_first(raw.into_iter().map(Breach::from).collect()))
}

// Free email check via XposedOrNot (no key): returns the breach names for an email address.
#[tauri::command]
async fn check_email_free(email: String) -> Result<Vec<String>, String> {
  let email = email.trim();
  if email.is_empty() { return Err("Type an email address first.".into()) }
  let res = client()?.get(format!("https://api.xposedornot.com/v1/check-email/{}", enc(email))).send().await.map_err(|e| format!("No connection to XposedOrNot: {e}"))?;
  let status = res.status();
  let body = res.text().await.map_err(|e| e.to_string())?;
  if status.as_u16() == 404 { return Ok(vec![]) }
  if !status.is_success() {
    let msg = serde_json::from_str::<serde_json::Value>(&body).ok().and_then(|v| v.get("Error").or_else(|| v.get("message")).or_else(|| v.get("detail")).and_then(|x| x.as_str().map(String::from))).unwrap_or_else(|| body.chars().take(160).collect());
    return Err(format!("XposedOrNot returned HTTP {}: {msg}", status.as_u16()))
  }
  let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| format!("Bad response: {e}"))?;
  let mut names: Vec<String> = v.get("breaches").and_then(|b| b.as_array()).map(|rows| rows.iter().filter_map(|r| r.as_array()).flatten().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
  names.sort_by_key(|n| n.to_lowercase()); names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
  Ok(names)
}

// Account check: GET /breachedaccount/{account} with the user's API key; 404 means no public breaches.
#[tauri::command]
async fn check_account(account: String, api_key: String) -> Result<Vec<Breach>, String> {
  let account = account.trim();
  if account.is_empty() { return Err("Type an email address or username first.".into()) }
  let key = api_key.trim();
  if key.is_empty() { return Err("This check needs a Have I Been Pwned API key.".into()) }
  let res = client()?.get(format!("{API}/breachedaccount/{}?truncateResponse=false", enc(account))).header("hibp-api-key", key).send().await.map_err(|e| format!("No connection to Have I Been Pwned: {e}"))?;
  let status = res.status();
  if status.as_u16() == 404 { return Ok(vec![]) }
  let body = res.text().await.map_err(|e| e.to_string())?;
  if !status.is_success() { return Err(format!("Have I Been Pwned returned HTTP {}: {}", status.as_u16(), body.chars().take(160).collect::<String>())) }
  let raw: Vec<RawBreach> = serde_json::from_str(&body).map_err(|e| format!("Bad response: {e}"))?;
  Ok(sort_newest_first(raw.into_iter().map(Breach::from).collect()))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test] fn hash_prefix_and_suffix() { let (p, s) = pw_hash("password"); assert_eq!(p, "5BAA6"); assert_eq!(s, "1E4C9B93F3F0682250B6CF8331B7EE68FD8") }

  #[test] fn parses_range_lines() {
    let body = "003CD215739D7C1B2218670D26F81408237:2\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:12345\r\n";
    assert_eq!(parse_range(body, "1e4c9b93f3f0682250b6cf8331b7ee68fd8"), 12345);
    assert_eq!(parse_range(body, "DEADBEEFDEADBEEFDEADBEEFDEADBEEFDEA"), 0);
  }

  #[test] fn encodes_query_and_sorts_breaches() {
    assert_eq!(enc("adobe.com"), "adobe%2Ecom");
    let b = |name: &str, date: &str| Breach::from(RawBreach { name: name.into(), title: String::new(), domain: String::new(), breach_date: date.into(), pwn_count: 0, description: String::new(), data_classes: vec![], verified: false, sensitive: false });
    let v = sort_newest_first(vec![b("Old", "2010-01-01"), b("New", "2020-01-01")]);
    assert_eq!(v.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["New", "Old"]);
  }

  #[test] fn parses_xposedornot_names() {
    let v: serde_json::Value = serde_json::from_str(r#"{"breaches":[["tumblr","Canva","Canva"],["Deezer"]],"email":"a@b.c","status":"success"}"#).unwrap();
    let mut names: Vec<String> = v.get("breaches").and_then(|b| b.as_array()).map(|rows| rows.iter().filter_map(|r| r.as_array()).flatten().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    names.sort_by_key(|n| n.to_lowercase()); names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    assert_eq!(names, ["Canva", "Deezer", "tumblr"]);
  }

  #[test] fn fuzzy_finds_names_case_and_spelling() {
    let b = |name: &str, title: &str, domain: &str| Breach::from(RawBreach { name: name.into(), title: title.into(), domain: domain.into(), breach_date: "2013-10-04".into(), pwn_count: 0, description: String::new(), data_classes: vec![], verified: true, sensitive: false });
    let all = vec![b("Adobe", "Adobe", "adobe.com"), b("LinkedIn", "LinkedIn", "linkedin.com"), b("Stratfor", "Stratfor", "stratfor.com")];
    let names = |q: &str| fuzzy_match(&all, q).into_iter().map(|x| x.name).collect::<Vec<_>>();
    assert_eq!(names("adobe"), ["Adobe"]);
    assert_eq!(names("ADOBE"), ["Adobe"]);
    assert_eq!(names("adob"), ["Adobe"]);
    assert_eq!(names("linkedin.com"), ["LinkedIn"]);
    assert_eq!(names("LinkedIn!"), ["LinkedIn"]);
    assert_eq!(names("Linked Inn"), ["LinkedIn"]);
    assert_eq!(names("stratfro"), ["Stratfor"]);
    assert!(names("completely-unknown").is_empty());
  }
}
