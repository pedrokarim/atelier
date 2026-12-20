//! L'hôte : une boucle de messages, une icône de notification, des fenêtres
//! web, et l'aiguillage des requêtes vers les modules.
//!
//! Tout ce qui touche aux fenêtres se passe sur le fil principal. Les modules
//! travaillent où ils veulent et communiquent par `HostEvent`.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, OnceLock};

use anyhow::{Context, Result, anyhow};
use serde_json::{Value, json};
use tray_icon::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use tray_icon::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows::Win32::Graphics::Gdi::{MONITOR_DEFAULTTONULL, MonitorFromPoint};
use windows::Win32::System::Diagnostics::Debug::MessageBeep;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{PCWSTR, w};
use wry::WebContext;

use crate::ipc::{self, HostEvent, HostSender, Notice, Responder, WindowId};
use crate::layout::{self, Canvas, Instance, Layout, Pinned};
use crate::logging::log_line;
use crate::modules::{Module, ModuleContext};
use crate::ui::{self, Page};
use crate::update::Updater;
use crate::webview::{self, Kind, Placement, Spec, WebWindow};
use crate::{autostart, install, paths};

pub const HOST_CLASS: PCWSTR = w!("AtelierHost");

const TIMER_ID: usize = 1;

/// Largeur logique de la fenêtre des notifications : des toasts de 360 px
/// et un pourtour transparent de 20 px pour leur ombre. Sa hauteur suit la
/// pile.
const NOTICE_WIDTH: i32 = 400;

/// Modules accessibles depuis la procédure de fenêtre de l'hôte, pour
/// l'enregistrement d'urgence à la fermeture de session.
static MODULES: OnceLock<Vec<Arc<dyn Module>>> = OnceLock::new();

/// Les modules de l'application, pour ceux qui en appellent d'autres
/// (l'assistant). Vide avant le démarrage.
pub fn modules() -> &'static [Arc<dyn Module>] {
    MODULES.get().map(Vec::as_slice).unwrap_or(&[])
}

thread_local! {
    /// Messages de l'application reçus par la procédure de fenêtre. Ils y
    /// arrivent même pendant une boucle modale (menu, déplacement d'une
    /// fenêtre), où la boucle principale ne tourne pas.
    static PENDING: RefCell<VecDeque<(u32, isize)>> = const { RefCell::new(VecDeque::new()) };
}

struct Tray {
    icon: TrayIcon,
    open: MenuItem,
    desktop: CheckMenuItem,
    autostart: CheckMenuItem,
    quit: MenuItem,
}

pub struct App {
    /// Les modules activés : les seuls démarrés et joignables.
    modules: Vec<Arc<dyn Module>>,
    /// Tous les modules, activés ou non, pour la liste de Réglages.
    catalog: Vec<Arc<dyn Module>>,
    switch: crate::module_switch::ModuleSwitch,
    /// Tout premier lancement, set pas encore choisi : aucun module ne
    /// démarre, la fenêtre s'ouvre sur l'écran d'accueil (`welcome`).
    onboarding: bool,
    /// Les widgets que les pages déclarent (titre, tailles) : l'assistant ne
    /// pose sur l'accueil que ceux-là.
    widget_catalog: Vec<Value>,
    host: HostSender,
    events: Receiver<HostEvent>,
    messages_sender: Sender<(WindowId, String)>,
    messages: Receiver<(WindowId, String)>,
    context: WebContext,
    layout: Layout,
    main: Option<WebWindow>,
    widgets: Vec<(String, WebWindow)>,
    notice: Option<WebWindow>,
    notices: Vec<Notice>,
    /// Le voile plein écran et l'identifiant de ce qu'il montre. Créé à la
    /// première ouverture, puis caché entre deux : il réapparaît aussitôt.
    overlay: Option<(String, WebWindow)>,
    next_window: WindowId,
    dark: bool,
    appearance: crate::appearance::Appearance,
    tray: Option<Tray>,
    ticks: u32,
    updater: Arc<Updater>,
}

impl App {
    pub fn new() -> Result<Self> {
        let catalog = crate::modules::registry();
        let switch = crate::module_switch::ModuleSwitch::load();
        let layout = Layout::load();
        let onboarding = switch.set.is_none() && !layout.initialized;
        let modules: Vec<_> = catalog
            .iter()
            .filter(|module| !onboarding && switch.is_enabled(module.id(), module.sets()))
            .cloned()
            .collect();
        let _ = MODULES.set(modules.clone());

        let (event_sender, events) = channel();
        let (messages_sender, messages) = channel();

        let webview_dir = paths::webview_dir()?;
        std::fs::create_dir_all(&webview_dir).ok();

        let host = HostSender::new(event_sender);
        let appearance = crate::appearance::Appearance::load();

        Ok(Self {
            modules,
            catalog,
            switch,
            onboarding,
            widget_catalog: Vec::new(),
            host: host.clone(),
            events,
            messages_sender,
            messages,
            context: WebContext::new(Some(webview_dir)),
            layout,
            main: None,
            widgets: Vec::new(),
            notice: None,
            notices: Vec::new(),
            overlay: None,
            next_window: 1,
            dark: appearance.is_dark(webview::prefers_dark()),
            appearance,
            tray: None,
            ticks: 0,
            updater: Updater::new(host),
        })
    }

    pub fn run(mut self) -> Result<()> {
        let host = create_host_window()?;
        ipc::set_host(host);

        for module in &self.modules {
            module.start(ModuleContext {
                host: self.host.clone(),
            });
        }

        self.tray = Some(self.build_tray()?);
        self.updater.start();
        self.refresh_tray_tooltip();

        let first_run = !self.layout.initialized;
        if first_run && !self.onboarding {
            for module in &self.modules {
                for (widget, size) in module.default_widgets() {
                    self.layout.board.push(Instance {
                        id: layout::new_instance_id(),
                        widget: widget.to_string(),
                        size: size.to_string(),
                        settings: Value::Null,
                        canvas: None,
                    });
                }
            }
            self.layout.initialized = true;
            self.save_layout();
        }

        let pinned: Vec<_> = self
            .layout
            .desktop
            .iter()
            .filter(|pinned| self.is_active(&pinned.instance.widget))
            .cloned()
            .collect();
        for widget in &pinned {
            if let Err(error) = self.open_widget_window(widget) {
                log_line!("widget {} non affiché : {error:#}", widget.instance.widget);
            }
        }

        // Premier lancement : la fenêtre se montre d'elle-même, sinon rien
        // n'indique que le programme tourne.
        let args: Vec<String> = std::env::args().collect();
        let requested_page = args
            .iter()
            .position(|arg| arg == "--open")
            .and_then(|index| args.get(index + 1).cloned());
        if first_run || requested_page.is_some() || args.iter().any(|arg| arg == "--show") {
            self.open_main(requested_page);
        }

        log_line!("Atelier démarré ({} module(s))", self.modules.len());

        let menu_events = MenuEvent::receiver();
        let tray_events = TrayIconEvent::receiver();
        let mut message = MSG::default();

        'outer: loop {
            let result = unsafe { GetMessageW(&mut message, None, 0, 0) };
            if result.0 <= 0 {
                break;
            }

            unsafe {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }

            let pending: Vec<(u32, isize)> =
                PENDING.with(|queue| queue.borrow_mut().drain(..).collect());
            for (kind, value) in pending {
                self.on_app_message(kind, value);
            }

            while let Ok(event) = tray_events.try_recv() {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    self.open_main(None);
                }
            }

