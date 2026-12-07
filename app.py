import asyncio
import hashlib
import hmac
import json
import math
import threading
from functools import lru_cache
from urllib.request import Request as GeoRequest, urlopen
import os
import re
import secrets
import sqlite3
import time
from calendar import monthrange
from contextlib import contextmanager
from datetime import date, datetime, time as day_time, timedelta, timezone
from io import BytesIO
from pathlib import Path
from zoneinfo import ZoneInfo
from xml.sax.saxutils import escape

from fastapi import Body, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer
from seed import CATEGORIES, seed

ROOT = Path(__file__).resolve().parent
DB = Path(os.getenv("MANDI_DB", ROOT / "data" / "mandi.sqlite3"))
IST = ZoneInfo("Asia/Kolkata")
STORE = "MandiMart, Shop 4, College Road, Nashik, Maharashtra 422005"
GSTIN = "17AABBC1234P1Z7"
MODES = ["UPI", "Bank Transfer", "Cash on Delivery", "Cash at store"]
ROLES = ("Owner", "Employee", "Customer")


# Merchant destination details are public checkout information. A reference
# supplied by a customer is always verified by staff before recording receipt.
def payment_destinations():
    destinations = {}
    payee = os.getenv("MANDI_PAYEE_NAME", "MandiMart").strip()
    vpa = os.getenv("MANDI_UPI_ID", "").strip()
    if vpa:
        destinations["UPI"] = {"payee": payee, "vpa": vpa}
    account = os.getenv("MANDI_BANK_ACCOUNT", "").strip()
    ifsc = os.getenv("MANDI_BANK_IFSC", "").strip()
    if account and ifsc:
        destinations["Bank Transfer"] = {
            "payee": payee,
            "account": account,
            "ifsc": ifsc,
        }
    return destinations


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def fail(msg, code=400):
    raise HTTPException(code, msg)


def string(v, maxlen=300):
    return str(v or "").strip()[:maxlen]


def integer(v, low, high, label):
    try:
        n = int(str(v))
        if not low <= n <= high:
            raise ValueError
        return n
    except (ValueError, TypeError):
        fail("Enter a valid " + label + ".")


def mobile(v):
    n = re.sub(r"[\s-]", "", string(v))
    n = n.removeprefix("+91")
    if not re.fullmatch(r"[6-9]\d{9}", n):
        fail("Enter a valid 10-digit Indian mobile number.")
    return n


def required(v, label):
    s = string(v)
    if not s:
        fail("Enter " + label + ".")
    return s


@contextmanager
def database(write=False):
    con = sqlite3.connect(DB, timeout=12)
    con.row_factory = sqlite3.Row
    con.execute("pragma foreign_keys=ON")
    try:
        if write:
            con.execute("begin immediate")
        yield con
        con.commit()
    except:
        con.rollback()
        raise
    finally:
        con.close()


def audit(db, u, action, detail):
    db.execute(
        "insert into audit(ts,actor,action,detail) values(?,?,?,?)",
        (now(), u, action, json.dumps(detail, ensure_ascii=False)),
    )


def allrows(db, q, args=()):
    return [dict(r) for r in db.execute(q, args)]


def one(db, q, args=()):
    r = db.execute(q, args).fetchone()
    if not r:
        fail("Record not found.", 404)
    return dict(r)


def init():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with database() as db:
        db.executescript("""
        pragma journal_mode=WAL;
        create table if not exists users(id integer primary key,name text,mobile text unique not null,role text not null,delivery text default '',billing text default '',same_address integer default 1,wholesaler integer default 0,active integer default 1,password text default '');
        create table if not exists sessions(token text primary key,uid integer references users,expires real);
        create table if not exists challenges(token text primary key,mobile text,role text,expires real,attempts integer default 0);
        create table if not exists products(id integer primary key,name text,category text,unit text,mrp integer,price integer,wholesale integer,gst integer,stock integer,image text,hsn text,active integer default 1);
        create table if not exists offers(id integer primary key,kind text,name text,code text,percent integer,category text,minimum integer,active integer default 1);
        create unique index if not exists uniquecode on offers(code) where kind='Promo' and active=1;
        create table if not exists orders(id integer primary key,uid integer references users,created text,status text,fulfillment text,payment text,reference text,paid integer,invoice text,issued text,name text,mobile text,delivery text,billing text,details text,total integer,promo text,assigned integer references users,task text default '',handled integer references users,request_key text unique);
        create table if not exists events(id integer primary key,oid integer references orders,ts text,status text,actor integer references users);
        create table if not exists ledger(id integer primary key,oid integer references orders,ts text,mode text,amount integer,actor integer references users);
        create table if not exists audit(id integer primary key,ts text,actor integer,action text,detail text);
        create trigger if not exists no_audit_update before update on audit begin select raise(abort,'Immutable audit entry'); end;
        create trigger if not exists no_audit_delete before delete on audit begin select raise(abort,'Immutable audit entry'); end;
        """)
        seed(db)


