const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });

function authorized(request, env) {
  const expected = env.ABI_ADMIN_TOKEN;
  const supplied = request.headers.get("Authorization") || "";
  return Boolean(expected && supplied === `Bearer ${expected}`);
}

function cleanProduct(row) {
  return {
    id: row.id, name: row.name, category: row.category || "General",
    description: row.description || "", price: Number(row.price || 0),
    offer_price: row.offer_price == null ? null : Number(row.offer_price),
    stock: Number(row.stock || 0), image_url: row.image_url || "",
    active: Number(row.active ?? 1)
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/api/products" && request.method === "GET") {
        const { results = [] } = await env.DB.prepare(
          "SELECT id, name, category, description, price, offer_price, stock, image_url, active FROM products WHERE active = 1 ORDER BY created_at DESC, id DESC"
        ).all();
        return json({ products: results.map(cleanProduct) });
      }

      if (path === "/api/admin/products" && request.method === "GET") {
        if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401);
        const { results = [] } = await env.DB.prepare(
          "SELECT id, name, category, description, price, offer_price, stock, image_url, active FROM products ORDER BY id DESC"
        ).all();
        return json({ products: results.map(cleanProduct) });
      }

      if (path === "/api/admin/products" && request.method === "POST") {
        if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401);
        const p = await request.json();
        if (!p.name || !Number.isFinite(Number(p.price)) || Number(p.price) <= 0 || !Number.isInteger(Number(p.stock)) || Number(p.stock) < 0)
          return json({ error: "Enter a valid name, price and stock." }, 400);
        const result = await env.DB.prepare(
          "INSERT INTO products (name, category, description, price, offer_price, stock, image_url, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)"
        ).bind(String(p.name).trim(), String(p.category || "General"), String(p.description || ""),
          Number(p.price), p.offer_price == null || p.offer_price === "" ? null : Number(p.offer_price),
          Number(p.stock), String(p.image_url || "")).run();
        return json({ ok: true, id: result.meta.last_row_id });
      }

      const productMatch = path.match(/^\/api\/admin\/products\/(\d+)$/);
      if (productMatch && ["PUT", "DELETE"].includes(request.method)) {
        if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401);
        const id = Number(productMatch[1]);
        if (request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
          return json({ ok: true });
        }
        const p = await request.json();
        if (!p.name || !Number.isFinite(Number(p.price)) || Number(p.price) <= 0 || !Number.isInteger(Number(p.stock)) || Number(p.stock) < 0)
          return json({ error: "Enter a valid name, price and stock." }, 400);
        await env.DB.prepare(
          "UPDATE products SET name = ?, category = ?, description = ?, price = ?, offer_price = ?, stock = ?, image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(String(p.name).trim(), String(p.category || "General"), String(p.description || ""),
          Number(p.price), p.offer_price == null || p.offer_price === "" ? null : Number(p.offer_price),
          Number(p.stock), String(p.image_url || ""), id).run();
        return json({ ok: true });
      }

      if (path === "/api/orders" && request.method === "POST") {
        const body = await request.json();
        const name = String(body.customer_name || "").trim();
        const phone = String(body.phone || "").trim();
        const address = String(body.address || "").trim();
        const payment = String(body.payment_method || "Cash on Delivery");
        const items = Array.isArray(body.items) ? body.items : [];
        if (!name || !phone || !address || !items.length) return json({ error: "Customer details and at least one item are required." }, 400);

        const ids = [...new Set(items.map(x => Number(x.product_id)))];
        if (ids.some(x => !Number.isInteger(x) || x <= 0)) return json({ error: "Invalid product in cart." }, 400);
        const placeholders = ids.map(() => "?").join(",");
        const { results = [] } = await env.DB.prepare(
          `SELECT id, name, price, offer_price, stock, active FROM products WHERE id IN (${placeholders})`
        ).bind(...ids).all();
        const byId = new Map(results.map(p => [Number(p.id), p]));
        const normalized = [];
        for (const item of items) {
          const p = byId.get(Number(item.product_id));
          const qty = Number(item.quantity);
          if (!p || Number(p.active) !== 1 || !Number.isInteger(qty) || qty < 1 || qty > Number(p.stock))
            return json({ error: "A product is unavailable or stock has changed. Please refresh your cart." }, 409);
          normalized.push({ product_id: p.id, product_name: p.name, quantity: qty,
            unit_price: Number(p.offer_price || p.price), stock: Number(p.stock) });
        }

        const orderResult = await env.DB.prepare(
          "INSERT INTO orders (customer_name, phone, address, payment_method, order_status) VALUES (?, ?, ?, ?, 'Pending')"
        ).bind(name, phone, address, payment).run();
        const orderId = orderResult.meta.last_row_id;
        const statements = [];
        for (const item of normalized) {
          statements.push(env.DB.prepare(
            "INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price) VALUES (?, ?, ?, ?, ?)"
          ).bind(orderId, item.product_id, item.product_name, item.quantity, item.unit_price));
          statements.push(env.DB.prepare(
            "UPDATE products SET stock = stock - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND stock >= ?"
          ).bind(item.quantity, item.product_id, item.quantity));
        }
        await env.DB.batch(statements);
        return json({ ok: true, order_id: orderId });
      }

      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: "Server error", detail: env.ENVIRONMENT === "development" ? String(error) : undefined }, 500);
    }
  }
};