            while let Ok(event) = menu_events.try_recv() {
                if self.on_menu(&event.id) {
                    unsafe { PostQuitMessage(0) };
                    continue 'outer;
                }
            }

            while let Ok((window, raw)) = self.messages.try_recv() {
                self.on_page_message(window, &raw);
            }

            while let Ok(event) = self.events.try_recv() {
                self.on_host_event(event);
            }
        }

        log_line!("arrêt demandé");
        self.save_layout();
        self.notice = None;
        self.widgets.clear();
        self.main = None;
        for module in &self.modules {
            module.stop();
        }

        Ok(())
    }

    fn allocate_id(&mut self) -> WindowId {
        let id = self.next_window;
        self.next_window += 1;
        id
    }

    fn save_layout(&self) {
        if let Err(error) = self.layout.save() {
            log_line!("disposition non enregistrée : {error:#}");
        }
    }

    fn window(&self, id: WindowId) -> Option<&WebWindow> {
        self.main
            .iter()
            .chain(self.notice.iter())
            .chain(self.overlay.iter().map(|(_, window)| window))
            .chain(self.widgets.iter().map(|(_, window)| window))
            .find(|window| window.id == id)
    }

    /// Pose le thème choisi (ou celui de Windows) sur toutes les fenêtres,
    /// widgets du bureau et notification compris.
    fn apply_theme(&mut self) {
        let dark = self.appearance.is_dark(webview::prefers_dark());
        if dark == self.dark {
            return;
        }
        self.dark = dark;
        for window in self.all_windows() {
            window.set_dark(dark);
            window.eval(&format!("Atelier.setTheme({dark})"));
        }
    }

    fn all_windows(&self) -> impl Iterator<Item = &WebWindow> {
        self.main
            .iter()
            .chain(self.notice.iter())
            .chain(self.overlay.iter().map(|(_, window)| window))
            .chain(self.widgets.iter().map(|(_, window)| window))
    }

    // --- Fenêtres ----------------------------------------------------------

    /// Chaque module du catalogue avec ses sets.
    fn module_sets(&self) -> Vec<(&'static str, &'static [crate::module_switch::ModuleSet])> {
        self.catalog
            .iter()
            .map(|module| (module.id(), module.sets()))
            .collect()
    }

    /// Pour l'écran d'accueil et les réglages : chaque set, ses textes et
    /// ses modules.
    fn set_members(&self) -> Value {
        crate::module_switch::ModuleSet::ALL
            .iter()
            .map(|set| {
                let ids: Vec<&str> = self
                    .catalog
                    .iter()
                    .filter(|module| module.sets().contains(set))
                    .map(|module| module.id())
                    .collect();
                json!({ "id": set.id(), "name": set.name(), "summary": set.summary(), "color": set.color(), "modules": ids })
            })
            .collect()
    }

    /// Les modules qui ne tournent pas, pour les pages : tous pendant
    /// l'écran d'accueil.
    fn inactive_modules(&self) -> Vec<String> {
        if self.onboarding {
            let mut ids: Vec<String> = self
                .catalog
                .iter()
                .map(|module| module.id().to_string())
                .collect();
            ids.sort();
            return ids;
        }
        self.switch.inactive(&self.module_sets())
    }

    /// Le module d'un widget tourne-t-il ?
    fn is_active(&self, widget: &str) -> bool {
        let id = crate::module_switch::widget_module(widget);
        self.modules.iter().any(|module| module.id() == id)
    }

    fn boot(&self, extra: Value) -> Value {
        let mut boot = json!({
            "version": env!("CARGO_PKG_VERSION"),
            "modules": self.modules.iter().map(|module| module.id()).collect::<Vec<_>>(),
            "disabled": self.inactive_modules(),
            "onboarding": self.onboarding,
            "set": self.switch.current_set().id(),
            "sets": self.set_members(),
            "catalog": self.catalog.iter().map(|module| module.id()).collect::<Vec<_>>(),
            "cell": layout::CELL,
            "gap": layout::GAP,
            "sizes": layout::SIZES.iter().map(|(name, columns, rows)| json!({ "id": name, "columns": columns, "rows": rows })).collect::<Vec<_>>(),
        });
        if let (Some(target), Some(source)) = (boot.as_object_mut(), extra.as_object()) {
            for (key, value) in source {
                target.insert(key.clone(), value.clone());
            }
        }
        boot
    }

    fn open_main(&mut self, page: Option<String>) {
        let page = if self.onboarding {
            Some("welcome".to_string())
        } else {
            page
        };
        if let Some(window) = &self.main {
            window.show(true);
            if let Some(page) = page {
                window.eval(&format!("Atelier.navigate({})", ipc::json(&page)));
            }
            return;
        }

        let id = self.allocate_id();
        let boot = self.boot(json!({ "kind": "shell", "page": page }));
        let spec = Spec {
            kind: Kind::Main,
            title: "Atelier".to_string(),
            width: 1180,
            height: 780,
            min_width: 860,
            min_height: 560,
            placement: Placement::Center,
            topmost: false,
            // Tous les modules : Réglages liste aussi ceux qui sont désactivés.
            html: ui::render(
                Page::Shell,
                &self.catalog,
                self.dark,
                &self.appearance,
                &boot,
            ),
            dark: self.dark,
        };

        match WebWindow::create(id, spec, self.messages_sender.clone(), &mut self.context) {
            Ok(window) => {
                window.show(true);
                self.main = Some(window);
            }
            Err(error) => {
                log_line!("fenêtre principale indisponible : {error:#}");
                show_error(&format!("{error:#}"));
            }
        }
    }

    fn open_widget_window(&mut self, pinned: &Pinned) -> Result<()> {
        if let Some(canvas) = pinned.instance.canvas.clone() {
            return self.open_desk_window(pinned, &canvas);
        }
        let (width, height) = layout::pixel_size(&pinned.instance.size);

        let on_screen = unsafe {
            !MonitorFromPoint(
                POINT {
                    x: pinned.x + 20,
                    y: pinned.y + 20,
                },
                MONITOR_DEFAULTTONULL,
            )
            .is_invalid()
        };
        let placement = if on_screen {
            Placement::At(pinned.x, pinned.y)
        } else {
            Placement::BottomRight(16)
        };

        let id = self.allocate_id();
        let boot = self.boot(json!({
            "kind": "widget",
            "instance": pinned.instance,
            "topmost": pinned.topmost,
        }));
        let spec = Spec {
            kind: Kind::Widget,
            title: "Widget Atelier".to_string(),
            width,
            height,
            min_width: 0,
            min_height: 0,
            placement,
            topmost: pinned.topmost,
            html: ui::render(
                Page::Widget,
                &self.modules,
                self.dark,
                &self.appearance,
                &boot,
            ),
            dark: self.dark,
        };

        let window = WebWindow::create(id, spec, self.messages_sender.clone(), &mut self.context)?;
        if !self.layout.desktop_hidden {
            window.show(false);
        }
        self.widgets.push((pinned.instance.id.clone(), window));
        Ok(())
    }

    /// Widget libre : fenêtre transparente, placée contre son coin ou son
    /// bord.
    fn open_desk_window(&mut self, pinned: &Pinned, canvas: &Canvas) -> Result<()> {
        let id = self.allocate_id();
        let boot = self.boot(json!({
            "kind": "desk",
            "instance": pinned.instance,
            "topmost": pinned.topmost,
        }));
        let spec = Spec {
            kind: Kind::Desk,
            title: "Widget Atelier".to_string(),
            width: canvas.width,
            height: canvas.height,
            min_width: 0,
            min_height: 0,
            placement: Placement::At(0, 0),
            topmost: pinned.topmost,
            html: ui::render(
                Page::Desk,
                &self.modules,
                self.dark,
                &self.appearance,
                &boot,
            ),
            dark: self.dark,
        };
        let mut window =
            WebWindow::create(id, spec, self.messages_sender.clone(), &mut self.context)?;
        window.anchor(canvas.width, canvas.height, desk_anchor(pinned, canvas));
        if !self.layout.desktop_hidden {
            window.show(false);
        }
        self.widgets.push((pinned.instance.id.clone(), window));
        Ok(())
    }

    fn close_widget_window(&mut self, instance: &str) {
        self.widgets.retain(|(id, _)| id != instance);
    }

    /// Envoie la file entière à la fenêtre des notifications, ouverte au
    /// besoin. Vide, la file reste envoyée : la page laisse partir ses
    /// toasts, puis demande la fermeture (`notice.fit` à zéro).
    fn sync_notices(&mut self) {
        if let Some(window) = &self.notice {
            window.eval(&format!(
                "Atelier.emit('notices', {})",
                ipc::json(&self.notices)
            ));
        } else if !self.notices.is_empty() {
            let id = self.allocate_id();
            let boot = self.boot(json!({ "kind": "notice", "notices": self.notices }));
            let spec = Spec {
                kind: Kind::Notice,
                title: "Atelier".to_string(),
                width: NOTICE_WIDTH,
                height: 160,
                min_width: 0,
                min_height: 0,
                placement: Placement::BottomRight(0),
                topmost: true,
                html: ui::render(
                    Page::Notice,
                    &self.modules,
                    self.dark,
                    &self.appearance,
                    &boot,
                ),
                dark: self.dark,
            };

            match WebWindow::create(id, spec, self.messages_sender.clone(), &mut self.context) {
                Ok(window) => {
                    window.show(false);
                    self.notice = Some(window);
                }
                Err(error) => log_line!("notification non affichée : {error:#}"),
            }
        }
    }

    /// Ouvre le voile plein écran `id` sur l'écran de la souris, ou le cache
    /// s'il est déjà devant.
    fn toggle_overlay(&mut self, id: &str) {
        if let Some((current, window)) = &mut self.overlay {
            if window.is_visible() {
                self.close_overlay();
                return;
            }
            window.reposition(0, 0, &Placement::Screen);
            if current != id {
                *current = id.to_string();
            }
            window.show(true);
            window.eval(&format!(
                "Atelier.emit('overlay.open', {})",
                ipc::json(&json!({ "id": id }))
            ));
            return;
        }

        let window_id = self.allocate_id();
        let boot = self.boot(json!({ "kind": "overlay", "overlay": id }));
        let spec = Spec {
            kind: Kind::Overlay,
            title: "Lanceur Atelier".to_string(),
            width: 0,
            height: 0,
            min_width: 0,
            min_height: 0,
            placement: Placement::Screen,
            topmost: true,
            html: ui::render(Page::Overlay, &self.modules, true, &self.appearance, &boot),
            dark: true,
        };
        match WebWindow::create(
            window_id,
            spec,
            self.messages_sender.clone(),
            &mut self.context,
        ) {
            Ok(window) => {
                window.show(true);
                self.overlay = Some((id.to_string(), window));
            }
            Err(error) => log_line!("lanceur non affiché : {error:#}"),
        }
    }

    fn close_overlay(&mut self) {
        if let Some((_, window)) = &self.overlay
            && window.is_visible()
        {
            window.set_visible(false);
            window.eval("Atelier.emit('overlay.closed', null)");
        }
    }

    /// Retire une notification, puis remet la fenêtre d'accord avec la file.
    fn remove_notice(&mut self, id: &str) {
        self.notices.retain(|notice| notice.id != id);
        self.sync_notices();
    }

    // --- Messages ----------------------------------------------------------

    fn on_app_message(&mut self, kind: u32, value: isize) {
        match kind {
            ipc::WM_APP_SHOW => self.open_main(None),

            ipc::WM_APP_QUIT => unsafe { PostQuitMessage(0) },

            ipc::WM_APP_WINDOW_CLOSED => {
                let hwnd = HWND(value as *mut _);
                if self.main.as_ref().is_some_and(|window| window.hwnd == hwnd) {
                    self.main = None;
                } else if self
                    .notice
                    .as_ref()
                    .is_some_and(|window| window.hwnd == hwnd)
                {
                    // Fermée par Windows (Alt+F4) : ses notifications partent avec elle.
                    self.notices.clear();
                    self.notice = None;
                } else if self
                    .overlay
                    .as_ref()
                    .is_some_and(|(_, window)| window.hwnd == hwnd)
                {
                    // Alt+F4 sur le lanceur : il se cache, prêt à revenir.
                    self.close_overlay();
                } else if let Some(instance) = self
                    .widgets
                    .iter()
                    .find(|(_, window)| window.hwnd == hwnd)
                    .map(|(id, _)| id.clone())
                {
                    // Alt+F4 sur un widget du bureau : on le retire.
                    self.close_widget_window(&instance);
                    self.layout
                        .desktop
                        .retain(|pinned| pinned.instance.id != instance);
                    self.save_layout();
                }
            }

            ipc::WM_APP_WINDOW_MOVED => {
                let hwnd = HWND(value as *mut _);
                if let Some((instance, rect)) = self
                    .widgets
                    .iter()
                    .find(|(_, window)| window.hwnd == hwnd)
                    .map(|(id, window)| (id.clone(), window.rect()))
                    && let Some(pinned) = self.layout.pinned_mut(&instance)
                {
                    match pinned.instance.canvas.clone() {
                        // Un widget libre enregistre son coin, puis reprend sa
                        // taille à l'échelle de l'écran où il a été posé.
                        Some(canvas) => {
                            (pinned.x, pinned.y) = desk_corner(&rect, &canvas);
                            let anchor = desk_anchor(pinned, &canvas);
                            if let Some((_, window)) =
                                self.widgets.iter_mut().find(|(id, _)| *id == instance)
                            {
                                window.anchor(canvas.width, canvas.height, anchor);
                            }
                        }
                        None => {
                            pinned.x = rect.left;
                            pinned.y = rect.top;
                        }
                    }
                    self.save_layout();
                }
            }

            ipc::WM_APP_THEME => self.apply_theme(),

            ipc::WM_APP_TIMER => {
                self.ticks += 1;
                if self.ticks.is_multiple_of(30) {
                    self.refresh_tray_tooltip();
                }
            }

            _ => {}
        }
    }

    fn on_host_event(&mut self, event: HostEvent) {
        match event {
            HostEvent::Reply {
                window,
                request,
                result,
            } => {
                if let Some(target) = self.window(window) {
                    let script = match result {
                        Ok(value) => {
                            format!("Atelier.resolve({request}, true, {})", ipc::json(&value))
                        }
                        Err(error) => {
                            format!("Atelier.resolve({request}, false, {})", ipc::json(&error))
                        }
                    };
                    target.eval(&script);
                }
            }
            HostEvent::Broadcast { event, payload } => {
                let script = format!(
                    "Atelier.emit({}, {})",
                    ipc::json(&event),
                    ipc::json(&payload)
                );
                for window in self.all_windows() {
                    window.eval(&script);
                }
            }
            HostEvent::Notice(notice) => {
                match self
                    .notices
                    .iter_mut()
                    .find(|existing| existing.id == notice.id)
                {
                    Some(existing) => *existing = notice.clone(),
                    None => self.notices.push(notice.clone()),
                }
                // La notification neuve passe devant : c'est la plus urgente.
                if let Some(position) = self
                    .notices
                    .iter()
                    .position(|existing| existing.id == notice.id)
                {
                    let item = self.notices.remove(position);
                    self.notices.insert(0, item);
                }
                self.sync_notices();
                // Le son accompagne une notification qui arrive, pas celle
                // qui reparaît quand la précédente est fermée.
                let sound = match notice.tone {
                    "critical" => MB_ICONHAND,
                    "warning" => MB_ICONEXCLAMATION,
                    _ => MB_ICONASTERISK,
                };
                unsafe {
                    let _ = MessageBeep(sound);
                }
            }
            HostEvent::DismissNotice(id) => self.remove_notice(&id),
            HostEvent::Open(page) => self.open_main(Some(page)),
            HostEvent::Overlay(id) => self.toggle_overlay(&id),
            HostEvent::Call {
                method,
                params,
                reply,
            } => {
                let result = self
                    .handle_call(&method, params)
                    .map_err(|error| format!("{error:#}"));
                let _ = reply.send(result);
            }
        }
    }

    fn on_page_message(&mut self, window: WindowId, raw: &str) {
        let Some(request) = ipc::parse_request(raw) else {
            log_line!("message illisible depuis une page : {raw}");
            return;
        };

        let reply = Responder::new(window, request.id, self.host.clone());

        if request.target == "core" && request.method.starts_with("update.") {
            self.updater.handle(&request.method, request.params, reply);
        } else if request.target == "core" {
            let result = self.handle_core(window, &request.method, request.params);
            reply.result(result);
        } else if let Some(module) = self
            .modules
            .iter()
            .find(|module| module.id() == request.target)
        {
            module.handle(&request.method, request.params, reply);
        } else {
            reply.err(format!("module inconnu : {}", request.target));
        }
    }

    fn widget_instance_of(&self, window: WindowId) -> Option<String> {
        self.widgets
            .iter()
            .find(|(_, candidate)| candidate.id == window)
            .map(|(id, _)| id.clone())
    }

    /// Requêtes adressées à l'hôte lui-même.
    fn handle_core(&mut self, window: WindowId, method: &str, params: Value) -> Result<Value> {
        let string = |name: &str| -> Result<String> {
            params
                .get(name)
                .and_then(Value::as_str)
                .map(str::to_string)
                .ok_or_else(|| anyhow!("paramètre manquant : {name}"))
        };

        match method {
            "layout" => Ok(serde_json::to_value(&self.layout)?),

            "appearance" => Ok(json!({
                "current": self.appearance,
                "palettes": crate::appearance::PALETTES,
                "systemDark": webview::prefers_dark(),
            })),

            "appearance.set" => {
                let mut next = self.appearance.clone();
                if let Some(theme) = params.get("theme").and_then(Value::as_str) {
                    next.theme = theme.to_string();
                }
                if let Some(palette) = params.get("palette").and_then(Value::as_str) {
                    next.palette = palette.to_string();
                }
                if let Some(icons) = params.get("icons").and_then(Value::as_str) {
                    next.icons = icons.to_string();
                }
                if let Some(compact) = params.get("compactSidebar").and_then(Value::as_bool) {
                    next.compact_sidebar = compact;
                }
                let next = next.sanitized();
                if next != self.appearance {
                    next.save()?;
                    self.appearance = next;
                    let script = format!(
                        "Atelier.setAppearance({})",
                        serde_json::to_string(&self.appearance)?
                    );
                    for window in self.all_windows() {
                        window.eval(&script);
                    }
                    self.apply_theme();
                }
                Ok(serde_json::to_value(&self.appearance)?)
            }

            "layout.board" => {
                let board: Vec<Instance> =
                    serde_json::from_value(params.get("board").cloned().unwrap_or(Value::Null))
                        .context("disposition invalide")?;
                self.layout.board = board;
                self.save_layout();
                Ok(Value::Null)
            }

            "widget.pin" => {
                let mut instance: Instance =
                    serde_json::from_value(params.get("instance").cloned().unwrap_or(Value::Null))
                        .context("widget invalide")?;
                instance.id = layout::new_instance_id();

                let pinned = Pinned {
                    instance,
                    x: i32::MIN,
                    y: i32::MIN,
                    topmost: false,
                };
                self.open_widget_window(&pinned)?;

                // En cascade depuis le coin, pour ne pas empiler les widgets.
                let mut pinned = pinned;
                if let Some(canvas) = &pinned.instance.canvas
                    && let Some((_, window)) = self.widgets.last()
                {
                    (pinned.x, pinned.y) = desk_corner(&window.rect(), canvas);
                    if self.layout.desktop_hidden {
                        self.layout.desktop_hidden = false;
                        self.set_desktop_visible(true);
                    }
                } else if let Some((_, window)) = self.widgets.last() {
                    let offset = (self.layout.desktop.len() as i32 % 6) * 28;
                    let rect = window.rect();
                    unsafe {
                        let _ = SetWindowPos(
                            window.hwnd,
                            None,
                            rect.left - offset,
                            rect.top - offset,
                            0,
                            0,
                            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                        );
                    }
                    pinned.x = rect.left - offset;
                    pinned.y = rect.top - offset;
                    if self.layout.desktop_hidden {
                        self.layout.desktop_hidden = false;
                        self.set_desktop_visible(true);
                    }
                }

                self.layout.desktop.push(pinned.clone());
                self.save_layout();
                Ok(serde_json::to_value(&pinned)?)
            }

            "widget.unpin" => {
                let id = match params.get("id").and_then(Value::as_str) {
                    Some(id) => id.to_string(),
                    None => self
                        .widget_instance_of(window)
                        .ok_or_else(|| anyhow!("widget introuvable"))?,
                };
                self.layout
                    .desktop
                    .retain(|pinned| pinned.instance.id != id);
                self.save_layout();
                self.close_widget_window(&id);
                Ok(Value::Null)
            }

            "widget.update" => {
                let id = self
                    .widget_instance_of(window)
                    .ok_or_else(|| anyhow!("ce n'est pas un widget du bureau"))?;
                let pinned = self
                    .layout
                    .pinned_mut(&id)
                    .ok_or_else(|| anyhow!("widget introuvable"))?;

                if let Some(size) = params.get("size").and_then(Value::as_str) {
                    pinned.instance.size = size.to_string();
                }
                if let Some(topmost) = params.get("topmost").and_then(Value::as_bool) {
                    pinned.topmost = topmost;
                }
                if let Some(settings) = params.get("settings") {
                    pinned.instance.settings = settings.clone();
                }
                if let Some(canvas) = params.get("canvas") {
                    pinned.instance.canvas =
                        Some(serde_json::from_value(canvas.clone()).context("taille invalide")?);
                }

                let snapshot = pinned.clone();
                if let Some((_, window)) = self
                    .widgets
                    .iter_mut()
                    .find(|(candidate, _)| *candidate == id)
                {
                    if let Some(canvas) = &snapshot.instance.canvas {
                        window.anchor(canvas.width, canvas.height, desk_anchor(&snapshot, canvas));
                    } else {
                        let (width, height) = layout::pixel_size(&snapshot.instance.size);
                        window.resize(width, height);
                    }
                    window.set_topmost(snapshot.topmost);
                }
                self.save_layout();
                Ok(serde_json::to_value(&snapshot)?)
            }

            // Zones cliquables d'un widget libre : ailleurs, les clics
            // passent au bureau.
            "widget.hit" => {
                let rects: Vec<[f64; 4]> =
                    serde_json::from_value(params.get("rects").cloned().unwrap_or(Value::Null))
                        .context("zones invalides")?;
                if let Some((_, target)) = self
                    .widgets
                    .iter_mut()
                    .find(|(_, candidate)| candidate.id == window)
                {
                    target.set_hits(&rects);
                }
                Ok(Value::Null)
            }

            "widget.drag" => {
                if let Some((_, window)) = self
                    .widgets
                    .iter()
                    .find(|(_, candidate)| candidate.id == window)
                {
                    window.begin_drag();
                }
                Ok(Value::Null)
            }

            // Taille logique de la fenêtre principale : sert à l'audit de mise
            // en page, qui passe chaque écran à plusieurs largeurs.
            "window.resize" => {
                let dimension = |name: &str, min: i64| -> Result<i32> {
                    let value = params
                        .get(name)
                        .and_then(Value::as_i64)
                        .ok_or_else(|| anyhow!("paramètre manquant : {name}"))?;
                    Ok(value.clamp(min, 4000) as i32)
                };
                let (width, height) = (dimension("width", 860)?, dimension("height", 560)?);
                let window = self
                    .main
                    .as_mut()
                    .ok_or_else(|| anyhow!("fenêtre principale fermée"))?;
                window.resize(width, height);
                Ok(json!({ "width": width, "height": height }))
            }

            "desktop.visible" => {
                let visible = params
                    .get("visible")
                    .and_then(Value::as_bool)
                    .unwrap_or(true);
                self.set_desktop_visible(visible);
                Ok(json!({ "visible": visible }))
            }

            "open" => {
                let page = params
                    .get("page")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                self.open_main(page);
                Ok(Value::Null)
            }

            "notice.action" => {
                let id = string("id")?;
                let action = string("action")?;
                if let Some(notice) = self.notices.iter().find(|notice| notice.id == id).cloned()
                    && let Some(module) = self
                        .modules
                        .iter()
                        .find(|module| module.id() == notice.module)
                {
                    module.notice_action(&id, &action);
                }
                self.updater.notice_action(&id, &action);
                self.remove_notice(&id);
                Ok(Value::Null)
            }

            // Notification d'essai, pour l'audit de mise en page et les
            // captures du README : identifiant, textes, image, ton, boutons et
            // compte à rebours fournis par l'appelant.
            "notice.preview" => {
                let text = |name: &str, fallback: &str| {
                    params
                        .get(name)
                        .and_then(Value::as_str)
                        .unwrap_or(fallback)
                        .to_string()
                };
                let tone = match params.get("tone").and_then(Value::as_str) {
                    Some("info") => "info",
                    Some("warning") => "warning",
                    _ => "critical",
                };
                let actions = params
                    .get("actions")
                    .and_then(Value::as_array)
                    .map(|actions| {
                        actions
                            .iter()
                            .map(|action| {
                                ipc::NoticeAction::new(
                                    action
                                        .get("id")
                                        .and_then(Value::as_str)
                                        .unwrap_or("dismiss"),
                                    action.get("label").and_then(Value::as_str).unwrap_or(""),
                                    action
                                        .get("primary")
                                        .and_then(Value::as_bool)
                                        .unwrap_or(false),
                                )
                            })
                            .collect()
                    })
                    .unwrap_or_else(|| {
                        vec![
                            ipc::NoticeAction::new("extend", "+\u{a0}15\u{a0}min", false),
                            ipc::NoticeAction::new("dismiss", "Fermer maintenant", true),
                        ]
                    });
                let notice = Notice {
                    id: text("id", "preview"),
                    module: "core".to_string(),
                    title: text("title", "Notification d'essai"),
                    body: text("body", "Aperçu de la mise en page des notifications."),
                    icon: params
                        .get("icon")
                        .and_then(Value::as_str)
                        .map(str::to_string),
                    glyph: None,
                    tone,
                    countdown: params
                        .get("countdown")
                        .and_then(Value::as_u64)
                        .map(|seconds| seconds as u32),
                    timeout: None,
                    actions,
                };
                self.on_host_event(HostEvent::Notice(notice));
                Ok(Value::Null)
            }

            // La page annonce la hauteur de sa pile de toasts : la fenêtre s'y
            // ajuste, ancrée au coin de l'écran. À zéro, la pile est vide et
            // ses toasts sont partis : la fenêtre se ferme si la file l'est
            // toujours.
            "notice.fit" => {
                let height = params
                    .get("height")
                    .and_then(Value::as_i64)
                    .ok_or_else(|| anyhow!("paramètre manquant : height"))?;
                if height <= 0 {
                    if self.notices.is_empty() {
                        self.notice = None;
                    }
                } else if let Some(window) = self.notice.as_mut() {
                    window.reposition(
                        NOTICE_WIDTH,
                        height.min(900) as i32,
                        &Placement::BottomRight(0),
                    );
                }
                Ok(Value::Null)
            }

            "overlay.close" => {
                self.close_overlay();
                Ok(Value::Null)
            }

            // Une page ouvre le voile d'un module (bouton « Ouvrir le lanceur »).
            "overlay.open" => {
                let id = string("id")?;
                self.toggle_overlay(&id);
                Ok(Value::Null)
            }

            // La file entière : la page la demande une fois chargée, car ce
            // qu'on lui envoie avant est perdu.
            "notice.list" => Ok(serde_json::to_value(&self.notices)?),

            "notice.dismiss" => {
                let id = string("id")?;
                self.remove_notice(&id);
                Ok(Value::Null)
            }

            "status" => {
                let status = install::status().ok();
                Ok(json!({
                    "autostart": autostart::is_enabled(),
                    "autostartTarget": autostart::registered_target(),
                    "install": status,
                    "portable": paths::is_portable(),
                    "dataDir": paths::data_dir().ok(),
                    "desktopHidden": self.layout.desktop_hidden,
                }))
            }

            "autostart.set" => {
                let wanted = params
                    .get("value")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                autostart::set(wanted)?;
                if let Some(tray) = &self.tray {
                    tray.autostart.set_checked(autostart::is_enabled());
                }
                Ok(json!({ "autostart": autostart::is_enabled() }))
            }

            "install" => {
                let path = install::install()?;
                Ok(json!({ "path": path }))
            }

            "uninstall" => match install::uninstall()? {
                install::Removal::Deferred => {
                    unsafe { PostQuitMessage(0) };
                    Ok(json!({ "deferred": true }))
                }
                _ => Ok(json!({ "deferred": false })),
            },

            "open.data" => {
                let directory = paths::data_dir()?;
                std::fs::create_dir_all(&directory)?;
                crate::shell::open(&directory)?;
                Ok(Value::Null)
            }

            "open.log" => {
                let path = paths::log_path()?;
                if !path.exists() {
                    crate::logging::log("journal créé");
                }
                crate::shell::open(&path)?;
                Ok(Value::Null)
            }

            "quit" => {
                unsafe { PostQuitMessage(0) };
                Ok(Value::Null)
            }

            // La fenêtre principale déclare les widgets de ses modules.
            "widgets.catalog" => {
                self.widget_catalog = params
                    .get("widgets")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                Ok(Value::Null)
            }

            "modules.set" => {
                let id = params.get("id").and_then(Value::as_str).unwrap_or_default();
                let enabled = params
                    .get("enabled")
                    .and_then(Value::as_bool)
                    .unwrap_or(true);
                let catalog = self.module_sets();
                self.switch.toggle(id, enabled, &catalog);
                self.switch.save()?;
                Ok(json!({ "disabled": self.inactive_modules() }))
            }

            // Set choisi sur l'écran d'accueil, avec ou sans la liste des
            // modules cochés un par un ; Atelier relance aussitôt.
            "welcome.choose" => {
                let set = params
                    .get("set")
                    .and_then(Value::as_str)
                    .and_then(crate::module_switch::ModuleSet::from_id)
                    .ok_or_else(|| anyhow!("set inconnu"))?;
                let picked: Option<Vec<String>> =
                    params.get("modules").and_then(Value::as_array).map(|ids| {
                        ids.iter()
                            .filter_map(Value::as_str)
                            .map(str::to_string)
                            .collect()
                    });
                let catalog = self.module_sets();
                self.switch.choose(set, picked.as_deref(), &catalog);
                self.switch.save()?;
                relaunch(if self.onboarding { "home" } else { "settings" })?;
                Ok(Value::Null)
            }

            // Relance : la nouvelle copie attend la fin de celle-ci, qui
            // enregistre tout en quittant normalement.
            "restart" => {
                relaunch("settings")?;
                Ok(Value::Null)
            }

            // Barre de titre de la fenêtre principale, dessinée par la page.
            "window.drag" | "window.edge" | "window.minimize" | "window.maximize"
            | "window.close" | "window.menu" | "window.state" => {
                let main = self
                    .main
                    .as_ref()
                    .filter(|main| main.id == window)
                    .ok_or_else(|| anyhow!("fenêtre principale fermée"))?;
                match method {
                    "window.drag" => main.begin_drag(),
                    "window.edge" => main.begin_resize(
                        params
                            .get("edge")
                            .and_then(Value::as_str)
                            .unwrap_or_default(),
                    ),
                    "window.minimize" => main.minimize(),
                    "window.maximize" => main.toggle_maximized(),
                    "window.close" => main.close(),
                    "window.menu" => main.show_system_menu(),
                    _ => {}
                }
                Ok(json!({ "maximized": main.is_maximized() }))
            }

            other => Err(anyhow!("méthode inconnue : {other}")),
        }
    }

    /// Méthodes de l'hôte ouvertes à l'assistant.
    fn handle_call(&mut self, method: &str, params: Value) -> Result<Value> {
        match method {
            "board.get" => Ok(json!({
                "board": self.layout.board.iter().map(|instance| json!({ "widget": instance.widget, "size": instance.size })).collect::<Vec<_>>(),
                "catalog": self.widget_catalog,
                "sizes": layout::SIZES.iter().map(|(name, columns, rows)| json!({ "id": name, "columns": columns, "rows": rows })).collect::<Vec<_>>(),
            })),
            "board.arrange" => {
                let wanted = params
                    .get("board")
                    .and_then(Value::as_array)
                    .ok_or_else(|| anyhow!("disposition manquante"))?;
                if self.widget_catalog.is_empty() {
                    return Err(anyhow!("ouvrez d'abord la fenêtre d'Atelier"));
                }
                let mut previous = std::mem::take(&mut self.layout.board);
                let mut board = Vec::new();
                for item in wanted {
                    let widget = item
                        .get("widget")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let size = item.get("size").and_then(Value::as_str).unwrap_or_default();
                    let known = self
                        .widget_catalog
                        .iter()
                        .find(|entry| entry["id"] == widget);
                    let allowed = known.is_some_and(|entry| {
                        entry["sizes"]
                            .as_array()
                            .is_some_and(|sizes| sizes.iter().any(|candidate| candidate == size))
                    });
                    if !allowed {
                        self.layout.board = previous;
                        return Err(anyhow!("widget ou taille inconnus : {widget} ({size})"));
                    }
                    // Un widget déjà posé garde ses réglages.
                    let instance = match previous
                        .iter()
                        .position(|instance| instance.widget == widget)
                    {
                        Some(index) => {
                            let mut instance = previous.remove(index);
                            instance.size = size.to_string();
                            instance
                        }
                        None => Instance {
                            id: layout::new_instance_id(),
                            widget: widget.to_string(),
                            size: size.to_string(),
                            settings: Value::Null,
                            canvas: None,
                        },
                    };
                    board.push(instance);
                }
                // Les widgets des modules désactivés restent, invisibles, pour
                // revenir avec leur module.
                board.extend(
                    previous
                        .into_iter()
                        .filter(|instance| !self.is_active(&instance.widget)),
                );
                let count = board.len();
                self.layout.board = board;
                self.save_layout();
                if let Some(main) = &self.main {
                    main.eval("Atelier.emit('board.changed')");
                }
                Ok(json!({ "widgets": count }))
            }
            other => Err(anyhow!("méthode inconnue : {other}")),
        }
    }

    fn set_desktop_visible(&mut self, visible: bool) {
        self.layout.desktop_hidden = !visible;
        for (_, window) in &self.widgets {
            window.set_visible(visible);
        }
        if let Some(tray) = &self.tray {
            tray.desktop.set_checked(visible);
        }
        self.save_layout();
    }

    // --- Zone de notification ------------------------------------------------

    fn build_tray(&self) -> Result<Tray> {
        let open = MenuItem::new("Ouvrir Atelier", true, None);
        let desktop = CheckMenuItem::new(
            "Afficher les widgets du bureau",
            true,
            !self.layout.desktop_hidden,
            None,
        );
        let autostart_item =
            CheckMenuItem::new("Démarrer avec Windows", true, autostart::is_enabled(), None);
        let quit = MenuItem::new("Quitter", true, None);

        let menu = Menu::new();
        menu.append_items(&[
            &open,
            &desktop,
            &PredefinedMenuItem::separator(),
            &autostart_item,
            &PredefinedMenuItem::separator(),
            &quit,
        ])
        .context("construction du menu")?;

        let icon = TrayIconBuilder::new()
            .with_menu(Box::new(menu))
            .with_tooltip("Atelier")
            .with_icon(load_tray_icon()?)
            // Convention Windows : clic gauche pour l'action principale, clic
            // droit pour le menu.
            .with_menu_on_left_click(false)
            .build()
            .context("création de l'icône de la zone de notification")?;

        Ok(Tray {
            icon,
            open,
            desktop,
            autostart: autostart_item,
            quit,
        })
    }

    fn refresh_tray_tooltip(&self) {
        let Some(tray) = &self.tray else { return };
        let mut lines = vec!["Atelier".to_string()];
        lines.extend(
            self.modules
                .iter()
                .filter_map(|module| module.tray_status()),
        );
        let _ = tray.icon.set_tooltip(Some(lines.join("\n")));
    }

    /// Retourne `true` s'il faut quitter.
    fn on_menu(&mut self, id: &tray_icon::menu::MenuId) -> bool {
        let Some(tray) = &self.tray else { return false };

        if id == tray.open.id() {
            self.open_main(None);
        } else if id == tray.desktop.id() {
            let visible = tray.desktop.is_checked();
            self.set_desktop_visible(visible);
        } else if id == tray.autostart.id() {
            let wanted = tray.autostart.is_checked();
            if let Err(error) = autostart::set(wanted) {
                log_line!("démarrage automatique non modifié : {error:#}");
            }
            tray.autostart.set_checked(autostart::is_enabled());
        } else if id == tray.quit.id() {
            return true;
        }

        false
    }
}

