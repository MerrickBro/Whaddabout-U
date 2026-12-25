use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;
use tauri::AppHandle;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

#[cfg(desktop)]
pub use desktop::*;

// --== VARIABLES ==--
const FEED: &str = "https://api.github.com/repos/MerrickBro/Whaddabout-U/releases/latest";
const PACKAGE: &str = if cfg!(target_os = "macos") { ".app.tar.gz" } else { "-setup.exe" };
const TIMEOUT: Duration = Duration::from_secs(300);
const MAX_BYTES: u64 = 300 * 1024 * 1024;

#[cfg_attr(mobile, allow(dead_code))]
#[derive(Debug)]
struct Release {
    version: Version,
    url: String,
    sha256: String,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Saved {
    manual: bool,
    tried: Option<(String, u64)>,
}

#[derive(Serialize)]
pub struct Info {
    version: String,
    auto: bool,
    can_install: bool,
}

// --== FEED ==--

// -= Feed Address =-
fn feed() -> String {
    #[cfg(feature = "test-feed")]
    if let Ok(url) = std::env::var("WHADDABOUT_FEED") {
        return url;
    }
    FEED.into()
}

// -= Get =-
fn get(url: &str) -> Result<Vec<u8>, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        .user_agent("Whaddabout-U")
        .tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build())
        .build()
        .into();
    let mut response = agent.get(url).call().map_err(|e| e.to_string())?;
    response.body_mut().with_config().limit(MAX_BYTES).read_to_vec().map_err(|e| e.to_string())
}

// -= Newer Version =-
fn newer(feed: &Value, current: &Version) -> Result<Option<Version>, String> {
    let tag = feed["tag_name"].as_str().ok_or("The release has no version")?;
    let version = Version::parse(tag.trim_start_matches('v')).map_err(|e| e.to_string())?;
    Ok((version > *current).then_some(version))
}

// -= Pick Package =-
#[cfg_attr(mobile, allow(dead_code))]
fn pick(feed: &Value, current: &Version, suffix: &str) -> Result<Option<Release>, String> {
    let Some(version) = newer(feed, current)? else { return Ok(None) };
    let named = |a: &&Value| a["name"].as_str().is_some_and(|n| n.ends_with(suffix));
    let Some(asset) = feed["assets"].as_array().and_then(|all| all.iter().find(named)) else { return Ok(None) };
    let text = |key: &str| asset[key].as_str().unwrap_or_default().to_string();
    let digest = text("digest");
    let sha256 = digest.strip_prefix("sha256:").ok_or("The release has no checksum")?.to_lowercase();
    Ok(Some(Release { version, url: text("browser_download_url"), sha256 }))
}

// -= Read Feed =-
fn read_feed() -> Result<Value, String> {
    serde_json::from_slice(&get(&feed())?).map_err(|e| e.to_string())
}

// --== COMMANDS ==--

// -= Update Info =-
#[tauri::command]
pub fn update_info(app: AppHandle) -> Info {
    #[cfg(desktop)]
    let (auto, can_install) = (!load(&app).manual, target().is_some());
    #[cfg(mobile)]
    let (auto, can_install) = (false, false);
    Info { version: app.package_info().version.to_string(), auto, can_install }
}

// -= Check Update =-
#[tauri::command(async)]
pub fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    let (feed, current) = (read_feed()?, &app.package_info().version);
    #[cfg(desktop)]
    if target().is_some() {
        return Ok(pick(&feed, current, PACKAGE)?.map(|r| r.version.to_string()));
    }
    Ok(newer(&feed, current)?.map(|v| v.to_string()))
}

// --== INSTALLING ==--
#[cfg(desktop)]
mod desktop {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::fs;
    use std::path::PathBuf;
    use std::process::Command;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use std::thread;
    use std::time::{Instant, SystemTime, UNIX_EPOCH};
    use tauri::Manager;