init()
app = FastAPI(docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.middleware("http")
async def headers(req, call):
    if (
        req.method not in ("GET", "HEAD", "OPTIONS")
        and req.headers.get("sec-fetch-site") == "cross-site"
    ):
        return Response("Cross-origin request blocked", 403)
    res = await call(req)
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Referrer-Policy"] = "same-origin"
    if req.url.path.startswith("/api"):
        res.headers["Cache-Control"] = "no-store"
    return res


def user(db, req, roles=None, optional=False):
    token = req.cookies.get("mandi_session", "")
    r = db.execute(
        "select u.* from sessions s join users u on u.id=s.uid where s.token=? and expires>? and u.active=1",
        (hashlib.sha256(token.encode()).hexdigest(), time.time()),
    ).fetchone()
    if not r:
        if optional:
            return None
        fail("Sign in to continue.", 401)
    if roles and r["role"] not in roles:
        fail("This page requires a different store role.", 403)
    return dict(r)


def safe(u):
    return {k: v for k, v in u.items() if k != "password"} | {
        "has_password": bool(u.get("password"))
    }


def passhash(p, salt):
    return hashlib.pbkdf2_hmac("sha256", p.encode(), salt.encode(), 180000).hex()


def checkpass(p, s):
    if not s:
        return False
    salt, digest = s.split("$")
    return hmac.compare_digest(passhash(p, salt), digest)


@app.get("/")
def home():
    return FileResponse(ROOT / "static" / "index.html")


@app.get("/api/store")
def catalog(req: Request):
    with database() as db:
        u = user(db, req, optional=True)
        return {
            "products": allrows(
                db, "select * from products where active=1 order by id"
            ),
            "categories": [{"name": c[0], "image": c[1]} for c in CATEGORIES],
            "offers": allrows(db, "select * from offers where active=1"),
            "user": safe(u) if u else None,
            "location": STORE,
            "payment_destinations": payment_destinations(),
        }


@app.post("/api/auth/start")
def start(d: dict):
    n = mobile(d.get("mobile"))
    role = d.get("role")
    if role not in ROLES:
        fail("Select a login role.")
    with database(True) as db:
        r = db.execute("select * from users where mobile=?", (n,)).fetchone()
        if (r and (r["role"] != role or not r["active"])) or (
            not r and role != "Customer"
        ):
            fail("Use the mobile number registered for this role.")
        if d.get("password") and (
            not r or not checkpass(string(d["password"]), r["password"])
        ):
            fail("Incorrect password.")
        t = secrets.token_urlsafe(25)
        db.execute("delete from challenges where expires<?", (time.time(),))
        db.execute(
            "insert into challenges(token,mobile,role,expires) values(?,?,?,?)",
            (t, n, role, time.time() + 300),
        )
        return {"challenge": t, "new": not bool(r)}


@app.post("/api/auth/verify")
def verify(d: dict, res: Response):
    with database(True) as db:
        c = one(
            db, "select * from challenges where token=?", (string(d.get("challenge")),)
        )
        if c["expires"] < time.time() or c["attempts"] >= 6:
            fail("Code expired. Request a new code.")
        if string(d.get("otp")) != "123456":
            db.execute(
                "update challenges set attempts=attempts+1 where token=?", (c["token"],)
            )
            db.commit()
            fail("Incorrect demo code.")
        r = db.execute("select * from users where mobile=?", (c["mobile"],)).fetchone()
        if not r and c["role"] == "Customer":
            uid = db.execute(
                "insert into users(name,mobile,role) values(?,?,'Customer')",
                (required(d.get("name"), "your name"), c["mobile"]),
            ).lastrowid
            audit(db, uid, "Customer registered", {"user": uid})
            r = db.execute("select * from users where id=?", (uid,)).fetchone()
        if not r or not r["active"] or r["role"] != c["role"]:
            fail("Account unavailable.", 403)
        t = secrets.token_urlsafe(32)
        db.execute(
            "insert into sessions values(?,?,?)",
            (hashlib.sha256(t.encode()).hexdigest(), r["id"], time.time() + 86400 * 7),
        )
        db.execute("delete from challenges where token=?", (c["token"],))
        audit(db, r["id"], "Signed in", {"role": r["role"]})
        res.set_cookie(
            "mandi_session", t, httponly=True, samesite="lax", max_age=604800
        )
        return safe(dict(r))


@app.post("/api/logout")
def logout(req: Request, res: Response):
    with database(True) as db:
        db.execute(
            "delete from sessions where token=?",
            (
                hashlib.sha256(
                    req.cookies.get("mandi_session", "").encode()
                ).hexdigest(),
            ),
        )
    res.delete_cookie("mandi_session")
    return {"ok": True}


@app.post("/api/profile")
def profile(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req)
        name = required(d.get("name"), "your name")
        dl = string(d.get("delivery"))
        same = int(bool(d.get("same_address")))
        bl = dl if same else string(d.get("billing"))
        db.execute(
            "update users set name=?,delivery=?,billing=?,same_address=? where id=?",
            (name, dl, bl, same, u["id"]),
        )
        audit(db, u["id"], "Profile updated", {"user": u["id"]})
        return safe(one(db, "select * from users where id=?", (u["id"],)))


@app.post("/api/password")
def password(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req)
        p = string(d.get("password"), 128)
        if len(p) < 8:
            fail("Use at least 8 characters.")
        if u["password"] and not checkpass(string(d.get("current")), u["password"]):
            fail("Current password is incorrect.")
        salt = secrets.token_hex(16)
        db.execute(
            "update users set password=? where id=?",
            (salt + "$" + passhash(p, salt), u["id"]),
        )
        db.execute(
            "delete from sessions where uid=? and token<>?",
            (
                u["id"],
                hashlib.sha256(req.cookies["mandi_session"].encode()).hexdigest(),
            ),
        )
        audit(db, u["id"], "Password changed", {})
        return {"ok": True}


def quote(db, d, u, old=None, allow_lapsed_promo=False):
    items = d.get("items")
    if not isinstance(items, dict) or not 1 <= len(items) <= 250:
        fail("Add at least one item to your cart.")
    fulfill = d.get("fulfillment", "Home Delivery")
    if fulfill not in ("Home Delivery", "Store Pickup"):
        fail("Select a fulfillment mode.")
    offers = allrows(db, "select * from offers where active=1")
    code = string(d.get("promo")).upper()
    promo = next(
        (o for o in offers if o["kind"] == "Promo" and o["code"] == code), None
    )
    if code and not promo and not allow_lapsed_promo:
        fail("That promo code is unavailable.")
    lines = []
    goods = 0
    for key, n in items.items():
        pid = integer(key, 1, 99999999, "item")
        n = integer(n, 1, 9999, "quantity")
        p = one(db, "select * from products where id=?", (pid,))
        reserved = (old or {}).get(pid, 0)
        if (not p["active"] and n > reserved) or n > p["stock"] + reserved:
            fail("Insufficient stock for " + p["name"] + ".")
        bulk = bool((u and u["wholesaler"]) or n >= 10)
        rate = p["wholesale"] if bulk else p["price"]
        lines.append(
            {
                "id": pid,
                "name": p["name"],
                "unit": p["unit"],
                "hsn": p["hsn"],
                "qty": n,
                "gst": p["gst"],
                "mrp": p["mrp"],
                "retail": p["price"],
                "rate": rate,
                "bulk": bulk,
                "festival": 0,
                "amount": rate * n,
                "category": p["category"],
            }
        )
    # Apply the strongest eligible festival rate to each item. Offers may cover
    # a whole basket or the combined value of all lines from one category.
    festival_rates = {}
    for offer in offers:
        if offer["kind"] != "Festival":
            continue
        scope = offer["category"]
        spend = sum(l["amount"] for l in lines if scope in ("", l["category"]))
        if spend >= offer["minimum"]:
            festival_rates[scope] = max(festival_rates.get(scope, 0), offer["percent"])
    for line in lines:
        rate = max(festival_rates.get("", 0), festival_rates.get(line["category"], 0))
        line["festival"] = (line["amount"] * rate + 50) // 100
        line["amount"] -= line["festival"]
        goods += line["amount"]
    if promo and goods < promo["minimum"]:
        if allow_lapsed_promo:
            promo = None
        else:
            fail("This code requires a basket of ₹" + str(promo["minimum"] / 100) + ".")
    eligible = [l for l in lines if promo and promo["category"] in ("", l["category"])]
    if promo and not eligible:
        if allow_lapsed_promo:
            promo = None
        else:
            fail("This code does not cover these items.")
    for l in lines:
        l["promo_discount"] = (
            (l["amount"] * promo["percent"] + 50) // 100 if l in eligible else 0
        )
        l["amount"] -= l["promo_discount"]
        l["tax"] = round(l["amount"] * l["gst"] / (100 + l["gst"]))
    goods = sum(l["amount"] for l in lines)
    fee = 0 if fulfill == "Store Pickup" or goods >= 49900 else 2500
    return {
        "promo_code": promo["code"] if promo else "",
        "lines": lines,
        "subtotal": sum(l["mrp"] * l["qty"] for l in lines),
        "savings": sum(l["mrp"] * l["qty"] for l in lines) - goods,
        "festival": sum(l["festival"] for l in lines),
        "promo_discount": sum(l["promo_discount"] for l in lines),
        "bulk_discount": sum((l["retail"] - l["rate"]) * l["qty"] for l in lines),
        "tax": sum(l["tax"] for l in lines),
        "fee": fee,
        "goods": goods,
        "total": goods + fee,
    }


def target(db, u, d):
    if d.get("customer_id") and u["role"] != "Customer":
        return one(
            db,
            "select * from users where id=? and role='Customer' and active=1",
            (d["customer_id"],),
        )
    return u


@app.post("/api/quote")
def calculate(req: Request, d: dict):
    with database() as db:
        u = user(db, req, optional=True)
        return quote(db, d, target(db, u, d) if u else None)


def payment(db, oid, actor, mode, amount):
    db.execute(
        "insert into ledger(oid,ts,mode,amount,actor) values(?,?,?,?,?)",
        (oid, now(), mode, amount, actor),
    )
    audit(
        db,
        actor,
        "Payment recorded",
        {"order": oid, "amount_paise": amount, "mode": mode},
    )


def issue(db, oid):
    db.execute(
        "update orders set invoice=coalesce(invoice,?),issued=coalesce(issued,?) where id=?",
        (f"MM-{datetime.now(IST).year}-{oid:06d}", now(), oid),
    )


def event(db, oid, status, uid):
    db.execute(
        "insert into events(oid,ts,status,actor) values(?,?,?,?)",
        (oid, now(), status, uid),
    )


@app.post("/api/orders")
def create(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req)
        customer = target(db, u, d)
        if customer["role"] != "Customer":
            fail("Choose a customer for this order.")
        key = required(d.get("request_key"), "a checkout reference")
        old = db.execute(
            "select id,uid from orders where request_key=?", (key,)
        ).fetchone()
        if old and old["uid"] == customer["id"]:
            return {"id": old["id"]}
        if old:
            fail("Checkout reference already used.")
        q = quote(db, d, customer)
        mode = d.get("payment")
        f = d.get("fulfillment")
        if d.get("expected_total") is not None and d["expected_total"] != q["total"]:
            fail(
                "Prices changed. Refresh the order summary before placing your order.",
                409,
            )
        if (
            mode not in MODES
            or (mode == "Cash at store" and f != "Store Pickup")
            or (mode == "Cash on Delivery" and f != "Home Delivery")
        ):
            fail("Choose a compatible payment mode.")
        dl = (
            required(d.get("delivery"), "a delivery address")
            if f == "Home Delivery"
            else STORE
        )
        same = bool(d.get("same_address"))
        bl = dl if same else required(d.get("billing"), "a billing address")
        online = mode in ("UPI", "Bank Transfer")
        demo_paid = online and mode not in payment_destinations()
        ref = required(d.get("reference"), "a payment reference") if online else ""
        if demo_paid and not d.get("simulate"):
            fail("Confirm the demo payment.")
        oid = db.execute(
            "insert into orders(uid,created,status,fulfillment,payment,reference,paid,name,mobile,delivery,billing,details,total,promo,request_key) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                customer["id"],
                now(),
                "Order Placed",
                f,
                mode,
                ref,
                q["total"] if demo_paid else 0,
                customer["name"],
                customer["mobile"],
                dl,
                bl,
                json.dumps(q),
                q["total"],
                string(d.get("promo")).upper(),
                key,
            ),
        ).lastrowid
        for l in q["lines"]:
            db.execute(
                "update products set stock=stock-? where id=?", (l["qty"], l["id"])
            )
        event(db, oid, "Order Placed", u["id"])
        audit(
            db,
            u["id"],
            "Order created",
            {
                "order": oid,
                "customer": customer["id"],
                "items": d["items"],
                "total_paise": q["total"],
            },
        )
        if q["savings"]:
            audit(
                db,
                u["id"],
                "Discounts applied",
                {
                    "order": oid,
                    "savings_paise": q["savings"],
                    "promo": d.get("promo", ""),
                    "festival_paise": q["festival"],
                    "wholesale_paise": q["bulk_discount"],
                },
            )
        if demo_paid:
            payment(db, oid, u["id"], mode, q["total"])
            issue(db, oid)
        return {"id": oid}


