export function operations(ctx) {
  const {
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
    update,
  } = ctx;
  const V = {
    tab: "Orders",
    search: "",
    status: "All",
    stockcat: "",
    period: "Day",
    date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(),
    ),
    page: 1,
    edit: {},
    manual: false,
  };
  const tabs = [
    ["Orders", "box"],
    ["Inventory", "grid"],
    ["Customers", "users"],
    ["Employees", "user"],
    ["Offers", "tag"],
    ["Reports", "chart"],
    ["Audit log", "receipt"],
  ];
  const search = (ph) =>
    '<label class="mini-search">' +
    icon("search", 16) +
    '<input aria-label="' +
    ph +
    '" id="desksearch" placeholder="' +
    ph +
    '" value="' +
    esc(V.search) +
    '"></label>';
  const table = (heads, rows) =>
    '<div class="table-scroll"><table><thead><tr>' +
    heads.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table></div>";
  const btnId = (label, action, id, cl = "secondary") =>
    b(label, action, cl, 'data-id="' + id + '"');
  const tools = (a, c) => '<div class="toolbar">' + a + (c || "") + "</div>";
  const filter = (s) => s.toLowerCase().includes(V.search.toLowerCase());
  async function render() {
    if (!staff())
      return (
        '<div class="wrap page"><h1>Store dashboard</h1>' +
        empty(
          "shield",
          "Staff sign-in required",
          "Use an employee or owner mobile number to access store operations.",
          b("Staff login", "staff", "primary"),
        ) +
        "</div>"
      );
    const [orders, team] = await Promise.all([api("orders"), api("team")]);
    S.orders = orders;
    S.team = team;
    const allowed = tabs.filter(
      ([t]) => S.user.role === "Owner" || !["Reports", "Audit log"].includes(t),
    );
    if (!allowed.some(([t]) => t === V.tab)) V.tab = "Orders";
    let content =
      V.tab === "Reports"
        ? await reports()
        : V.tab === "Audit log"
          ? await auditView()
          : panel();
    return (
      '<div class="wrap page"><span class="overline"><i></i> ' +
      esc(S.user.role.toUpperCase()) +
      ' WORKSPACE</span><div class="section-title"><h1>Store dashboard</h1>' +
      b(icon("plus", 16) + " New order", "manual", "primary") +
      '</div><div class="desk-tabs">' +
      allowed
        .map(([t, i]) =>
          b(
            icon(i, 16) + t,
            "desk-tab",
            t === V.tab ? "active" : "",
            'data-tab="' + t + '"',
          ),
        )
        .join("") +
      '</div><section id="deskpanel">' +
      content +
      "</section></div>"
    );
  }
  function panel() {
    if (V.tab === "Orders") {
      const rows = S.orders.filter(
        (o) =>
          (V.status === "All" || o.status === V.status) &&
          filter([o.name, o.id, o.mobile, o.assigned_name].join(" ")),
      );
      return (
        tools(
          search("Search orders or customers"),
          select(
            "Status",
            "deskstatus",
            [
              "All",
              "Order Placed",
              "Confirmed/Modified",
              "Packing",
              "Ready for Pickup",
              "Out for Delivery",
              "Delivered",
            ],
            V.status,
          ),
        ) +
        (rows.length
          ? '<div class="order-grid">' + rows.map(orderCard).join("") + "</div>"
          : empty(
              "box",
              "No matching orders",
              "Incoming orders will appear here as customers check out.",
            ))
      );
    }
    if (V.tab === "Inventory") {
      return (
        tools(
          search("Search inventory"),
          b(icon("plus", 16) + " Add product", "new-product", "primary"),
        ) +
        table(
          ["Product", "Category", "Pack", "Selling price", "Stock", ""],
          S.products
            .filter((p) => filter(p.name + " " + p.category))
            .map(
              (p) =>
                '<tr><td><div class="table-product">' +
                img(p.image) +
                esc(p.name) +
                "</div></td><td>" +
                esc(p.category) +
                "</td><td>" +
                esc(p.unit) +
                "</td><td>" +
                money(p.price) +
                "</td><td>" +
                p.stock +
                "</td><td>" +
                btnId("Edit", "edit-product", p.id) +
                "</td></tr>",
            ),
        )
      );
    }
    if (["Customers", "Employees"].includes(V.tab)) {
      const customers = V.tab === "Customers",
        can = customers || S.user.role === "Owner";
      const rows = S.team.filter(
        (u) =>
          u.role === (customers ? "Customer" : "Employee") &&
          filter(u.name + " " + u.mobile),
      );
      return (
        tools(
          search(customers ? "Search customers" : "Search employees"),
          can
            ? b(
                icon("plus", 16) +
                  (customers ? " Add customer" : " Add employee"),
                "new-person",
                "primary",
              )
            : "",
        ) +
        (rows.length
          ? table(
              [
                "Name",
                "Mobile number",
                customers ? "Pricing" : "Assigned orders",
                "Status",
                "",
              ],
              rows.map(
                (u) =>
                  "<tr><td><b>" +
                  esc(u.name) +
                  "</b></td><td>" +
                  esc(u.mobile) +
                  "</td><td>" +
                  (customers
                    ? u.wholesaler
                      ? "Wholesaler"
                      : "Retail"
                    : S.orders.filter(
                        (o) => o.assigned === u.id && o.status !== "Delivered",
                      ).length) +
                  '</td><td><span class="badge">' +
                  (u.active ? "Active" : "Inactive") +
                  "</span></td><td>" +
                  (can ? btnId("Edit", "edit-person", u.id) : "") +
                  "</td></tr>",
              ),
            )
          : empty(
              "users",
              "No matching customers",
              "Register a walk-in or phone-order customer to get started.",
            ))
      );
    }
    return (
      tools(
        "<h2>Promos & festival offers</h2>",
        b(icon("plus", 16) + " Add offer", "new-offer", "primary"),
      ) +
      table(
        ["Offer", "Type", "Discount", "Category", "Code", ""],
        S.offers.map(
          (o) =>
            "<tr><td>" +
            esc(o.name) +
            "</td><td>" +
            esc(o.kind) +
            "</td><td>" +
            o.percent +
            "%</td><td>" +
            esc(o.category || "All categories") +
            "</td><td>" +
            esc(o.code || "Automatic") +
            "</td><td>" +
            btnId("Edit", "edit-offer", o.id) +
            "</td></tr>",
        ),
      )
    );
  }
  function repaint() {
    if ($("#deskpanel")) $("#deskpanel").innerHTML = panel();
  }
  function productForm(p = {}) {
    V.originalStock = p.stock;
    modal(
      p.id ? "Edit product" : "Add product",
      '<form id="inventory">' +
        field("Product name", "name", p.name, "text", "required") +
        select(
          "Category",
          "category",
          S.categories.map((c) => c.name),
          p.category,
        ) +
        field(
          "Pack size",
          "unit",
          p.unit,
          "text",
          'placeholder="e.g. 500 g" required',
        ) +
        '<div class="formgrid">' +
        ["mrp", "price", "wholesale"]
          .map((k, i) =>
            field(
              ["MRP (₹)", "Selling price (₹)", "Wholesaler price (₹)"][i],
              k,
              p[k] ? p[k] / 100 : "",
              "number",
              'step=".01" min=".01" required',
            ),
          )
          .join("") +
        field(
          "GST (%)",
          "gst",
          p.gst ?? 5,
          "number",
          'min="0" max="30" required',
        ) +
        field(
          "Stock quantity",
          "stock",
          p.stock ?? 0,
          "number",
          'min="0" required',
        ) +
        field(
          "HSN code",
          "hsn",
          p.hsn || "",
          "text",
          'pattern="[0-9]{4,8}" required',
        ) +
        '</div><input type="hidden" name="id" value="' +
        (p.id || "") +
        '"><button class="primary wide">Save product</button></form>' +
        (p.id
          ? btnId(
              icon("trash", 15) + " Delete product",
              "delete-product",
              p.id,
              "danger",
            )
          : ""),
      "wide-modal",
    );
  }
  function personForm(
    p = {},
    role = V.tab === "Employees" ? "Employee" : "Customer",
  ) {
    modal(
      (p.id ? "Edit " : "Register ") + role.toLowerCase(),
      '<form id="person">' +
        field("Full name", "name", p.name, "text", "required") +
        field(
          "Mobile number",
          "mobile",
          p.mobile,
          "tel",
          'pattern="[6-9][0-9]{9}" maxlength="10" required',
        ) +
        (role === "Customer"
          ? area("Delivery address", "delivery", p.delivery) +
            '<label class="checkbox"><input type="checkbox" name="wholesaler" ' +
            (p.wholesaler ? "checked" : "") +
            "> Apply wholesaler pricing to this customer</label>"
          : "") +
        (p.id
          ? '<label class="checkbox"><input type="checkbox" name="active" ' +
            (p.active ? "checked" : "") +
            "> Account active</label>"
          : "") +
        '<input type="hidden" name="role" value="' +
        role +
        '"><input type="hidden" name="id" value="' +
        (p.id || "") +
        '"><button class="primary wide">Save ' +
        role.toLowerCase() +
        "</button></form>",
    );
  }
  function offerForm(o = {}) {
    modal(
      o.id ? "Edit offer" : "Create offer",
      '<form id="offer">' +
        select("Offer type", "kind", ["Promo", "Festival"], o.kind) +
        field("Offer name", "name", o.name, "text", "required") +
        '<div id="codefield" ' +
        (o.kind === "Festival" ? "hidden" : "") +
        ">" +
        field(
          "Promo code",
          "code",
          o.code,
          "text",
          'placeholder="e.g. MARKET10"',
        ) +
        "</div>" +
        field(
          "Discount (%)",
          "percent",
          o.percent ?? 10,
          "number",
          'min="1" max="90" required',
        ) +
        select(
          "Category",
          "category",
          [["", "All categories"], ...S.categories.map((c) => c.name)],
          o.category,
        ) +
        field(
          "Minimum spend (₹)",
          "minimum",
          (o.minimum || 0) / 100,
          "number",
          'min="0" step=".01" required',
        ) +
        '<input type="hidden" name="id" value="' +
        (o.id || "") +
        '"><button class="primary wide">Save offer</button></form>' +
        (o.id ? btnId("Remove offer", "delete-offer", o.id, "danger") : ""),
    );
  }
  async function chooseCustomer() {
    S.team = await api("team");
    V.manual = true;
    const cs = S.team.filter((u) => u.role === "Customer" && u.active);
    modal(
      "Order for a customer",
      (cs.length
        ? '<form id="manual">' +
          select(
            "Customer",
            "customer",
            cs.map((u) => [u.id, u.name + " · " + u.mobile]),
            S.manual?.id,
          ) +
          '<button class="primary wide">' +
          (Object.keys(S.cart).length
            ? "Continue to checkout"
            : "Select groceries") +
          "</button></form>"
        : "<p>Register a customer to start a walk-in or phone order.</p>") +
        b(
          icon("plus", 16) + " Register new customer",
          "manual-register",
          "secondary wide",
        ),
    );
  }
  function beginManual(c) {
    S.manual = c;
    V.manual = false;
    close();
    if (Object.keys(S.cart).length) checkout();
    else {
      S.search = "";
      S.cat = "";
      go("shop");
      toast("Shopping for " + c.name);
    }
  }
  function itemsForm(id, keep = false) {
    const o = S.orders.find((x) => x.id == id);
    if (!keep) {
      V.edit = Object.fromEntries(o.details.lines.map((l) => [l.id, l.qty]));
      V.original = { ...V.edit };
    }
    modal(
      "Modify order #" + id,
      '<form id="order-items"><p class="muted">Saving updates stock and recalculates the bill. Record any payment difference before delivery.</p><div class="edit-lines">' +
        Object.entries(V.edit)
          .map(
            ([pid, n]) =>
              "<div><b>" +
              esc(
                getp(pid)?.name ||
                  o.details.lines.find((l) => l.id == pid)?.name ||
                  "Archived item",
              ) +
              '</b><input aria-label="Quantity" data-pid="' +
              pid +
              '" type="number" min="1" max="9999" value="' +
              n +
              '" required>' +
              btnId(icon("trash", 15), "remove-line", pid, "round") +
              "</div>",
          )
          .join("") +
        "</div>" +
        select(
          "Add a product",
          "product",
          S.products
            .filter((p) => !V.edit[p.id] && p.stock)
            .map((p) => [p.id, p.name + " · " + p.unit]),
          "",
        ) +
        btnId(icon("plus", 14) + " Add to order", "add-line", id, "secondary") +
        '<input type="hidden" name="id" value="' +
        id +
        '"><button class="primary wide">Save order changes</button></form>',
      "wide-modal",
    );
  }
  async function reports() {
    const r = await api(
      "reports?period=" + encodeURIComponent(V.period) + "&anchor=" + V.date,
    );
    return (
      '<div class="toolbar">' +
      select(
        "View",
        "period",
        ["Day", "Weekly", "Monthly", "Calendar Year", "Financial Year"],
        V.period,
      ) +
      field("Date in reporting period", "anchor", V.date, "date", "required") +
      '</div><p class="muted">' +
      esc(r.start) +
      " to " +
      esc(r.end) +
      ' · India Standard Time</p><div class="metrics"><article><small>Collected revenue</small><strong>' +
      money(r.revenue) +
      "</strong></article><article><small>Orders placed</small><strong>" +
      r.count +
      "</strong></article><article><small>Recorded transactions</small><strong>" +
      r.payments.reduce((a, p) => a + p.transactions, 0) +
      "</strong></article></div><h2>Payment breakdown</h2>" +
      table(
        ["Payment mode", "Transactions", "Amount received"],
        ["UPI", "Bank Transfer", "Cash on Delivery", "Cash at store"].map(
          (m) => {
            const p = r.payments.find((v) => v.mode === m);
            return (
              "<tr><td>" +
              m +
              "</td><td>" +
              (p?.transactions || 0) +
              "</td><td>" +
              money(p?.amount || 0) +
              "</td></tr>"
            );
          },
        ),
      )
    );
  }
  async function auditView() {
    const r = await api("audit?page=" + V.page);
    return (
      '<div class="section-title"><h2>Audit trail</h2><span class="muted">' +
      r.count +
      " entries</span></div>" +
      table(
        ["Time (IST)", "User", "Action", "Details"],
        r.entries.map(
          (e) =>
            "<tr><td>" +
            datefmt(e.ts) +
            "</td><td>" +
            esc(e.name) +
            " #" +
            e.actor +
            "</td><td>" +
            esc(e.action) +
            "</td><td><details><summary>View details</summary><pre>" +
            esc(JSON.stringify(JSON.parse(e.detail), null, 2)) +
            "</pre></details></td></tr>",
        ),
      ) +
      '<div class="pager">' +
      (V.page > 1 ? b("Previous", "audit-prev", "secondary") : "") +
      " Page " +
      V.page +
      " " +
      (V.page * 50 < r.count ? b("Next", "audit-next", "secondary") : "") +
      "</div>"
    );
  }
  async function action(a, el) {
    const id = Number(el.dataset.id);
    switch (a) {
      case "desk-tab":
        V.tab = el.dataset.tab;
        V.search = "";
        V.manual = false;
        await update();
        break;
      case "new-product":
        productForm();
        break;
      case "edit-product":
        productForm(getp(id));
        break;
      case "new-person":
        V.manual = false;
        personForm();
        break;
      case "edit-person": {
        const p = S.team.find((u) => u.id === id);
        personForm(p, p.role);
        break;
      }
      case "new-offer":
        offerForm();
        break;
      case "edit-offer":
        offerForm(S.offers.find((o) => o.id === id));
        break;
      case "delete-product":
      case "delete-offer": {
        const prod = a === "delete-product";
        modal(
          prod ? "Delete product?" : "Remove offer?",
          "<p>" +
            esc(prod ? getp(id).name : S.offers.find((o) => o.id === id).name) +
            " will be removed from the storefront.</p>" +
            btnId(
              "Confirm removal",
              prod ? "confirm-product" : "confirm-offer",
              id,
              "primary wide",
            ),
        );
        break;
      }
      case "confirm-product":
      case "confirm-offer":
        await api(a === "confirm-product" ? "inventory" : "offers", {
          id,
          delete: true,
        });
        await refresh();
        close();
        await update();
        toast("Removed");
        break;
      case "manual":
        await chooseCustomer();
        break;
      case "manual-register":
        personForm({}, "Customer");
        break;
      case "assign":
        S.team = await api("team");
        modal(
          "Assign an employee",
          '<form id="assignment">' +
            select(
              "Employee",
              "employee",
              S.team
                .filter((u) => u.role === "Employee" && u.active)
                .map((u) => [u.id, u.name]),
              S.orders.find((o) => o.id === id)?.assigned,
            ) +
            select("Task", "task", ["Packing", "Delivery"], "") +
            '<input type="hidden" name="id" value="' +
            id +
            '"><button class="primary wide">Assign task</button></form>',
        );
        break;
      case "edit-order":
        itemsForm(id);
        break;
      case "remove-line": {
        const oid = Number($("#order-items").elements.id.value);
        delete V.edit[id];
        itemsForm(oid, true);
        break;
      }
      case "add-line": {
        const pid = $("#order-items").product.value;
        if (pid) V.edit[pid] = 1;
        itemsForm(id, true);
        break;
      }
      case "audit-prev":
        V.page = Math.max(1, V.page - 1);
        await update();
        break;
      case "audit-next":
        V.page++;
        await update();
        break;
    }
  }
  function input(e) {
    if (e.target.id === "desksearch") {
      V.search = e.target.value;
      const cursor = e.target.selectionStart;
      repaint();
      const n = $("#desksearch");
      n.focus();
      n.setSelectionRange(cursor, cursor);
    }
    if (e.target.dataset.pid)
      V.edit[e.target.dataset.pid] = Number(e.target.value);
  }
  function change(e) {
    const n = e.target.name;
    if (n === "deskstatus") {
      V.status = e.target.value;
      repaint();
    }
    if (n === "period" || n === "anchor") {
      if (!e.target.value) return;
      V[n === "period" ? "period" : "date"] = e.target.value;
      update().catch(error);
    }
    if (n === "kind" && $("#codefield"))
      $("#codefield").hidden = e.target.value === "Festival";
  }
  async function submit(f, d) {
    if (f.getAttribute("id") === "manual") {
      beginManual(S.team.find((u) => u.id == d.customer));
      return;
    }
    if (f.getAttribute("id") === "inventory") {
      await api("inventory", {
        ...d,
        id: Number(d.id) || null,
        original_stock: V.originalStock,
        ...Object.fromEntries(
          ["mrp", "price", "wholesale"].map((k) => [
            k,
            Math.round(Number(d[k]) * 100),
          ]),
        ),
      });
    }
    if (f.getAttribute("id") === "offer") {
      await api("offers", {
        ...d,
        id: Number(d.id) || null,
        minimum: Math.round(Number(d.minimum) * 100),
      });
    }
    if (f.getAttribute("id") === "person") {
      const r = await api("team", {
        ...d,
        id: Number(d.id) || null,
        active: f.elements.active?.checked ?? true,
        wholesaler: !!f.elements.wholesaler?.checked,
      });
      if (V.manual) {
        S.team = await api("team");
        beginManual(S.team.find((u) => u.id === r.id));
        return;
      }
    }
    if (
      f.getAttribute("id") === "assignment" ||
      f.getAttribute("id") === "order-items"
    ) {
      await api(
        "orders/" +
          d.id +
          "/" +
          (f.getAttribute("id") === "assignment" ? "assign" : "items"),
        f.getAttribute("id") === "assignment"
          ? d
          : { items: V.edit, original: V.original },
      );
      await refresh();
      await update();
      S.orders = await api("orders");
      orderDetail(d.id);
      toast("Order updated");
      return;
    }
    await refresh();
    await update();
    close();
    toast("Changes saved");
  }
  return { render, action, submit, input, change, chooseCustomer };
}
