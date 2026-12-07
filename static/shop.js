import { icon } from "./icons.js";
import { operations } from "./staff.js";
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const money = (n) =>
    "₹" +
    (Number(n) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }),
  img = (n, alt = "", lazy = true) =>
    "<img " +
    (lazy ? 'loading="lazy" ' : "") +
    'src="/static/img/' +
    encodeURIComponent(n) +
    '.webp" alt="' +
    esc(alt) +
    '">';
const saved = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const S = {
  products: [],
  categories: [],
  offers: [],
  user: null,
  cart: saved("mandi-cart", {}),
  favorites: saved("mandi-favorites", []),
  cat: "",
  search: "",
  sort: "featured",
  limit: 10,
  orders: [],
  team: [],
  flow: {},
  route: "shop",
  manual: null,
  filterStock: false,
};
const getp = (id) => S.products.find((p) => p.id == id),
  staff = () => S.user && S.user.role !== "Customer",
  values = (form) => Object.fromEntries(new FormData(form));
const state = {
  lastFocus: null,
  live: null,
  challenge: null,
  loginRole: "Customer",
  afterLogin: null,
  orderFilter: "All",
  orderSearch: "",
  request: "",
};
const b = (label, act, cls = "primary", attrs = "") =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '" ' +
  attrs +
  ">" +
  label +
  "</button>";
const opt = (v, t, current) =>
  '<option value="' +
  esc(v) +
  '" ' +
  (v == current ? "selected" : "") +
  ">" +
  esc(t) +
  "</option>";
const field = (label, name, v = "", type = "text", extra = "") =>
  '<label class="field"><span>' +
  label +
  '</span><input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(v) +
  '" ' +
  extra +
  "></label>";
const area = (label, name, v = "", extra = "") =>
  '<label class="field"><span>' +
  label +
  '</span><textarea name="' +
  name +
  '" rows="2" ' +
  extra +
  ">" +
  esc(v) +
  "</textarea></label>";
const select = (label, name, opts, cur) =>
  '<label class="field"><span>' +
  label +
  '</span><select name="' +
  name +
  '">' +
  opts
    .map((o) => (Array.isArray(o) ? opt(o[0], o[1], cur) : opt(o, o, cur)))
    .join("") +
  "</select></label>";
const datefmt = (v) =>
  new Date(v).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
async function api(path, d) {
  const r = await fetch(
    "/api/" + path,
    d === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(d),
        },
  );
  const j = await r.json();
  if (!r.ok)
    throw Error(
      typeof j.detail === "string"
        ? j.detail
        : "The request could not be completed.",
    );
  return j;
}
function toast(message) {
  const e = $("#toast");
  const host = $("dialog") || document.body;
  host.appendChild(e);
  e.textContent = message;
  e.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => e.classList.remove("show"), 3200);
}
function close() {
  if ($("#toast")) document.body.appendChild($("#toast"));
  const d = $("dialog");
  if (d) d.close();
  $("#overlay").innerHTML = "";
  document.body.classList.remove("locked");
  state.lastFocus?.focus?.({ preventScroll: true });
}
function modal(title, body, kind = "", id = "") {
  if ($("#toast")) document.body.appendChild($("#toast"));
  const old = $("dialog");
  if (old) old.close();
  else state.lastFocus = document.activeElement;
  $("#overlay").innerHTML =
    '<dialog class="' +
    kind +
    '" data-dialog="' +
    id +
    '"><div class="modal-head"><h2>' +
    esc(title) +
    "</h2>" +
    b(icon("close"), "close", "round", 'aria-label="Close dialog"') +
    '</div><div class="modal-body">' +
    body +
    '</div><p class="error" role="alert"></p></dialog>';
  document.body.classList.add("locked");
  const d = $("dialog");
  d.showModal();
  d.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  d.addEventListener("click", (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        close();
    }
  });
}
function error(e) {
  const node = $("dialog .error") || $("#main .error");
  if (node) {
    node.textContent = e.message;
    node.scrollIntoView({ block: "nearest" });
  } else toast(e.message);
}
async function refresh() {
  Object.assign(S, await api("store"));
  for (const id of Object.keys(S.cart)) {
    if (!getp(id)) delete S.cart[id];
  }
  localStorage.setItem("mandi-cart", JSON.stringify(S.cart));
}
function go(r) {
  if (location.hash.slice(1) === r) renderRoute();
  else location.hash = r;
}
function header() {
  document.body.classList.toggle("searching", !!S.search);
  const nav = [
    ["shop", "shop", "Shop"],
    ["offers", "tag", "Offers"],
    ["orders", "box", "My orders"],
    ["saved", "heart", "Saved"],
  ];
  if (staff()) nav.push(["manage", "grid", "Dashboard"]);
  const count = Object.values(S.cart).reduce((a, b) => a + b, 0);
  $("#header").innerHTML =
    '<header><div class="mast wrap"><a href="#shop" class="brand"><img src="/static/mark.svg" alt="">Mandi<span>Mart</span></a><button class="location" data-act="location">' +
    icon("pin", 19) +
    '<span><small>Store location</small><strong>Nashik<span class="long-location">, Maharashtra</span></strong></span>' +
    icon("down", 13) +
    '</button><label class="search">' +
    icon("search", 20) +
    '<input id="search" aria-label="Search groceries" type="search" placeholder="Search for atta, milk, vegetables..." value="' +
    esc(S.search) +
    '"><kbd>/</kbd></label>' +
    b(
      icon("user") +
        "<span>" +
        (S.user ? esc(S.user.name.split(" ")[0]) : "Sign in") +
        "</span>",
      "account",
      "account",
    ) +
    b(
      icon("cart", 19) + "<span>My cart</span><em>" + count + "</em>",
      "cart",
      "cart-button",
    ) +
    '</div></header><div class="navband"><div class="wrap navrow"><nav>' +
    nav
      .map(
        ([r, i, t]) =>
          '<a href="#' +
          r +
          '" class="' +
          (r === S.route ? "selected" : "") +
          '">' +
          icon(i, 17) +
          t +
          "</a>",
      )
      .join("") +
    '</nav><span class="open"><i></i> Local delivery & pickup</span></div></div>';
}
const mark =
  '<span class="market-seal"><svg viewBox="0 0 100 100" aria-hidden="true"><defs><path id="sealtext" d="M50,50 m-35,0 a35,35 0 1,1 70,0 a35,35 0 1,1 -70,0"/></defs><circle cx="50" cy="50" r="48" fill="#f8e598" stroke="#416042" stroke-width="1"/><circle cx="50" cy="50" r="27" fill="none" stroke="#668050" stroke-dasharray="2 3"/><text fill="#365139" font-size="9.5" font-weight="700" letter-spacing="1.5"><textPath href="#sealtext" startOffset="0%">FARM FRESH • NASHIK LOCAL • </textPath></text><g stroke="#345b38" stroke-width="2.4" fill="none" stroke-linecap="round"><path d="M49 65V48m0 6C35 54 33 43 33 40c10 0 17 4 16 14Zm1-7c0-12 10-17 18-17-1 11-6 19-18 17Z"/><path d="m40 46 9 8 12-17"/></g></svg></span>';
