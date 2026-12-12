//! Le réseau : octets échangés par les cartes réseau, adresse de la box, et
//! ping. Aucun droit d'administrateur n'est nécessaire, ICMP compris.

use std::net::{Ipv4Addr, SocketAddr, ToSocketAddrs};

use windows::Win32::Foundation::{ERROR_SUCCESS, HANDLE};
use windows::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetBestRoute2, GetIfTable2, ICMP_ECHO_REPLY, IcmpCloseHandle, IcmpCreateFile,
    IcmpSendEcho, MIB_IF_TABLE2, MIB_IPFORWARD_ROW2,
};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_INET};

/// Type d'interface « boucle locale ».
const LOOPBACK: u32 = 24;
/// Bits de `InterfaceAndOperStatusFlags` : carte physique, filtre.
const HARDWARE_INTERFACE: u8 = 0x1;
const FILTER_INTERFACE: u8 = 0x2;

/// Octets reçus et envoyés depuis le démarrage par les cartes réseau
/// physiques en service. Les cartes virtuelles (Hyper-V, VPN) et les filtres
/// recompteraient le même trafic.
pub fn octets() -> Option<(u64, u64)> {
    let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    unsafe {
        if GetIfTable2(&mut table) != ERROR_SUCCESS || table.is_null() {
            return None;
        }
        let rows =
            std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
        let mut received = 0u64;
        let mut sent = 0u64;
        for row in rows {
            let flags = row.InterfaceAndOperStatusFlags._bitfield;
            if row.Type != LOOPBACK
                && row.OperStatus == IfOperStatusUp
                && flags & HARDWARE_INTERFACE != 0
                && flags & FILTER_INTERFACE == 0
            {
                received = received.wrapping_add(row.InOctets);
                sent = sent.wrapping_add(row.OutOctets);
            }
        }
        FreeMibTable(table.cast());
        Some((received, sent))
    }
}

fn ipv4(address: Ipv4Addr) -> SOCKADDR_INET {
    let mut socket = SOCKADDR_INET::default();
    socket.Ipv4.sin_family = AF_INET;
    socket.Ipv4.sin_addr.S_un.S_addr = u32::from_ne_bytes(address.octets());
    socket
}

/// L'adresse de la box : le prochain saut vers Internet, lu dans la table de
/// routage. Rien n'est envoyé pour la trouver.
pub fn gateway() -> Option<Ipv4Addr> {
    let destination = ipv4(Ipv4Addr::new(1, 1, 1, 1));
    let mut route = MIB_IPFORWARD_ROW2::default();
    let mut source = SOCKADDR_INET::default();
    unsafe {
        if GetBestRoute2(None, 0, None, &destination, 0, &mut route, &mut source) != ERROR_SUCCESS
            || route.NextHop.si_family != AF_INET
        {
            return None;
        }
        let address = Ipv4Addr::from(route.NextHop.Ipv4.sin_addr.S_un.S_addr.to_ne_bytes());
        (!address.is_unspecified()).then_some(address)
    }
}

/// Adresse IPv4 d'un nom d'hôte ou d'une adresse écrite en clair.
pub fn resolve(host: &str) -> Option<Ipv4Addr> {
    if let Ok(address) = host.parse::<Ipv4Addr>() {
        return Some(address);
    }
    (host, 0)
        .to_socket_addrs()
        .ok()?
        .find_map(|address| match address {
            SocketAddr::V4(v4) => Some(*v4.ip()),
            SocketAddr::V6(_) => None,
        })
}

/// Un émetteur de ping ICMP.
pub struct Pinger(HANDLE);

// La poignée ICMP n'est utilisée que par le fil du ping.
unsafe impl Send for Pinger {}

impl Pinger {
    pub fn new() -> Option<Pinger> {
        unsafe { IcmpCreateFile() }.ok().map(Pinger)
    }

    /// Temps d'aller-retour en millisecondes, ou `None` sans réponse.
    pub fn ping(&self, address: Ipv4Addr, timeout_ms: u32) -> Option<f64> {
        let payload = *b"atelier-ping-32-octets-de-donnee";
        // La réponse, ses données et la marge qu'exige la documentation.
        let mut reply = vec![0u8; size_of::<ICMP_ECHO_REPLY>() + payload.len() + 8 + 64];
        let count = unsafe {
            IcmpSendEcho(
                self.0,
                u32::from_ne_bytes(address.octets()),
                payload.as_ptr().cast(),
                payload.len() as u16,
                None,
                reply.as_mut_ptr().cast(),
                reply.len() as u32,
                timeout_ms,
            )
        };
        if count == 0 {
            return None;
        }
        let echo = unsafe { std::ptr::read_unaligned(reply.as_ptr().cast::<ICMP_ECHO_REPLY>()) };
        // 0 : IP_SUCCESS.
        (echo.Status == 0).then(|| f64::from(echo.RoundTripTime))
    }
}

impl Drop for Pinger {
    fn drop(&mut self) {
        unsafe {
            let _ = IcmpCloseHandle(self.0);
        }
    }
}
