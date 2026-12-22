// Git Day Summary tool: summarises a git project's commits for one day into short sentences before and after noon.
// Registered as the `git-day-summary` plugin; the UI calls `plugin:git-day-summary|summarize`.
use chrono::{DateTime, Local, NaiveDate};
use serde::Serialize;
use std::{num::NonZeroU32, path::PathBuf, process::Command};
use tauri::{ipc::Channel, plugin::{Builder, TauriPlugin}, Runtime};

/// Must match the name in build.rs, the permission in capabilities/default.json and the frontend's plugin prefix.
pub const NAME: &str = "git-day-summary";
const MODEL_NAME: &str = "hf_Qwen_Qwen2.5-1.5B-Instruct.Q4_K_M.gguf";
const MODEL_URL: &str = "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf";

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
  Builder::new(NAME).invoke_handler(tauri::generate_handler![summarize, authors]).build()
}

#[derive(Clone)]
struct Commit { time: String, subject: String }
struct Stash { time: String, message: String }
struct Summary { halves: [Vec<Commit>; 2], sentences: [String; 2], days: Vec<(String, usize)>, stashes: Vec<Stash> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DayCount { date: String, count: usize }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Done { sentences: [String; 2], used_llm: bool, commits: Vec<String>, stashes: Vec<String>, llm_error: Option<String>, days: Vec<DayCount> }

// Run git in a repo and return trimmed stdout, or the first stderr line.
fn git(repo: &str, args: &[&str]) -> Result<String, String> {
  let mut cmd = Command::new("git");
  #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
  let out = cmd.arg("-C").arg(repo).args(args).output().map_err(|e| e.to_string())?;
  if out.status.success() { Ok(String::from_utf8_lossy(&out.stdout).trim().to_string()) } else { Err(String::from_utf8_lossy(&out.stderr).lines().next().unwrap_or("git failed").to_string()) }
}

fn words(s: &str) -> Vec<String> { s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect() }

// Strip a leading commit verb such as "add" or "fix" from a subject.
fn clean(s: &str) -> String {
  let l = s.to_lowercase();
  let verbs = ["wip", "fixed", "fix", "feat", "chore", "docs", "doc", "refactor", "added", "add", "updated", "update", "removed", "remove", "rm", "bump"];
  for v in verbs {
    if l.starts_with(v) {
      let rest = &s[v.len()..];
      if rest.chars().next().is_none_or(|c| !c.is_alphanumeric()) { let t = rest.trim_start_matches(|c: char| c.is_whitespace() || c == ':' || c == '-').trim(); if !t.is_empty() { return t.to_string() } }
    }
  }
  s.trim().to_string()
}

// Build one short sentence from the commits of a half day.
fn sentence(items: &[Commit]) -> String {
  if items.is_empty() { return "I made no commits.".to_string() }
  let mut subs: Vec<String> = items.iter().map(|i| clean(&i.subject)).collect();
  subs.sort(); subs.dedup();
  let uniq: Vec<&String> = subs.iter().filter(|s| !subs.iter().any(|o| o != *s && words(s).iter().all(|w| words(o).iter().any(|x| x.contains(w.as_str()))))).collect();
  let shown: Vec<String> = uniq.iter().take(4).map(|s| { let mut c = s.chars(); match c.next() { Some(f) => f.to_lowercase().collect::<String>() + c.as_str(), None => String::new() } }).collect();
  let more = uniq.len().saturating_sub(shown.len());
  let list = if shown.len() < 2 { shown.join("") } else { format!("{} and {}", shown[..shown.len() - 1].join(", "), shown.last().unwrap()) };
  format!("Worked on {list}{}.", if more > 0 { format!(" (and {more} more)") } else { String::new() })
}

// Merge commits and merge-like subjects ("Merge branch 'a' into b", "Merge pull request …") carry no work of their own.
fn is_merge(s: &str) -> bool { s.trim().to_lowercase().starts_with("merge ") }

// Stash entries that are only git's index or untracked-file snapshots, not real stashed work.
fn skip_stash(msg: &str) -> bool { let l = msg.to_lowercase(); l.starts_with("index on ") || l.starts_with("untracked files on ") }

// Turn a stash message ("WIP on main: abc1234 fix login" or "On main: note") into a plain subject.
fn stash_subject(msg: &str) -> String {
  let rest = msg.split_once(": ").map(|(_, r)| r).unwrap_or(msg);
  let rest = rest.split_once(' ').filter(|(h, _)| h.len() >= 7 && h.chars().all(|c| c.is_ascii_hexdigit())).map(|(_, r)| r).unwrap_or(rest);
  clean(rest)
}

// First day of the 7-day history window that ends on the selected date.
fn since_of(date: &str) -> Result<String, String> { let day = NaiveDate::parse_from_str(date, "%Y-%m-%d").map_err(|_| "Pick a date as YYYY-MM-DD".to_string())?; Ok((day - chrono::Duration::days(6)).format("%Y-%m-%d").to_string()) }

// Read the last 7 days of git history up to the selected date and keep that day's commits; author "" = git user, "*" = anyone, else a name.
fn summarize_repo(repo: &str, date: &str, author: &str) -> Result<Summary, String> {
  let since = since_of(date)?;
  let who = match author { "*" => String::new(), "" => git(repo, &["config", "user.email"]).or_else(|_| git(repo, &["config", "user.name"])).unwrap_or_default().to_lowercase(), a => a.to_lowercase() };
  let log = git(repo, &["log", "--all", &format!("--since={since}"), "--format=%aI%x1f%an%x1f%ae%x1f%s"]).map_err(|e| format!("Cannot read git history: {e}"))?;
  let mut halves: [Vec<Commit>; 2] = [vec![], vec![]];
  let mut counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
  for line in log.lines().filter(|l| !l.is_empty()) {
    let mut f = line.splitn(4, '\x1f');
    let (iso, name, email, subject) = (f.next().unwrap_or(""), f.next().unwrap_or(""), f.next().unwrap_or(""), f.next().unwrap_or(""));
    if is_merge(subject) { continue }
    let Ok(dt) = DateTime::parse_from_rfc3339(iso) else { continue };
    let local = dt.with_timezone(&Local);
    if !who.is_empty() && !name.to_lowercase().contains(&who) && !email.to_lowercase().contains(&who) { continue }
    let day = local.format("%Y-%m-%d").to_string();
    *counts.entry(day.clone()).or_insert(0) += 1;
    if day != date { continue }
    let hour: u32 = local.format("%H").to_string().parse().unwrap_or(12);
    halves[if hour < 12 { 0 } else { 1 }].push(Commit { time: local.format("%H:%M").to_string(), subject: subject.to_string() });
  }
  let mut stashes: Vec<Stash> = vec![];
  if let Ok(list) = git(repo, &["stash", "list", "--format=%cI%x1f%an%x1f%ae%x1f%gs"]) {
    for line in list.lines().filter(|l| !l.is_empty()) {
      let mut f = line.splitn(4, '\x1f');
      let (iso, name, email, msg) = (f.next().unwrap_or(""), f.next().unwrap_or(""), f.next().unwrap_or(""), f.next().unwrap_or(""));
      if skip_stash(msg) { continue }
      let Ok(dt) = DateTime::parse_from_rfc3339(iso) else { continue };
      let local = dt.with_timezone(&Local);
      if !who.is_empty() && !name.to_lowercase().contains(&who) && !email.to_lowercase().contains(&who) { continue }
      if local.format("%Y-%m-%d").to_string() != date { continue }
      let subject = stash_subject(msg);
      if is_merge(&subject) { continue }
      let time = local.format("%H:%M").to_string();
      let hour: u32 = local.format("%H").to_string().parse().unwrap_or(12);
      halves[if hour < 12 { 0 } else { 1 }].push(Commit { time: time.clone(), subject });
      stashes.push(Stash { time, message: msg.to_string() });
    }
  }
  stashes.sort_by(|a, b| a.time.cmp(&b.time));
  let sentences = [sentence(&halves[0]), sentence(&halves[1])];
  Ok(Summary { halves, sentences, days: counts.into_iter().collect(), stashes })
}

fn models_dir() -> PathBuf {
  if let Ok(d) = std::env::var("GIT_SUMMARY_MODELS_DIR") { return PathBuf::from(d) }
  let base = std::env::var("APPDATA").map(PathBuf::from).or_else(|_| std::env::var("HOME").map(|h| PathBuf::from(h).join(".local/share"))).unwrap_or_else(|_| PathBuf::from("."));
  base.join("git-day-summary").join("models")
}

// Return the model file path, downloading it on first use.
fn ensure_model(status: &dyn Fn(&str)) -> Result<PathBuf, String> {
  if let Ok(p) = std::env::var("GIT_SUMMARY_MODEL_PATH") { return Ok(PathBuf::from(p)) }
  let dir = models_dir();
  let path = dir.join(MODEL_NAME);
  if path.exists() { return Ok(path) }
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  status("Downloading small model (about 1 GB)…");
  let part = path.with_extension("part");
  let mut res = ureq::get(MODEL_URL).call().map_err(|e| e.to_string())?;
  let total: u64 = res.headers().get("content-length").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).unwrap_or(0);
  use std::io::{Read, Write};
  let mut reader = res.body_mut().as_reader();
  let file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
  let mut out = std::io::BufWriter::new(file);
  let mut buf = [0u8; 65536];
  let (mut done, mut next) = (0u64, 0u64);
  loop {
    let n = reader.read(&mut buf).map_err(|e| e.to_string())?;
    if n == 0 { break }
    out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
    done += n as u64;
    if total > 0 && done >= next { status(&format!("Downloading model… {}%", done * 100 / total)); next = done + total / 100; }
  }
  out.flush().ok(); drop(out);
  std::fs::rename(&part, &path).map_err(|e| e.to_string())?;
  Ok(path)
}

