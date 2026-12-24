//! Fenêtres Win32 qui hébergent une vue web.
//!
//! Cinq genres de fenêtres partagent ce code : la fenêtre principale, les
//! widgets épinglés sur le bureau (en carte, ou libres et transparents), les
//! notifications et les voiles plein écran (le lanceur de jeux). Les deux dernières
//! sont « sans cadre » : le cadre système est retiré par `WM_NCCALCSIZE`. Un
//! widget garde l'ombre et les coins arrondis que Windows 11 dessine autour
//! des fenêtres redimensionnables ; la fenêtre des notifications est
//! transparente, et sa page dessine elle-même ses toasts et leur ombre.
//!
//! La fenêtre principale ne perd que sa barre de titre, dessinée par la page :
//! les bords gauche, droit et bas restent ceux du système (redimensionnement,
//! ancrage), et le bord haut passe par `begin_resize`.
//!
//! La fenêtre ne se détruit jamais d'elle-même : à la fermeture, elle prévient
//! l'hôte, qui libère la vue web puis la fenêtre, dans cet ordre.

use std::num::NonZeroIsize;
use std::sync::mpsc::Sender;

use anyhow::{Context, Result, anyhow};
use raw_window_handle::{
    HandleError, HasWindowHandle, RawWindowHandle, Win32WindowHandle, WindowHandle,
};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DWM_BB_BLURREGION, DWM_BB_ENABLE, DWM_BLURBEHIND, DWMWA_USE_IMMERSIVE_DARK_MODE,
    DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmEnableBlurBehindWindow,
    DwmExtendFrameIntoClientArea, DwmSetWindowAttribute,
};
use windows::Win32::Graphics::Gdi::{
    CreateRectRgn, DeleteObject, GetMonitorInfoW, HMONITOR, MONITOR_DEFAULTTONEAREST, MONITORINFO,
    MonitorFromPoint, MonitorFromWindow,
};
use windows::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows::Win32::UI::Controls::MARGINS;
use windows::Win32::UI::HiDpi::{
    GetDpiForMonitor, GetDpiForWindow, GetSystemMetricsForDpi, MDT_EFFECTIVE_DPI,
};
use windows::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::PCWSTR;
use wry::dpi::{LogicalPosition, LogicalSize};
use wry::{Rect, WebContext, WebView, WebViewBuilder};

use crate::ipc::{self, WindowId};
use crate::logging::log_line;
use crate::to_wide;

/// Genre de fenêtre : détermine le style, la classe et le comportement.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Main,
    Widget,
    Notice,
    /// Voile posé sur tout un écran, par-dessus le reste : le lanceur de jeux.
    Overlay,
    /// Widget libre du bureau : transparent, sans carte. Les clics ne le
    /// touchent que sur les zones que sa page déclare (`set_hits`).
    Desk,
}

/// Minuterie qui compare la souris aux zones cliquables d'un widget libre.
const DESK_TIMER: usize = 1;

/// Ce qui tient un widget libre en place (voir `layout::Anchor`). Les
/// coins sont en pixels physiques.
#[derive(Debug, Clone, Copy)]
pub enum Anchor {
    BottomLeft(i32, i32),
    BottomRight(i32, i32),
    Left,
    Right,
    Top,
}

impl Kind {
    fn class(self) -> PCWSTR {
        match self {
            Kind::Main => windows::core::w!("AtelierMain"),
            Kind::Widget => windows::core::w!("AtelierWidget"),
            Kind::Notice => windows::core::w!("AtelierNotice"),
            Kind::Overlay => windows::core::w!("AtelierOverlay"),
            Kind::Desk => windows::core::w!("AtelierDesk"),
        }
    }

    fn frameless(self) -> bool {
        self != Kind::Main
    }

    /// La page voit le bureau à travers ses pixels transparents.
    fn transparent(self) -> bool {
        matches!(self, Kind::Notice | Kind::Overlay | Kind::Desk)
    }
}

