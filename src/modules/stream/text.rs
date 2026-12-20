//! Petits outils de texte du module : comparaison sans casse ni accents,
//! durées lisibles, messages bornés à la limite du chat, logins.

/// Longueur au plus d'un message du chat Twitch, en caractères.
pub const CHAT_LIMIT: usize = 500;

/// Minuscules et accents retirés : « Éléphant » et « elephant » se valent.
pub fn fold(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars().flat_map(char::to_lowercase) {
        match ch {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => out.push('a'),
            'ç' => out.push('c'),
            'è' | 'é' | 'ê' | 'ë' => out.push('e'),
            'ì' | 'í' | 'î' | 'ï' => out.push('i'),
            'ñ' => out.push('n'),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' => out.push('o'),
            'ù' | 'ú' | 'û' | 'ü' => out.push('u'),
            'ý' | 'ÿ' => out.push('y'),
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            'ß' => out.push_str("ss"),
            other => out.push(other),
        }
    }
    out
}

/// Les mots d'un texte replié : suites de lettres et de chiffres.
pub fn words(text: &str) -> Vec<String> {
    fold(text)
        .split(|ch: char| !ch.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_string)
        .collect()
}

/// Les mots `text` contiennent-ils l'expression `phrase`, mot pour mot ?
/// « ass » ne se trouve pas dans « class ».
pub fn contains_phrase(text: &[String], phrase: &str) -> bool {
    let phrase = words(phrase);
    !phrase.is_empty()
        && text
            .windows(phrase.len())
            .any(|window| window == phrase.as_slice())
}

/// « 3:07 ».
pub fn clock(ms: u64) -> String {
    let seconds = ms / 1000;
    format!("{}:{:02}", seconds / 60, seconds % 60)
}

/// Une attente arrondie à la minute : « 12 min », « moins d’une minute ».
pub fn wait(ms: u64) -> String {
    let minutes = (ms + 30_000) / 60_000;
    if minutes == 0 {
        "moins d’une minute".to_string()
    } else {
        format!("{minutes}\u{a0}min")
    }
}

/// Coupe un message à la limite du chat, points de suspension compris.
pub fn chat_line(text: &str) -> String {
    if text.chars().count() <= CHAT_LIMIT {
        return text.to_string();
    }
    let mut cut: String = text.chars().take(CHAT_LIMIT - 1).collect();
    cut.push('…');
    cut
}

/// Le login d'un argument « @Viewer » ou « viewer », en minuscules ; `None`
/// s'il ne ressemble pas à un login Twitch.
pub fn login(argument: &str) -> Option<String> {
    let word = argument.split_whitespace().next()?.trim_start_matches('@');
    let valid = !word.is_empty()
        && word.len() <= 25
        && word
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '_');
    valid.then(|| word.to_ascii_lowercase())
}

/// Le nombre en tête de `argument`, s'il y en a un.
pub fn number(argument: &str) -> Option<u32> {
    argument.split_whitespace().next()?.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds_case_and_accents() {
        assert_eq!(fold("Éléphant Œuvre ÇA"), "elephant oeuvre ca");
        assert_eq!(words("Beyoncé - Halo (Live)"), ["beyonce", "halo", "live"]);
    }

    #[test]
    fn phrases_match_whole_words_only() {
        let title = words("Classic Rock: The Best of Ass-Kicking Hits");
        assert!(contains_phrase(&title, "ASS"));
        assert!(contains_phrase(&title, "the best"));
        assert!(!contains_phrase(&title, "class"));
        assert!(!contains_phrase(&title, "   "));
        assert!(!contains_phrase(&words("Classe"), "ass"));
    }

    #[test]
    fn formats_durations_and_waits() {
        assert_eq!(clock(187_400), "3:07");
        assert_eq!(clock(0), "0:00");
        assert_eq!(wait(20_000), "moins d’une minute");
        assert_eq!(wait(12 * 60_000 + 10_000), "12\u{a0}min");
    }

    #[test]
    fn long_messages_are_cut_at_the_chat_limit() {
        let long = "a".repeat(600);
        let line = chat_line(&long);
        assert_eq!(line.chars().count(), CHAT_LIMIT);
        assert!(line.ends_with('…'));
        assert_eq!(chat_line("court"), "court");
    }

    #[test]
    fn reads_logins_and_numbers() {
        assert_eq!(login("@Viewer_32 merci").as_deref(), Some("viewer_32"));
        assert_eq!(login("viewer").as_deref(), Some("viewer"));
        assert_eq!(login("@"), None);
        assert_eq!(login("pas-un-login"), None);
        assert_eq!(number("2"), Some(2));
        assert_eq!(number("deux"), None);
        assert_eq!(number(""), None);
    }
}
