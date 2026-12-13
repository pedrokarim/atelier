/* --- Texte des réponses -------------------------------------------------
   Le modèle écrit parfois du Markdown malgré la consigne : on en rend le
   gras, le code, les listes et les paragraphes ; le reste reste du texte. */

function inline(text) {
  return String(text).split(/(`[^`\n]+`)/).map((part) => (part.length > 2 && part.startsWith("`") && part.endsWith("`")
    ? `<code>${T.escape(part.slice(1, -1))}</code>`
    : T.escape(part).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>"))).join("");
}

function answerHtml(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      const code = [];
      for (index += 1; index < lines.length && !/^\s*```/.test(lines[index]); index++) code.push(lines[index]);
      blocks.push(`<pre class="as-code"><code>${T.escape(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || ordered) {
      flushParagraph();
      const tag = bullet ? "ul" : "ol";
      if (list?.tag !== tag) {
        flushList();
        list = { tag, items: [] };
      }
      list.items.push((bullet || ordered)[1]);
      continue;
    }
    flushList();
    paragraph.push(line.replace(/^#{1,4}\s+/, ""));
  }
  flushParagraph();
  flushList();
  return blocks.join("");
}

const CHECK_BOX = '<span class="as-box" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5"/></svg></span>';