def orderrows(db, u):
    rows = allrows(
        db,
        "select o.*,a.name assigned_name,h.name handled_name from orders o left join users a on a.id=o.assigned left join users h on h.id=o.handled "
        + ("where o.uid=? " if u["role"] == "Customer" else "")
        + "order by o.id desc",
        (u["id"],) if u["role"] == "Customer" else (),
    )
    for r in rows:
        r["details"] = json.loads(r["details"])
        r["events"] = allrows(
            db,
            "select e.ts,e.status,u.name from events e join users u on u.id=e.actor where e.oid=? order by e.id",
            (r["id"],),
        )
        r.pop("request_key")
    return rows


@app.get("/api/orders")
def orders(req: Request):
    with database() as db:
        return orderrows(db, user(db, req))


@app.post("/api/orders/{oid}/{action}")
def updateorder(oid: int, action: str, req: Request, d: dict = Body(default={})):
    with database(True) as db:
        u = user(db, req, ROLES[:2])
        uid = u["id"]
        o = one(db, "select * from orders where id=?", (oid,))
        q = json.loads(o["details"])
        if action == "items":
            if o["status"] not in ("Order Placed", "Confirmed/Modified"):
                fail("Packing has started. Items are locked.")
            old = {l["id"]: l["qty"] for l in q["lines"]}
            if "original" in d and d["original"] != {str(k): v for k, v in old.items()}:
                fail(
                    "Another staff member changed these items. Reopen the order to see their changes.",
                    409,
                )
            q = quote(
                db,
                {
                    "items": d.get("items"),
                    "promo": o["promo"],
                    "fulfillment": o["fulfillment"],
                },
                one(db, "select * from users where id=?", (o["uid"],)),
                old,
                allow_lapsed_promo=True,
            )
            new = {l["id"]: l["qty"] for l in q["lines"]}
            for pid in old.keys() | new.keys():
                db.execute(
                    "update products set stock=stock+? where id=?",
                    (old.get(pid, 0) - new.get(pid, 0), pid),
                )
            db.execute(
                "update orders set details=?,total=?,promo=?,status='Confirmed/Modified',handled=? where id=?",
                (json.dumps(q), q["total"], q["promo_code"], uid, oid),
            )
            event(db, oid, "Confirmed/Modified", uid)
            audit(
                db,
                uid,
                "Order items modified",
                {
                    "order": oid,
                    "before": old,
                    "after": new,
                    "total_paise": q["total"],
                    "discounts_paise": q["savings"],
                },
            )
        elif action == "assign":
            if o["status"] == "Delivered":
                fail("Order already delivered.")
            eid = integer(d.get("employee"), 1, 9999999, "employee")
            one(
                db,
                "select id from users where id=? and active=1 and role='Employee'",
                (eid,),
            )
            task = d.get("task")
            if task not in ("Packing", "Delivery"):
                fail("Choose a task.")
            db.execute(
                "update orders set assigned=?,task=? where id=?", (eid, task, oid)
            )
            audit(
                db, uid, "Task assigned", {"order": oid, "employee": eid, "task": task}
            )
        elif action == "pay":
            delta = o["total"] - o["paid"]
            if not delta:
                fail("Payment already settled.")
            if o["payment"] == "Cash on Delivery" and o["status"] != "Delivered":
                fail("COD is collected on delivery.")
            payment(db, oid, uid, o["payment"], delta)
            db.execute("update orders set paid=? where id=?", (o["total"], oid))
            issue(db, oid)
        elif action == "status":
            flow = [
                "Order Placed",
                "Confirmed/Modified",
                "Packing",
                (
                    "Ready for Pickup"
                    if o["fulfillment"] == "Store Pickup"
                    else "Out for Delivery"
                ),
                "Delivered",
            ]
            idx = flow.index(o["status"])
            if idx == len(flow) - 1 or d.get("status") != flow[idx + 1]:
                fail("Order status has changed. Refresh and try again.", 409)
            status = flow[idx + 1]
            if status == "Delivered" and o["paid"] != o["total"]:
                if o["payment"] not in ("Cash on Delivery", "Cash at store"):
                    fail("Settle the payment adjustment first.")
                payment(db, oid, uid, o["payment"], o["total"] - o["paid"])
                db.execute("update orders set paid=total where id=?", (oid,))
                issue(db, oid)
            db.execute(
                "update orders set status=?,handled=? where id=?", (status, uid, oid)
            )
            event(db, oid, status, uid)
            audit(db, uid, "Status updated", {"order": oid, "status": status})
        else:
            fail("Unknown action.", 404)
        return {"ok": True}


