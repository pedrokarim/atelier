async function renderSettings(page) {
  const NB = A.NBSP;
  page.innerHTML = pageHead("Réglages", "Apparence, démarrage, modules, mises à jour et données.", A.saveState()) + `
    <div class="settings-wrap"><div class="settings-layout">
      <div class="settings"></div>
      <nav class="settings-toc" aria-label="Sommaire des réglages">${SETTINGS_SECTIONS.map(([id, label]) =>
        `<a href="#set-${id}" data-section="${id}">${label}</a>`).join("")}</nav>
    </div></div>`;
  const root = page.querySelector(".settings");

  let status;
  try {
    [status, layout] = await Promise.all([A.request("core", "status"), A.request("core", "layout")]);
  } catch (error) {
    root.innerHTML = `<div class="empty">${A.escape(error.message)}</div>`;
    return;
  }
  if (!page.isConnected) return;

  const section = (id, title, lede, body) => `
    <section class="set-section" id="set-${id}">
      <div class="set-head"><h2>${title}</h2>${lede ? `<p>${lede}</p>` : ""}</div>
      ${body}
    </section>`;
  const path = (text) => `<span class="set-path" title="${A.escape(text)}">${A.escape(text)}</span>`;
  const licenses = [
    ...Object.values(A.iconSets().sets).map((set) => [set.label, iconLicense(set)]),
    ...LICENSES,
  ];

  root.innerHTML = [
    section("appearance", "Apparence", "Valable pour toutes les fenêtres d’Atelier, widgets du bureau compris.", ""),
    section("startup", "Démarrage", "", `<div class="set-list">${toggleRow("autostart", "Lancer Atelier à l’ouverture de session",
      `Indispensable au suivi du temps d’écran${NB}: ce qui se passe avant le lancement n’est pas compté.`, status.autostart,
      '<span class="fold" id="autostartPath"><span></span></span>')}</div>`),
    section("desktop", "Widgets du bureau", "Épinglez un widget depuis son menu, sur l’accueil. Déplacez-le en le saisissant par son titre.",
      `<div class="set-list" id="pinnedList">${toggleRow("desktopVisible", "Afficher les widgets épinglés", "Ils restent sur le bureau, sous les fenêtres.", !status.desktopHidden)}</div>`),
    section("modules", "Modules", "Un module désactivé quitte la barre latérale et ne tourne plus en fond.", '<div class="set-list" id="moduleList"></div>'),
    section("updates", "Mises à jour", `Atelier consulte la page des versions sur ${A.brand("github", 14)}GitHub. Rien n’est envoyé.`, '<div class="set-list" id="updateList"></div>'),
    section("install", "Installation", "L’installation copie le programme dans un dossier stable et l’ajoute au menu Démarrer. Aucun droit d’administrateur n’est demandé.", '<div class="set-list" id="installList"></div>'),
    section("data", "Données", "Historique, budgets, disposition de l’accueil et conversation de l’assistant.", `
      <div class="set-list">
        <div class="set-row">
          <span class="set-text">
            <span class="set-title">${status.portable ? `Mode portable${NB}: les données voyagent avec le programme` : `Rangées dans le profil ${A.brand("windows", 14)}Windows`}</span>
            ${path(status.dataDir || "")}
            ${status.portable ? "" : `<span class="set-desc">Pour le mode portable, créez un dossier «${NB}data${NB}» à côté de l’exécutable${NB}: tout y sera rangé.</span>`}
          </span>
          <span class="set-control"><button class="btn" type="button" id="openData">${A.icon("folder", 16)}Ouvrir le dossier</button></span>
        </div>
        <div class="set-row">
          <span class="set-text"><span class="set-title">Journal</span><span class="set-desc">Ce qu’Atelier a fait et les erreurs rencontrées, à joindre à un signalement.</span></span>
          <span class="set-control"><button class="btn" type="button" id="openLog">${A.icon("file", 16)}Ouvrir le journal</button></span>
        </div>
      </div>`),
    section("about", "À propos", "", `
      <div class="set-list">
        <div class="set-row">
          <span class="set-text"><span class="set-title">Atelier ${A.escape(boot.version)}</span><span class="set-desc" id="aboutDesc" hidden></span></span>
          <span class="set-control"><button class="btn" type="button" id="copyVersion">${A.icon("clipboard", 16)}<span>Copier la version</span></button></span>
        </div>
        <button class="set-row" type="button" id="licensesToggle" aria-expanded="false" aria-controls="licenses">
          <span class="set-text"><span class="set-title">Licences</span><span class="set-desc">Ce qu’Atelier reprend d’autres projets, avec leur licence.</span></span>
          <span class="set-control">${A.icon("chevronRight", 16, 'class="set-chevron"')}</span>
        </button>
        <div class="fold" id="licenses"><div>
          <dl class="licenses">${licenses.map(([name, text]) => `<dt>${A.escape(name)}</dt><dd>${A.escape(text)}</dd>`).join("")}</dl>
        </div></div>
        <div class="set-row danger">
          <span class="set-text"><span class="set-title">Quitter Atelier</span><span class="set-desc">Les widgets du bureau disparaissent et le suivi du temps d’écran s’interrompt jusqu’au prochain lancement.</span></span>
          <span class="set-control"><button class="btn btn-danger" type="button" id="quit">${A.icon("power", 16)}Quitter</button></span>
        </div>
      </div>`),
  ].join("");

  const find = (selector) => root.querySelector(selector);
  renderAppearance(find("#set-appearance"));
  renderModules(find("#moduleList"));
  mountUpdates(find("#updateList"));

  /* Démarrage : l'interrupteur suit l'état réel ; le chemin enregistré se déplie dessous. */
  function drawAutostart() {
    find("#autostart").checked = Boolean(status.autostart);
    const fold = find("#autostartPath");
    if (status.autostartTarget) fold.firstElementChild.innerHTML = path(status.autostartTarget);
    fold.classList.toggle("open", Boolean(status.autostart && status.autostartTarget));
  }
  async function refreshStatus() {
    try {
      status = await A.request("core", "status");
    } catch (error) {
      A.toast(A.sentence(error.message), "error");
      return;
    }
    if (!page.isConnected) return;
    drawAutostart();
    drawInstall();
  }
  find("#autostart").addEventListener("change", async (event) => {
    try {
      await saving(A.request("core", "autostart.set", { value: event.target.checked }));
    } catch {
      // L'erreur est déjà dite ; l'interrupteur revient à l'état réel.
    }
    refreshStatus();
  });

  /* Widgets du bureau : une ligne par widget épinglé. */
  const pinnedList = find("#pinnedList");
  function drawPinned() {
    pinnedList.querySelectorAll(".pin-row").forEach((node) => node.remove());
    if (!layout.desktop.length) {
      pinnedList.insertAdjacentHTML("beforeend", `<div class="set-row pin-row"><span class="set-text"><span class="set-title">Aucun widget épinglé</span><span class="set-desc">Ouvrez le menu d’un widget, sur l’accueil, et choisissez «${NB}Épingler sur le bureau${NB}».</span></span></div>`);
      return;
    }
    pinnedList.insertAdjacentHTML("beforeend", layout.desktop.map((item) => {
      const widget = A.widgets.get(item.instance ? item.instance.widget : item.widget);
      const name = widget ? widget.title : (item.widget || "Widget");
      const module = widget && (A.modules.get(widget.module) || A.dormantModules.get(widget.module));
      const detail = `${module ? `${A.escape(module.name)}${A.sep}` : ""}${A.escape(A.sizeName(item.size))}`;
      return `<div class="set-row pin-row">
        <span class="set-text"><span class="set-title">${A.escape(name)}</span><span class="set-desc">${detail}</span></span>
        <span class="set-control"><button class="btn btn-ghost" type="button" data-unpin="${A.escape(item.id)}">${A.icon("x", 16)}Retirer</button></span>
      </div>`;
    }).join(""));
  }
  pinnedList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-unpin]");
    if (!button) return;
    button.disabled = true;
    try {
      await saving(A.request("core", "widget.unpin", { id: button.dataset.unpin }));
    } catch {
      button.disabled = false;
      return;
    }
    // La ligne se referme, puis la liste suit.
    const row = button.closest(".set-row");
    if (!A.motion.still()) {
      await row.animate([
        { height: `${row.offsetHeight}px`, minHeight: "0px", opacity: 1 },
        { height: "0px", minHeight: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 },
      ], { duration: 280, easing: A.motion.token("--ease-out"), fill: "forwards" }).finished.catch(() => {});
    }
    layout.desktop = layout.desktop.filter((item) => item.id !== button.dataset.unpin);
    drawPinned();
    if (!layout.desktop.length) A.motion.enter(pinnedList.lastElementChild, "fade");
  });
  find("#desktopVisible").addEventListener("change", (event) =>
    saving(A.request("core", "desktop.visible", { visible: event.target.checked })).catch(() => { event.target.checked = !event.target.checked; }));

  /* Installation. */
  function drawInstall() {
    const install = status.install || {};
    const text = install.installed
      ? (install.running_from_install ? "Installé, et c’est cette copie qui s’exécute" : "Installé, mais une autre copie s’exécute")
      : "Pas encore installé";
    const action = install.installed ? (install.running_from_install ? "Réparer le raccourci" : "Remplacer la copie installée") : "Installer";
    find("#installList").innerHTML = `
      <div class="set-row">
        <span class="set-text"><span class="set-title">${text}</span>${path((install.installed ? install.installed_exe : install.current_exe) || "")}</span>
        <span class="set-control"><button class="btn ${install.installed ? "" : "btn-primary"}" type="button" id="install">${A.icon(install.installed ? "refresh" : "download", 16)}${action}</button></span>
      </div>
      <div class="set-row">
        <span class="set-text"><span class="set-title">Désinstaller</span><span class="set-desc">Retire le raccourci, le démarrage automatique et la copie installée. Vos données restent.</span></span>
        <span class="set-control"><button class="btn btn-danger" type="button" id="uninstall" ${install.installed ? "" : "disabled"}>${A.icon("trash", 16)}Désinstaller</button></span>
      </div>`;
  }
  find("#installList").addEventListener("click", async (event) => {
    const installButton = event.target.closest("#install");
    if (installButton) {
      const done = busyButton(installButton, "Installation…");
      try {
        const result = await A.request("core", "install");
        A.toast(`Installé dans ${result.path}\nAtelier apparaît dans le menu Démarrer.`, "success");
      } catch (error) {
        A.toast(`Installation impossible${NB}: ${error.message}`, "error");
      }
      done();
      refreshStatus();
    }
    if (event.target.closest("#uninstall")) {
      const ok = await A.confirm(`Désinstaller Atelier${NB}?`,
        "Le raccourci du menu Démarrer, le démarrage automatique et la copie installée seront retirés.\n\nVos données (historique, budgets, widgets) sont conservées.",
        "Désinstaller");
      if (!ok) return;
      try {
        await A.request("core", "uninstall");
        A.toast("Désinstallation terminée.", "success");
      } catch (error) {
        A.toast(`Désinstallation impossible${NB}: ${error.message}`, "error");
      }
      refreshStatus();
    }
  });

  /* À propos. */
  const copy = find("#copyVersion");
  let copied = 0;
  copy.addEventListener("click", async () => {
    await copyText(`Atelier ${boot.version}`);
    const show = (done) => {
      copy.classList.toggle("set-ok", done);
      copy.innerHTML = done ? `${A.icon("check", 16)}<span>Version copiée</span>` : `${A.icon("clipboard", 16)}<span>Copier la version</span>`;
    };
    show(true);
    clearTimeout(copied);
    copied = setTimeout(() => show(false), 1600);
  });
  find("#licensesToggle").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    find("#licenses").classList.toggle("open", open);
  });
  find("#openData").addEventListener("click", () => A.request("core", "open.data"));
  find("#openLog").addEventListener("click", () => A.request("core", "open.log"));
  find("#quit").addEventListener("click", async () => {
    const ok = await A.confirm(`Quitter Atelier${NB}?`,
      "Les widgets du bureau disparaissent et le suivi du temps d’écran s’interrompt jusqu’au prochain lancement.",
      "Quitter");
    if (ok) A.request("core", "quit");
  });

  drawAutostart();
  drawPinned();
  drawInstall();
  mountToc(page);
  A.motion.stagger(root.querySelectorAll(".set-section"), { step: 45, duration: 460 });
}

