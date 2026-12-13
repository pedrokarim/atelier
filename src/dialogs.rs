//! Sélecteurs de fichier et de dossier de Windows, partagés par les modules.
//!
//! Chaque appel bloque le fil qui l'a fait jusqu'à ce que l'utilisateur
//! choisisse ou annule : un module l'appelle depuis son propre fil, jamais
//! depuis celui de l'interface.

use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    CoTaskMemFree, CoUninitialize,
};
use windows::Win32::UI::Controls::Dialogs::{GetOpenFileNameW, OFN_FILEMUSTEXIST, OPENFILENAMEW};
use windows::Win32::UI::Shell::{
    FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH,
};
use windows::core::{PCWSTR, PWSTR};

/// Un type de fichier proposé : son nom et ses motifs (`*.exe;*.lnk`).
pub struct Filter<'a> {
    pub label: &'a str,
    pub patterns: &'a str,
}

/// Choisit un fichier existant. `None` si l'utilisateur annule.
pub fn open_file(title: &str, filters: &[Filter]) -> Option<String> {
    let mut buffer = [0u16; 1024];
    let mut text = String::new();
    for filter in filters {
        text.push_str(filter.label);
        text.push('\0');
        text.push_str(filter.patterns);
        text.push('\0');
    }
    text.push_str("Tous les fichiers\0*.*\0\0");
    let filter: Vec<u16> = text.encode_utf16().collect();
    let title = crate::to_wide(title);

    let mut options = OPENFILENAMEW {
        lStructSize: size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()),
        lpstrFile: PWSTR(buffer.as_mut_ptr()),
        nMaxFile: buffer.len() as u32,
        lpstrTitle: PCWSTR(title.as_ptr()),
        Flags: OFN_FILEMUSTEXIST,
        ..Default::default()
    };
    if !unsafe { GetOpenFileNameW(&mut options) }.as_bool() {
        return None;
    }
    let end = buffer.iter().position(|value| *value == 0).unwrap_or(0);
    Some(String::from_utf16_lossy(&buffer[..end]))
}

/// Choisit un dossier. `None` si l'utilisateur annule.
pub fn pick_folder(title: &str) -> Option<String> {
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let chosen = (|| -> windows::core::Result<String> {
            let dialog: IFileOpenDialog =
                CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            dialog.SetOptions(dialog.GetOptions()? | FOS_PICKFOLDERS)?;
            let title = crate::to_wide(title);
            dialog.SetTitle(PCWSTR(title.as_ptr()))?;
            dialog.Show(None)?;
            let path = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let text = path.to_string().unwrap_or_default();
            CoTaskMemFree(Some(path.0 as _));
            Ok(text)
        })();
        if initialized {
            CoUninitialize();
        }
        chosen.ok().filter(|path| !path.is_empty())
    }
}
