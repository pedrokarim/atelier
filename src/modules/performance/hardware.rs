//! Ce qui change rarement : les puces graphiques et leurs pilotes, les écrans,
//! l'alimentation. Relevé toutes les quelques secondes, jamais à chaque
//! mesure.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use windows::Win32::Devices::Display::{
    DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
    DISPLAYCONFIG_DEVICE_INFO_HEADER, DISPLAYCONFIG_MODE_INFO,
    DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED, DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL,
    DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED, DISPLAYCONFIG_PATH_INFO,
    DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, DisplayConfigGetDeviceInfo,
    GetDisplayConfigBufferSizes, QDC_ONLY_ACTIVE_PATHS, QueryDisplayConfig,
};
use windows::Win32::Foundation::{ERROR_SUCCESS, LUID};
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, IDXGIFactory1,
};
use windows::Win32::Graphics::Gdi::{
    DEVMODEW, ENUM_CURRENT_SETTINGS, ENUM_DISPLAY_SETTINGS_MODE, EnumDisplaySettingsW,
};
use windows::Win32::System::Power::{
    GetSystemPowerStatus, PowerGetActiveScheme, PowerReadFriendlyName, SYSTEM_POWER_STATUS,
};
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::core::{GUID, HSTRING};
use winreg::RegKey;
use winreg::enums::HKEY_LOCAL_MACHINE;

use super::analysis::{AMD, Display, INTEL, NVIDIA, Power};

/// Mémoire vidéo propre en deçà de laquelle une puce est dite intégrée.
const INTEGRATED_VRAM: u64 = 1 << 30;

/// Une puce graphique telle que DirectX la décrit.
#[derive(Debug, Clone)]
pub struct AdapterInfo {
    pub luid: String,
    pub name: String,
    pub vendor: u32,
    pub dedicated: u64,
    pub integrated: bool,
}

/// `0x00000000_0x00010772` : la forme que prennent les instances des
/// compteurs `GPU Engine` et `GPU Adapter Memory`.
pub fn luid_text(luid: LUID) -> String {
    format!("0x{:08X}_0x{:08X}", luid.HighPart as u32, luid.LowPart)
}

fn utf16(buffer: &[u16]) -> String {
    let length = buffer
        .iter()
        .position(|unit| *unit == 0)
        .unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..length])
        .trim()
        .to_string()
}

/// Les puces graphiques, sans le rendu logiciel de Windows.
pub fn adapters() -> Vec<AdapterInfo> {
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return Vec::new();
    };
    let mut list: Vec<AdapterInfo> = Vec::new();
    for index in 0.. {
        let Ok(adapter) = (unsafe { factory.EnumAdapters1(index) }) else {
            break;
        };
        let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
            continue;
        }
        let luid = luid_text(desc.AdapterLuid);
        // Une même puce apparaît une fois par écran qu'elle alimente.
        if list.iter().any(|known| known.luid == luid) {
            continue;
        }
        let dedicated = desc.DedicatedVideoMemory as u64;
        list.push(AdapterInfo {
            luid,
            name: utf16(&desc.Description),
            vendor: desc.VendorId,
            dedicated,
            integrated: dedicated < INTEGRATED_VRAM,
        });
    }
    list
}

/// Services des pilotes graphiques, par fabricant.
const DRIVER_SERVICES: [(&str, u32); 6] = [
    ("nvlddmkm", NVIDIA),
    ("igfxn", INTEL),
    ("igfx", INTEL),
    ("amdkmdag", AMD),
    ("amdwddmg", AMD),
    ("amdkmdap", AMD),
];

fn unix_ms(time: SystemTime) -> Option<i64> {
    time.duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as i64)
}

