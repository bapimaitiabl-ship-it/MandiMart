# MandiMart

A responsive grocery storefront and shop management system for Nashik, Maharashtra. The Python application serves the frontend, maintains the SQLite database, streams live order updates, and generates GST invoice PDFs. Fonts and grocery images are included in the archive.

## Run locally

Use Python 3.11 or later. From the extracted mandimart directory, run:

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

On Windows, activate the environment with `.venv\Scripts\activate`. Open **http://localhost:3000**. The first launch seeds 112 products across nine categories, one owner, three employees, and two offers. Subsequent launches reuse the database in `data/mandi.sqlite3`. Set `MANDI_DB` to choose a different database path or `PORT` to choose a port.

## Sign in

Select **Sign in**, choose the account role, and enter a mobile number. All roles use the universal testing OTP **123456**. A new customer supplies their name when verifying their number.

| Role | Name | Mobile number |
| --- | --- | --- |
| Owner | Anita Deshmukh | 9000000000 |
| Employee | Ravi Patil | 9000000001 |
| Employee | Meera Joshi | 9000000002 |
| Employee | Om Shinde | 9000000003 |
| Customer | Register on first sign-in | Any unused valid Indian mobile |

Open the signed-in name in the header for delivery and billing addresses and **Change password**. Passwords are salted and hashed. Setting a password enables a password check in the sign-in flow. OTP verification remains available to every demo account.

## Shop and fulfill an order

1. Search, filter, save groceries, and add items by pack quantity. A cart persists in the current browser.
2. Choose home delivery or pickup. Enter addresses manually or use browser geolocation with OpenStreetMap reverse geocoding. Location access requires HTTPS or localhost and permission from the browser.
3. Select a payment method and review the server-calculated total. Retail prices include GST. The demo delivery fee is ₹25, waived for pickup or baskets of ₹499 or more after discounts.
4. Follow the order in **My orders**. In a separate browser session, sign in as a staff member and open **Dashboard → Orders**. Assign an employee to packing or delivery, modify the basket before packing, and advance the status. Customer views update through server-sent events.
5. View, print, or download the PDF from the order. UPI and bank-transfer demo confirmations issue invoices at checkout. Staff can record cash at the store. COD collection and invoicing occur together when staff confirm delivery. After a paid order changes, staff record any outstanding receipt or refund before issuing the revised bill.

The sample shop address is Shop 4, College Road, Nashik, Maharashtra 422005. Invoices carry the requested demo GSTIN **17AABBC1234P1Z7**, snapshot item prices, HSN, CGST and SGST, discounts, payment details, and both addresses. Product tax classifications, prices, stock, and images are illustrative seed data.

## Offers and bulk pricing

- **WELCOME10** gives 10% off a qualifying basket of ₹199 or more.
- The seeded harvest offer discounts Spices & Masala by 5%.
- Ten or more packs of the same product trigger its wholesaler price. Staff can also tag a customer for wholesale rates at any quantity.
- Pricing applies wholesale rates first, then the strongest eligible festival offer per line, followed by the promo code. Eligible discounts are allocated per line before calculating inclusive GST. Staff can create storewide or category-specific campaigns, set minimum spend, and retire offers.

## Store operations

Employees and owners can manage orders, create phone or walk-in customers, place orders on their behalf, edit inventory, and manage offers. The owner can create, edit, and deactivate employees. Orders retain item snapshots when a product is removed from the catalog. Stock reservations, item adjustments, payment entries, and audit records are committed in database transactions.

Owner reports use India Standard Time. Select a date and a day, Monday–Sunday week, month, calendar year, or April–March financial year. Revenue reflects recorded receipts and refunds. Order count uses the order creation date. An append-only audit table records user IDs, timestamps, and action details. SQLite triggers reject updates and deletions to audit entries. The application has no API for altering audit history.

## Payment configuration

The default preview simulates successful UPI and bank transfers when the shopper enters a test reference and confirms the demo payment. It never contacts a bank or moves funds.

For a shop-operated receipt-verification flow, set the following environment variables before launching the server. Configure only the payment modes you want to use with merchant details.

| Variable | Purpose |
| --- | --- |
| MANDI_PAYEE_NAME | Merchant name displayed at checkout |
| MANDI_UPI_ID | Merchant VPA. Enables a UPI app link carrying the quoted amount |
| MANDI_BANK_ACCOUNT | Receiving bank account number |
| MANDI_BANK_IFSC | Receiving bank IFSC. Requires the account number |

A configured mode displays merchant instructions and accepts a transfer reference. The order starts unpaid. Staff check their bank or UPI records, match the reference and amount, and select **Record payment**. This records the receipt and generates the invoice. Automatic bank settlement and gateway webhooks require a payment-provider integration.

The universal OTP and sample GSTIN are intended for testing. A production deployment needs an SMS OTP provider, verified merchant and tax information, HTTPS, and database backups.
# mandimart
