//! Sélecteurs de fichier et de dossier de Windows, partagés par les modules.
//!
//! Chaque appel bloque le fil qui l'a fait jusqu'à ce que l'utilisateur
//! choisisse ou annule : un module l'appelle depuis son propre fil, jamais
//! depuis celui de l'interface.

use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    CoTaskMemFree, CoUninitialize,
};
use windows::Win32::UI::Controls::Dialogs::{
    GetOpenFileNameW, GetSaveFileNameW, OFN_FILEMUSTEXIST, OFN_OVERWRITEPROMPT, OFN_PATHMUSTEXIST,
    OPENFILENAMEW,
};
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
    file_dialog(title, filters, "", None)
}

/// Choisit où enregistrer un fichier, nommé `name` par défaut. Windows
/// demande confirmation avant d'en remplacer un. `None` si l'utilisateur annule.
pub fn save_file(title: &str, filter: Filter, name: &str, extension: &str) -> Option<String> {
    file_dialog(title, &[filter], name, Some(extension))
}

/// La boîte commune : enregistrement si `save` donne une extension par
/// défaut, ouverture sinon.
fn file_dialog(title: &str, filters: &[Filter], name: &str, save: Option<&str>) -> Option<String> {
    let mut buffer = [0u16; 1024];
    // Le dernier caractère reste nul : il termine le nom proposé.
    let room = buffer.len() - 1;
    for (place, unit) in buffer[..room].iter_mut().zip(name.encode_utf16()) {
        *place = unit;
    }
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
    let extension = crate::to_wide(save.unwrap_or(""));

    let mut options = OPENFILENAMEW {
        lStructSize: size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()),
        lpstrFile: PWSTR(buffer.as_mut_ptr()),
        nMaxFile: buffer.len() as u32,
        lpstrTitle: PCWSTR(title.as_ptr()),
        Flags: if save.is_some() {
            OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST
        } else {
            OFN_FILEMUSTEXIST
        },
        ..Default::default()
    };
    let chosen = unsafe {
        if save.is_some() {
            options.lpstrDefExt = PCWSTR(extension.as_ptr());
            GetSaveFileNameW(&mut options)
        } else {
            GetOpenFileNameW(&mut options)
        }
    };
    if !chosen.as_bool() {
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
