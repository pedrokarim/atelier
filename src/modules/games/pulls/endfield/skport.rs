//! La connexion SKPORT a son propre profil WebView2 et aucun accès à
//! l’interface de commande d’Atelier. La session ne quitte pas ce fil.

use super::history::Session;
use crate::webview::{Parent, register_class};
use anyhow::{Result, anyhow, ensure};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::w;
use wry::{WebContext, WebViewBuilder};

const PAGE: &str = "https://act.skport.com/endfield/recordBook";
const SCRIPT: &str = r#"
(() => {
  if (window !== window.top || location.origin !== "https://act.skport.com") return;
  async function checkRole() {
    try {
      const api = (window.GL_ACCOUNT_SDK || window.GL_WEB_SDK)?.Role?.API;
      if (api && location.pathname.startsWith("/endfield/recordBook")) {
        const {serverRole, token} = await api.getActiveRoleV2("ef");
        if (token && serverRole?.roleId && serverRole?.serverId) {
          window.ipc.postMessage(JSON.stringify({server: String(serverRole.serverId), role: String(serverRole.roleId), token}));
          return;
        }
      }
    } catch {}
    setTimeout(checkRole, 3000);
  }
  setTimeout(checkRole, 1500);
})();
"#;

unsafe extern "system" fn procedure(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    unsafe {
        if message == WM_CLOSE {
            PostQuitMessage(0);
            return LRESULT(0);
        }
        DefWindowProcW(hwnd, message, wparam, lparam)
    }
}

struct LoginWindow(Parent);
impl Drop for LoginWindow {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyWindow(self.0.0);
        }
    }
}

fn accepts(uri: &wry::http::Uri) -> bool {
    uri.scheme_str() == Some("https")
        && uri
            .authority()
            .is_some_and(|a| a.as_str() == "act.skport.com")
        && uri.path().trim_end_matches('/') == "/endfield/recordBook"
}

pub(in super::super) fn login(cancelled: impl Fn() -> bool) -> Result<String> {
    let class = w!("AtelierSkport");
    register_class(class, Some(procedure))?;
    let window = unsafe {
        LoginWindow(Parent(CreateWindowExW(
            Default::default(),
            class,
            w!("Connexion à SKPORT · Endfield"),
            WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            1040.min(GetSystemMetrics(SM_CXSCREEN)),
            760.min(GetSystemMetrics(SM_CYSCREEN) - 60),
            None,
            None,
            Some(GetModuleHandleW(None)?.into()),
            None,
        )?))
    };
    let mut context = WebContext::new(Some(crate::paths::data_dir()?.join("webview-skport")));
    let (sender, receiver) = std::sync::mpsc::sync_channel(1);
    let _view = WebViewBuilder::new_with_web_context(&mut context)
        .with_url(PAGE)
        .with_devtools(false)
        .with_navigation_handler(|url| url.starts_with("https://"))
        .with_initialization_script(SCRIPT)
        .with_ipc_handler(move |request| {
            if accepts(request.uri())
                && request.body().len() < 16384
                && serde_json::from_str::<Session>(request.body()).is_ok_and(|s| s.valid())
            {
                let _ = sender.try_send(request.into_body());
            }
        })
        .build(&window.0)
        .map_err(|_| anyhow!("ouverture de SKPORT impossible"))?;
    unsafe {
        let _ = ShowWindow(window.0.0, SW_SHOW);
    }
    let start = Instant::now();
    loop {
        ensure!(!cancelled(), "connexion à SKPORT annulée");
        ensure!(
            start.elapsed() < Duration::from_secs(600),
            "délai de connexion à SKPORT dépassé"
        );
        if let Ok(session) = receiver.try_recv() {
            return Ok(session);
        }
        unsafe {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                ensure!(msg.message != WM_QUIT, "connexion à SKPORT annulée");
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            let _ = MsgWaitForMultipleObjectsEx(None, 100, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        }
    }
}

#[cfg(test)]
#[test]
fn only_the_record_book_can_reply() {
    assert!(accepts(&PAGE.parse().unwrap()));
    for url in [
        "https://act.skport.com.evil.example/endfield/recordBook",
        "http://act.skport.com/endfield/recordBook",
        "https://act.skport.com/other",
    ] {
        assert!(!accepts(&url.parse().unwrap()));
    }
}
