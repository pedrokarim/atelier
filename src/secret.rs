//! Chiffrement des secrets enregistrés sur le disque (clés d'API, jetons) par
//! DPAPI : un secret ne se déchiffre que dans la session Windows qui l'a
//! enregistré. Le texte chiffré est rangé en base64.

use anyhow::{Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Security::Cryptography::{
    CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
};
use windows::core::PCWSTR;

/// Copie un bloc rendu par DPAPI, puis le libère.
fn take(blob: CRYPT_INTEGER_BLOB) -> Vec<u8> {
    let bytes = unsafe { std::slice::from_raw_parts(blob.pbData, blob.cbData as usize) }.to_vec();
    unsafe {
        let _ = LocalFree(Some(HLOCAL(blob.pbData as *mut _)));
    }
    bytes
}

/// Chiffre `plain` pour la session Windows en cours.
pub fn protect(plain: &str) -> Result<String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: plain.len() as u32,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(
            &input,
            PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    }
    .map_err(|error| anyhow!("chiffrement impossible ({error})"))?;
    Ok(STANDARD.encode(take(output)))
}

/// Déchiffre ce que `protect` a rendu.
pub fn unprotect(stored: &str) -> Result<String> {
    let mut bytes = STANDARD
        .decode(stored)
        .map_err(|_| anyhow!("secret enregistré illisible"))?;
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_mut_ptr(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(
            &input,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    }
    .map_err(|_| anyhow!("secret illisible dans cette session Windows"))?;
    String::from_utf8(take(output)).map_err(|_| anyhow!("secret enregistré illisible"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn round_trip() {
        let stored = super::protect("sk-test-123").unwrap();
        assert!(!stored.contains("sk-test"));
        assert_eq!(super::unprotect(&stored).unwrap(), "sk-test-123");
    }
}
