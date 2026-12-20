//! Concordance entre une demande et les résultats d'une recherche YouTube :
//! texte normalisé, artiste, écart de durée, mots exclus. Mieux vaut un
//! refus clair qu'un mauvais titre.

use serde::{Deserialize, Serialize};

use super::super::track::Cover;

/// Un résultat de recherche YouTube Music ou YouTube ; gardé tel quel dans
/// le cache des concordances Spotify.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub video_id: String,
    pub title: String,
    /// Artistes de YouTube Music ; vide pour une vidéo ordinaire.
    pub artists: Vec<String>,
    pub album: Option<String>,
    pub channel_id: Option<String>,
    pub channel_name: Option<String>,
    /// `None` pour un direct, écarté de toute recherche.
    pub duration_ms: Option<u32>,
    /// Piste audio d'une chaîne « - Topic » (`MUSIC_VIDEO_TYPE_ATV`).
    pub audio_track: bool,
    /// Badge « Chaîne d'artiste officielle ».
    pub official_artist: bool,
    pub cover: Option<Cover>,
}

/// Ce qu'on cherche.
#[derive(Debug, Clone, PartialEq)]
pub enum Wanted {
    Words(String),
    /// Un titre connu par Spotify.
    Song {
        title: String,
        artists: Vec<String>,
        duration_ms: u32,
    },
}

impl Wanted {
    /// Texte envoyé à la recherche : « artistes titre » pour un titre connu.
    pub fn query(&self) -> String {
        match self {
            Wanted::Words(words) => words.clone(),
            Wanted::Song { title, artists, .. } => {
                let mut query = artists.join(" ");
                query.push(' ');
                query.push_str(title);
                query.trim().to_string()
            }
        }
    }
}

/// Seuls les premiers résultats sont examinés.
const EXAMINED: usize = 5;

/// Versions refusées si la demande ne les nomme pas.
const EXCLUDED: &[&str] = &[
    "live",
    "en vivo",
    "cover",
    "karaoke",
    "instrumental",
    "remix",
    "sped up",
    "slowed",
    "nightcore",
    "8d",
    "parody",
    "made famous by",
    "version",
];

/// Les candidats acceptables parmi les premiers, le meilleur en tête : la
/// piste « - Topic » ou la chaîne d'artiste officielle passe devant, l'ordre
/// de YouTube départage le reste.
pub fn choose(candidates: &[Candidate], wanted: &Wanted) -> Vec<Candidate> {
    let mut chosen: Vec<Candidate> = candidates
        .iter()
        .take(EXAMINED)
        .filter(|candidate| accepts(candidate, wanted))
        .cloned()
        .collect();
    chosen.sort_by_key(|candidate| !(candidate.audio_track || candidate.official_artist));
    chosen
}

pub fn accepts(candidate: &Candidate, wanted: &Wanted) -> bool {
    let Some(duration) = candidate.duration_ms else {
        return false;
    };
    let title = tokens(&candidate.title);
    let mut version = title.clone();
    if let Some(album) = &candidate.album {
        version.extend(tokens(album));
    }

    match wanted {
        Wanted::Words(words) => {
            let asked = tokens(words);
            let mut known = version;
            for name in candidate.artists.iter().chain(&candidate.channel_name) {
                known.extend(tokens(name));
            }
            covers_words(&known, &asked) && !adds_version(&known, &asked)
        }
        Wanted::Song {
            title: song,
            artists,
            duration_ms,
        } => {
            let song = tokens(song);
            close_duration(duration, *duration_ms)
                && contains(&title, &song)
                && artists
                    .iter()
                    .any(|artist| has_artist(candidate, &title, artist))
                && !adds_version(&version, &song)
        }
    }
}

/// Assez de mots de la demande dans le résultat : tous jusqu'à deux mots,
/// trois sur quatre au-delà (une faute de frappe passe).
fn covers_words(known: &[String], asked: &[String]) -> bool {
    if asked.is_empty() {
        return false;
    }
    let found = asked.iter().filter(|word| known.contains(word)).count();
    if asked.len() <= 2 {
        found == asked.len()
    } else {
        found * 4 >= asked.len() * 3
    }
}

