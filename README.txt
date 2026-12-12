ABI MART — Cloudflare D1 upgrade package

WHAT IS INCLUDED
- public/index.html: refreshed mobile-friendly shop with category filters, search, cart and WhatsApp checkout.
- src/worker.js: API for products, admin product management and order storage.
- schema.sql: reference schema only.
- wrangler.toml: deployment configuration template.

IMPORTANT EXISTING DATABASE NOTE
Your screenshots show an existing D1 database named `abi-mart-db` with `products`, `orders`, and `order_items` tables.
This package is designed to use that existing database. Do NOT create a new database and do NOT run schema.sql blindly.
Before deploying, verify the exact column names in the existing tables. The Worker expects:
products: id, name, category, description, price, offer_price, stock, image_url, active, created_at, updated_at
orders: id, customer_name, phone, address, payment_method, order_status, created_at
order_items: id, order_id, product_id, product_name, quantity, unit_price

CLOUDFLARE SETUP
1. Download and extract this ZIP.
2. In Cloudflare, open Workers & Pages > abi-mart.
3. Deploy the project using the included Worker and public folder (Wrangler deployment is easiest).
4. In wrangler.toml, replace YOUR_EXISTING_D1_DATABASE_ID with the database ID for the existing `abi-mart-db`.
5. Ensure the D1 binding name is exactly `DB`.
6. Add a Worker secret named ABI_ADMIN_TOKEN. Use a long, random secret that you do not share publicly.
7. Visit the website. Press Admin and enter the same secret to add/edit/delete products.

WRANGLER DEPLOYMENT
Install Wrangler and run from the extracted project folder:
  npx wrangler secret put ABI_ADMIN_TOKEN
  npx wrangler deploy

PRODUCT PHOTOS
The admin form accepts a publicly accessible image URL. The D1 table stores that URL.
Direct image-file uploads need an R2 bucket or Cloudflare Images configuration; this package does not create or configure one.

ORDER FLOW
- Checkout saves the order and order items to the existing D1 database.
- Stock is reduced when the order is saved.
- WhatsApp opens with the order details for confirmation.
- Delivery charges and payment confirmation remain manual.

SECURITY
- Admin API calls require the server-side ABI_ADMIN_TOKEN secret.
- Never put the secret in the Worker source code or publish it in the frontend.
- Use HTTPS and keep the admin token private.

If the existing database columns differ from the expected list above, adjust the Worker SQL to match the real schema before deployment.
