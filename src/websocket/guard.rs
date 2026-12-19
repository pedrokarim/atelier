//! Fil de garde d'une WebSocket : poignées partagées entre fils, délai de
//! réception, arrêt depuis un autre fil.

use std::ffi::c_void;
use std::fmt;
use std::sync::atomic::{AtomicPtr, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use windows::Win32::Networking::WinHttp::WinHttpCloseHandle;

use crate::http::Handle;

/// Ce que partagent la WebSocket, son fil de garde et ses `Stopper`.
pub(super) struct Shared {
    /// Poignée de la WebSocket, mise à nul une fois fermée : le fil de garde
    /// peut la fermer pendant qu'un `receive` attend, ce qui l'interrompt.
    pub(super) socket: AtomicPtr<c_void>,
    pub(super) guard: Mutex<Guard>,
    pub(super) wake: Condvar,
    // Fermées après la WebSocket, dans cet ordre.
    pub(super) _connection: Handle,
    pub(super) _session: Handle,
}

// Les appels WinHTTP faits depuis un autre fil (`WinHttpWebSocketShutdown`,
// `WinHttpCloseHandle`) sont prévus pour interrompre un appel en cours.
unsafe impl Send for Shared {}
unsafe impl Sync for Shared {}

impl Shared {
    pub(super) fn raw(&self) -> *mut c_void {
        self.socket.load(Ordering::Acquire)
    }

    /// Ferme la poignée de la WebSocket, une seule fois. Un `receive` en
    /// attente rend alors `ERROR_WINHTTP_OPERATION_CANCELLED` (12017).
    // shortcut: un `receive` qui a lu la poignée juste avant sa fermeture
    // l'utilise fermée ; WinHTTP valide ses poignées, mais ce cas précis n'a
    // pas été provoqué. Y revenir si un plantage apparaît à la reconnexion.
    pub(super) fn abort(&self) {
        let raw = self.socket.swap(std::ptr::null_mut(), Ordering::AcqRel);
        if !raw.is_null() {
            unsafe {
                let _ = WinHttpCloseHandle(raw);
            }
        }
    }
}

impl Drop for Shared {
    fn drop(&mut self) {
        self.abort();
    }
}

/// État du fil de garde.
#[derive(Default)]
pub(super) struct Guard {
    pub(super) timeout: Option<Duration>,
    /// Échéance du `receive` en cours, s'il y en a un et un délai.
    pub(super) until: Option<Instant>,
    pub(super) expired: bool,
    pub(super) finished: bool,
}

/// Fil de garde : ferme la WebSocket quand un `receive` dépasse son délai.
pub(super) fn watch(shared: Arc<Shared>) {
    let mut guard = shared.guard.lock().unwrap();
    while !guard.finished {
        match guard.until {
            None => guard = shared.wake.wait(guard).unwrap(),
            Some(until) => {
                let now = Instant::now();
                if now >= until {
                    guard.expired = true;
                    guard.until = None;
                    shared.abort();
                } else {
                    guard = shared.wake.wait_timeout(guard, until - now).unwrap().0;
                }
            }
        }
    }
}

/// Rien n'est arrivé pendant le délai de réception. La WebSocket est fermée :
/// il faut en ouvrir une autre.
#[derive(Debug)]
pub struct Timeout;

impl fmt::Display for Timeout {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("aucun message reçu dans le délai")
    }
}

impl std::error::Error for Timeout {}

/// Arrête la WebSocket depuis un autre fil.
#[derive(Clone)]
pub struct Stopper {
    pub(super) shared: Arc<Shared>,
}

impl Stopper {
    /// Ferme la poignée sans échange : le `receive` en cours rend une erreur
    /// tout de suite, même si le réseau ne répond plus.
    pub fn abort(&self) {
        self.shared.abort();
    }
}