@app.get("/api/team")
def team(req: Request):
    with database() as db:
        user(db, req, ROLES[:2])
        return allrows(
            db,
            "select id,name,mobile,role,active,wholesaler,delivery,billing,same_address from users where role in ('Customer','Employee') order by name",
        )


@app.post("/api/team")
def manageuser(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req, ROLES[:2])
        role = d.get("role")
        uid = d.get("id")
        if role not in ("Employee", "Customer") or (
            role == "Employee" and u["role"] != "Owner"
        ):
            fail("Owner access required.", 403)
        name = required(d.get("name"), "a name")
        num = mobile(d.get("mobile"))
        wholesale = int(role == "Customer" and bool(d.get("wholesaler")))
        active = int(bool(d.get("active", True)))
        if uid:
            old = one(db, "select * from users where id=?", (uid,))
            if old["role"] != role:
                fail("Account role cannot be reassigned.")
        dup = db.execute("select id from users where mobile=?", (num,)).fetchone()
        if dup and dup["id"] != uid:
            fail("This mobile number already has an account.")
        if uid:
            db.execute(
                "update users set name=?,mobile=?,active=?,wholesaler=?,delivery=? where id=?",
                (name, num, active, wholesale, string(d.get("delivery")), uid),
            )
            if not active or old["mobile"] != num:
                db.execute("delete from sessions where uid=?", (uid,))
        else:
            uid = db.execute(
                "insert into users(name,mobile,role,wholesaler,delivery) values(?,?,?,?,?)",
                (name, num, role, wholesale, string(d.get("delivery"))),
            ).lastrowid
        audit(
            db,
            u["id"],
            role + " account saved",
            {"user": uid, "active": active, "wholesaler": wholesale},
        )
        return {"id": uid}


