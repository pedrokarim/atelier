/*
  Module « Assistant » : la conversation et ses réglages.

  La moitié Rust (src/modules/assistant) tient la conversation et diffuse
  « assistant.update » à chaque changement : la page ne fait que la dessiner.
  Une action qui modifie quelque chose attend ici une confirmation.

  Maquettes validées : atelier-dev/prototypes/conversation.html et
  assistant-reglages.html (version A, les cartes de fournisseur).
*/

const T = Atelier;
const NB = T.NBSP;
const M = T.motion;

const PROVIDERS = [
  { id: "claude-cli", short: "Claude Code", brand: "claude", title: "Claude Code", desc: "Le compte déjà connecté dans Claude Code. Aucune clé à saisir.", cli: "claude" },
  { id: "codex-cli", short: "Codex", brand: "openai", title: "Codex", desc: "Le compte déjà connecté dans Codex. Codex garde le droit de lire le disque, sans rien y écrire.", cli: "codex" },
  { id: "claude-api", short: "API d’Anthropic", brand: "anthropic", title: "API d’Anthropic", desc: "Avec une clé d’API, facturée à l’usage.", key: "hasClaudeKey" },
  { id: "openai-api", short: "API d’OpenAI", brand: "openai", title: "API d’OpenAI", desc: "Avec une clé d’API, facturée à l’usage.", key: "hasOpenaiKey" },
];

const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", short: "Opus 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", short: "Sonnet 5.5", sub: "Plus rapide" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5, le plus économique", short: "Haiku 5.5", sub: "Le plus économique" },
];

/* Claude Code accepte ces alias pour --model ; vide = son propre réglage. */
const CLAUDE_CLI_MODELS = [
  { id: "", short: "Par défaut", sub: "Celui de Claude Code" },
  { id: "opus", short: "Opus" },
  { id: "sonnet", short: "Sonnet", sub: "Plus rapide" },
  { id: "haiku", short: "Haiku", sub: "Le plus économique" },
];

const SUGGESTIONS = [
  { brand: "discord", text: `Combien de temps j’ai passé sur Discord cette semaine${NB}?` },
  { brand: "steam", text: `Mets un budget de 2${NB}h par jour sur Steam` },
  { icon: "memory", text: `Qu’est-ce qui occupe la mémoire en ce moment${NB}?` },
  { icon: "hardDrive", text: `Quels caches je peux vider, et combien ça libère${NB}?` },
];

const KEY_SAVED = "Clé enregistrée, chiffrée sur ce PC";