// Generate a reply from the local GGUF model with greedy sampling.
fn generate(model_path: &PathBuf, prompt: &str, status: &dyn Fn(&str)) -> Result<String, String> {
  use llama_cpp_2::{context::params::LlamaContextParams, llama_backend::LlamaBackend, llama_batch::LlamaBatch, model::{params::LlamaModelParams, LlamaModel}, sampling::LlamaSampler};
  status("Starting model…");
  let backend = LlamaBackend::init().map_err(|e| e.to_string())?;
  let model = LlamaModel::load_from_file(&backend, model_path, &LlamaModelParams::default()).map_err(|e| e.to_string())?;
  let mut ctx = model.new_context(&backend, LlamaContextParams::default().with_n_ctx(NonZeroU32::new(2048))).map_err(|e| e.to_string())?;
  status("Writing sentences…");
  let tokens = model.vocab().tokenize(prompt.as_bytes(), true, true);
  if tokens.is_empty() { return Err("empty prompt".into()) }
  let mut batch = LlamaBatch::new(512, 1);
  let last = tokens.len() as i32 - 1;
  for (i, t) in (0i32..).zip(tokens) { batch.add(t, i, &[0], i == last).map_err(|e| e.to_string())?; }
  ctx.decode(&mut batch).map_err(|e| e.to_string())?;
  let mut n = batch.n_tokens();
  let mut sampler = LlamaSampler::greedy();
  let mut decoder = encoding_rs::UTF_8.new_decoder();
  let mut text = String::new();
  while n <= last + 120 {
    let token = sampler.sample(&ctx, batch.n_tokens() - 1);
    sampler.accept(token);
    if model.vocab().is_eog(token) { break }
    let piece = model.vocab().token_to_piece(token, true, None);
    let mut s = String::with_capacity(decoder.max_utf8_buffer_length(piece.len()).unwrap_or(16));
    let _ = decoder.decode_to_string(&piece, &mut s, false);
    text.push_str(&s);
    batch.clear();
    batch.add(token, n, &[0], true).map_err(|e| e.to_string())?;
    n += 1;
    ctx.decode(&mut batch).map_err(|e| e.to_string())?;
  }
  Ok(text)
}