@app.post("/api/inventory")
def inventory(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req, ROLES[:2])
        pid = d.get("id")
        cat = d.get("category")
        if pid:
            original = one(db, "select * from products where id=? and active=1", (pid,))
            if "original_stock" in d and original["stock"] != d["original_stock"]:
                fail(
                    "Stock changed while editing. Reopen the product to use its current stock.",
                    409,
                )
        if d.get("delete"):
            db.execute("update products set active=0 where id=?", (pid,))
            audit(db, u["id"], "Product deleted", {"product": pid})
            return {"ok": True}
        if cat not in [c[0] for c in CATEGORIES]:
            fail("Choose a category.")
        name = required(d.get("name"), "a product name")
        unit = required(d.get("unit"), "a pack size")
        prices = [
            integer(d.get(k), 1, 100000000, k + " price")
            for k in ("mrp", "price", "wholesale")
        ]
        if sorted(prices, reverse=True) != prices:
            fail(
                "Wholesale price must be at or below selling price, and selling price at or below MRP."
            )
        gst = integer(d.get("gst"), 0, 30, "GST rate")
        stock = integer(d.get("stock"), 0, 999999, "stock quantity")
        hsn = required(d.get("hsn"), "an HSN code")
        if not re.fullmatch(r"\d{4,8}", hsn):
            fail("Use a 4–8 digit HSN code.")
        img = next(c[1] for c in CATEGORIES if c[0] == cat)
        if pid and not d.get("reset_image"):
            img = one(db, "select image from products where id=?", (pid,))["image"]
        values = (name, cat, unit, *prices, gst, stock, img, hsn)
        if pid:
            db.execute(
                "update products set name=?,category=?,unit=?,mrp=?,price=?,wholesale=?,gst=?,stock=?,image=?,hsn=? where id=?",
                values + (pid,),
            )
        else:
            pid = db.execute(
                "insert into products(name,category,unit,mrp,price,wholesale,gst,stock,image,hsn) values(?,?,?,?,?,?,?,?,?,?)",
                values,
            ).lastrowid
        audit(
            db,
            u["id"],
            "Inventory saved",
            {"product": pid, "name": name, "stock": stock, "price_paise": prices[1]},
        )
        return {"id": pid}