/// Le résultat est une version (live, reprise, remix…) que la demande ne
/// nomme pas.
fn adds_version(result: &[String], asked: &[String]) -> bool {
    EXCLUDED.iter().any(|phrase| {
        let phrase = tokens(phrase);
        contains(result, &phrase) && !contains(asked, &phrase)
    })
}

/// Écart toléré : 3 s, ou 3 % au-delà de 100 s.
fn close_duration(found: u32, wanted: u32) -> bool {
    let tolerance = if wanted > 100_000 {
        (wanted / 100 * 3).max(3_000)
    } else {
        3_000
    };
    found.abs_diff(wanted) <= tolerance
}

/// L'artiste figure parmi ceux de YouTube Music, ou, pour une vidéo
/// ordinaire, dans le nom de la chaîne ou le titre.
fn has_artist(candidate: &Candidate, title: &[String], artist: &str) -> bool {
    let artist = tokens(artist);
    if artist.is_empty() {
        return false;
    }
    if candidate.artists.is_empty() {
        let channel = candidate.channel_name.as_deref().map(tokens);
        return contains(title, &artist) || channel.is_some_and(|c| contains(&c, &artist));
    }
    candidate.artists.iter().any(|name| {
        let name = tokens(name);
        !name.is_empty() && (contains(&name, &artist) || contains(&artist, &name))
    })
}

/// `needle` apparaît d'un bloc dans `haystack`, mot pour mot.
fn contains(haystack: &[String], needle: &[String]) -> bool {
    !needle.is_empty()
        && haystack
            .windows(needle.len())
            .any(|window| window == needle)
}

/// Mots d'un titre, en minuscules et sans accents, sans `feat. …` ni
/// mention de remastérisation.
pub fn tokens(text: &str) -> Vec<String> {
    let mut lower = String::with_capacity(text.len());
    for c in text.to_lowercase().chars() {
        fold(c, &mut lower);
    }
    let lower = drop_groups(&lower);
    let mut out = Vec::new();
    for part in lower.split(" - ") {
        if part.contains("remaster") {
            continue;
        }
        let words = part
            .split(|c: char| !c.is_alphanumeric())
            .filter(|word| !word.is_empty());
        out.extend(
            words
                .take_while(|word| !matches!(*word, "feat" | "ft" | "featuring"))
                .map(str::to_string),
        );
    }
    out
}

/// Retire les groupes `(…)` et `[…]` qui annoncent un invité ou une
/// remastérisation.
fn drop_groups(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find(['(', '[']) {
        let close = if rest[start..].starts_with('(') {
            ')'
        } else {
            ']'
        };
        let Some(length) = rest[start..].find(close) else {
            break;
        };
        let inner = rest[start + 1..start + length].trim_start();
        let dropped = ["feat", "ft.", "featuring", "with "]
            .iter()
            .any(|prefix| inner.starts_with(prefix))
            || inner.contains("remaster");
        out.push_str(&rest[..start]);
        if !dropped {
            out.push_str(&rest[start..=start + length]);
        }
        rest = &rest[start + length + 1..];
    }
    out.push_str(rest);
    out
}

/// Lettre sans accent, pour les écritures latines.
fn fold(c: char, out: &mut String) {
    let plain = match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' => 'a',
        'ç' | 'ć' | 'č' => 'c',
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ę' | 'ě' => 'e',
        'ì' | 'í' | 'î' | 'ï' | 'ī' => 'i',
        'ñ' | 'ń' | 'ň' => 'n',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' => 'o',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' => 'u',
        'ý' | 'ÿ' => 'y',
        'š' | 'ś' => 's',
        'ž' | 'ź' | 'ż' => 'z',
        'ł' => 'l',
        'ř' => 'r',
        '’' | '‘' | '`' => '\'',
        'œ' => return out.push_str("oe"),
        'æ' => return out.push_str("ae"),
        'ß' => return out.push_str("ss"),
        _ => c,
    };
    out.push(plain);
}

#[cfg(test)]
mod tests {
    use super::*;

    pub fn candidate(title: &str, artists: &[&str], seconds: u32) -> Candidate {
        Candidate {
            video_id: "aaaaaaaaaaa".into(),
            title: title.into(),
            artists: artists.iter().map(|a| a.to_string()).collect(),
            album: None,
            channel_id: None,
            channel_name: None,
            duration_ms: Some(seconds * 1000),
            audio_track: true,
            official_artist: false,
            cover: None,
        }
    }