pub enum Placement {
    Center,
    /// Coin inférieur droit de la zone de travail, à cette marge (en pixels
    /// logiques) de ses bords.
    BottomRight(i32),
    /// Position en pixels physiques, telle qu'enregistrée.
    At(i32, i32),
    /// Tout l'écran où se trouve la souris, barre des tâches comprise : la
    /// taille demandée est ignorée.
    Screen,
}

pub struct Spec {
    pub kind: Kind,
    pub title: String,
    /// Taille logique (pixels à 96 ppp).
    pub width: i32,
    pub height: i32,
    pub min_width: i32,
    pub min_height: i32,
    pub placement: Placement,
    pub topmost: bool,
    pub html: String,
    pub dark: bool,
}

/// Données rattachées à la fenêtre, lues par la procédure de fenêtre.
struct Attached {
    webview: Option<WebView>,
    kind: Kind,
    dpi_scale: f64,
    min_width: i32,
    min_height: i32,
    /// Zones cliquables d'un widget libre, en pixels physiques de la zone
    /// cliente. Vide : tous les clics passent au bureau.
    hits: Vec<RECT>,
    /// Le widget libre laisse-t-il passer les clics en ce moment ?
    through: bool,
}

pub struct WebWindow {
    pub id: WindowId,
    pub hwnd: HWND,
    pub kind: Kind,
    attached: Box<Attached>,
}

/// Enveloppe la fenêtre hôte pour que la vue web puisse s'y attacher.
pub(crate) struct Parent(pub(crate) HWND);

impl HasWindowHandle for Parent {
    fn window_handle(&self) -> std::result::Result<WindowHandle<'_>, HandleError> {
        let raw = NonZeroIsize::new(self.0.0 as isize).ok_or(HandleError::Unavailable)?;
        // La fenêtre vit aussi longtemps que la vue web : l'emprunt est valide.
        Ok(
            unsafe {
                WindowHandle::borrow_raw(RawWindowHandle::Win32(Win32WindowHandle::new(raw)))
            },
        )
    }
}

fn instance() -> Result<HINSTANCE> {
    Ok(unsafe { GetModuleHandleW(None) }
        .context("module courant introuvable")?
        .into())
}

/// Icône embarquée par le script de compilation.
fn application_icon(instance: HINSTANCE) -> HICON {
    for id in [1usize, 0x101] {
        if let Ok(icon) = unsafe { LoadIconW(Some(instance), PCWSTR(id as *const u16)) } {
            return icon;
        }
    }
    HICON::default()
}

pub fn register_class(class: PCWSTR, procedure: WNDPROC) -> Result<()> {
    let instance = instance()?;

    unsafe {
        let mut existing = WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32,
            ..Default::default()
        };
        if GetClassInfoExW(Some(instance), class, &mut existing).is_ok() {
            return Ok(());
        }

        let definition = WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: procedure,
            hInstance: instance,
            hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
            lpszClassName: class,
            hIcon: application_icon(instance),
            hIconSm: application_icon(instance),
            ..Default::default()
        };

        if RegisterClassExW(&definition) == 0 {
            return Err(anyhow!("enregistrement de la classe de fenêtre impossible"));
        }
    }

    Ok(())
}

/// Windows est-il en thème sombre pour les applications ?
pub fn prefers_dark() -> bool {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_value::<u32, _>("AppsUseLightTheme"))
        .map(|light| light == 0)
        .unwrap_or(false)
}

pub fn apply_dark_title_bar(hwnd: HWND, dark: bool) {
    let enabled = windows::core::BOOL(dark as i32);
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &enabled as *const _ as *const _,
            size_of::<windows::core::BOOL>() as u32,
        );
    }
}

