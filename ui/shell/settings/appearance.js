async function renderAppearance(container) {
  let state;
  try {
    state = await A.request("core", "appearance");
  } catch (error) {
    container.insertAdjacentHTML("beforeend", `<div class="empty">${A.escape(error.message)}</div>`);
    return;
  }
  if (!container.isConnected) return;
  const { sets } = A.iconSets();
  const NB = A.NBSP;
  const pane = (palette, theme) => `
    <span class="look-pane" data-palette="${palette}" data-theme="${theme}">
      <span class="look-card"><span class="look-line"></span><span class="look-line"></span><span class="look-button"></span></span>
    </span>`;
  let mode = state.current.theme || "system";
  let systemDark = Boolean(state.systemDark);

  container.insertAdjacentHTML("beforeend", `
    <div class="set-list">
      <div class="set-row">
        <span class="set-text"><span class="set-title">Thème</span><span class="set-desc">«${NB}Comme Windows${NB}» suit le mode clair ou sombre du système.</span></span>
        <span class="set-control"><span class="segmented" role="group" aria-label="Thème">${THEME_CHOICES.map(([id, label]) =>
          `<button type="button" data-theme-choice="${id}" aria-pressed="${mode === id}">${id === "system" ? A.brand("windows", 14) : ""}${label}</button>`).join("")}</span></span>
      </div>
    </div>
    <h3 class="set-sub" id="paletteLabel">Palette</h3>
    <div class="picks" role="radiogroup" aria-labelledby="paletteLabel">${state.palettes.map((id) => `
      <label class="pick">
        <input type="radio" name="palette" value="${id}" ${state.current.palette === id ? "checked" : ""} />
        <span class="look-panes" aria-hidden="true">${pane(id, "light")}${pane(id, "dark")}</span>
        <span class="pick-top"><span class="pick-title" title="${A.escape(PALETTE_INFO[id]?.name || id)}">${A.escape(PALETTE_INFO[id]?.name || id)}</span><span class="pick-radio"></span></span>
        <span class="pick-desc">${A.escape(PALETTE_INFO[id]?.text || "")}</span>
      </label>`).join("")}
    </div>
    <h3 class="set-sub" id="iconsLabel">Icônes</h3>
    <div class="picks" role="radiogroup" aria-labelledby="iconsLabel">${Object.entries(sets).map(([id, set]) => `
      <label class="pick">
        <input type="radio" name="icons" value="${id}" ${A.activeIconSet() === id ? "checked" : ""} />
        <span class="pick-top"><span class="pick-title" title="${A.escape(set.label)}">${A.escape(set.label)}</span><span class="pick-radio"></span></span>
        <span class="pick-meta" title="${A.escape(iconLicense(set))}">${A.escape(iconLicense(set))}</span>
        <span class="look-icons" aria-hidden="true">${ICON_SAMPLE.map((name) => A.iconFrom(id, name, 18)).join("")}</span>
      </label>`).join("")}
    </div>`);

  const choices = [...container.querySelectorAll("[data-theme-choice]")];
  const mark = (value) => choices.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.themeChoice === value)));
  const darkFor = (value) => (value === "system" ? systemDark : value === "dark");
  choices.forEach((button) => button.addEventListener("click", () => {
    const next = button.dataset.themeChoice;
    if (next === mode) return;
    const previous = mode;
    mode = next;
    mark(next);
    revealTheme(darkFor(next), button);
    saving(A.request("core", "appearance.set", { theme: next })).catch(() => {
      mode = previous;
      mark(previous);
      revealTheme(darkFor(previous), null);
    });
  }));
  // Windows change de mode : l'hôte repeint les fenêtres ; on retient le mode du système.
  cleanups.push(A.on("theme", (dark) => { if (mode === "system") systemDark = dark; }));

  container.querySelectorAll('.picks input[type="radio"]').forEach((input) => input.addEventListener("change", () =>
    saving(A.request("core", "appearance.set", { [input.name]: input.value })).catch(() => {})));
}
