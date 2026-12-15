/* Checks the daily events feed while the app is open and offers a one-tap refresh.
   The page itself loads the current events.js at open, so this is only for long-lived tabs. */
(function () {
  if (typeof window === "undefined" || !window.fetch) return;
  var current = (window.RVA_LIVE_DATA && window.RVA_LIVE_DATA.iso_timestamp) || "";
  var checking = false;

  function check() {
    if (checking || document.hidden) return;
    checking = true;
    fetch("events.json?ts=" + Date.now(), { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (data) {
        if (!data || !data.iso_timestamp || !current) return;
        if (data.iso_timestamp !== current) {
          current = data.iso_timestamp;
          if (window.RVA_CHIP) {
            window.RVA_CHIP("New Richmond events are available", "Refresh", function () { location.reload(); });
          }
        }
      })
      .catch(function () { /* offline or blocked: keep the loaded snapshot */ })
      .then(function () { checking = false; });
  }

  setInterval(check, 15 * 60 * 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
})();
