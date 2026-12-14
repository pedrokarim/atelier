//! Volume de la sortie audio par défaut, et de chaque programme qui y joue
//! (le mélangeur de volume de Windows). Le panneau « Son » de l'île le lit
//! et le règle.

use std::collections::BTreeMap;

use anyhow::{Context, Result, anyhow};
use serde::Serialize;
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    AudioSessionStateExpired, IAudioSessionControl2, IAudioSessionManager2, IMMDevice,
    IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator, eMultimedia, eRender,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, STGM_READ,
};
use windows::core::{GUID, Interface};

use crate::modules::screen_time::probe;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mixer {
    /// Nom de la sortie (« Casque », « Haut-parleurs »).
    pub device: String,
    /// De 0 à 1.
    pub master: f32,
    pub muted: bool,
    pub apps: Vec<AppVolume>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVolume {
    /// Chemin de l'exécutable, en minuscules : regroupe les sessions d'un
    /// même programme (un navigateur en ouvre plusieurs).
    pub key: String,
    pub name: String,
    pub icon: Option<String>,
    pub volume: f32,
    pub active: bool,
}

fn device() -> Result<IMMDevice> {
    unsafe {
        // Chaque requête a son propre fil : COM s'y prépare à chaque fois.
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .context("audio indisponible")?;
        enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .context("aucune sortie audio")
    }
}

fn friendly_name(device: &IMMDevice) -> String {
    unsafe {
        let Ok(store) = device.OpenPropertyStore(STGM_READ) else {
            return String::new();
        };
        let Ok(value) = store.GetValue(&PKEY_Device_FriendlyName) else {
            return String::new();
        };
        let Ok(text) = PropVariantToStringAlloc(&value) else {
            return String::new();
        };
        let name = text.to_string().unwrap_or_default();
        CoTaskMemFree(Some(text.0 as *const _));
        name
    }
}

/// Les sessions de la sortie, regroupées par programme.
fn sessions(device: &IMMDevice) -> Result<Vec<(String, ISimpleAudioVolume, bool)>> {
    unsafe {
        let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None)?;
        let list = manager.GetSessionEnumerator()?;
        let mut out = Vec::new();
        for index in 0..list.GetCount()? {
            let control = list.GetSession(index)?;
            let state = control.GetState()?;
            if state == AudioSessionStateExpired {
                continue;
            }
            let control: IAudioSessionControl2 = control.cast()?;
            // Les sons du système ont leur propre ligne dans Windows ; ici
            // le volume général les couvre.
            if control.IsSystemSoundsSession().0 == 0 {
                continue;
            }
            let pid = control.GetProcessId().unwrap_or(0);
            let Some(path) = probe::process_path(pid) else {
                continue;
            };
            let volume: ISimpleAudioVolume = control.cast()?;
            out.push((path, volume, state.0 == 1));
        }
        Ok(out)
    }
}

pub fn mixer() -> Result<Mixer> {
    let device = device()?;
    let (master, muted) = unsafe {
        let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        (
            endpoint.GetMasterVolumeLevelScalar()?,
            endpoint.GetMute()?.as_bool(),
        )
    };
    let mut apps: BTreeMap<String, AppVolume> = BTreeMap::new();
    for (path, volume, active) in sessions(&device)? {
        let key = path.to_lowercase();
        let level = unsafe { volume.GetMasterVolume() }.unwrap_or(1.0);
        match apps.get_mut(&key) {
            Some(app) => app.active |= active,
            None => {
                apps.insert(
                    key.clone(),
                    AppVolume {
                        key,
                        name: app_name(&path),
                        icon: probe::executable_icon(&path),
                        volume: level,
                        active,
                    },
                );
            }
        }
    }
    let mut apps: Vec<AppVolume> = apps.into_values().collect();
    // Ce qui joue d'abord, puis par nom.
    apps.sort_by(|a, b| b.active.cmp(&a.active).then_with(|| a.name.cmp(&b.name)));
    Ok(Mixer {
        device: friendly_name(&device),
        master,
        muted,
        apps,
    })
}

/// Règle le volume général (`master`) ou celui d'un programme (son chemin).
pub fn set_volume(key: &str, value: f32) -> Result<()> {
    let value = value.clamp(0.0, 1.0);
    let device = device()?;
    let context = GUID::zeroed();
    unsafe {
        if key == "master" {
            let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            endpoint.SetMasterVolumeLevelScalar(value, &context)?;
            return Ok(());
        }
        let mut found = false;
        for (path, volume, _) in sessions(&device)? {
            if path.to_lowercase() == key {
                volume.SetMasterVolume(value, &context)?;
                found = true;
            }
        }
        if found {
            Ok(())
        } else {
            Err(anyhow!("ce programme ne joue plus de son"))
        }
    }
}

/// Le nom que le programme se donne ; celui de son fichier pour un
/// programme de Windows, qui ne dit que « Microsoft® Windows® Operating
/// System ».
fn app_name(path: &str) -> String {
    probe::executable_name(path)
        .filter(|name| !name.contains("Operating System"))
        .unwrap_or_else(|| file_stem(path))
}

fn file_stem(path: &str) -> String {
    let file = path.rsplit('\\').next().unwrap_or(path);
    file.strip_suffix(".exe").unwrap_or(file).to_string()
}

#[cfg(test)]
mod tests {
    /// Lit le mélangeur de la machine : `cargo test mixer_live -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn mixer_live() {
        let mixer = super::mixer().unwrap();
        println!(
            "{} : {:.0} %, muet {}",
            mixer.device,
            mixer.master * 100.0,
            mixer.muted
        );
        for app in mixer.apps {
            println!(
                "{} | {:.0} % | actif {} | icône {}",
                app.name,
                app.volume * 100.0,
                app.active,
                app.icon.is_some()
            );
        }
    }
}