/// Icône de la zone de notification, dessinée au pixel près pour chaque
/// échelle d'affichage (`scripts/logo/build_logo.py`) : Windows reçoit la
/// taille exacte qu'il affiche, au lieu de réduire une grande image.
fn load_tray_icon() -> Result<tray_icon::Icon> {
    const SIZES: [(i32, &[u8]); 4] = [
        (16, include_bytes!("../assets/tray-16.png")),
        (20, include_bytes!("../assets/tray-20.png")),
        (24, include_bytes!("../assets/tray-24.png")),
        (32, include_bytes!("../assets/tray-32.png")),
    ];

    // Taille des petites icônes à l'échelle du système : 16 px à 100 %,
    // 20 px à 125 %, 24 px à 150 %, 32 px à 200 %.
    let wanted = unsafe { GetSystemMetrics(SM_CXSMICON) }.max(16);
    let (size, png) = SIZES
        .iter()
        .copied()
        .find(|(size, _)| *size >= wanted)
        .unwrap_or(SIZES[SIZES.len() - 1]);

    let mut image = image::load_from_memory(png)
        .context("décodage de l'icône embarquée")?
        .into_rgba8();
    // Échelle intermédiaire (175 %…) : la taille dessinée la plus proche,
    // ajustée.
    if size != wanted {
        let wanted = wanted as u32;
        image = image::imageops::resize(
            &image,
            wanted,
            wanted,
            image::imageops::FilterType::Lanczos3,
        );
    }

    let (width, height) = image.dimensions();
    tray_icon::Icon::from_rgba(image.into_raw(), width, height)
        .context("construction de l'icône de la zone de notification")
}

