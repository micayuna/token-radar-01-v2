// Token Radar dashboard — renders window.TOKEN_RADAR_DATA (written by main.ts
// as z-data.js). No network: all data is local, all rendering is local.
(function () {
  "use strict";
  var DATA = window.TOKEN_RADAR_DATA || null;
  var rowsEl = document.getElementById("rows");
  var countEl = document.getElementById("count");
  var detailEl = document.getElementById("detail");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) {
    if (n == null || isNaN(n)) return "—";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + Math.round(n).toLocaleString("en-US");
  }
  function moneyFull(n) {
    if (n == null || isNaN(n)) return "—";
    return "$" + Math.round(n).toLocaleString("en-US");
  }
  function pct(n) {
    if (n == null || isNaN(n)) return "—";
    var v = Math.round(n * 100) / 100;
    return (v > 0 ? "+" : "") + v + "%";
  }
  function ageText(y) {
    if (y == null || isNaN(y)) return "—";
    if (y < 1) return Math.round(y * 12) + " mo";
    return (Math.round(y * 10) / 10) + " y";
  }

  if (!DATA || !DATA.rows) {
    rowsEl.innerHTML = '<tr><td colspan="9">No board data found. Run main.ts first so it writes the dashboard data beside this page.</td></tr>';
    return;
  }
  var ROWS = DATA.rows;
  var TOTALS = DATA.totals || {};

  // Stats strip.
  document.getElementById("stat-rows").textContent = TOTALS.rows != null ? TOTALS.rows : ROWS.length;
  document.getElementById("stat-watch").textContent = TOTALS.watchlist_covered + " / " + TOTALS.watchlist_total;
  document.getElementById("stat-tvl").textContent = money(TOTALS.total_tvl_usd);
  document.getElementById("stat-implied").textContent = money(TOTALS.total_implied_value_usd);
  document.getElementById("stat-date").textContent = DATA.as_of || "—";

  // Filter selects.
  var catSel = document.getElementById("f-category");
  var chainSel = document.getElementById("f-chain");
  var cats = {}, chains = {};
  ROWS.forEach(function (r) {
    if (r.category) cats[r.category] = true;
    (r.chains || []).forEach(function (c) { chains[c] = true; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement("option"); o.value = c; o.textContent = c; catSel.appendChild(o);
  });
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement("option"); o.value = c; o.textContent = c; chainSel.appendChild(o);
  });

  var selectedSlug = null;

  function filtered() {
    var q = (document.getElementById("q").value || "").toLowerCase().trim();
    var cat = catSel.value, chain = chainSel.value;
    var watchOnly = document.getElementById("f-watch").checked;
    var sort = document.getElementById("f-sort").value;
    var list = ROWS.filter(function (r) {
      if (watchOnly && !r.is_watchlist) return false;
      if (cat && r.category !== cat) return false;
      if (chain && (r.chains || []).indexOf(chain) === -1) return false;
      if (q) {
        var hay = (r.name + " " + r.slug + " " + (r.category || "") + " " + (r.chains || []).join(" ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var by = {
      value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_years || 0) - (a.age_years || 0); },
      name: function (a, b) { return a.name.localeCompare(b.name); },
    };
    list.sort(by[sort] || by.value);
    return list;
  }

  function render() {
    var list = filtered();
    countEl.textContent = list.length + " of " + ROWS.length + " protocols shown";
    var html = "";
    list.forEach(function (r) {
      var chg = r.change_7d == null ? '<span>—</span>' :
        '<span class="' + (r.change_7d >= 0 ? "up" : "down") + '">' + pct(r.change_7d) + "</span>";
      html += '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === selectedSlug ? ' class="selected"' : "") + ">" +
        '<td class="num">' + r.rank + "</td>" +
        '<td class="name">' + esc(r.name) + (r.is_watchlist ? '<span class="wl">WATCHLIST</span>' : "") + "</td>" +
        "<td>" + esc(r.category || "—") + "</td>" +
        "<td>" + esc((r.chains || []).join(", ")) + "</td>" +
        '<td class="num">' + money(r.tvl_usd) + "</td>" +
        '<td class="num">' + chg + "</td>" +
        '<td class="num">' + ageText(r.age_years) + "</td>" +
        '<td class="num val">' + money(r.implied_value_usd) + "</td>" +
        '<td class="num">' + r.farm_steps.length + " steps</td></tr>";
    });
    rowsEl.innerHTML = html || '<tr><td colspan="9">No protocols match the current filters.</td></tr>';
  }

  function showDetail(slug) {
    var r = null;
    for (var i = 0; i < ROWS.length; i++) if (ROWS[i].slug === slug) { r = ROWS[i]; break; }
    if (!r) return;
    selectedSlug = slug;
    var b = r.value_breakdown || {};
    var steps = r.farm_steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    detailEl.innerHTML =
      "<h2>#" + r.rank + " — " + esc(r.name) + (r.is_watchlist ? ' <span class="wl">WATCHLIST</span>' : "") + "</h2>" +
      '<p class="meta">' + esc(r.category || "Uncategorised") + " &middot; " + esc((r.chains || []).join(", ")) +
      " &middot; Listed " + esc(r.listed_at || "date unknown") + " &middot; Age " + ageText(r.age_years) +
      " &middot; TVL " + moneyFull(r.tvl_usd) + " &middot; 7-day change " + pct(r.change_7d) +
      " &middot; Records no token in the snapshot.</p>" +
      "<h3>Implied launch value — " + moneyFull(r.implied_value_usd) + "</h3>" +
      '<dl class="breakdown">' +
      "<div><dt>TVL</dt><dd>" + moneyFull(r.tvl_usd) + "</dd></div>" +
      "<div><dt>Category multiple</dt><dd>" + (b.category_multiple != null ? b.category_multiple.toFixed(2) + "×" : "—") + "</dd></div>" +
      "<div><dt>Growth factor</dt><dd>" + (b.growth_factor != null ? b.growth_factor.toFixed(2) + "×" : "—") + "</dd></div>" +
      "<div><dt>Age factor</dt><dd>" + (b.age_factor != null ? b.age_factor.toFixed(2) + "×" : "—") + "</dd></div>" +
      "<div><dt>Chain factor</dt><dd>" + (b.chain_factor != null ? b.chain_factor.toFixed(2) + "×" : "—") + "</dd></div>" +
      "</dl>" +
      "<h3>How to farm it — " + r.farm_steps.length + " steps (costs are estimates)</h3>" +
      '<ol class="steps">' + steps + "</ol>" +
      "<p class=\"hint\">This plan is a starting point, not financial advice and not a promise of any airdrop. If the protocol announces a points program or token plan, follow its stated rules exactly.</p>";
    render();
    detailEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  rowsEl.addEventListener("click", function (ev) {
    var tr = ev.target.closest("tr[data-slug]");
    if (tr) showDetail(tr.getAttribute("data-slug"));
  });
  ["q", "f-category", "f-chain", "f-sort", "f-watch"].forEach(function (id) {
    document.getElementById(id).addEventListener("input", render);
    document.getElementById(id).addEventListener("change", render);
  });
  render();
})();