@app.post("/api/offers")
def offer(req: Request, d: dict):
    with database(True) as db:
        u = user(db, req, ROLES[:2])
        oid = d.get("id")
        if oid:
            one(db, "select * from offers where id=? and active=1", (oid,))
        if d.get("delete"):
            db.execute("update offers set active=0 where id=?", (oid,))
            audit(db, u["id"], "Offer retired", {"offer": oid})
            return {"ok": True}
        kind = d.get("kind")
        cat = string(d.get("category"))
        if kind not in ("Promo", "Festival") or cat not in [
            "",
            *[c[0] for c in CATEGORIES],
        ]:
            fail("Choose an offer type and category.")
        code = (
            required(d.get("code"), "a promo code").upper() if kind == "Promo" else ""
        )
        if code and not re.fullmatch("[A-Z0-9_-]{2,24}", code):
            fail("Use a code of 2–24 letters or numbers.")
        values = (
            kind,
            required(d.get("name"), "an offer name"),
            code,
            integer(d.get("percent"), 1, 90, "discount percentage"),
            cat,
            integer(d.get("minimum", 0), 0, 99999999, "minimum spend"),
        )
        try:
            if oid:
                db.execute(
                    "update offers set kind=?,name=?,code=?,percent=?,category=?,minimum=? where id=?",
                    values + (oid,),
                )
            else:
                oid = db.execute(
                    "insert into offers(kind,name,code,percent,category,minimum) values(?,?,?,?,?,?)",
                    values,
                ).lastrowid
        except sqlite3.IntegrityError:
            fail("This promo code already exists.")
        audit(
            db,
            u["id"],
            "Offer saved",
            {"offer": oid, "percent": values[3], "code": code},
        )
        return {"id": oid}