function hero() {
  return (
    '<section class="hero"><div class="hero-art"><img src="/static/img/market-bag.webp" alt="A MandiMart tote filled with fresh market vegetables"></div><div class="hero-copy"><span class="eyebrow"><i></i> YOUR LOCAL GROCERY STORE</span><h1>Fresh groceries.<br><em>Local goodness.</em></h1><p>From farm-fresh produce to everyday staples, all in one place.</p>' +
    b("Shop groceries " + icon("arrow", 16), "browse", "primary hero-btn") +
    "</div>" +
    mark +
    "</section>"
  );
}
function categoryStrip() {
  return (
    '<section class="categories"><div class="section-title"><h2>Shop by category</h2><div class="arrows">' +
    b(
      icon("left", 15),
      "category-prev",
      "round",
      'aria-label="Previous categories"',
    ) +
    b(
      icon("chev", 15),
      "category-next",
      "round",
      'aria-label="Next categories"',
    ) +
    '</div></div><div class="catstrip">' +
    S.categories
      .map(
        (c, i) =>
          '<button class="category tone' +
          i +
          (S.cat === c.name ? " on" : "") +
          '" data-act="category" data-cat="' +
          esc(c.name) +
          '"><span>' +
          img(c.image, c.name, false) +
          "</span><b>" +
          esc(c.name) +
          "</b></button>",
      )
      .join("") +
    "</div></section>"
  );
}
function qty(p) {
  const n = S.cart[p.id] || 0;
  return n
    ? '<div class="stepper">' +
        b(
          icon("minus", 13),
          "minus",
          "",
          `data-id="${p.id}" aria-label="Remove one ${esc(p.name)}"`,
        ) +
        "<b>" +
        n +
        "</b>" +
        b(
          icon("plus", 13),
          "add",
          "",
          `data-id="${p.id}" aria-label="Add one ${esc(p.name)}"`,
        ) +
        "</div>"
    : b(
        "Add " + icon("plus", 14),
        "add",
        "add",
        `data-id="${p.id}" aria-label="Add ${esc(p.name)} to cart" ${p.stock < 1 ? "disabled" : ""}`,
      );
}
function card(p) {
  const off = Math.round((1 - p.price / p.mrp) * 100);
  return (
    '<article class="product"><div class="product-art"><button class="photo" data-act="product" data-id="' +
    p.id +
    '" aria-label="View ' +
    esc(p.name) +
    '">' +
    img(p.image, p.name) +
    "</button>" +
    (off ? '<span class="discount">' + off + "% OFF</span>" : "") +
    b(
      icon("heart", 17),
      "favorite",
      "favorite " + (S.favorites.includes(p.id) ? "loved" : ""),
      `data-id="${p.id}" aria-pressed="${S.favorites.includes(p.id)}" aria-label="Save ${esc(p.name)}"`,
    ) +
    '</div><div class="product-info"><small>' +
    esc(p.category) +
    '</small><button class="product-name" data-act="product" data-id="' +
    p.id +
    '">' +
    esc(p.name) +
    '</button><span class="unit">' +
    esc(p.unit) +
    (p.stock < 1 ? " · Sold out" : "") +
    '</span><div class="price"><strong>' +
    money(p.price) +
    "</strong><del>" +
    money(p.mrp) +
    "</del>" +
    qty(p) +
    "</div></div></article>"
  );
}
function festivalBanner() {
  const o = S.offers.find(
    (o) => o.kind === "Festival" && (!o.category || o.category === S.cat),
  );
  return o
    ? '<div class="festival-bar">' +
        icon("tag", 16) +
        "<b>" +
        esc(o.name) +
        "</b><span>" +
        o.percent +
        "% off " +
        esc(o.category || "storewide") +
        " · Applied automatically</span></div>"
    : "";
}
function productList() {
  const savedView = S.route === "saved",
    all = S.search || S.cat || savedView;
  let ps = S.products.filter(
    (p) =>
      (!savedView || S.favorites.includes(p.id)) &&
      (!S.cat || p.category === S.cat) &&
      (!S.search ||
        (p.name + " " + p.category)
          .toLowerCase()
          .includes(S.search.toLowerCase())) &&
      (!S.filterStock || p.stock > 0),
  );
  if (S.sort === "low") ps.sort((a, b) => a.price - b.price);
  if (S.sort === "high") ps.sort((a, b) => b.price - a.price);
  if (S.sort === "savings")
    ps.sort((a, b) => 1 - b.price / b.mrp - (1 - a.price / a.mrp));
  return (
    '<div class="section-title catalog-title"><div><span class="overline"><i></i> ' +
    (savedView
      ? S.favorites.length + " SAVED ITEMS"
      : S.products.length + " GROCERIES") +
    "</span><h2>" +
    (savedView
      ? "Saved groceries"
      : S.search
        ? "Search results"
        : S.cat
          ? esc(S.cat)
          : "Everyday essentials") +
    '</h2></div><div class="actions">' +
    (S.cat || S.search ? b("Clear filters", "clear", "link") : "") +
    b(
      icon("filter", 15) +
        " Filters" +
        (S.filterStock || S.sort !== "featured" ? " •" : ""),
      "filters",
      "filter-btn",
    ) +
    "</div></div>" +
    festivalBanner() +
    (all
      ? '<p class="count">' +
        ps.length +
        " product" +
        (ps.length === 1 ? "" : "s") +
        "</p>"
      : "") +
    (ps.length
      ? '<div class="product-grid">' +
        ps.slice(0, S.limit).map(card).join("") +
        "</div>" +
        (ps.length > S.limit
          ? '<div class="center">' +
            b("Show more groceries " + icon("down", 15), "more", "secondary") +
            "</div>"
          : "")
      : empty(
          savedView ? "heart" : "search",
          savedView ? "Your saved shelf is empty" : "No groceries found",
          savedView
            ? "Tap a heart on a product to save it here."
            : "Try a different search or category.",
          b("Browse groceries", "browse", "primary"),
        ))
  );
}
function empty(i, title, desc, btn = "") {
  return (
    '<div class="empty"><span>' +
    icon(i, 30) +
    "</span><h3>" +
    esc(title) +
    "</h3><p>" +
    esc(desc) +
    "</p>" +
    btn +
    "</div>"
  );
}
function shop() {
  return (
    '<div class="wrap store">' +
    (S.manual
      ? '<div class="notice">' +
        icon("user") +
        " Shopping for " +
        esc(S.manual.name) +
        " · " +
        esc(S.manual.mobile) +
        "</div>"
      : "") +
    (S.route === "saved" ? "" : hero() + categoryStrip()) +
    '<section id="catalog">' +
    productList() +
    "</section></div>"
  );
}
function updateCatalog() {
  if ($("#catalog")) $("#catalog").innerHTML = productList();
}
function browseScroll() {
  requestAnimationFrame(() =>
    $("#catalog")?.scrollIntoView({ behavior: "smooth", block: "start" }),
  );
}
function cartChange(id, by) {
  const p = getp(id);
  if (!p) return;
  const n = (S.cart[id] || 0) + by;
  if (n > p.stock) {
    toast("Only " + p.stock + " available.");
    return;
  }
  if (n > 0) S.cart[id] = n;
  else delete S.cart[id];
  localStorage.setItem("mandi-cart", JSON.stringify(S.cart));
  header();
  updateCatalog();
  if ($("dialog")?.dataset.dialog === "cart") cart();
  else if ($("dialog")?.dataset.dialog === "product") product(id);
}
function product(id) {
  let p = getp(id);
  modal(
    p.name,
    '<div class="detail-img">' +
      img(p.image, p.name) +
      '</div><span class="overline">' +
      esc(p.category) +
      "</span><p>" +
      esc(p.unit) +
      " · " +
      p.stock +
      ' in stock</p><div class="price"><strong>' +
      money(p.price) +
      "</strong><del>" +
      money(p.mrp) +
      "</del>" +
      qty(p) +
      '</div><div class="notice">' +
      icon("box") +
      " Buy 10 or more at " +
      money(p.wholesale) +
      ' per pack.</div><small class="muted">Inclusive of ' +
      p.gst +
      "% GST · HSN " +
      esc(p.hsn) +
      "</small>",
    "",
    "product",
  );
}
function cart() {
  let items = Object.entries(S.cart).filter(([id]) => getp(id));
  modal(
    "My cart",
    items.length
      ? '<div class="cartlist">' +
          items
            .map(([id, n]) => {
              let p = getp(id);
              return (
                '<div class="cartline">' +
                img(p.image, p.name) +
                "<div><b>" +
                esc(p.name) +
                "</b><small>" +
                esc(p.unit) +
                "</small><strong>" +
                money(p.price * n) +
                "</strong></div>" +
                qty(p) +
                "</div>"
              );
            })
            .join("") +
          '</div><div class="totalrow"><span>Item subtotal</span><strong>' +
          money(items.reduce((a, [id, n]) => a + getp(id).price * n, 0)) +
          '</strong></div><p class="muted">Delivery and eligible discounts are calculated at checkout.</p>' +
          b("Continue to checkout " + icon("arrow"), "checkout", "primary wide")
      : empty(
          "cart",
          "Your cart is empty",
          "Choose some groceries to get started.",
          b("Shop groceries", "browse", "primary"),
        ),
    "drawer",
    "cart",
  );
}
function login(role = "Customer", after = null) {
  state.afterLogin = after;
  state.loginRole = role;
  modal(
    "Sign in to MandiMart",
    '<div class="seg">' +
      ["Customer", "Employee", "Owner"]
        .map((r) =>
          b(r, "role", r === role ? "active" : "", 'data-role="' + r + '"'),
        )
        .join("") +
      '</div><form id="login"><p class="muted">Verify your mobile number with the demo OTP.</p>' +
      field(
        "Mobile number",
        "mobile",
        role === "Owner"
          ? "9000000000"
          : role === "Employee"
            ? "9000000001"
            : "",
        "tel",
        'inputmode="tel" placeholder="10-digit mobile number" required autocomplete="tel"',
      ) +
      (role === "Employee"
        ? '<small class="hint">Employee mobiles 9000000001, 9000000002, 9000000003</small>'
        : "") +
      "<details><summary>Use account password</summary>" +
      field(
        "Password",
        "password",
        "",
        "password",
        'autocomplete="current-password"',
      ) +
      '</details><button class="primary wide">Continue ' +
      icon("arrow", 16) +
      "</button></form>",
    "",
    "login",
  );
}
function otp(r, num) {
  state.challenge = r.challenge;
  modal(
    "Verify your mobile",
    "<p>Enter the code for <b>+91 " +
      esc(num) +
      '</b>.</p><div class="notice">' +
      icon("shield") +
      ' Demo OTP <b>123456</b></div><form id="verify">' +
      (r.new
        ? field("Full name", "name", "", "text", 'required autocomplete="name"')
        : "") +
      field(
        "Verification code",
        "otp",
        "",
        "text",
        'required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit OTP"',
      ) +
      '<button class="primary wide">Verify & sign in</button></form>' +
      b("Change mobile number", "login-back", "link") +
      "",
    "",
    "otp",
  );
}
function gps(name) {
  if (!navigator.geolocation) {
    toast("Location unavailable. Enter your address manually.");
    return;
  }
  const btn = $('[data-act="gps"]');
  if (btn) btn.disabled = true;
  toast("Finding your location…");
  const done = () => {
    if (btn) btn.disabled = false;
  };
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude: a, longitude: o } = pos.coords;
        const data = await api("location", { lat: a, lon: o });
        if (!data.display_name) throw Error();
        const input = document.querySelector('[name="' + name + '"]');
        if (input) {
          input.value = data.display_name;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        toast("Address found with OpenStreetMap. Check your house number.");
      } catch {
        toast("Address lookup unavailable. Enter your address manually.");
      } finally {
        done();
      }
    },
    () => {
      done();
      toast("Location access unavailable. Enter your address manually.");
    },
    { timeout: 10000 },
  );
}
function profile() {
  let u = S.user;
  modal(
    "My profile",
    '<p class="notice">' +
      icon("user") +
      esc(u.role) +
      " · +91 " +
      esc(u.mobile) +
      '</p><form id="profile">' +
      field("Full name", "name", u.name, "text", "required") +
      area("Delivery address", "delivery", u.delivery) +
      b(
        icon("gps", 16) + " Use my location",
        "gps",
        "link",
        'data-field="delivery"',
      ) +
      '<small class="geo-credit">Address lookup by <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></small>' +
      '<label class="checkbox"><input type="checkbox" name="same_address" ' +
      (u.same_address ? "checked" : "") +
      '> Billing address same as delivery address</label><div class="billing" ' +
      (u.same_address ? "hidden" : "") +
      ">" +
      area("Billing address", "billing", u.billing) +
      '</div><button class="primary wide">Save profile</button></form><div class="profile-actions">' +
      b("Change password", "password", "secondary") +
      b(icon("logout", 16) + " Sign out", "logout", "secondary") +
      "</div>",
    "",
    "profile",
  );
}
function password() {
  modal(
    "Change password",
    '<form id="password">' +
      (S.user.has_password
        ? field(
            "Current password",
            "current",
            "",
            "password",
            'required autocomplete="current-password"',
          )
        : "") +
      field(
        "New password",
        "password",
        "",
        "password",
        'required minlength="8" autocomplete="new-password"',
      ) +
      field(
        "Confirm new password",
        "confirm",
        "",
        "password",
        'required minlength="8" autocomplete="new-password"',
      ) +
      '<button class="primary wide">Save password</button></form>',
  );
}
function offerPage() {
  return (
    '<div class="wrap page"><span class="overline"><i></i> MARKET SAVINGS</span><h1>Offers & discounts</h1><div class="offer-grid">' +
    S.offers
      .map(
        (o) =>
          '<article class="offer"><span class="iconbox">' +
          icon("tag", 24) +
          "</span><small>" +
          esc(o.kind) +
          " offer</small><h2>" +
          o.percent +
          "% off</h2><h3>" +
          esc(o.name) +
          "</h3><p>" +
          esc(o.category || "All grocery categories") +
          " · " +
          (o.minimum ? "Minimum " + money(o.minimum) : "No minimum spend") +
          "</p>" +
          (o.code
            ? b(
                esc(o.code) + " " + icon("arrow", 15),
                "use-offer",
                "secondary",
                `data-code="${esc(o.code)}"`,
              )
            : b(
                "Shop this offer " + icon("arrow", 16),
                "category",
                "secondary",
                `data-cat="${esc(o.category)}"`,
              )) +
          "</article>",
      )
      .join("") +
    '<article class="offer bulk"><span class="iconbox">' +
    icon("box", 24) +
    "</span><small>Wholesale pricing</small><h2>Buy in bulk</h2><h3>Wholesale rates on 10+ packs</h3><p>Available automatically per item or with a wholesaler account.</p>" +
    b("Explore groceries " + icon("arrow", 16), "browse", "secondary") +
    "</article></div></div>"
  );
}
function checkout() {
  if (!S.user) {
    login("Customer", "checkout");
    return;
  }
  if (!Object.keys(S.cart).length) {
    cart();
    return;
  }
  if (staff() && !S.manual) {
    ops.chooseCustomer();
    return;
  }
  const c = S.manual || S.user;
  const f = {
    fulfillment: "Home Delivery",
    payment: "Cash on Delivery",
    delivery: c.delivery || "",
    billing: c.billing || "",
    same_address: !!c.same_address,
    ...S.flow,
  };
  state.quotedTotal = null;
  state.request = crypto.randomUUID?.() || Date.now() + "-" + Math.random();
  modal(
    "Checkout",
    '<form id="checkout">' +
      (S.manual
        ? '<p class="notice">' +
          icon("user") +
          " Order for " +
          esc(c.name) +
          "</p>"
        : "") +
      "<h3>Fulfillment</h3>" +
      select(
        "How would you like your groceries?",
        "fulfillment",
        ["Home Delivery", "Store Pickup"],
        f.fulfillment,
      ) +
      '<div class="deliveryFields">' +
      area("Delivery address", "delivery", f.delivery) +
      b(
        icon("gps", 15) + " Use my location",
        "gps",
        "link",
        'data-field="delivery"',
      ) +
      '<small class="geo-credit">Address lookup by <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></small>' +
      '</div><div class="pickup notice" hidden>' +
      icon("shop") +
      esc(S.location) +
      '</div><label class="checkbox"><input type="checkbox" name="same_address" ' +
      (f.same_address ? "checked" : "") +
      '> Billing address same as delivery address</label><div class="billing" ' +
      (f.same_address ? "hidden" : "") +
      ">" +
      area("Billing address", "billing", f.billing) +
      '</div><h3>Payment</h3><div class="pay-select"></div><div class="sim" hidden><div class="notice">' +
      icon("shield") +
      " Demo payment. No funds will be moved.</div>" +
      field(
        "Payment reference",
        "reference",
        "",
        "text",
        'placeholder="e.g. TEST-001"',
      ) +
      '<label class="checkbox"><input type="checkbox" name="simulate"> Confirm successful demo payment</label></div><h3>Order summary</h3><div class="promoline">' +
      field(
        "Promo code",
        "promo",
        S.flow.promo || "",
        "text",
        'placeholder="Enter code"',
      ) +
      b("Apply", "apply", "secondary") +
      '</div><div id="quote" aria-live="polite"></div><button class="primary wide" id="place" disabled>Place order ' +
      icon("arrow", 16) +
      "</button></form>",
    "wide-modal",
    "checkout",
  );
  adjustFulfill(f.payment);
  quoteUpdate();
}
function adjustFulfill(initial) {
  const f = $("#checkout");
  if (!f) return;
  const home = f.fulfillment.value === "Home Delivery";
  $(".deliveryFields").hidden = !home;
  $(".pickup").hidden = home;
  f.delivery.required = home;
  f.billing.required = !f.same_address.checked;
  const modes = [
    home ? "Cash on Delivery" : "Cash at store",
    "UPI",
    "Bank Transfer",
  ];
  $(".pay-select").innerHTML = select(
    "Payment mode",
    "payment",
    modes,
    modes.includes(initial) ? initial : modes[0],
  );
  adjustPay();
}
function adjustPay() {
  const f = $("#checkout");
  if (!f) return;
  const online = ["UPI", "Bank Transfer"].includes(f.payment.value);
  $(".sim").hidden = !online;
  f.reference.required = online;
  const destination = S.payment_destinations?.[f.payment.value];
  f.simulate.required = online && !destination;
  f.simulate.closest("label").hidden = !!destination;
  const notice = $(".sim .notice");
  if (!online) return;
  if (!destination) {
    notice.innerHTML =
      icon("shield") + " Demo payment. No funds will be moved.";
    f.reference.placeholder = "e.g. TEST-001";
    return;
  }
  f.reference.placeholder = "Enter your transfer reference";
  const text =
    f.payment.value === "UPI"
      ? esc(destination.vpa)
      : "Account " +
        esc(destination.account) +
        " · IFSC " +
        esc(destination.ifsc);
  const params = new URLSearchParams({
    pa: destination.vpa || "",
    pn: destination.payee,
    cu: "INR",
    am: (state.quotedTotal / 100).toFixed(2),
  });
  const link =
    destination.vpa && state.quotedTotal
      ? '<a class="link" href="upi://pay?' +
        esc(params.toString()) +
        '">Open UPI app</a>'
      : "";
  notice.innerHTML =
    "<span><b>" +
    esc(destination.payee) +
    "</b><br>" +
    text +
    "<br>" +
    link +
    "<br>Staff will verify receipt before issuing the invoice.</span>";
}
function checkoutData() {
  const f = $("#checkout");
  return {
    ...values(f),
    items: S.cart,
    same_address: f.same_address.checked,
    simulate: f.simulate.checked,
    customer_id: S.manual?.id,
    request_key: state.request,
  };
}
let quoteSeq = 0;
async function quoteUpdate() {
  const seq = ++quoteSeq;
  const place = $("#place");
  if (!place) return;
  place.disabled = true;
  try {
    const d = checkoutData(),
      q = await api("quote", d);
    if (seq !== quoteSeq || !$("#quote")) return;
    state.quotedTotal = q.total;
    adjustPay();
    S.flow.promo = d.promo;
    $("#quote").innerHTML =
      '<div class="summary">' +
      q.lines
        .map(
          (l) =>
            "<div><span>" +
            esc(l.name) +
            " × " +
            l.qty +
            "</span><b>" +
            money(l.amount) +
            "</b></div>",
        )
        .join("") +
      '<hr><div><span>Total savings</span><b class="green">−' +
      money(q.savings) +
      "</b></div><div><span>Delivery fee</span><b>" +
      (q.fee ? money(q.fee) : "Free") +
      "</b></div><div><span>GST included</span><b>" +
      money(q.tax) +
      '</b></div><div class="grand"><strong>Grand total</strong><strong>' +
      money(q.total) +
      "</strong></div></div>";
    place.disabled = false;
    $("dialog .error").textContent = "";
  } catch (e) {
    if (seq === quoteSeq && $("#quote")) {
      $("#quote").innerHTML = "";
      error(e);
    }
  }
}
function nextStatus(o) {
  const a = [
    "Order Placed",
    "Confirmed/Modified",
    "Packing",
    o.fulfillment === "Store Pickup" ? "Ready for Pickup" : "Out for Delivery",
    "Delivered",
  ];
  return a[a.indexOf(o.status) + 1];
}
function orderCard(o) {
  return (
    '<article class="order-card"><div class="order-top"><span class="iconbox">' +
    icon("bag", 22) +
    "</span><div><h3>Order #MM-" +
    String(o.id).padStart(4, "0") +
    "</h3><small>" +
    datefmt(o.created) +
    '</small></div><span class="badge">' +
    esc(o.status) +
    "</span></div><p>" +
    o.details.lines.map((l) => esc(l.name) + " × " + l.qty).join(", ") +
    '</p><div class="order-bottom"><span>' +
    icon(o.fulfillment === "Store Pickup" ? "shop" : "truck", 16) +
    esc(o.fulfillment) +
    " · " +
    money(o.total) +
    "</span>" +
    b(
      "View order " + icon("arrow", 15),
      "order",
      "secondary",
      'data-id="' + o.id + '"',
    ) +
    "</div></article>"
  );
}
async function myorders() {
  if (!S.user)
    return (
      '<div class="wrap page"><h1>My orders</h1>' +
      empty(
        "box",
        "Sign in to see your orders",
        "Track your groceries from checkout to delivery.",
        b("Sign in", "login", "primary"),
      ) +
      "</div>"
    );
  S.orders = await api("orders");
  const rows = S.orders;
  return (
    '<div class="wrap page"><span class="overline"><i></i> ORDER TRACKING</span><h1>' +
    (staff() ? "Store orders" : "My orders") +
    "</h1>" +
    (rows.length
      ? '<div class="order-grid">' + rows.map(orderCard).join("") + "</div>"
      : empty(
          "bag",
          "No orders yet",
          "Your orders and invoices will appear here.",
          b("Shop groceries", "browse", "primary"),
        )) +
    "</div>"
  );
}
function orderDetail(id) {
  const o = S.orders.find((x) => x.id == id);
  if (!o) return;
  const paid = o.paid === o.total,
    canEdit = ["Order Placed", "Confirmed/Modified"].includes(o.status),
    next = nextStatus(o);
  modal(
    "Order #MM-" + String(id).padStart(4, "0"),
    '<div class="order-labels"><span class="badge">' +
      esc(o.status) +
      '</span><span class="badge neutral">' +
      (paid ? "Paid" : "Payment pending") +
      "</span></div><h3>" +
      esc(o.name) +
      '</h3><p class="muted">' +
      esc(o.mobile) +
      " · " +
      datefmt(o.created) +
      "</p><h3>" +
      esc(o.fulfillment) +
      "</h3><p>" +
      esc(o.delivery) +
      '</p><small class="muted">Billing address</small><p>' +
      esc(o.billing) +
      '</p><div class="summary">' +
      o.details.lines
        .map(
          (l) =>
            "<div><span>" +
            esc(l.name) +
            " × " +
            l.qty +
            "</span><b>" +
            money(l.amount) +
            "</b></div>",
        )
        .join("") +
      "<div><span>Delivery</span><b>" +
      money(o.details.fee) +
      "</b></div><div><span>Discounts included</span><b>−" +
      money(o.details.savings) +
      '</b></div><div class="grand"><strong>Grand total</strong><strong>' +
      money(o.total) +
      "</strong></div></div><p>" +
      esc(o.payment) +
      " · " +
      money(o.paid) +
      " recorded</p>" +
      (o.reference
        ? '<p class="muted">Transfer reference · ' + esc(o.reference) + "</p>"
        : "") +
      (paid && o.invoice
        ? '<div class="actions"><a class="secondary" target="_blank" rel="noopener" href="/api/invoice/' +
          id +
          '">' +
          icon("receipt", 16) +
          ' View / print invoice</a><a class="link" href="/api/invoice/' +
          id +
          '?download=1">Download PDF</a></div>'
        : "") +
      '<h3>Order timeline</h3><ol class="timeline">' +
      o.events
        .map(
          (e) =>
            "<li><b>" +
            esc(e.status) +
            "</b><small>" +
            datefmt(e.ts) +
            (staff() ? " · " + esc(e.name) : "") +
            "</small></li>",
        )
        .join("") +
      "</ol>" +
      (o.assigned_name
        ? '<p class="notice">' +
          icon("users", 17) +
          esc(o.task) +
          " assigned to " +
          esc(o.assigned_name) +
          "</p>"
        : "") +
      (staff()
        ? '<div class="staff-order-tools">' +
          (canEdit
            ? b(
                icon("edit", 15) + " Edit items",
                "edit-order",
                "secondary",
                'data-id="' + id + '"',
              )
            : "") +
          (next
            ? b("Assign task", "assign", "secondary", 'data-id="' + id + '"')
            : "") +
          (!paid && o.payment !== "Cash on Delivery"
            ? b(
                (o.total < o.paid ? "Record refund" : "Record payment") +
                  " " +
                  money(Math.abs(o.total - o.paid)),
                "pay-order",
                "secondary",
                'data-id="' + id + '"',
              )
            : "") +
          (next
            ? b(
                next === "Delivered" && !paid && o.payment.startsWith("Cash")
                  ? "Collect " + money(o.total - o.paid) + " & deliver"
                  : "Mark " + next,
                "advance",
                "primary",
                'data-id="' + id + '"',
              )
            : "") +
          "</div>"
        : ""),
    "wide-modal",
    "order",
  );
  $("dialog").dataset.oid = id;
}
function startLive() {
  state.live?.close();
  if (!S.user) return;
  const stream = new EventSource("/api/live");
  state.live = stream;
  stream.onmessage = async () => {
    try {
      if ($("dialog")?.dataset.dialog === "order") {
        S.orders = await api("orders");
        if ($("dialog")?.dataset.dialog === "order")
          orderDetail($("dialog").dataset.oid);
      } else if (
        !$("dialog") &&
        ["orders", "manage"].includes(S.route) &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(
          document.activeElement?.tagName,
        )
      ) {
        await renderRoute(false);
      }
    } catch {}
  };
}
const ops = operations({
  S,
  $,
  esc,
  icon,
  b,
  opt,
  field,
  select,
  area,
  money,
  img,
  api,
  toast,
  error,
  modal,
  close,
  refresh,
  go,
  getp,
  staff,
  empty,
  orderDetail,
  nextStatus,
  orderCard,
  datefmt,
  values,
  checkout,
  update: () => renderRoute(false),
});
let rendering = 0;
async function renderRoute(top = true) {
  const rev = ++rendering;
  const route = location.hash.slice(1) || "shop";
  S.route = ["shop", "offers", "orders", "saved", "manage"].includes(route)
    ? route
    : "shop";
  header();
  try {
    let content;
    if (S.route === "orders") content = await myorders();
    else if (S.route === "offers") content = offerPage();
    else if (S.route === "manage") content = await ops.render();
    else content = shop();
    if (rev !== rendering) return;
    $("#main").innerHTML = content;
    if (top) window.scrollTo(0, 0);
  } catch (e) {
    if (rev === rendering)
      $("#main").innerHTML =
        '<div class="wrap page"><p class="error">' +
        esc(e.message) +
        "</p>" +
        b("Retry", "reload", "secondary") +
        "</div>";
  }
}
async function action(a, el) {
  let id = Number(el.dataset.id);
  switch (a) {
    case "close":
      close();
      break;
    case "cart":
      cart();
      break;
    case "account":
      S.user ? profile() : login();
      break;
    case "login":
      login();
      break;
    case "staff":
      staff() ? go("manage") : login("Employee");
      break;
    case "role":
      login(el.dataset.role, state.afterLogin);
      break;
    case "login-back":
      login(state.loginRole, state.afterLogin);
      break;
    case "logout":
      await api("logout", {});
      S.user = null;
      S.manual = null;
      S.flow = {};
      state.live?.close();
      close();
      go("shop");
      toast("Signed out");
      break;
    case "location":
      modal(
        "Our Nashik store",
        '<div class="store-spot">' +
          icon("shop", 40) +
          "</div><h3>MandiMart, College Road</h3><p>" +
          esc(S.location) +
          '</p><p class="notice">' +
          icon("truck") +
          " Home delivery is free on orders of ₹499 or more. Store pickup is always free.</p>" +
          b("Continue shopping", "close", "primary wide"),
      );
      break;
    case "product":
      product(id);
      break;
    case "add":
      cartChange(id, 1);
      break;
    case "minus":
      cartChange(id, -1);
      break;
    case "favorite":
      S.favorites = S.favorites.includes(id)
        ? S.favorites.filter((i) => i !== id)
        : [...S.favorites, id];
      localStorage.setItem("mandi-favorites", JSON.stringify(S.favorites));
      updateCatalog();
      break;
    case "browse":
    case "category":
    case "clear":
      close();
      S.cat = a === "category" ? el.dataset.cat : "";
      S.search = "";
      S.limit = 10;
      if (S.route !== "shop") {
        location.hash = "shop";
        setTimeout(browseScroll, 100);
      } else {
        await renderRoute(false);
        browseScroll();
      }
      break;
    case "category-prev":
    case "category-next":
      $(".catstrip").scrollBy({
        left:
          (a === "category-next" ? 1 : -1) * $(".catstrip").clientWidth * 0.6,
        behavior: "smooth",
      });
      break;
    case "filters":
      modal(
        "Filter groceries",
        '<form id="filters">' +
          select(
            "Category",
            "category",
            [["", "All categories"], ...S.categories.map((c) => c.name)],
            S.cat,
          ) +
          select(
            "Sort by",
            "sort",
            [
              ["featured", "Featured"],
              ["low", "Price: low to high"],
              ["high", "Price: high to low"],
              ["savings", "Highest savings"],
            ],
            S.sort,
          ) +
          '<label class="checkbox"><input type="checkbox" name="stock" ' +
          (S.filterStock ? "checked" : "") +
          '> In-stock products only</label><button class="primary wide">Apply filters</button></form>',
      );
      break;
    case "more":
      S.limit += 20;
      updateCatalog();
      break;
    case "password":
      password();
      break;
    case "gps":
      gps(el.dataset.field);
      break;
    case "checkout":
      checkout();
      break;
    case "apply":
      await quoteUpdate();
      break;
    case "use-offer":
      S.flow.promo = el.dataset.code;
      S.search = "";
      S.cat = "";
      go("shop");
      toast(el.dataset.code + " saved for checkout");
      break;
    case "order":
      orderDetail(id);
      break;
    case "advance":
    case "pay-order": {
      const o = S.orders.find((x) => x.id === id);
      await api(
        "orders/" + id + "/" + (a === "advance" ? "status" : "pay"),
        a === "advance" ? { status: nextStatus(o) } : {},
      );
      S.orders = await api("orders");
      await renderRoute(false);
      orderDetail(id);
      break;
    }
    case "reload":
      await refresh();
      await renderRoute(false);
      break;
    default:
      await ops.action(a, el);
  }
}
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  e.preventDefault();
  try {
    await action(el.dataset.act, el);
  } catch (err) {
    error(err);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    S.search = e.target.value;
    document.body.classList.toggle("searching", !!S.search);
    S.limit = 30;
    if (!["shop", "saved"].includes(S.route)) {
      go("shop");
      setTimeout(() => $("#search")?.focus(), 100);
    } else {
      updateCatalog();
      if (S.search) window.scrollTo(0, 0);
    }
  } else if (e.target.name === "promo" && $("#checkout")) {
    $("#place").disabled = true;
    $("#quote").innerHTML =
      '<p class="muted">Apply the code to update your total.</p>';
  } else ops.input(e);
});
document.addEventListener("change", (e) => {
  let n = e.target.name;
  if (n === "same_address") {
    $(".billing").hidden = e.target.checked;
    if ($('[name="billing"]'))
      $('[name="billing"]').required = !e.target.checked;
  }
  if (n === "fulfillment" && $("#checkout")) {
    adjustFulfill();
    quoteUpdate();
  }
  if (n === "payment") adjustPay();
  ops.change(e);
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target,
    d = values(f);
  const sb = f.querySelector("button:not([type=button])");
  if (sb) sb.disabled = true;
  if ($("dialog .error")) $("dialog .error").textContent = "";
  try {
    switch (f.getAttribute("id")) {
      case "login":
        otp(await api("auth/start", { ...d, role: state.loginRole }), d.mobile);
        break;
      case "verify":
        S.user = await api("auth/verify", { ...d, challenge: state.challenge });
        close();
        startLive();
        await renderRoute(false);
        if (state.afterLogin === "checkout") checkout();
        else if (staff()) go("manage");
        toast("Welcome, " + S.user.name);
        break;
      case "profile":
        S.user = await api("profile", {
          ...d,
          same_address: f.same_address.checked,
        });
        close();
        header();
        toast("Profile saved");
        break;
      case "password":
        if (d.password !== d.confirm)
          throw Error("The new passwords must match.");
        await api("password", d);
        S.user.has_password = true;
        profile();
        toast("Password saved");
        break;
      case "filters":
        S.cat = d.category;
        S.sort = d.sort;
        S.filterStock = f.stock.checked;
        S.limit = 20;
        close();
        await renderRoute(false);
        browseScroll();
        break;
      case "checkout": {
        const res = await api("orders", {
          ...checkoutData(),
          expected_total: state.quotedTotal,
        });
        S.cart = {};
        S.flow = {};
        S.manual = null;
        localStorage.removeItem("mandi-cart");
        close();
        await refresh();
        S.orders = await api("orders");
        location.hash = staff() ? "manage" : "orders";
        await renderRoute(false);
        orderDetail(res.id);
        toast("Order placed successfully");
        break;
      }
      default:
        await ops.submit(f, d);
    }
  } catch (err) {
    error(err);
  } finally {
    if (sb && sb.isConnected) sb.disabled = false;
  }
});
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !$("dialog") &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
  ) {
    e.preventDefault();
    $("#search")?.focus();
  }
});
window.addEventListener("hashchange", () => {
  if (S.route === "saved" || location.hash === "#saved") {
    S.cat = "";
    S.search = "";
  }
  renderRoute();
});
try {
  await refresh();
  await renderRoute();
  startLive();
} catch (e) {
  $("#main").innerHTML =
    '<div class="wrap page"><h1>Store unavailable</h1><p>' +
    esc(e.message) +
    "</p>" +
    b("Try again", "reload", "primary") +
    "</div>";
}
