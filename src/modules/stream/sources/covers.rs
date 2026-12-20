//! Pochettes : adresse d'origine choisie à la recherche, fichier téléchargé
//! une fois dans `covers_dir()`, servi ensuite par le serveur local. Les
//! overlays ne rechargent donc pas l'image chez Google ou Spotify.

use std::fs;
use std::path::Path;

use image::ImageFormat;

use super::super::track::Cover;

const IMAGE_LIMIT: usize = 2 * 1024 * 1024;
/// Côté visé : entre la miniature `mqdefault` (320 px) et le 300 px de
/// Spotify.
const SIZE: u16 = 300;
/// Au-delà, les fichiers les plus anciens partent.
const MAX_FILES: usize = 2_000;
const EXTENSIONS: &[&str] = &["jpg", "png", "webp", "gif"];

/// Miniature `mqdefault` d'une vidéo YouTube (320 × 180).
pub fn youtube(video_id: &str) -> Cover {
    Cover {
        url: format!("https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"),
        width: 320,
        height: 180,
        file: None,
    }
}

/// Pochette carrée de YouTube Music (`…=w120-h120-l90-rj`), demandée en
/// 300 px.
pub fn square_art(url: &str) -> Cover {
    let resized = match url.rsplit_once('=') {
        Some((base, options)) if options.starts_with('w') => {
            let rest = options
                .split_once('-')
                .and_then(|(_, rest)| rest.split_once('-'));
            match rest {
                Some((height, rest)) if height.starts_with('h') => {
                    format!("{base}=w{SIZE}-h{SIZE}-{rest}")
                }
                _ => format!("{base}=w{SIZE}-h{SIZE}"),
            }
        }
        _ => url.to_string(),
    };
    Cover {
        url: resized,
        width: SIZE,
        height: SIZE,
        file: None,
    }
}

/// Parmi les images Spotify (`url`, `width`, `height`), celle de 300 px,
/// ou la plus proche au-dessus.
pub fn spotify(images: &[(String, u16, u16)]) -> Option<Cover> {
    images
        .iter()
        .filter(|(_, width, _)| *width >= SIZE)
        .min_by_key(|(_, width, _)| *width)
        .or_else(|| images.iter().max_by_key(|(_, width, _)| *width))
        .map(|(url, width, height)| Cover {
            url: url.clone(),
            width: *width,
            height: *height,
            file: None,
        })
}

/// Nom stable tiré de l'adresse (FNV-1a sur 64 bits) : la même pochette
/// garde le même fichier d'un lancement à l'autre.
fn stem(url: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in url.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

fn existing(dir: &Path, stem: &str) -> Option<String> {
    EXTENSIONS
        .iter()
        .map(|extension| format!("{stem}.{extension}"))
        .find(|name| dir.join(name).is_file())
}

/// Télécharge la pochette si elle manque ; rend le nom du fichier.
pub fn fetch(cover: &Cover, dir: &Path) -> Option<String> {
    let stem = stem(&cover.url);
    if let Some(name) = existing(dir, &stem) {
        return Some(name);
    }
    let bytes = crate::http::get(&cover.url, "image/*", IMAGE_LIMIT).ok()?;
    let extension = match image::guess_format(&bytes).ok()? {
        ImageFormat::Jpeg => "jpg",
        ImageFormat::Png => "png",
        ImageFormat::WebP => "webp",
        ImageFormat::Gif => "gif",
        _ => return None,
    };
    let name = format!("{stem}.{extension}");
    crate::paths::write_atomic(&dir.join(&name), &bytes).ok()?;
    trim(dir);
    Some(name)
}

/// Garde le dossier sous `MAX_FILES` fichiers.
///
/// shortcut: borne par nombre, les plus anciens d'abord, même s'ils servent
/// encore ; garder ceux de la file, des playlists et de l'historique quand
/// la file saura les lister.
fn trim(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<_> = entries
        .flatten()
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((modified, entry.path()))
        })
        .collect();
    if files.len() <= MAX_FILES {
        return;
    }
    files.sort();
    let excess = files.len() - MAX_FILES * 9 / 10;
    for (_, path) in files.into_iter().take(excess) {
        let _ = fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_youtube_music_for_300_px() {
        assert_eq!(
            square_art("https://yt3.googleusercontent.com/abc=w60-h60-l90-rj").url,
            "https://yt3.googleusercontent.com/abc=w300-h300-l90-rj"
        );
        assert_eq!(
            square_art("https://lh3.googleusercontent.com/abc=w120-h120").url,
            "https://lh3.googleusercontent.com/abc=w300-h300"
        );
    }

    #[test]
    fn picks_the_300_px_spotify_image() {
        let images = [
            ("a".to_string(), 64, 64),
            ("b".to_string(), 640, 640),
            ("c".to_string(), 300, 300),
        ];
        assert_eq!(spotify(&images).unwrap().url, "c");
        assert_eq!(spotify(&images[..1]).unwrap().url, "a");
    }

    #[test]
    fn names_are_stable() {
        assert_eq!(stem(""), "cbf29ce484222325");
        assert_eq!(stem("a"), "af63dc4c8601ec8c");
    }

    #[test]
    fn keeps_existing_files_and_trims_the_oldest() {
        let dir = std::env::temp_dir().join(format!("atelier-covers-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let cover = youtube("dQw4w9WgXcQ");
        let name = format!("{}.jpg", stem(&cover.url));
        fs::write(dir.join(&name), b"\xFF\xD8\xFF").unwrap();
        // Déjà là : aucun téléchargement.
        assert_eq!(fetch(&cover, &dir), Some(name));

        for index in 0..MAX_FILES + 5 {
            fs::write(dir.join(format!("extra-{index:05}.jpg")), b"x").unwrap();
        }
        trim(&dir);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), MAX_FILES * 9 / 10);
        let _ = fs::remove_dir_all(&dir);
    }
}
