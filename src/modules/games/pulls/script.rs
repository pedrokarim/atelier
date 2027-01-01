//! Un raccourci PowerShell par jeu, indépendant des comptes et des exports.

use super::{Path, PathBuf, Result, Value, anyhow, dir, json};
use anyhow::Context;
use std::process::Command;

fn shortcut(game: &str) -> Result<PathBuf> {
    Ok(dir()?.join("scripts").join(format!("{game}.txt")))
}

pub(super) fn saved(game: &str) -> Option<String> {
    std::fs::read_to_string(shortcut(game).ok()?).ok()
}

fn validate(path: &Path) -> Result<()> {
    if !path.is_absolute()
        || !path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("ps1"))
    {
        return Err(anyhow!("choisissez un script PowerShell (.ps1)"));
    }
    if !path.is_file() {
        return Err(anyhow!(
            "script introuvable, choisissez à nouveau le fichier"
        ));
    }
    Ok(())
}

pub(super) fn pick(game: &str) -> Result<Value> {
    let filter = crate::dialogs::Filter {
        label: "Script PowerShell",
        patterns: "*.ps1",
    };
    let Some(path) = crate::dialogs::open_file("Choisir un script PowerShell", &[filter]) else {
        return Ok(Value::Null);
    };
    validate(Path::new(&path))?;
    crate::paths::write_atomic(&shortcut(game)?, path.as_bytes())?;
    Ok(json!(path))
}

fn powershell() -> Result<PathBuf> {
    if let Some(root) = std::env::var_os("ProgramFiles") {
        let pwsh = PathBuf::from(root).join(r"PowerShell\7\pwsh.exe");
        if pwsh.is_file() {
            return Ok(pwsh);
        }
    }
    let windows = std::env::var_os("SystemRoot").context("dossier Windows introuvable")?;
    Ok(PathBuf::from(windows).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"))
}

pub(super) fn run(game: &str) -> Result<Value> {
    let path = saved(game).context("choisissez d’abord un script PowerShell")?;
    let path = Path::new(&path);
    validate(path)?;
    Command::new(powershell()?)
        .args(["-NoProfile", "-File"])
        .arg(path)
        .current_dir(path.parent().context("dossier du script introuvable")?)
        .spawn()
        .context("impossible de lancer PowerShell")?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_existing_absolute_scripts_are_allowed() {
        assert!(validate(Path::new("local.ps1")).is_err());
        assert!(validate(&std::env::current_exe().unwrap()).is_err());
        let path = std::env::temp_dir().join(format!("Atelier & test {}.PS1", std::process::id()));
        std::fs::File::create_new(&path).unwrap();
        let result = validate(&path);
        std::fs::remove_file(&path).unwrap();
        result.unwrap();
        assert!(validate(&path).is_err());
    }
}