    // --== VARIABLES ==--
    const FIRST_CHECK: Duration = Duration::from_secs(15);
    const TICK: Duration = Duration::from_secs(15);
    const CHECK_EVERY: Duration = Duration::from_secs(4 * 3600);
    const RETRY: Duration = Duration::from_secs(600);
    const RETRY_SAME_SECS: u64 = 24 * 3600;

    #[derive(Default)]
    struct Updates {
        open: AtomicBool,
        file: Mutex<()>,
        installing: Mutex<()>,
    }

    // -= Saved File =-
    fn file(app: &AppHandle) -> Option<PathBuf> {
        Some(app.path().app_data_dir().ok()?.join("updates.json"))
    }

    // -= Load =-
    pub(super) fn load(app: &AppHandle) -> Saved {
        file(app)
            .and_then(|f| fs::read(f).ok())
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    // -= Change =-
    fn change(app: &AppHandle, edit: impl FnOnce(&mut Saved)) -> Result<(), String> {
        let state = app.state::<Updates>();
        let _guard = state.file.lock().unwrap_or_else(|e| e.into_inner());
        let mut saved = load(app);
        edit(&mut saved);
        let path = file(app).ok_or("No data folder")?;
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        fs::write(path, serde_json::to_vec(&saved).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
    }

    // -= Now =-
    fn now() -> u64 {
        SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
    }

    // -= Installed Copy =-
    pub(super) fn target() -> Option<PathBuf> {
        let exe = std::env::current_exe().ok()?;
        if cfg!(windows) {
            let dir = exe.parent()?;
            return dir.join("uninstall.exe").exists().then(|| dir.to_path_buf());
        }
        if cfg!(target_os = "macos") {
            let bundle = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app"))?;
            return (!bundle.starts_with("/Volumes") && !bundle.to_string_lossy().contains("/AppTranslocation/"))
                .then(|| bundle.to_path_buf());
        }
        None
    }

    // -= Download =-
    fn download(release: &Release) -> Result<Vec<u8>, String> {
        let bytes = get(&release.url)?;
        let sum: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
        if sum != release.sha256 {
            return Err("The download does not match its checksum".into());
        }
        Ok(bytes)
    }

    // -= Apply On Windows =-
    #[cfg(not(target_os = "macos"))]
    fn apply(_target: PathBuf, release: &Release, bytes: &[u8]) -> Result<(), String> {
        let dir = std::env::temp_dir().join(format!("Whaddabout-U-{}-{}", release.version, now()));
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let setup = dir.join("Whaddabout-U-setup.exe");
        fs::write(&setup, bytes).map_err(|e| e.to_string())?;
        Command::new(setup).args(["/S", "/R", "/UPDATE"]).spawn().map_err(|e| e.to_string())?;
        Ok(())
    }

    // -= Apply On Mac =-
    #[cfg(target_os = "macos")]
    fn apply(target: PathBuf, _release: &Release, bytes: &[u8]) -> Result<(), String> {
        let work = target.with_file_name(".Whaddabout-U-update");
        let _ = fs::remove_dir_all(&work);
        let result = swap(&target, &work, bytes);
        let _ = fs::remove_dir_all(&work);
        result?;
        Command::new("/bin/sh")
            .args(["-c", "sleep 2; exec /usr/bin/open \"$0\""])
            .arg(&target)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // -= Swap App =-
    #[cfg(target_os = "macos")]
    fn swap(target: &std::path::Path, work: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
        fs::create_dir_all(work).map_err(|e| e.to_string())?;
        let archive = work.join("update.tar.gz");
        fs::write(&archive, bytes).map_err(|e| e.to_string())?;
        let done = Command::new("/usr/bin/tar").arg("-xzf").arg(&archive).arg("-C").arg(work).status();
        let fresh = work.join("Whaddabout-U.app");
        if !done.map_err(|e| e.to_string())?.success() || !fresh.join("Contents/MacOS").is_dir() {
            return Err("The update could not be unpacked".into());
        }
        let old = work.join("old.app");
        fs::rename(target, &old).map_err(|e| e.to_string())?;
        fs::rename(&fresh, target).map_err(|e| {
            let _ = fs::rename(&old, target);
            e.to_string()
        })
    }

    // -= Install =-
    fn install(app: &AppHandle, background: bool) -> Result<(), String> {
        let updates = app.state::<Updates>();
        let _guard = updates.installing.try_lock().map_err(|_| "Already updating")?;
        let target = target().ok_or("This copy can't update itself")?;
        let Some(release) = pick(&read_feed()?, &app.package_info().version, PACKAGE)? else { return Ok(()) };
        let version = release.version.to_string();
        if background && load(app).tried.is_some_and(|(v, at)| v == version && now().saturating_sub(at) < RETRY_SAME_SECS) {
            return Ok(());
        }
        let bytes = download(&release)?;
        if background && (updates.open.load(Ordering::Relaxed) || load(app).manual) {
            return Err("Waiting until the device is tucked away".into());
        }
        change(app, |s| s.tried = Some((version, now())))?;
        apply(target, &release, &bytes)?;
        app.exit(0);
        Ok(())
    }

    // -= Background Checks =-
    pub fn spawn(app: &AppHandle) {
        app.manage(Updates::default());
        if cfg!(debug_assertions) || target().is_none() {
            return;
        }
        let app = app.clone();
        thread::spawn(move || {
            let mut next = Instant::now() + FIRST_CHECK;
            loop {
                thread::sleep(TICK);
                if Instant::now() < next || app.state::<Updates>().open.load(Ordering::Relaxed) || load(&app).manual {
                    continue;
                }
                next = Instant::now() + if install(&app, true).is_ok() { CHECK_EVERY } else { RETRY };
            }
        });
    }

    // -= Install Update =-
    #[tauri::command(async)]
    pub fn install_update(app: AppHandle) -> Result<(), String> {
        install(&app, false)
    }

    // -= Set Auto Update =-
    #[tauri::command]
    pub fn set_auto_update(app: AppHandle, enabled: bool) -> Result<(), String> {
        change(&app, |s| s.manual = !enabled)
    }

    // -= Set Open =-
    #[tauri::command]
    pub fn set_open(app: AppHandle, open: bool) {
        app.state::<Updates>().open.store(open, Ordering::Relaxed);
    }
}

// --== TESTS ==--
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // -= Sample Release =-
    fn sample(tag: &str) -> Value {
        json!({ "tag_name": tag, "assets": [
            { "name": "Whaddabout-U.ipa", "digest": "sha256:00", "browser_download_url": "https://x/ipa" },
            { "name": "Whaddabout-U-setup.exe", "digest": "sha256:AB", "browser_download_url": "https://x/exe" },
            { "name": "Whaddabout-U.app.tar.gz", "digest": null, "browser_download_url": "https://x/mac" },
        ]})
    }

    #[test]
    fn picks_a_newer_package() {
        let found = pick(&sample("v0.7.10"), &Version::new(0, 7, 9), "-setup.exe").unwrap().unwrap();
        assert_eq!((found.url.as_str(), found.sha256.as_str()), ("https://x/exe", "ab"));
        assert_eq!(found.version, Version::new(0, 7, 10));
    }

    #[test]
    fn skips_same_and_older() {
        assert!(pick(&sample("v0.7.9"), &Version::new(0, 7, 9), "-setup.exe").unwrap().is_none());
        assert!(pick(&sample("v0.6.9"), &Version::new(0, 7, 0), "-setup.exe").unwrap().is_none());
    }

    #[test]
    fn waits_for_a_missing_package() {
        assert!(pick(&sample("v1.0.0"), &Version::new(0, 7, 0), ".deb").unwrap().is_none());
    }

    #[test]
    fn refuses_without_checksum() {
        assert!(pick(&sample("v1.0.0"), &Version::new(0, 7, 0), ".app.tar.gz").is_err());
    }

    #[test]
    #[ignore = "needs the internet"]
    fn reads_github_over_https() {
        assert!(!get("https://github.com/MerrickBro/Whaddabout-U").unwrap().is_empty());
    }
}