impl WebWindow {
    pub fn create(
        id: WindowId,
        spec: Spec,
        messages: Sender<(WindowId, String)>,
        context: &mut WebContext,
    ) -> Result<Self> {
        let instance = instance()?;
        register_class(spec.kind.class(), Some(window_proc))?;

        let mut attached = Box::new(Attached {
            webview: None,
            kind: spec.kind,
            dpi_scale: 1.0,
            min_width: spec.min_width,
            min_height: spec.min_height,
            hits: Vec::new(),
            through: false,
        });

        let (style, mut extended) = match spec.kind {
            Kind::Main => (
                WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                WINDOW_EX_STYLE::default(),
            ),
            // WS_THICKFRAME n'est là que pour l'ombre et les coins arrondis :
            // le cadre est retiré, et le redimensionnement refusé.
            Kind::Widget => (WS_POPUP | WS_THICKFRAME | WS_CLIPCHILDREN, WS_EX_TOOLWINDOW),
            // Sans WS_THICKFRAME : ni ombre ni coins du système autour de la
            // zone transparente.
            Kind::Notice => (
                WS_POPUP | WS_CLIPCHILDREN,
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            ),
            // Prend le clavier : le lanceur se pilote aux flèches.
            Kind::Overlay => (WS_POPUP | WS_CLIPCHILDREN, WS_EX_TOOLWINDOW),
            // Ne prend jamais le premier plan : un clic sur le widget laisse
            // la fenêtre active où elle est.
            Kind::Desk => (
                WS_POPUP | WS_CLIPCHILDREN,
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            ),
        };
        if spec.topmost {
            extended |= WS_EX_TOPMOST;
        }

        let title = to_wide(&spec.title);
        let hwnd = unsafe {
            CreateWindowExW(
                extended,
                spec.kind.class(),
                PCWSTR(title.as_ptr()),
                style,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                spec.width,
                spec.height,
                None,
                None,
                Some(instance),
                Some(&mut *attached as *mut Attached as *mut _),
            )
        }
        .context("création de la fenêtre")?;

        let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96);
        attached.dpi_scale = f64::from(dpi) / 96.0;

        if spec.dark {
            apply_dark_title_bar(hwnd, true);
        }