/// Installation du pilote graphique d'un fabricant : la création de son
/// fichier dans le magasin des pilotes (`DriverStore`), où chaque version
/// reçoit un nouveau dossier.
pub fn driver_installed(vendor: u32) -> Option<i64> {
    let services = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Services")
        .ok()?;
    DRIVER_SERVICES
        .iter()
        .filter(|(_, owner)| *owner == vendor)
        .find_map(|(service, _)| {
            let image: String = services
                .open_subkey(service)
                .ok()?
                .get_value("ImagePath")
                .ok()?;
            let path = driver_path(&image)?;
            unix_ms(std::fs::metadata(path).ok()?.created().ok()?)
        })
}

/// `\SystemRoot\System32\…\nvlddmkm.sys` en chemin lisible.
fn driver_path(image: &str) -> Option<PathBuf> {
    let windows = std::env::var_os("SystemRoot")?;
    let image = image.trim().trim_start_matches(r"\??\");
    let lower = image.to_ascii_lowercase();
    let relative = if lower.starts_with(r"\systemroot\") {
        &image[r"\SystemRoot\".len()..]
    } else if lower.starts_with(r"system32\") {
        image
    } else {
        return Some(PathBuf::from(image));
    };
    Some(PathBuf::from(windows).join(relative))
}

/// Démarrage de Windows (ms depuis 1970).
pub fn boot_time() -> i64 {
    let now = unix_ms(SystemTime::now()).unwrap_or(0);
    now - unsafe { GetTickCount64() } as i64
}

/// Les écrans allumés, leur fréquence et la plus haute qu'ils acceptent.
pub fn displays() -> Vec<Display> {
    let mut paths_count = 0u32;
    let mut modes_count = 0u32;
    unsafe {
        if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut paths_count, &mut modes_count)
            != ERROR_SUCCESS
        {
            return Vec::new();
        }
    }
    let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); paths_count as usize];
    let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); modes_count as usize];
    let status = unsafe {
        QueryDisplayConfig(
            QDC_ONLY_ACTIVE_PATHS,
            &mut paths_count,
            paths.as_mut_ptr(),
            &mut modes_count,
            modes.as_mut_ptr(),
            None,
        )
    };
    if status != ERROR_SUCCESS {
        return Vec::new();
    }
    paths.truncate(paths_count as usize);

    paths
        .iter()
        .filter_map(|path| {
            let target = &path.targetInfo;
            let mut name = DISPLAYCONFIG_TARGET_DEVICE_NAME {
                header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
                    r#type: DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
                    size: size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32,
                    adapterId: target.adapterId,
                    id: target.id,
                },
                ..Default::default()
            };
            let mut source = DISPLAYCONFIG_SOURCE_DEVICE_NAME {
                header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
                    r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                    size: size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32,
                    adapterId: path.sourceInfo.adapterId,
                    id: path.sourceInfo.id,
                },
                ..Default::default()
            };
            unsafe {
                DisplayConfigGetDeviceInfo(&mut name.header);
                if DisplayConfigGetDeviceInfo(&mut source.header) != 0 {
                    return None;
                }
            }

            let gdi = utf16(&source.viewGdiDeviceName);
            let (width, height, current) = current_mode(&gdi)?;
            let technology = name.outputTechnology;
            let internal = technology == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL
                || technology == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED
                || technology == DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED;
            let rational = target.refreshRate;
            let refresh = if rational.Denominator > 0 {
                f64::from(rational.Numerator) / f64::from(rational.Denominator)
            } else {
                f64::from(current)
            };

            Some(Display {
                name: utf16(&name.monitorFriendlyDeviceName),
                internal,
                adapter: luid_text(target.adapterId),
                width,
                height,
                refresh: (refresh * 100.0).round() / 100.0,
                max_refresh: max_refresh(&gdi, width, height).max(current),
            })
        })
        .collect()
}

fn mode(gdi: &str, index: ENUM_DISPLAY_SETTINGS_MODE) -> Option<DEVMODEW> {
    let mut mode = DEVMODEW {
        dmSize: size_of::<DEVMODEW>() as u16,
        ..Default::default()
    };
    unsafe { EnumDisplaySettingsW(&HSTRING::from(gdi), index, &mut mode) }
        .as_bool()
        .then_some(mode)
}

