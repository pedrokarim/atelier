//! Atelier : application de bureau modulaire, à widgets.
//!
//! Le programme vit dans la zone de notification. Il héberge des modules
//! (Temps d'écran pour commencer), qui apportent des pages et des widgets.
//! Les widgets se posent sur l'accueil ou s'épinglent sur le bureau.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod appearance;
mod autostart;
mod dialogs;
mod hotkey;
mod http;
mod install;
mod ipc;
mod layout;
mod logging;
mod module_switch;
mod modules;
mod paths;
mod secret;
mod shell;
mod ui;
mod update;
mod websocket;
mod webview;

use anyhow::{Result, anyhow};
use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
use windows::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
use windows::Win32::System::Threading::CreateMutexW;
use windows::Win32::UI::WindowsAndMessaging::{
    ASFW_ANY, AllowSetForegroundWindow, FindWindowW, PostMessageW,
};
use windows::core::PCWSTR;

use crate::logging::log_line;

/// Affiche une ligne sur la sortie standard, sans jamais paniquer.
///
/// Compilé en application fenêtrée, le binaire n'a de sortie que si un
/// terminal la lui prête ; `println!` paniquerait quand elle est absente ou
/// fermée (sortie capturée, tube refermé).
macro_rules! say {
    ($($arg:tt)*) => {{
        use std::io::Write;
        let _ = writeln!(std::io::stdout(), $($arg)*);
    }};
}
pub fn to_wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn main() {
    // Relais MCP lancé par Claude Code ou Codex : ses entrée et sortie
    // standard sont des tubes, rien d'autre ne doit y toucher.
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("--mcp-bridge") {
        let port = args.get(1).map(String::as_str).unwrap_or_default();
        if let Err(error) = modules::assistant::run_relay(port) {
            eprintln!("relais MCP : {error:#}");
            std::process::exit(1);
        }
        return;
    }

    // Affiche les messages quand le binaire est lancé depuis un terminal,
    // alors qu'il est compilé en application fenêtrée.
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }

    logging::rotate_if_needed();
    install::cleanup_previous();

    if let Err(error) = run() {
        let message = format!("{error:#}");
        log_line!("erreur fatale : {message}");
        app::show_error(&message);
        std::process::exit(1);
    }
}

fn run() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();

    match args.first().map(String::as_str) {
        None | Some("--show" | "--open") => run_resident(),
        // Relance demandée par Atelier lui-même : attendre que l'ancienne
        // copie ait fini d'enregistrer et rendu son verrou.
        Some("--after") => {
            if let Some(pid) = args.get(1).and_then(|value| value.parse::<u32>().ok()) {
                wait_for_exit(pid);
            }
            run_resident()
        }
        Some("--help" | "-h" | "/?") => {
            print_help();
            Ok(())
        }
        Some("--install") => {
            let path = install::install()?;
            say!("Installé : {}", path.display());
            Ok(())
        }
        Some("--uninstall") => {
            match install::uninstall()? {
                install::Removal::NothingToDo => say!("Rien à désinstaller."),
                install::Removal::Removed => say!("Désinstallation terminée."),
                install::Removal::Deferred => say!("Désinstallation planifiée."),
            }
            Ok(())
        }
        Some("--data-dir") => {
            say!("{}", paths::data_dir()?.display());
            Ok(())
        }
        Some(other) => Err(anyhow!(
            "option inconnue : {other}\nUtilisez --help pour la liste des options."
        )),
    }
}

fn print_help() {
    say!(
        r#"Atelier : widgets et outils du bureau

Sans argument, le programme s'installe dans la zone de notification. S'il
tourne déjà, sa fenêtre principale s'ouvre.

Options :
  --show        Ouvre la fenêtre principale dès le démarrage
  --open <page> Ouvre directement une page (« home », « settings »,
                « screen-time/budgets »…)
  --install     Installe le programme et l'ajoute au menu Démarrer
  --uninstall   Retire l'installation, le raccourci et le démarrage
  --data-dir    Affiche le dossier des données
  --help        Affiche cette aide"#
    );
}

/// Une seule instance par dossier de données : la seconde se contente de
/// réveiller la première, qui ouvre sa fenêtre. Une copie portable, ou une
/// copie de test, tourne donc à côté de la version installée sans la gêner.
fn wait_for_exit(pid: u32) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject,
    };
    unsafe {
        if let Ok(process) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            let _ = WaitForSingleObject(process, 15_000);
            let _ = CloseHandle(process);
        }
    }
}

fn run_resident() -> Result<()> {
    let identity = app::instance_identity()?;
    let mutex_name = to_wide(&format!("Local\\atelier-resident-{identity}"));
    let _guard = unsafe { CreateMutexW(None, true, PCWSTR(mutex_name.as_ptr())) };

    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        let title = to_wide(&app::host_title(&identity));
        if let Ok(hwnd) = unsafe { FindWindowW(app::HOST_CLASS, PCWSTR(title.as_ptr())) } {
            unsafe {
                // Autorise l'instance résidente à passer au premier plan.
                let _ = AllowSetForegroundWindow(ASFW_ANY);
                let _ = PostMessageW(
                    Some(hwnd),
                    ipc::WM_APP_SHOW,
                    Default::default(),
                    Default::default(),
                );
            }
        }
        return Ok(());
    }

    app::App::new()?.run()
}