@app.get("/api/reports")
def reports(req: Request, period: str = "Day", anchor: str = ""):
    with database() as db:
        user(db, req, ("Owner",))
        try:
            d = date.fromisoformat(anchor) if anchor else datetime.now(IST).date()
        except ValueError:
            fail("Invalid report date.")
        if period == "Day":
            start = d
            end = d + timedelta(days=1)
        elif period == "Weekly":
            start = d - timedelta(days=d.weekday())
            end = start + timedelta(days=7)
        elif period == "Monthly":
            start = d.replace(day=1)
            end = start + timedelta(days=monthrange(d.year, d.month)[1])
        elif period == "Calendar Year":
            start = date(d.year, 1, 1)
            end = date(d.year + 1, 1, 1)
        elif period == "Financial Year":
            y = d.year - int(d.month < 4)
            start = date(y, 4, 1)
            end = date(y + 1, 4, 1)
        else:
            fail("Invalid report period.")
        bounds = tuple(
            datetime.combine(v, day_time(), IST)
            .astimezone(timezone.utc)
            .isoformat(timespec="milliseconds")
            for v in (start, end)
        )
        count = db.execute(
            "select count(*) from orders where created>=? and created<?", bounds
        ).fetchone()[0]
        rows = allrows(
            db,
            "select mode,sum(amount) amount,count(*) transactions from ledger where ts>=? and ts<? group by mode",
            bounds,
        )
        return {
            "count": count,
            "revenue": sum(r["amount"] for r in rows),
            "payments": rows,
            "start": start,
            "end": end - timedelta(days=1),
        }


@app.get("/api/audit")
def auditlist(req: Request, page: int = 1):
    with database() as db:
        user(db, req, ("Owner",))
        return {
            "entries": allrows(
                db,
                "select a.*,u.name from audit a left join users u on u.id=a.actor order by a.id desc limit 50 offset ?",
                (max(0, page - 1) * 50,),
            ),
            "count": db.execute("select count(*) from audit").fetchone()[0],
        }


@app.get("/api/live")
async def live(req: Request):
    with database() as db:
        u = user(db, req)

    async def stream():
        version = None
        while not await req.is_disconnected():
            with database() as db:
                if not user(db, req, optional=True):
                    break
                current = db.execute("select max(id) from audit").fetchone()[0]
            if current != version:
                version = current
                yield "data: refresh\n\n"
            else:
                yield ": heartbeat\n\n"
            await asyncio.sleep(1)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


