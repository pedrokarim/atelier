//! Le contrat d'un module.
//!
//! Atelier ne sait rien faire par lui-même : il héberge des modules. Chacun
//! apporte deux moitiés.
//!
//! - **Côté Rust** (ce trait) : le travail de fond et les réponses aux
//!   requêtes de ses pages et de ses widgets.
//! - **Côté page** (`ui/modules/<id>/`) : ses pages et ses widgets,
//!   déclarés par `Atelier.module({…})` et `Atelier.widget({…})`. Ses
//!   fichiers sont listés dans `script()` et `style()` par `ui_files!`.
//!
//! Ajouter un module, par exemple un widget de bourse :
//!
//! 1. écrire `src/modules/markets.rs`, qui implémente `Module` ;
//! 2. écrire `ui/modules/markets/module.js`, qui déclare le widget ;
//! 3. l'inscrire dans `registry()` ci-dessous.
//!
//! Rien d'autre à toucher : la grille d'accueil, le catalogue des widgets,
//! l'épinglage sur le bureau et les notifications sont fournis par l'hôte.

use std::sync::Arc;

use serde_json::Value;

use crate::ipc::{HostSender, Responder};
use crate::module_switch::ModuleSet;

pub mod assistant;
pub mod games;
pub mod performance;
pub mod screen_time;
pub mod speech;
pub mod storage;
pub mod stream;
pub mod system;

/// Ce que l'hôte confie à un module au démarrage.
#[derive(Clone)]
pub struct ModuleContext {
    pub host: HostSender,
}

pub trait Module: Send + Sync {
    /// Identifiant stable : préfixe de ses widgets, nom de son dossier de
    /// données, cible des requêtes de ses pages.
    fn id(&self) -> &'static str;

    /// Sets dans lesquels le module s'active de lui-même (voir
    /// `module_switch`). Hors de ses sets, on l'allume dans Réglages › Modules.
    fn sets(&self) -> &'static [ModuleSet] {
        &[ModuleSet::Standard]
    }

    /// Script de la moitié « page », embarqué dans le binaire.
    fn script(&self) -> &'static str;

    /// Feuille de style de la moitié « page » : posée après celles de la
    /// page, dans toutes les fenêtres qui chargent les scripts des modules.
    fn style(&self) -> &'static str {
        ""
    }

    /// Widgets posés sur l'accueil au tout premier lancement : (widget, taille).
    fn default_widgets(&self) -> Vec<(&'static str, &'static str)> {
        Vec::new()
    }

    /// Démarre le travail de fond, s'il y en a.
    fn start(&self, _context: ModuleContext) {}

    /// Répond à une requête `request(method, params)` venue d'une page ou d'un
    /// widget du module.
    fn handle(&self, method: &str, params: Value, reply: Responder);

    /// Un bouton d'une notification du module a été actionné.
    fn notice_action(&self, _notice: &str, _action: &str) {}

    /// Ligne ajoutée à l'infobulle de l'icône de notification.
    fn tray_status(&self) -> Option<String> {
        None
    }

    /// Enregistrement immédiat : fermeture de session, mise en veille. Le
    /// système peut couper le programme juste après.
    fn flush(&self) {}

    /// Arrêt du programme : dernière occasion d'enregistrer.
    fn stop(&self) {}
}

/// Les modules de l'application, dans l'ordre de la barre latérale.
pub fn registry() -> Vec<Arc<dyn Module>> {
    vec![
        Arc::new(assistant::Assistant::new()),
        Arc::new(screen_time::ScreenTime::new()),
        Arc::new(system::System::new()),
        Arc::new(performance::Performance::new()),
        Arc::new(storage::Storage::new()),
        Arc::new(games::Games::new()),
        Arc::new(stream::Stream::new()),
        Arc::new(speech::Speech::new()),
    ]
}