// Rewrite the rule-based sentences with the local LLM; keeps the rule sentence for an empty half or on error.
fn polish(s: &Summary, status: &dyn Fn(&str)) -> Result<[String; 2], String> {
  if s.halves[0].is_empty() && s.halves[1].is_empty() { return Ok(s.sentences.clone()) }
  let path = ensure_model(status)?;
  let list = |i: usize| if s.halves[i].is_empty() { "- (nothing)".to_string() } else { s.halves[i].iter().map(|c| format!("- {}", c.subject)).collect::<Vec<_>>().join("\n") };
  let prompt = format!("<|im_start|>system\nYou rewrite work summaries into short first-person sentences.<|im_end|>\n<|im_start|>user\nRewrite these two work summaries as two short first-person sentences.\nReply with exactly two lines that start with \"Before noon:\" and \"After noon:\". Add nothing else. Use only what the commits and stashes say.\n\nCommits and stashes before noon:\n{}\n\nCommits and stashes after noon:\n{}\n\nDraft:\nBefore noon: {}\nAfter noon: {}\n<|im_end|>\n<|im_start|>assistant\n", list(0), list(1), s.sentences[0], s.sentences[1]);
  let raw = generate(&path, &prompt, status)?;
  let get = |w: &str| raw.lines().find_map(|l| { let l = l.trim(); (l.len() >= w.len() && l[..w.len()].eq_ignore_ascii_case(w)).then(|| l[w.len()..].trim_start_matches([' ', ':']).trim().trim_matches(['"', '\'']).to_string()).filter(|s| !s.is_empty()) });
  let llm = [get("before noon"), get("after noon")];
  Ok([0, 1].map(|i| if !s.halves[i].is_empty() { llm[i].clone().unwrap_or_else(|| s.sentences[i].clone()) } else { s.sentences[i].clone() }))
}