@app.get("/api/invoice/{oid}")
def invoice(oid: int, req: Request, download: int = 0):
    with database() as db:
        u = user(db, req)
        o = one(db, "select * from orders where id=?", (oid,))
        if u["role"] == "Customer" and u["id"] != o["uid"]:
            fail("Access denied.", 403)
        if not o["invoice"] or o["paid"] != o["total"]:
            fail("Invoice available once payment is settled.", 409)
    q = json.loads(o["details"])
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=(210 * mm, 297 * mm),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=15 * mm,
        bottomMargin=15 * mm,
    )
    sty = getSampleStyleSheet()
    money = lambda n: f"{n/100:,.2f}"
    para = lambda s: Paragraph(escape(str(s)), sty["BodyText"])
    story = [
        Paragraph("MandiMart", sty["Title"]),
        Paragraph("GST TAX INVOICE", sty["Heading2"]),
        para(STORE),
        para("Demo GSTIN " + GSTIN),
        Spacer(1, 9),
        para(
            o["invoice"]
            + "   |   "
            + datetime.fromisoformat(o["issued"])
            .astimezone(IST)
            .strftime("%d %b %Y, %I:%M %p IST")
        ),
        para("Customer: " + o["name"] + "   |   " + o["mobile"]),
        para("Billing: " + o["billing"]),
        para("Delivery / pickup: " + o["delivery"]),
        para(
            "Payment: "
            + o["payment"]
            + "   |   "
            + (o["reference"] or "Cash collected")
        ),
        Spacer(1, 12),
    ]
    rows = [["Item / pack", "HSN", "Qty", "Rate*", "GST %", "CGST", "SGST", "Total*"]]
    for l in q["lines"]:
        rows.append(
            [
                para(l["name"] + " (" + l["unit"] + ")"),
                l["hsn"],
                l["qty"],
                money(l["rate"]),
                l["gst"],
                money(l["tax"] // 2),
                money(l["tax"] - l["tax"] // 2),
                money(l["amount"]),
            ]
        )
    tab = Table(
        rows,
        colWidths=[
            48 * mm,
            15 * mm,
            10 * mm,
            23 * mm,
            16 * mm,
            23 * mm,
            23 * mm,
            27 * mm,
        ],
        repeatRows=1,
    )
    tab.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#174f38")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.lightgrey),
            ]
        )
    )
    story.append(tab)
    retail = q["savings"] - q["festival"] - q["bulk_discount"] - q["promo_discount"]
    for a, b in [
        ("MRP total", q["subtotal"]),
        ("Retail savings", -retail),
        ("Wholesale discount", -q["bulk_discount"]),
        ("Festival discount", -q["festival"]),
        ("Promo discount " + o["promo"], -q["promo_discount"]),
        ("Taxable / exempt goods value", q["goods"] - q["tax"]),
        ("GST included", q["tax"]),
        ("Delivery charge", q["fee"]),
        ("Grand total (INR)", q["total"]),
    ]:
        story.append(para(a + "   " + money(b)))
    story += [
        Spacer(1, 10),
        para("* All prices are in INR and include applicable GST. Demo tax invoice."),
    ]
    doc.build(story)
    return Response(
        buf.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": ("attachment" if download else "inline")
            + f'; filename="{o["invoice"]}.pdf"'
        },
    )


# The public reverse geocoder requires a maximum request rate of one per second.
_geocode_lock = threading.Lock()
_last_geocode = 0.0


@lru_cache(maxsize=256)
def reverse_address(lat, lon):
    global _last_geocode
    with _geocode_lock:
        time.sleep(max(0, 1 - (time.monotonic() - _last_geocode)))
        _last_geocode = time.monotonic()
        url = f"https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={lat}&lon={lon}&accept-language=en"
        try:
            with urlopen(
                GeoRequest(
                    url, headers={"User-Agent": "MandiMart-Nashik-Grocery-Demo/1.0"}
                ),
                timeout=7,
            ) as result:
                address = json.load(result).get("display_name")
        except Exception:
            fail("Address lookup is unavailable. Enter your address manually.", 503)
    if not address:
        fail("No street address found. Enter your address manually.")
    return address


@app.post("/api/location")
def location(req: Request, d: dict):
    with database() as db:
        user(db, req)
    try:
        lat = round(float(d["lat"]), 5)
        lon = round(float(d["lon"]), 5)
    except (KeyError, TypeError, ValueError):
        fail("Invalid coordinates.")
    if (
        not math.isfinite(lat)
        or not math.isfinite(lon)
        or abs(lat) > 90
        or abs(lon) > 180
    ):
        fail("Invalid coordinates.")
    return {"display_name": reverse_address(lat, lon)}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "3000")))