/// Empreinte du dossier de données : une instance par dossier.
pub fn instance_identity() -> Result<String> {
    let directory = paths::data_dir()?.to_string_lossy().to_lowercase();
    // FNV-1a : stable d'une version de Rust à l'autre, contrairement au
    // hachage de la bibliothèque standard.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in directory.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    Ok(format!("{hash:016x}"))
}

/// Titre de la fenêtre hôte, par lequel une seconde instance la retrouve.
pub fn host_title(identity: &str) -> String {
    format!("Atelier {identity}")
}

/// Le coin d'un widget libre déplaçable, lu sur sa fenêtre.
fn desk_corner(rect: &windows::Win32::Foundation::RECT, canvas: &Canvas) -> (i32, i32) {
    match canvas.anchor {
        layout::Anchor::BottomRight => (rect.right, rect.bottom),
        _ => (rect.left, rect.bottom),
    }
}

/// Où poser un widget libre : son coin enregistré s'il est encore sur un
/// écran, sinon le coin de la zone de travail de l'écran principal.
fn desk_anchor(pinned: &Pinned, canvas: &Canvas) -> webview::Anchor {
    let corner = |right: bool| {
        let probe = POINT {
            x: if right { pinned.x - 20 } else { pinned.x + 20 },
            y: pinned.y - 20,
        };
        let known = pinned.x != i32::MIN
            && unsafe { !MonitorFromPoint(probe, MONITOR_DEFAULTTONULL).is_invalid() };
        if known {
            return (pinned.x, pinned.y);
        }
        let mut work = windows::Win32::Foundation::RECT::default();
        unsafe {
            let _ = SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some(&mut work as *mut _ as *mut _),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            );
        }
        (if right { work.right } else { work.left }, work.bottom)
    };
    match canvas.anchor {
        layout::Anchor::BottomLeft => {
            let (x, y) = corner(false);
            webview::Anchor::BottomLeft(x, y)
        }
        layout::Anchor::BottomRight => {
            let (x, y) = corner(true);
            webview::Anchor::BottomRight(x, y)
        }
        layout::Anchor::Left => webview::Anchor::Left,
        layout::Anchor::Right => webview::Anchor::Right,
        layout::Anchor::Top => webview::Anchor::Top,
    }
}

