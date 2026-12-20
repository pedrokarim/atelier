//! Les règles du song request, dans `modules/stream/config.json` : limites
//! de la file, doublons, listes noires, noms et droits des commandes, port
//! du serveur local pour OBS.
//!
//! Le fichier de l'étape 2 (`{ "commands": { "song": "!song", … } }`) est
//! relu tel quel : ses noms sont gardés, le reste prend les valeurs par
//! défaut. Sérialisé en camelCase vers la page Règles, tous les champs
//! présents.

mod check;
mod commands;

#[cfg(test)]
mod tests;

use anyhow::Result;
use serde::{Deserialize, Serialize};

pub use self::commands::CommandRules;
use super::twitch::eventsub::Badges;
use crate::paths;

/// Port du serveur local pour OBS, si rien n'est réglé.
pub const DEFAULT_PORT: u16 = 47823;

/// Rang le plus haut d'un viewer, tiré de ses badges. L'ordre compte :
/// un rang minimal laisse passer tous ceux du dessus.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Rank {
    Viewer,
    Subscriber,
    Vip,
    Moderator,
    Broadcaster,
}

impl Rank {
    pub fn from_badges(badges: &Badges) -> Rank {
        if badges.broadcaster {
            Rank::Broadcaster
        } else if badges.moderator {
            Rank::Moderator
        } else if badges.vip {
            Rank::Vip
        } else if badges.subscriber {
            Rank::Subscriber
        } else {
            Rank::Viewer
        }
    }

    /// À qui une commande de ce rang minimal est réservée, pour le refus.
    pub fn audience(self) -> &'static str {
        match self {
            Rank::Viewer => "à tout le monde",
            Rank::Subscriber => "aux abonnés",
            Rank::Vip => "aux VIP et aux modérateurs",
            Rank::Moderator => "aux modérateurs",
            Rank::Broadcaster => "au streamer",
        }
    }
}

/// Les doublons : refusés par défaut, sur la file, le titre en cours et
/// les titres joués depuis `duplicateWindowMin`. La playlist ne compte
/// jamais.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Duplicates {
    #[default]
    Refuse,
    Allow,
}

/// Ce que devient une demande jouée jusqu'au bout.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AfterPlay {
    /// Retirée (elle reste dans l'historique).
    #[default]
    Remove,
    /// Remise en fin de file : les demandes tournent avant la playlist.
    Requeue,
}

/// Où entre une nouvelle demande.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InsertAt {
    #[default]
    Back,
    /// En tête, derrière les demandes déjà placées en tête.
    Front,
}

/// Demandes en attente permises par rang ; `None` = sans limite.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct RankLimits {
    pub viewer: Option<u32>,
    pub subscriber: Option<u32>,
    pub vip: Option<u32>,
    pub moderator: Option<u32>,
    pub broadcaster: Option<u32>,
}

impl Default for RankLimits {
    fn default() -> Self {
        Self {
            viewer: Some(2),
            subscriber: Some(3),
            vip: Some(3),
            moderator: None,
            broadcaster: None,
        }
    }
}

impl RankLimits {
    pub fn for_rank(&self, rank: Rank) -> Option<u32> {
        match rank {
            Rank::Viewer => self.viewer,
            Rank::Subscriber => self.subscriber,
            Rank::Vip => self.vip,
            Rank::Moderator => self.moderator,
            Rank::Broadcaster => self.broadcaster,
        }
    }
}

