//! Règles de suivi : quels processus une règle désigne. Les fiches du module
//! Jeux les écrivent (le launcher, le jeu) et les budgets de groupe les
//! lisent.
//!
//! Un nom seul (`hyp.exe`) vaut partout ; un chemin désigne ce programme ;
//! un chemin terminé par `\*` vaut pour tout ce qui tourne dans ce dossier.
//! Un `*` dans la clé (dossier de version masqué) accepte tout dossier.

/// Un processus suivi par le temps d'écran appartient-il à cette règle ?
///
/// `key` est la clé du temps d'écran : le chemin complet en minuscules, où
/// les dossiers de version sont remplacés par `*`. La règle est un nom
/// d'exécutable seul, un chemin complet, ou un dossier suivi de `\*`.
pub fn matches(rule: &str, key: &str) -> bool {
    let rule = rule.trim().to_lowercase().replace('/', "\\");
    let key = key.to_lowercase().replace('/', "\\");
    if rule.is_empty() {
        return false;
    }
    if !rule.contains('\\') {
        return key.rsplit('\\').next() == Some(rule.as_str());
    }
    let rule_parts: Vec<&str> = rule.split('\\').filter(|part| !part.is_empty()).collect();
    let key_parts: Vec<&str> = key.split('\\').filter(|part| !part.is_empty()).collect();
    let same = |rule_part: &str, key_part: &str| key_part == "*" || rule_part == key_part;

    if rule_parts.last() == Some(&"*") {
        // Tout ce qui tourne sous ce dossier.
        let folder = &rule_parts[..rule_parts.len() - 1];
        return key_parts.len() > folder.len()
            && folder
                .iter()
                .zip(&key_parts)
                .all(|(rule_part, key_part)| same(rule_part, key_part));
    }
    rule_parts.len() == key_parts.len()
        && rule_parts
            .iter()
            .zip(&key_parts)
            .all(|(rule_part, key_part)| same(rule_part, key_part))
}