// Run the full flow on a worker thread: git summary, optional LLM polish, sorted commit list.
fn run_job(repo: String, date: String, author: String, llm: bool, status: &dyn Fn(&str)) -> Result<Done, String> {
  let s = summarize_repo(&repo, &date, &author)?;
  let (sentences, used_llm, llm_error) = if llm {
    match polish(&s, status) {
      Ok(p) => { let u = [0, 1].iter().any(|&i| !s.halves[i].is_empty() && p[i] != s.sentences[i]); (p, u, None) }
      Err(e) => (s.sentences.clone(), false, Some(e)),
    }
  } else { (s.sentences.clone(), false, None) };
  let mut commits: Vec<&Commit> = s.halves.iter().flatten().collect();
  commits.sort_by(|a, b| a.time.cmp(&b.time));
  Ok(Done { sentences, used_llm, commits: commits.iter().map(|c| format!("{}  {}", c.time, c.subject)).collect(), stashes: s.stashes.iter().map(|x| format!("{}  {}", x.time, x.message)).collect(), llm_error, days: s.days.iter().map(|(date, count)| DayCount { date: date.clone(), count: *count }).collect() })
}

// Runs the summary in the background so the window stays responsive; progress text goes over the channel.
#[tauri::command]
async fn summarize(repo: String, date: String, author: String, llm: bool, on_status: Channel<String>) -> Result<Done, String> {
  tauri::async_runtime::spawn_blocking(move || run_job(repo, date, author, llm, &|t| { let _ = on_status.send(t.to_string()); })).await.map_err(|e| e.to_string())?
}

// Lists the distinct author names in the 7-day window that ends on the selected date.
#[tauri::command]
async fn authors(repo: String, date: String) -> Result<Vec<String>, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let since = since_of(&date)?;
    let log = git(&repo, &["log", "--all", &format!("--since={since}"), "--format=%an"]).map_err(|e| format!("Cannot read git history: {e}"))?;
    let mut names: Vec<String> = vec![];
    for n in log.lines().map(str::trim).filter(|n| !n.is_empty()) { if !names.iter().any(|x| x.eq_ignore_ascii_case(n)) { names.push(n.to_string()) } }
    names.sort_by_key(|n| n.to_lowercase()); Ok(names)
  }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test] fn cleans_verbs() { assert_eq!(clean("fix: login button"), "login button"); assert_eq!(clean("Add search"), "search"); assert_eq!(clean("fixing layout"), "fixing layout"); assert_eq!(clean("wip"), "wip") }

  #[test] fn skips_merges() {
    assert!(is_merge("Merge branch 'upcoming/v9-0' into bugfix/fix-rebinded-toggle-crouch"));
    assert!(is_merge("merge pull request #4 from x/y"));
    assert!(!is_merge("fix merge conflict in parser"));
  }

  #[test] fn skips_index_and_untracked_stashes() {
    assert!(skip_stash("index on upcoming/v9-0: 73bd21b833 Merge branch"));
    assert!(skip_stash("Untracked files on main: abc1234 wip"));
    assert!(!skip_stash("WIP on main: abc1234 fix login"));
    assert!(!skip_stash("On main: quick save"));
  }

  #[test] fn cleans_stash_subjects() {
    assert_eq!(stash_subject("WIP on main: abc1234 fix login"), "login");
    assert_eq!(stash_subject("On feature/x: quick save"), "quick save");
    assert_eq!(stash_subject("plain"), "plain");
  }

  #[test] fn sentence_lists_and_counts() {
    let c = |s: &str| Commit { time: "09:00".into(), subject: s.into() };
    assert_eq!(sentence(&[]), "I made no commits.");
    assert_eq!(sentence(&[c("fix parser"), c("add parser tests")]), "Worked on parser tests.");
    assert_eq!(sentence(&[c("add day summary"), c("add day summary"), c("bump deps")]), "Worked on day summary and deps.");
  }
}


