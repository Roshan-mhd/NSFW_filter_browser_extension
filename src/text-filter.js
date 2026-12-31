const TERMS = [
  "motherfucker",
  "motherfuckers",
  "bullshit",
  "blowjob",
  "handjob",
  "masturbation",
  "masturbating",
  "masturbate",
  "ejaculation",
  "ejaculate",
  "pornography",
  "pornographic",
  "cumshot",
  "orgasmic",
  "orgasm",
  "orgasms",
  "fucker",
  "fuckers",
  "bastard",
  "bastards",
  "asshole",
  "assholes",
  "hentai",
  "nudes",
  "nude",
  "naked",
  "porn",
  "nsfw",
  "sex",
  "sexual",
  "sexually",
  "sexy",
  "penis",
  "penile",
  "vagina",
  "vulva",
  "clitoris",
  "dildo",
  "boobs",
  "boob",
  "breasts",
  "tits",
  "cock",
  "pussy",
  "dick",
  "cum",
  "cumming",
  "fuck",
  "fucks",
  "fucking",
  "fucked",
  "shit",
  "shitty",
  "bitch",
  "bitches",
  "damn",
  "piss",
  "crap",
  "arse",
  "ass",
  "slut",
  "whore",
].sort((left, right) => right.length - left.length);

const FUNNY_WORDS = [
  "pickle",
  "waffle",
  "banana",
  "noodle",
  "potato",
  "flapjack",
  "pudding",
  "goblin",
];

const SKIPPED_ELEMENTS =
  "script, style, noscript, textarea, input, select, option, code, pre, svg, [contenteditable]:not([contenteditable='false']), [data-thirst-trap-overlay]";
const TERM_PATTERN = new RegExp(
  `\\b(?:${TERMS.map((term) => term.replace(/\s+/g, "\\s+")).join("|")})\\b`,
  "giu",
);

export function createTextFilter() {
  const textStates = new WeakMap();
  const changedNodes = new Set();
  let observer;
  let enabled = false;

  function replaceTerms(text) {
    return text.replace(
      TERM_PATTERN,
      () => FUNNY_WORDS[Math.floor(Math.random() * FUNNY_WORDS.length)],
    );
  }

  function shouldSkip(node) {
    const parent = node.parentElement;
    return (
      !parent ||
      !node.nodeValue?.trim() ||
      parent.closest(SKIPPED_ELEMENTS) !== null
    );
  }

  function filterTextNode(node) {
    if (!enabled || shouldSkip(node)) return;

    const previousState = textStates.get(node);
    if (previousState?.replacement === node.nodeValue) return;

    const original = node.nodeValue;
    const replacement = replaceTerms(original);
    if (replacement === original) {
      if (previousState) {
        textStates.delete(node);
        changedNodes.delete(node);
      }
      return;
    }

    textStates.set(node, { original, replacement });
    changedNodes.add(node);
    node.nodeValue = replacement;
  }

  function scanSubtree(root) {
    if (root.nodeType === Node.TEXT_NODE) {
      filterTextNode(root);
      return;
    }
    if (!(root instanceof Element) && root !== document) return;
    if (
      root instanceof Element &&
      root.matches(SKIPPED_ELEMENTS)
    ) {
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      filterTextNode(node);
      node = walker.nextNode();
    }
  }

  function forgetDetachedNodes() {
    changedNodes.forEach((node) => {
      if (!node.isConnected) {
        changedNodes.delete(node);
        textStates.delete(node);
      }
    });
  }

  function observePage() {
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") {
          filterTextNode(mutation.target);
          continue;
        }
        mutation.addedNodes.forEach(scanSubtree);
      }
      forgetDetachedNodes();
    });
    observer.observe(document.documentElement, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function restoreText() {
    changedNodes.forEach((node) => {
      const state = textStates.get(node);
      if (node.isConnected && state?.replacement === node.nodeValue) {
        node.nodeValue = state.original;
      }
      textStates.delete(node);
    });
    changedNodes.clear();
  }

  function setEnabled(value) {
    const shouldEnable = value !== false;
    if (enabled === shouldEnable) return;
    enabled = shouldEnable;

    if (enabled) {
      observePage();
      scanSubtree(document.body || document.documentElement);
      return;
    }

    observer?.disconnect();
    observer = undefined;
    restoreText();
  }

  return { setEnabled };
}