fn current_mode(gdi: &str) -> Option<(u32, u32, u32)> {
    let current = mode(gdi, ENUM_CURRENT_SETTINGS)?;
    Some((
        current.dmPelsWidth,
        current.dmPelsHeight,
        current.dmDisplayFrequency,
    ))
}

/// La plus haute fréquence proposée à cette définition.
fn max_refresh(gdi: &str, width: u32, height: u32) -> u32 {
    (0..)
        .map_while(|index| mode(gdi, ENUM_DISPLAY_SETTINGS_MODE(index)))
        .filter(|mode| mode.dmPelsWidth == width && mode.dmPelsHeight == height)
        .map(|mode| mode.dmDisplayFrequency)
        .max()
        .unwrap_or(0)
}

/// Modes d'alimentation fournis par Windows.
const SCHEME_SAVER: GUID = GUID::from_u128(0xa1841308_3541_4fab_bc81_f71556f20b4a);
const SCHEME_BALANCED: GUID = GUID::from_u128(0x381b4222_f694_41f0_9685_ff5bb260df2e);
const SCHEME_HIGH: GUID = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);
const SCHEME_ULTIMATE: GUID = GUID::from_u128(0xe9a42b02_d5df_448d_aa00_03f14749eb61);

pub fn power() -> Power {
    let mut status = SYSTEM_POWER_STATUS::default();
    let read = unsafe { GetSystemPowerStatus(&mut status) }.is_ok();
    let (scheme, scheme_kind) = scheme();
    Power {
        on_ac: match (read, status.ACLineStatus) {
            (true, 0) => Some(false),
            (true, 1) => Some(true),
            _ => None,
        },
        // 128 : aucune batterie ; 255 : état inconnu.
        battery: (read && status.BatteryFlag & 128 == 0 && status.BatteryLifePercent <= 100)
            .then_some(status.BatteryLifePercent),
        saver: read && status.SystemStatusFlag == 1,
        scheme,
        scheme_kind: scheme_kind.to_string(),
    }
}

fn scheme() -> (Option<String>, &'static str) {
    unsafe {
        let mut active: *mut GUID = std::ptr::null_mut();
        if PowerGetActiveScheme(None, &mut active) != ERROR_SUCCESS || active.is_null() {
            return (None, "other");
        }
        let guid = *active;
        let mut size = 0u32;
        let mut name = None;
        if PowerReadFriendlyName(None, Some(active), None, None, None, &mut size) == ERROR_SUCCESS
            && size >= 2
        {
            let mut buffer = vec![0u16; (size as usize).div_ceil(2)];
            if PowerReadFriendlyName(
                None,
                Some(active),
                None,
                None,
                Some(buffer.as_mut_ptr().cast()),
                &mut size,
            ) == ERROR_SUCCESS
            {
                name = Some(utf16(&buffer)).filter(|text| !text.is_empty());
            }
        }
        let _ = LocalFree(Some(HLOCAL(active.cast())));

        let kind = match guid {
            SCHEME_SAVER => "saver",
            SCHEME_BALANCED => "balanced",
            SCHEME_HIGH | SCHEME_ULTIMATE => "performance",
            _ => "other",
        };
        (name, kind)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn driver_paths() {
        let root = std::env::var("SystemRoot").unwrap();
        assert_eq!(
            driver_path(r"\SystemRoot\System32\DriverStore\x\nvlddmkm.sys").unwrap(),
            PathBuf::from(&root).join(r"System32\DriverStore\x\nvlddmkm.sys")
        );
        assert_eq!(
            driver_path(r"System32\drivers\igdkmd64.sys").unwrap(),
            PathBuf::from(&root).join(r"System32\drivers\igdkmd64.sys")
        );
    }

    #[test]
    fn luid_matches_the_counters() {
        let luid = LUID {
            LowPart: 0x10772,
            HighPart: 0,
        };
        assert_eq!(luid_text(luid), "0x00000000_0x00010772");
    }
}
