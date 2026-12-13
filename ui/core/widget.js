/* --- Montage d'un widget ----------------------------------------------- */

/*
  Monte une instance de widget dans `frame` (élément .widget). Retourne un
  objet { refresh(), destroy() }.
*/
function mountWidget(frame, instance, options = {}) {
  const definition = widgets.get(instance.widget);
  const body = frame.querySelector(".widget-body");
  const title = frame.querySelector(".widget-title");

  if (!definition) {
    title.textContent = "Widget indisponible";
    body.innerHTML = `<div class="widget-error">Le widget « ${escape(instance.widget)} » n’existe plus. Son module a peut-être été retiré.</div>`;
    return { refresh() {}, destroy() {} };
  }

  title.textContent = definition.title;
  title.title = definition.title;
  // Les tracés d'un widget prennent la couleur de son module (var(--mod)).
  const color = modules.get(definition.module)?.color;
  if (color) frame.style.setProperty("--mod", `var(--hue-${color})`);
  const head = frame.querySelector(".widget-head");
  head.querySelector(".widget-glyph")?.remove();
  head.insertAdjacentHTML("afterbegin",
    `<span class="widget-glyph">${icon(definition.icon || "grid", 13)}</span>`);
  let destroyed = false;
  let busy = false;

  /* `state` survit aux rafraîchissements : un widget animé y garde ses
     éléments au premier rendu, puis ne change que les valeurs. */
  const cleanups = [];
  const ctx = {
    instance,
    state: {},
    // Arrête une boucle ou un abonnement quand le widget est retiré.
    onCleanup: (fn) => (destroyed ? fn() : cleanups.push(fn)),
    size: instance.size,
    settings: instance.settings || {},
    request: (method, params) => request(definition.module, method, params),
    open: (route, params) => request("core", "open", { page: routeString(route, params) }),
    tip,
    escape,
    icon,
    duration,
    durationHtml,
    ...options.context,
  };

  async function refresh() {
    if (destroyed || busy) return;
    busy = true;
    try {
      await definition.render(body, ctx);
    } catch (error) {
      // Le gabarit est effacé : le prochain rendu repart de zéro.
      for (const key of Object.keys(ctx.state)) delete ctx.state[key];
      body.innerHTML = `<div class="widget-error">${escape(error.message || error)}</div>`;
    } finally {
      busy = false;
    }
  }

  body.innerHTML = '<div class="skeleton" style="height:38px;width:60%"></div><div class="skeleton" style="height:12px;width:40%;margin-top:10px"></div>';
  refresh();
  const timer = definition.refresh > 0 ? setInterval(refresh, definition.refresh * 1000) : null;
  // Événements diffusés par l'hôte qui appellent un nouveau rendu.
  const unsubscribers = (definition.events || []).map((name) => on(name, refresh));

  return {
    refresh,
    destroy() {
      destroyed = true;
      if (timer) clearInterval(timer);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      cleanups.splice(0).forEach((fn) => { try { fn(); } catch (error) { console.error(error); } });
    },
  };
}

/* Une route : « module/page », avec paramètres facultatifs en « ?clé=valeur ». */
function routeString(route, params) {
  if (!params) return route;
  const query = new URLSearchParams(params).toString();
  return query ? `${route}?${query}` : route;
}