        if spec.kind.transparent() {
            // Un flou d'arrière-plan sur une région vide : DWM compose alors la
            // fenêtre avec la transparence de ses pixels, sans rien flouter.
            unsafe {
                let region = CreateRectRgn(0, 0, -1, -1);
                let blur = DWM_BLURBEHIND {
                    dwFlags: DWM_BB_ENABLE | DWM_BB_BLURREGION,
                    fEnable: true.into(),
                    hRgnBlur: region,
                    fTransitionOnMaximized: false.into(),
                };
                let _ = DwmEnableBlurBehindWindow(hwnd, &blur);
                let _ = DeleteObject(region.into());
            }
            if spec.kind == Kind::Overlay {
                blur_behind(hwnd);
            }
        } else if spec.kind.frameless() {
            unsafe {
                let corner = DWMWCP_ROUND;
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &corner as *const _ as *const _,
                    size_of_val(&corner) as u32,
                );
                let margins = MARGINS {
                    cxLeftWidth: 1,
                    cxRightWidth: 1,
                    cyTopHeight: 1,
                    cyBottomHeight: 1,
                };
                let _ = DwmExtendFrameIntoClientArea(hwnd, &margins);
            }
        }

        let mut window = WebWindow {
            id,
            hwnd,
            kind: spec.kind,
            attached,
        };
        window.place(spec.width, spec.height, &spec.placement);

        let background = if spec.dark {
            (26, 26, 25, 255)
        } else {
            (249, 249, 247, 255)
        };

        // La page passe par un protocole à nous plutôt que par `with_html` :
        // WebView2 refuse une page envoyée d'un bloc au-delà de 2 Mo
        // (E_INVALIDARG), et la coquille, avec ses modules, ses polices et ses
        // logos, dépasse cette taille.
        let page: std::sync::Arc<[u8]> = spec.html.into_bytes().into();
        let builder = WebViewBuilder::new_with_web_context(context)
            .with_custom_protocol("atelier".into(), move |_, _| {
                wry::http::Response::builder()
                    .header("Content-Type", "text/html; charset=utf-8")
                    .header("Cache-Control", "no-store")
                    .body(std::borrow::Cow::Owned(page.to_vec()))
                    .unwrap_or_default()
            })
            .with_url("atelier://localhost/")
            .with_background_color(background)
            .with_transparent(spec.kind.transparent())
            .with_devtools(cfg!(debug_assertions))
            .with_ipc_handler(move |request| {
                if messages.send((id, request.into_body())).is_ok() {
                    ipc::wake();
                }
            });

        let webview = builder.build_as_child(&Parent(hwnd)).context(
            "création de la vue web impossible : le runtime WebView2 est-il installé ? \
             Il accompagne Microsoft Edge",
        )?;

        window.attached.webview = Some(webview);
        window.resize_webview();

        if spec.kind == Kind::Desk {
            unsafe {
                set_click_through(hwnd, &mut window.attached, true);
                SetTimer(Some(hwnd), DESK_TIMER, 40, None);
            }
        }

        Ok(window)
    }

    /// Donne sa taille logique à la fenêtre et la positionne.
    fn place(&mut self, width: i32, height: i32, placement: &Placement) {
        let scale = self.attached.dpi_scale;
        let mut outer = RECT {
            left: 0,
            top: 0,
            right: (f64::from(width) * scale) as i32,
            bottom: (f64::from(height) * scale) as i32,
        };

        unsafe {
            if self.kind == Kind::Main {
                let _ = AdjustWindowRectEx(
                    &mut outer,
                    WS_OVERLAPPEDWINDOW,
                    false,
                    WINDOW_EX_STYLE::default(),
                );
                // La barre de titre est dans la page : la zone cliente commence
                // au bord haut de la fenêtre.
                outer.top = 0;
            }

            if let Placement::Screen = placement {
                let mut cursor = POINT::default();
                let _ = GetCursorPos(&mut cursor);
                let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
                // Deux passes : arrivée sur un écran d'une autre échelle,
                // la fenêtre reçoit WM_DPICHANGED entre les deux.
                if fill_monitor(self.hwnd, monitor) {
                    fill_monitor(self.hwnd, monitor);
                    let dpi = GetDpiForWindow(self.hwnd).max(96);
                    self.attached.dpi_scale = f64::from(dpi) / 96.0;
                    return;
                }
            }

            let outer_width = outer.right - outer.left;
            let outer_height = outer.bottom - outer.top;

            let mut work = RECT::default();
            let _ = SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some(&mut work as *mut RECT as *mut _),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            );

            let (x, y) = match placement {
                Placement::Center => (
                    work.left + (work.right - work.left - outer_width) / 2,
                    work.top + (work.bottom - work.top - outer_height) / 2,
                ),
                Placement::BottomRight(margin) => {
                    let margin = (f64::from(*margin) * scale) as i32;
                    (
                        work.right - outer_width - margin,
                        work.bottom - outer_height - margin,
                    )
                }
                Placement::At(x, y) => (*x, *y),
                Placement::Screen => (work.left, work.top),
            };

            let _ = SetWindowPos(
                self.hwnd,
                None,
                x,
                y,
                outer_width,
                outer_height,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    /// Change la taille logique et repositionne la fenêtre.
    pub fn reposition(&mut self, width: i32, height: i32, placement: &Placement) {
        self.place(width, height, placement);
        self.resize_webview();
    }

    /// Taille logique et position d'un widget libre. La taille suit
    /// l'échelle de l'écran d'arrivée : deux passes si la fenêtre change
    /// d'écran en route (WM_DPICHANGED entre les deux).
    pub fn anchor(&mut self, width: i32, height: i32, anchor: Anchor) {
        for _ in 0..2 {
            let before = self.attached.dpi_scale;
            unsafe { anchor_window(self.hwnd, &mut self.attached, width, height, anchor) };
            if self.attached.dpi_scale == before {
                break;
            }
        }
        self.resize_webview();
    }

    /// Zones cliquables d'un widget libre, en pixels logiques de la page.
    pub fn set_hits(&mut self, rects: &[[f64; 4]]) {
        let scale = self.attached.dpi_scale;
        self.attached.hits = rects
            .iter()
            .map(|[x, y, width, height]| RECT {
                left: (x * scale).floor() as i32,
                top: (y * scale).floor() as i32,
                right: ((x + width) * scale).ceil() as i32,
                bottom: ((y + height) * scale).ceil() as i32,
            })
            .collect();
        unsafe { follow_cursor(self.hwnd, &mut self.attached) };
    }

    /// Change la taille logique sans déplacer la fenêtre.
    pub fn resize(&mut self, width: i32, height: i32) {
        let rect = self.rect();
        self.place(width, height, &Placement::At(rect.left, rect.top));
        self.resize_webview();
    }

    pub fn rect(&self) -> RECT {
        let mut rect = RECT::default();
        unsafe {
            let _ = GetWindowRect(self.hwnd, &mut rect);
        }
        rect
    }

    fn resize_webview(&self) {
        unsafe { resize_webview(self.hwnd, &self.attached) };
    }

    pub fn show(&self, activate: bool) {
        unsafe {
            let _ = ShowWindow(
                self.hwnd,
                if activate { SW_SHOW } else { SW_SHOWNOACTIVATE },
            );
            if activate {
                if IsIconic(self.hwnd).as_bool() {
                    let _ = ShowWindow(self.hwnd, SW_RESTORE);
                }
                let _ = SetForegroundWindow(self.hwnd);
                if let Some(webview) = &self.attached.webview {
                    let _ = webview.focus();
                }
            }
        }
    }

    pub fn is_visible(&self) -> bool {
        unsafe { IsWindowVisible(self.hwnd).as_bool() }
    }

    pub fn set_visible(&self, visible: bool) {
        unsafe {
            let _ = ShowWindow(self.hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
        }
    }

    pub fn set_topmost(&self, topmost: bool) {
        unsafe {
            let _ = SetWindowPos(
                self.hwnd,
                Some(if topmost {
                    HWND_TOPMOST
                } else {
                    HWND_NOTOPMOST
                }),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    }

    /// Commence le déplacement de la fenêtre, comme si l'utilisateur avait
    /// saisi une barre de titre. Appelé pendant que le bouton est enfoncé.
    pub fn begin_drag(&self) {
        unsafe {
            let _ = ReleaseCapture();
            let _ = SendMessageW(
                self.hwnd,
                WM_NCLBUTTONDOWN,
                Some(WPARAM(HTCAPTION as usize)),
                Some(LPARAM(0)),
            );
        }
    }

    /// Commence un redimensionnement par un bord que la page dessine (le
    /// bord haut et ses coins, sous la barre de titre).
    pub fn begin_resize(&self, edge: &str) {
        let hit = match edge {
            "top" => HTTOP,
            "top-left" => HTTOPLEFT,
            "top-right" => HTTOPRIGHT,
            _ => return,
        };
        if self.is_maximized() {
            return;
        }
        unsafe {
            let _ = ReleaseCapture();
            let _ = SendMessageW(
                self.hwnd,
                WM_NCLBUTTONDOWN,
                Some(WPARAM(hit as usize)),
                Some(LPARAM(0)),
            );
        }
    }

    pub fn minimize(&self) {
        unsafe {
            let _ = ShowWindow(self.hwnd, SW_MINIMIZE);
        }
    }

    pub fn is_maximized(&self) -> bool {
        unsafe { IsZoomed(self.hwnd).as_bool() }
    }

    pub fn toggle_maximized(&self) {
        let command = if self.is_maximized() {
            SW_RESTORE
        } else {
            SW_MAXIMIZE
        };
        unsafe {
            let _ = ShowWindow(self.hwnd, command);
        }
    }

    pub fn close(&self) {
        unsafe {
            let _ = PostMessageW(Some(self.hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
    }

    /// Le menu système (Restaurer, Déplacer, Réduire…), au pointeur : celui
    /// que Windows ouvre d'un clic droit sur une barre de titre.
    pub fn show_system_menu(&self) {
        unsafe {
            let menu = GetSystemMenu(self.hwnd, false);
            if menu.is_invalid() {
                return;
            }
            let maximized = self.is_maximized();
            let state = |enabled: bool| if enabled { MF_ENABLED } else { MF_GRAYED };
            let _ = EnableMenuItem(menu, SC_RESTORE, MF_BYCOMMAND | state(maximized));
            let _ = EnableMenuItem(menu, SC_MOVE, MF_BYCOMMAND | state(!maximized));
            let _ = EnableMenuItem(menu, SC_SIZE, MF_BYCOMMAND | state(!maximized));
            let _ = EnableMenuItem(menu, SC_MAXIMIZE, MF_BYCOMMAND | state(!maximized));

            let mut cursor = windows::Win32::Foundation::POINT::default();
            let _ = GetCursorPos(&mut cursor);
            let command = TrackPopupMenu(
                menu,
                TPM_RETURNCMD | TPM_RIGHTBUTTON,
                cursor.x,
                cursor.y,
                None,
                self.hwnd,
                None,
            );
            if command.0 != 0 {
                let _ = PostMessageW(
                    Some(self.hwnd),
                    WM_SYSCOMMAND,
                    WPARAM(command.0 as usize),
                    LPARAM(0),
                );
            }
        }
    }

    pub fn eval(&self, script: &str) {
        if let Some(webview) = &self.attached.webview
            && let Err(error) = webview.evaluate_script(script)
        {
            log_line!("script refusé par la vue web : {error}");
        }
    }

    pub fn set_dark(&self, dark: bool) {
        if self.kind == Kind::Main {
            apply_dark_title_bar(self.hwnd, dark);
        }
    }
}

impl Drop for WebWindow {
    fn drop(&mut self) {
        // La vue web doit disparaître avant la fenêtre qui l'héberge.
        self.attached.webview = None;
        unsafe {
            if IsWindow(Some(self.hwnd)).as_bool() {
                SetWindowLongPtrW(self.hwnd, GWLP_USERDATA, 0);
                let _ = DestroyWindow(self.hwnd);
            }
        }
    }
}

unsafe fn resize_webview(hwnd: HWND, attached: &Attached) {
    let Some(webview) = &attached.webview else {
        return;
    };

    let mut client = RECT::default();
    if unsafe { GetClientRect(hwnd, &mut client) }.is_err() {
        return;
    }

    let scale = attached.dpi_scale;
    let width = f64::from(client.right - client.left) / scale;
    let height = f64::from(client.bottom - client.top) / scale;

    let _ = webview.set_bounds(Rect {
        position: LogicalPosition::new(0.0, 0.0).into(),
        size: LogicalSize::new(width.max(1.0), height.max(1.0)).into(),
    });
}

unsafe fn attached_from<'a>(hwnd: HWND) -> Option<&'a mut Attached> {
    let pointer = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *mut Attached;
    if pointer.is_null() {
        None
    } else {
        Some(unsafe { &mut *pointer })
    }
}

/// Pose la fenêtre sur tout l'écran `monitor`, barre des tâches comprise.
fn fill_monitor(hwnd: HWND, monitor: HMONITOR) -> bool {
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return false;
        }
        let screen = info.rcMonitor;
        SetWindowPos(
            hwnd,
            None,
            screen.left,
            screen.top,
            screen.right - screen.left,
            screen.bottom - screen.top,
            SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        )
        .is_ok()
    }
}

/// Floute ce qui est derrière la fenêtre, sous ses pixels transparents : le
/// voile du lanceur pose ainsi le bureau flou sous la bibliothèque.
///
/// `SetWindowCompositionAttribute` n'est pas documentée, mais c'est la seule
/// voie qui floute derrière une fenêtre transparente sur Windows 10 et 11
/// (les toiles de fond Mica et Acrylic de DWM exigent un cadre système).
/// Absente, la fenêtre reste transparente : la page assombrit seule.
fn blur_behind(hwnd: HWND) {
    #[repr(C)]
    struct AccentPolicy {
        state: u32,
        flags: u32,
        color: u32,
        animation: u32,
    }
    #[repr(C)]
    struct CompositionData {
        attribute: u32,
        data: *mut core::ffi::c_void,
        size: usize,
    }
    type SetAttribute = unsafe extern "system" fn(HWND, *mut CompositionData) -> i32;
    /// `ACCENT_ENABLE_BLURBEHIND` et `WCA_ACCENT_POLICY`.
    const BLUR_BEHIND: u32 = 3;
    const ACCENT_POLICY: u32 = 19;

    unsafe {
        let Ok(user32) = GetModuleHandleW(windows::core::w!("user32.dll")) else {
            return;
        };
        let Some(address) =
            GetProcAddress(user32, windows::core::s!("SetWindowCompositionAttribute"))
        else {
            return;
        };
        let set: SetAttribute = std::mem::transmute(address);
        let mut accent = AccentPolicy {
            state: BLUR_BEHIND,
            flags: 0,
            color: 0,
            animation: 0,
        };
        let mut data = CompositionData {
            attribute: ACCENT_POLICY,
            data: &mut accent as *mut AccentPolicy as *mut _,
            size: size_of::<AccentPolicy>(),
        };
        set(hwnd, &mut data);
    }
}

/// Place un widget libre : sa taille logique à l'échelle de l'écran visé,
/// contre le coin ou le bord demandé.
unsafe fn anchor_window(
    hwnd: HWND,
    attached: &mut Attached,
    width: i32,
    height: i32,
    anchor: Anchor,
) {
    unsafe {
        let point = match anchor {
            Anchor::BottomLeft(x, y) => POINT { x: x + 8, y: y - 8 },
            Anchor::BottomRight(x, y) => POINT { x: x - 8, y: y - 8 },
            // shortcut: l'île vit sur l'écran principal, la rendre mobile d'un écran à l'autre si on le demande.
            _ => POINT::default(),
        };
        let monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return;
        }
        let (mut dpi_x, mut dpi_y) = (96, 96);
        let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y);
        let scale = f64::from(dpi_x.max(96)) / 96.0;
        let w = (f64::from(width) * scale) as i32;
        let h = (f64::from(height) * scale) as i32;
        let work = info.rcWork;
        let (x, y) = match anchor {
            Anchor::BottomLeft(x, y) => (x, y - h),
            Anchor::BottomRight(x, y) => (x - w, y - h),
            Anchor::Left => (work.left, work.top + (work.bottom - work.top - h) / 2),
            Anchor::Right => (work.right - w, work.top + (work.bottom - work.top - h) / 2),
            Anchor::Top => (work.left + (work.right - work.left - w) / 2, work.top),
        };
        let _ = SetWindowPos(hwnd, None, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
        attached.dpi_scale = f64::from(GetDpiForWindow(hwnd).max(96)) / 96.0;
    }
}

/// Un widget libre laisse passer les clics hors de ses zones : une fenêtre
/// « layered » et « transparent » est ignorée par le test de la souris, vue
/// web comprise. La couche reste opaque (alpha 255) : la page garde la
/// transparence de ses pixels.
unsafe fn set_click_through(hwnd: HWND, attached: &mut Attached, through: bool) {
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        let flags = WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0;
        let next = if through {
            style | flags
        } else {
            style & !flags
        };
        if next != style {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next as isize);
            if through {
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
            }
        }
        attached.through = through;
    }
}

/// Rend le widget libre cliquable quand la souris est sur une de ses zones.
/// Bouton enfoncé, rien ne change : un glissement commencé sur le widget
/// (un curseur de volume) le garde jusqu'au bout.
unsafe fn follow_cursor(hwnd: HWND, attached: &mut Attached) {
    unsafe {
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
        if GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0 && !attached.through {
            return;
        }
        let mut cursor = POINT::default();
        if GetCursorPos(&mut cursor).is_err() {
            return;
        }
        let _ = windows::Win32::Graphics::Gdi::ScreenToClient(hwnd, &mut cursor);
        let inside = attached.hits.iter().any(|rect| {
            cursor.x >= rect.left
                && cursor.x < rect.right
                && cursor.y >= rect.top
                && cursor.y < rect.bottom
        });
        if inside == attached.through {
            set_click_through(hwnd, attached, !inside);
        }
    }
}

unsafe extern "system" fn window_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    unsafe {
        match message {
            WM_NCCREATE => {
                let create = lparam.0 as *const CREATESTRUCTW;
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, (*create).lpCreateParams as isize);
                DefWindowProcW(hwnd, message, wparam, lparam)
            }
            // Fenêtre principale : seule la barre de titre disparaît. Agrandie,
            // Windows la déborde de l'écran de l'épaisseur du cadre : on rend
            // cette épaisseur en haut, sinon la page serait coupée.
            WM_NCCALCSIZE
                if wparam.0 != 0 && attached_from(hwnd).is_some_and(|a| a.kind == Kind::Main) =>
            {
                let params = lparam.0 as *mut NCCALCSIZE_PARAMS;
                let top = (*params).rgrc[0].top;
                let result = DefWindowProcW(hwnd, message, wparam, lparam);
                (*params).rgrc[0].top = top;
                if IsZoomed(hwnd).as_bool() {
                    let dpi = GetDpiForWindow(hwnd).max(96);
                    (*params).rgrc[0].top += GetSystemMetricsForDpi(SM_CYFRAME, dpi)
                        + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
                }
                result
            }
            // Sans cadre : toute la fenêtre est zone cliente.
            WM_NCCALCSIZE
                if wparam.0 != 0 && attached_from(hwnd).is_some_and(|a| a.kind.frameless()) =>
            {
                LRESULT(0)
            }
            WM_NCHITTEST if attached_from(hwnd).is_some_and(|a| a.kind.frameless()) => {
                LRESULT(HTCLIENT as isize)
            }
            WM_MOUSEACTIVATE
                if attached_from(hwnd)
                    .is_some_and(|a| matches!(a.kind, Kind::Notice | Kind::Desk)) =>
            {
                LRESULT(MA_NOACTIVATE as isize)
            }
            WM_SIZE => {
                if let Some(attached) = attached_from(hwnd) {
                    resize_webview(hwnd, attached);
                }
                LRESULT(0)
            }
            WM_GETMINMAXINFO => {
                if let Some(attached) = attached_from(hwnd) {
                    let info = lparam.0 as *mut MINMAXINFO;
                    if !info.is_null() && attached.min_width > 0 {
                        let scale = attached.dpi_scale;
                        (*info).ptMinTrackSize.x = (f64::from(attached.min_width) * scale) as i32;
                        (*info).ptMinTrackSize.y = (f64::from(attached.min_height) * scale) as i32;
                    }
                }
                LRESULT(0)
            }
            WM_DPICHANGED => {
                if let Some(attached) = attached_from(hwnd) {
                    let dpi = (wparam.0 & 0xFFFF) as u32;
                    attached.dpi_scale = f64::from(dpi.max(96)) / 96.0;

                    // Un widget libre est replacé par l'hôte (`anchor`), à
                    // la fin du déplacement ou dans la seconde passe.
                    if attached.kind == Kind::Desk {
                        resize_webview(hwnd, attached);
                        return LRESULT(0);
                    }
                    // Le voile couvre tout son écran, quelle que soit son
                    // échelle : la taille proposée par Windows le rognerait.
                    if attached.kind == Kind::Overlay {
                        fill_monitor(hwnd, MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST));
                        resize_webview(hwnd, attached);
                        return LRESULT(0);
                    }

                    let suggested = lparam.0 as *const RECT;
                    if !suggested.is_null() {
                        let _ = SetWindowPos(
                            hwnd,
                            None,
                            (*suggested).left,
                            (*suggested).top,
                            (*suggested).right - (*suggested).left,
                            (*suggested).bottom - (*suggested).top,
                            SWP_NOZORDER | SWP_NOACTIVATE,
                        );
                    }
                    resize_webview(hwnd, attached);
                }
                LRESULT(0)
            }
            WM_TIMER if wparam.0 == DESK_TIMER => {
                if let Some(attached) = attached_from(hwnd) {
                    follow_cursor(hwnd, attached);
                }
                LRESULT(0)
            }
            WM_EXITSIZEMOVE => {
                ipc::post_to_host(ipc::WM_APP_WINDOW_MOVED, hwnd.0 as isize);
                LRESULT(0)
            }
            WM_CLOSE => {
                ipc::post_to_host(ipc::WM_APP_WINDOW_CLOSED, hwnd.0 as isize);
                LRESULT(0)
            }
            _ => DefWindowProcW(hwnd, message, wparam, lparam),
        }
    }
}
