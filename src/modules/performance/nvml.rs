//! NVML, la bibliothèque de mesure livrée avec le pilote NVIDIA
//! (`System32\nvml.dll`). Chargée à la première lecture ; sans carte NVIDIA,
//! elle est simplement absente.
//!
//! Interroger la carte la tire de son sommeil sur un portable : l'appelant ne
//! le fait que si un programme s'en sert déjà, ou si la page est ouverte.

use std::ffi::{c_char, c_void};
use std::sync::{Mutex, OnceLock};

use windows::Win32::Foundation::HMODULE;
use windows::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows::core::{PCSTR, w};

use super::analysis::Nvidia;

type Device = *mut c_void;
type Status = i32;

const SUCCESS: Status = 0;
const TEMPERATURE_GPU: u32 = 0;
const CLOCK_GRAPHICS: u32 = 0;

#[repr(C)]
#[derive(Default)]
struct Utilization {
    gpu: u32,
    memory: u32,
}

#[repr(C)]
#[derive(Default)]
struct MemoryInfo {
    total: u64,
    free: u64,
    used: u64,
}

type Init = unsafe extern "C" fn() -> Status;
type Count = unsafe extern "C" fn(*mut u32) -> Status;
type ByIndex = unsafe extern "C" fn(u32, *mut Device) -> Status;
type DeviceText = unsafe extern "C" fn(Device, *mut c_char, u32) -> Status;
type SystemText = unsafe extern "C" fn(*mut c_char, u32) -> Status;
type DeviceU32 = unsafe extern "C" fn(Device, *mut u32) -> Status;
type DeviceRange = unsafe extern "C" fn(Device, *mut u32, *mut u32) -> Status;
type DeviceKind = unsafe extern "C" fn(Device, u32, *mut u32) -> Status;
type DeviceRates = unsafe extern "C" fn(Device, *mut Utilization) -> Status;
type DeviceU64 = unsafe extern "C" fn(Device, *mut u64) -> Status;
type DeviceMemory = unsafe extern "C" fn(Device, *mut MemoryInfo) -> Status;

struct Functions {
    shutdown: Init,
    device_count: Count,
    handle_by_index: ByIndex,
    name: DeviceText,
    driver_version: SystemText,
    enforced_limit: DeviceU32,
    default_limit: DeviceU32,
    limit_constraints: DeviceRange,
    power_usage: DeviceU32,
    temperature: DeviceKind,
    clock: DeviceKind,
    max_clock: DeviceKind,
    utilization: DeviceRates,
    reasons: DeviceU64,
    memory: DeviceMemory,
}

struct Library {
    functions: Functions,
    device: Device,
}

// La poignée de la carte n'est qu'un identifiant opaque : NVML accepte les
// appels de n'importe quel fil, et `LIBRARY` les sérialise.
unsafe impl Send for Library {}

static LIBRARY: OnceLock<Option<Mutex<Library>>> = OnceLock::new();

type Address = unsafe extern "system" fn() -> isize;

/// Adresse d'une fonction, sous le premier des noms qui existe.
unsafe fn symbol(module: HMODULE, names: &[&[u8]]) -> Option<Address> {
    names
        .iter()
        .find_map(|name| unsafe { GetProcAddress(module, PCSTR(name.as_ptr())) })
}

/// Charge une fonction et lui donne sa signature, celle de l'en-tête
/// `nvml.h`.
macro_rules! load {
    ($module:expr, $signature:ty, $($name:literal),+) => {{
        let address = unsafe { symbol($module, &[$(concat!($name, "\0").as_bytes()),+]) }?;
        // SAFETY : `$signature` est la signature déclarée par `nvml.h`.
        unsafe { std::mem::transmute::<Address, $signature>(address) }
    }};
}