/* Sommaire : le repère glisse sur le rail jusqu'à la section lue. */
function mountToc(view) {
  const toc = view.querySelector(".settings-toc");
  const links = [...toc.querySelectorAll("a")];
  const marker = document.createElement("span");
  marker.className = "toc-mark";
  marker.setAttribute("aria-hidden", "true");
  toc.prepend(marker);
  const scroller = $("scroll");
  const sectionOf = (link) => view.querySelector(`#set-${link.dataset.section}`);
  let current = links[0];
  const place = (link) => {
    current = link;
    links.forEach((other) => other.setAttribute("aria-current", String(other === link)));
    marker.style.transform = `translateY(${link.offsetTop}px)`;
  };
  // Un clic fait défiler jusqu'à la section ; le défilement ne déplace plus le repère d'ici là.
  let jumping = 0;
  links.forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    const target = sectionOf(link);
    if (!target) return;
    const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 24;
    scroller.scrollTo({ top, behavior: A.motion.still() ? "auto" : "smooth" });
    place(link);
    jumping = Date.now() + 700;
  }));
  const sync = () => {
    if (!view.isConnected || Date.now() < jumping) return;
    const line = scroller.getBoundingClientRect().top + 120;
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
    let reading = links[0];
    for (const link of links) if (sectionOf(link)?.getBoundingClientRect().top <= line) reading = link;
    if (atEnd) reading = links[links.length - 1];
    if (reading !== current) place(reading);
  };
  const onScroll = () => requestAnimationFrame(sync);
  scroller.addEventListener("scroll", onScroll, { passive: true });
  // Le sommaire apparaît quand la place le permet : le repère s'y replace sans glisser.
  const resize = new ResizeObserver(() => {
    marker.style.transition = "none";
    place(current);
    void marker.offsetWidth;
    marker.style.transition = "";
  });
  resize.observe(toc);
  cleanups.push(() => scroller.removeEventListener("scroll", onScroll), () => resize.disconnect());
  place(links[0]);
}