    fn song(title: &str, artists: &[&str], ms: u32) -> Wanted {
        Wanted::Song {
            title: title.into(),
            artists: artists.iter().map(|a| a.to_string()).collect(),
            duration_ms: ms,
        }
    }

    #[test]
    fn normalizes_titles() {
        assert_eq!(
            tokens("Hungry Like the Wolf - 2009 Remaster"),
            ["hungry", "like", "the", "wolf"]
        );
        assert_eq!(
            tokens("Hungry Like the Wolf (2009 Remaster)"),
            ["hungry", "like", "the", "wolf"]
        );
        assert_eq!(tokens("Señorita (feat. Camila Cabello)"), ["senorita"]);
        assert_eq!(
            tokens("Hymne à l’Amour ft. Gary"),
            ["hymne", "a", "l", "amour"]
        );
        assert_eq!(tokens("Stop The Wedding!"), ["stop", "the", "wedding"]);
    }

    #[test]
    fn a_cover_close_in_length_is_refused() {
        // Recherche réelle du 20/12 : la reprise tombe à 3 s de l'original.
        let wanted = song("Hallelujah", &["Jeff Buckley"], 414_000);
        assert!(accepts(
            &candidate("Hallelujah", &["Jeff Buckley"], 414),
            &wanted
        ));
        assert!(!accepts(
            &candidate(
                "Hallelujah (Made Famous by Jeff Buckley)",
                &["The Rock Heroes"],
                417
            ),
            &wanted
        ));
        assert!(!accepts(
            &candidate("Hallelujah", &["Alexandra Burke"], 218),
            &wanted
        ));
    }

    #[test]
    fn duration_tolerance_follows_the_length() {
        assert!(close_duration(213_000, 213_573 + 6_000));
        assert!(!close_duration(213_000, 213_573 + 7_000));
        assert!(close_duration(60_000, 63_000));
        assert!(!close_duration(60_000, 63_500));
    }

    #[test]
    fn excluded_words_pass_when_asked() {
        let live = candidate("Hallelujah (Live at Sin-é)", &["Jeff Buckley"], 414);
        assert!(!accepts(
            &live,
            &Wanted::Words("jeff buckley hallelujah".into())
        ));
        assert!(accepts(
            &live,
            &Wanted::Words("jeff buckley hallelujah live".into())
        ));
    }

    #[test]
    fn words_must_mostly_appear() {
        let track = candidate("Never Gonna Give You Up", &["Rick Astley"], 214);
        assert!(accepts(
            &track,
            &Wanted::Words("never gonna give you up".into())
        ));
        assert!(accepts(
            &track,
            &Wanted::Words("rick astley never gona give you up".into())
        ));
        assert!(!accepts(&track, &Wanted::Words("together forever".into())));
        let mut live = track.clone();
        live.duration_ms = None;
        assert!(!accepts(
            &live,
            &Wanted::Words("never gonna give you up".into())
        ));
    }

    #[test]
    fn plain_videos_name_the_artist_in_the_title_or_channel() {
        let mut video = candidate(
            "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
            &[],
            214,
        );
        video.audio_track = false;
        let wanted = song("Never Gonna Give You Up", &["Rick Astley"], 213_573);
        assert!(accepts(&video, &wanted));
        video.title = "Never Gonna Give You Up".into();
        assert!(!accepts(&video, &wanted));
        video.channel_name = Some("Rick Astley".into());
        assert!(accepts(&video, &wanted));
    }

    #[test]
    fn audio_tracks_come_first() {
        let mut clip = candidate("Never Gonna Give You Up", &["Rick Astley"], 214);
        clip.audio_track = false;
        clip.video_id = "clip0000000".into();
        let audio = candidate("Never Gonna Give You Up", &["Rick Astley"], 214);
        let chosen = choose(
            &[clip, audio],
            &Wanted::Words("never gonna give you up".into()),
        );
        assert_eq!(chosen[0].video_id, "aaaaaaaaaaa");
        assert_eq!(chosen.len(), 2);
    }
}