fn open() -> Option<Library> {
    // Le dossier système seulement : une `nvml.dll` posée à côté d'Atelier
    // ne serait jamais chargée.
    let module =
        unsafe { LoadLibraryExW(w!("nvml.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32) }.ok()?;

    let init = load!(module, Init, "nvmlInit_v2", "nvmlInit");
    let functions = Functions {
        shutdown: load!(module, Init, "nvmlShutdown"),
        device_count: load!(module, Count, "nvmlDeviceGetCount_v2", "nvmlDeviceGetCount"),
        handle_by_index: load!(
            module,
            ByIndex,
            "nvmlDeviceGetHandleByIndex_v2",
            "nvmlDeviceGetHandleByIndex"
        ),
        name: load!(module, DeviceText, "nvmlDeviceGetName"),
        driver_version: load!(module, SystemText, "nvmlSystemGetDriverVersion"),
        enforced_limit: load!(module, DeviceU32, "nvmlDeviceGetEnforcedPowerLimit"),
        default_limit: load!(
            module,
            DeviceU32,
            "nvmlDeviceGetPowerManagementDefaultLimit"
        ),
        limit_constraints: load!(
            module,
            DeviceRange,
            "nvmlDeviceGetPowerManagementLimitConstraints"
        ),
        power_usage: load!(module, DeviceU32, "nvmlDeviceGetPowerUsage"),
        temperature: load!(module, DeviceKind, "nvmlDeviceGetTemperature"),
        clock: load!(module, DeviceKind, "nvmlDeviceGetClockInfo"),
        max_clock: load!(module, DeviceKind, "nvmlDeviceGetMaxClockInfo"),
        utilization: load!(module, DeviceRates, "nvmlDeviceGetUtilizationRates"),
        reasons: load!(
            module,
            DeviceU64,
            "nvmlDeviceGetCurrentClocksEventReasons",
            "nvmlDeviceGetCurrentClocksThrottleReasons"
        ),
        memory: load!(module, DeviceMemory, "nvmlDeviceGetMemoryInfo"),
    };

    unsafe {
        if init() != SUCCESS {
            return None;
        }
        let mut count = 0u32;
        let mut device: Device = std::ptr::null_mut();
        // Un portable n'a qu'une carte NVIDIA : la première.
        if (functions.device_count)(&mut count) != SUCCESS
            || count == 0
            || (functions.handle_by_index)(0, &mut device) != SUCCESS
        {
            (functions.shutdown)();
            return None;
        }
        Some(Library { functions, device })
    }
}

fn text(buffer: &[c_char]) -> String {
    let bytes: Vec<u8> = buffer
        .iter()
        .take_while(|byte| **byte != 0)
        .map(|byte| *byte as u8)
        .collect();
    String::from_utf8_lossy(&bytes).into_owned()
}

/// La valeur, si l'appel a réussi : beaucoup de mesures manquent sur un
/// portable (`N/A` dans `nvidia-smi`).
fn read<T: Default>(call: impl FnOnce(*mut T) -> Status) -> Option<T> {
    let mut value = T::default();
    (call(&mut value) == SUCCESS).then_some(value)
}

/// Ce que le pilote dit de la carte, ou `None` sans carte NVIDIA.
pub fn reading() -> Option<Nvidia> {
    let library = LIBRARY.get_or_init(|| open().map(Mutex::new)).as_ref()?;
    let library = library.lock().unwrap();
    let f = &library.functions;
    let device = library.device;
    let watts = |milliwatts: u32| f64::from(milliwatts) / 1000.0;

    unsafe {
        let mut name = [0 as c_char; 96];
        let mut driver = [0 as c_char; 80];
        (f.name)(device, name.as_mut_ptr(), name.len() as u32);
        (f.driver_version)(driver.as_mut_ptr(), driver.len() as u32);

        let mut min = 0u32;
        let mut max = 0u32;
        let max_limit = ((f.limit_constraints)(device, &mut min, &mut max) == SUCCESS && max > 0)
            .then(|| watts(max));
        let memory = read::<MemoryInfo>(|value| (f.memory)(device, value));

        Some(Nvidia {
            name: text(&name),
            driver: text(&driver),
            power: read(|value| (f.power_usage)(device, value)).map(watts),
            limit: read(|value| (f.enforced_limit)(device, value)).map(watts),
            default_limit: read(|value| (f.default_limit)(device, value)).map(watts),
            max_limit,
            temperature: read(|value| (f.temperature)(device, TEMPERATURE_GPU, value)),
            clock: read(|value| (f.clock)(device, CLOCK_GRAPHICS, value)),
            max_clock: read(|value| (f.max_clock)(device, CLOCK_GRAPHICS, value)),
            load: read::<Utilization>(|value| (f.utilization)(device, value))
                .map(|rates| rates.gpu),
            memory_used: memory.as_ref().map(|info| info.used),
            memory_total: memory.as_ref().map(|info| info.total),
            reasons: read(|value| (f.reasons)(device, value)),
        })
    }
}

/// Libère la bibliothèque à l'arrêt du programme.
pub fn shutdown() {
    if let Some(Some(library)) = LIBRARY.get() {
        let library = library.lock().unwrap();
        unsafe {
            (library.functions.shutdown)();
        }
    }
}