fn create_host_window() -> Result<HWND> {
    webview::register_class(HOST_CLASS, Some(host_proc))?;
    let instance = unsafe { GetModuleHandleW(None) }.context("module courant introuvable")?;
    let title = crate::to_wide(&host_title(&instance_identity()?));

    let hwnd = unsafe {
        CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            HOST_CLASS,
            PCWSTR(title.as_ptr()),
            WS_OVERLAPPED,
            0,
            0,
            0,
            0,
            None,
            None,
            Some(instance.into()),
            None,
        )
    }
    .context("création de la fenêtre hôte")?;

    unsafe {
        SetTimer(Some(hwnd), TIMER_ID, 2000, None);
    }

    Ok(hwnd)
}

/// Relance : la nouvelle copie attend la fin de celle-ci, qui enregistre
/// tout en quittant normalement, puis s'ouvre sur `page`.
fn relaunch(page: &str) -> Result<()> {
    let exe = std::env::current_exe().context("chemin du programme")?;
    std::process::Command::new(exe)
        .args(["--after", &std::process::id().to_string(), "--open", page])
        .spawn()
        .context("relance impossible")?;
    unsafe { PostQuitMessage(0) };
    Ok(())
}

fn flush_modules() {
    if let Some(modules) = MODULES.get() {
        for module in modules {
            module.flush();
        }
    }
}

