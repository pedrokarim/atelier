//! Compteurs de performance de Windows (PDH), lus sans droits
//! d'administrateur.
//!
//! Les chemins sont donnés en anglais : `PdhAddEnglishCounterW` les retrouve
//! sur un Windows en français, où `Get-Counter '\Processor Information(*)…'`
//! échoue. Un compteur de taux (pourcentage, octets par seconde) se mesure
//! entre deux relevés : le premier ne donne rien.

use windows::Win32::System::Performance::{
    PDH_CSTATUS_NEW_DATA, PDH_CSTATUS_VALID_DATA, PDH_FMT, PDH_FMT_COUNTERVALUE,
    PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY, PDH_MORE_DATA,
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhGetFormattedCounterValue, PdhOpenQueryW,
};
use windows::core::{HSTRING, PCWSTR};

/// Valeur en nombre à virgule, sans plafond à 100 : la fréquence d'un
/// processeur qui accélère dépasse 100 % de sa fréquence de base.
const FORMAT: PDH_FMT = PDH_FMT(PDH_FMT_DOUBLE.0 | 0x8000);

fn valid(status: u32) -> bool {
    status == PDH_CSTATUS_VALID_DATA || status == PDH_CSTATUS_NEW_DATA
}

/// Une requête : quelques compteurs relevés ensemble.
pub struct Query {
    handle: PDH_HQUERY,
    counters: Vec<Option<PDH_HCOUNTER>>,
    primed: bool,
}

// Une requête PDH n'est jamais partagée : elle vit sur le fil du relevé.
unsafe impl Send for Query {}

impl Query {
    /// Ouvre une requête. Un compteur absent de cette machine reste `None` :
    /// les autres fonctionnent.
    pub fn open(paths: &[&str]) -> Option<Query> {
        let mut handle = PDH_HQUERY::default();
        if unsafe { PdhOpenQueryW(PCWSTR::null(), 0, &mut handle) } != 0 {
            return None;
        }
        let counters = paths
            .iter()
            .map(|path| {
                let mut counter = PDH_HCOUNTER::default();
                let status = unsafe {
                    PdhAddEnglishCounterW(handle, &HSTRING::from(*path), 0, &mut counter)
                };
                (status == 0).then_some(counter)
            })
            .collect();
        Some(Query {
            handle,
            counters,
            primed: false,
        })
    }

    /// Relève tous les compteurs. Renvoie `false` au premier relevé, dont les
    /// taux ne sont pas encore calculables.
    pub fn collect(&mut self) -> bool {
        let ok = unsafe { PdhCollectQueryData(self.handle) } == 0;
        let ready = ok && self.primed;
        self.primed |= ok;
        ready
    }

    /// Valeur d'un compteur sans instance multiple.
    pub fn value(&self, index: usize) -> Option<f64> {
        let counter = (*self.counters.get(index)?)?;
        let mut value = PDH_FMT_COUNTERVALUE::default();
        let status = unsafe { PdhGetFormattedCounterValue(counter, FORMAT, None, &mut value) };
        (status == 0 && valid(value.CStatus)).then_some(unsafe { value.Anonymous.doubleValue })
    }

    /// Valeur de chaque instance d'un compteur à caractère générique (`(*)`).
    pub fn array(&self, index: usize) -> Vec<(String, f64)> {
        let Some(Some(counter)) = self.counters.get(index).copied() else {
            return Vec::new();
        };

        let mut size = 0u32;
        let mut count = 0u32;
        let status =
            unsafe { PdhGetFormattedCounterArrayW(counter, FORMAT, &mut size, &mut count, None) };
        if status != PDH_MORE_DATA || size == 0 {
            return Vec::new();
        }

        // Tampon aligné sur 8 octets : il commence par les éléments, suivis
        // des noms qu'ils désignent.
        let mut buffer = vec![0u64; (size as usize).div_ceil(8)];
        let items = buffer.as_mut_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>();
        let status = unsafe {
            PdhGetFormattedCounterArrayW(counter, FORMAT, &mut size, &mut count, Some(items))
        };
        if status != 0 {
            return Vec::new();
        }

        let items = unsafe { std::slice::from_raw_parts(items, count as usize) };
        items
            .iter()
            .filter(|item| valid(item.FmtValue.CStatus))
            .map(|item| {
                let name = unsafe { item.szName.to_string() }.unwrap_or_default();
                (name, unsafe { item.FmtValue.Anonymous.doubleValue })
            })
            .collect()
    }
}

impl Drop for Query {
    fn drop(&mut self) {
        unsafe {
            PdhCloseQuery(self.handle);
        }
    }
}