/// Un viewer privé de song request. `!srban @login` ne connaît que le
/// login ; l'identifiant s'ajoute quand on le connaît (historique, file).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BannedViewer {
    #[serde(default)]
    pub user_id: Option<String>,
    pub login: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Blocklist {
    pub video_ids: Vec<String>,
    pub channel_ids: Vec<String>,
    /// Comparés au titre, aux artistes et à la chaîne, sans casse ni
    /// accents, mot pour mot.
    pub words: Vec<String>,
    pub viewers: Vec<BannedViewer>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Rules {
    pub duplicates: Duplicates,
    /// Un titre joué il y a moins de N minutes compte comme doublon ; 0 = la
    /// file et le titre en cours seulement.
    pub duplicate_window_min: u32,
    pub after_play: AfterPlay,
    /// Demande permanente : une demande jouée jusqu'au bout rejoint la
    /// playlist active.
    pub persist_requests: bool,
    pub insert_at: InsertAt,
    pub max_pending: RankLimits,
    /// Délai entre deux `!sr` acceptés d'un même viewer, en secondes ; 0 =
    /// aucun. Modérateurs et streamer n'y sont pas soumis.
    pub cooldown_s: u32,
    /// Durée minimale d'un titre demandé, en secondes ; 0 = aucune.
    pub min_duration_s: u32,
    /// Durée maximale, en secondes ; `None` = sans limite.
    pub max_duration_s: Option<u32>,
    /// Longueur maximale de la file des demandes ; `None` = sans limite.
    pub max_queue_len: Option<u32>,
    /// `!sr` avec des mots à chercher.
    pub accept_search: bool,
    /// `!sr` avec un lien Spotify.
    pub accept_spotify: bool,
    /// Un message dans le chat à chaque titre qui commence.
    pub announce_now_playing: bool,
    pub blocklist: Blocklist,
    pub commands: CommandRules,
    /// Port du serveur local pour OBS.
    pub overlay_port: u16,
}

impl Default for Rules {
    fn default() -> Self {
        Self {
            duplicates: Duplicates::Refuse,
            duplicate_window_min: 60,
            after_play: AfterPlay::Remove,
            persist_requests: false,
            insert_at: InsertAt::Back,
            max_pending: RankLimits::default(),
            cooldown_s: 30,
            min_duration_s: 0,
            max_duration_s: Some(360),
            max_queue_len: None,
            accept_search: true,
            accept_spotify: true,
            announce_now_playing: false,
            blocklist: Blocklist::default(),
            commands: CommandRules::default(),
            overlay_port: DEFAULT_PORT,
        }
    }
}

fn path() -> Result<std::path::PathBuf> {
    Ok(paths::module_dir(super::ID)?.join("config.json"))
}

/// Une liste rognée, sans entrée vide ni doublon (sans tenir compte de la
/// casse), dans l'ordre donné.
fn tidy(list: &mut Vec<String>) {
    let mut seen = Vec::new();
    list.retain_mut(|entry| {
        *entry = entry.trim().to_string();
        let key = entry.to_lowercase();
        let keep = !entry.is_empty() && !seen.contains(&key);
        seen.push(key);
        keep
    });
}

impl Rules {
    /// Les règles enregistrées, ou les valeurs par défaut. Un fichier
    /// illisible est mis de côté plutôt que perdu.
    pub fn load() -> Rules {
        let Ok(path) = path() else {
            return Rules::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str::<Rules>(&text)
                .map(|mut rules| {
                    let _ = rules.normalize();
                    rules
                })
                .unwrap_or_else(|error| {
                    crate::logging::log_line!(
                        "réglages de Twitch illisibles, mis de côté\u{a0}: {error}"
                    );
                    let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                    Rules::default()
                }),
            Err(_) => Rules::default(),
        }
    }

    pub fn save(&self) -> Result<()> {
        let text = serde_json::to_vec_pretty(self)?;
        paths::write_atomic(&path()?, &text)
    }

    /// Remet les règles d'aplomb (listes rognées, noms vides) ; refuse ce
    /// qui ne peut pas marcher, avec la phrase à afficher.
    pub fn normalize(&mut self) -> Result<(), String> {
        self.commands.normalize();
        let blocklist = &mut self.blocklist;
        tidy(&mut blocklist.video_ids);
        tidy(&mut blocklist.channel_ids);
        tidy(&mut blocklist.words);
        for viewer in &mut blocklist.viewers {
            viewer.login = viewer.login.trim().trim_start_matches('@').to_lowercase();
        }
        blocklist.viewers.retain(|viewer| !viewer.login.is_empty());
        if self.overlay_port < 1024 {
            self.overlay_port = DEFAULT_PORT;
            return Err("Le port doit être compris entre 1024 et 65535.".into());
        }
        if let Some(max) = self.max_duration_s
            && max > 0
            && max < self.min_duration_s
        {
            return Err("La durée maximale est plus courte que la durée minimale.".into());
        }
        Ok(())
    }
}