unsafe extern "system" fn host_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match message {
        ipc::WM_APP_WAKE
        | ipc::WM_APP_SHOW
        | ipc::WM_APP_WINDOW_CLOSED
        | ipc::WM_APP_WINDOW_MOVED
        | ipc::WM_APP_THEME
        | ipc::WM_APP_QUIT => {
            PENDING.with(|queue| queue.borrow_mut().push_back((message, lparam.0)));
            LRESULT(0)
        }
        // La minuterie garde la boucle vivante et rythme les rafraîchissements.
        WM_TIMER => {
            PENDING.with(|queue| queue.borrow_mut().push_back((ipc::WM_APP_TIMER, 0)));
            LRESULT(0)
        }
        WM_QUERYENDSESSION => LRESULT(1),
        WM_ENDSESSION => {
            if wparam.0 != 0 {
                log_line!("fermeture de session : enregistrement");
                flush_modules();
            }
            LRESULT(0)
        }
        WM_POWERBROADCAST => {
            // PBT_APMSUSPEND : la machine s'endort, peut-être pour longtemps.
            if wparam.0 == 0x4 {
                flush_modules();
            }
            LRESULT(1)
        }
        WM_SETTINGCHANGE => {
            let name = lparam.0 as *const u16;
            if !name.is_null() {
                let text = unsafe { PCWSTR(name).to_string() }.unwrap_or_default();
                if text == "ImmersiveColorSet" {
                    PENDING.with(|queue| queue.borrow_mut().push_back((ipc::WM_APP_THEME, 0)));
                }
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, message, wparam, lparam) },
    }
}

pub fn show_error(message: &str) {
    let text = crate::to_wide(message);
    let title = crate::to_wide("Atelier");
    unsafe {
        MessageBoxW(
            None,
            PCWSTR(text.as_ptr()),
            PCWSTR(title.as_ptr()),
            MB_ICONERROR | MB_OK,
        );
    }
}
