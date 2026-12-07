CATEGORIES = [
    ("Fruits & Veggies", "veggies", "Fresh Produce", 0, "0709"),
    ("Grains & Atta", "grains", "Pantry Staples", 5, "1101"),
    ("Dals & Pulses", "pulses", "Pantry Staples", 5, "0713"),
    ("Dairy & Bakery", "dairy", "Fresh Dairy", 5, "0406"),
    ("Oils & Ghee", "oils", "Kitchen Essentials", 5, "1512"),
    ("Spices & Masala", "spices", "Kitchen Essentials", 5, "0910"),
    ("Snacks & Drinks", "snacks", "Snacks & Drinks", 12, "1905"),
    ("Household", "household", "Home Care", 18, "3402"),
    ("Personal Care", "care", "Personal Care", 18, "3304"),
]
# Each entry carries the pack size and tax-inclusive selling price in rupees.
ROWS = [
    """Fresh Nashik Tomatoes|1 kg|32|tomatoes|40|0|0702
Green Bananas|1 kg|50
Red Onions|1 kg|36
Baby Potatoes|1 kg|44
Green Capsicum|500 g|35
Fresh Coriander|100 g|15
Nagpur Oranges|1 kg|95
Nashik Green Grapes|500 g|65
Alphonso Mangoes|1 kg|240
Baby Spinach|250 g|28
Orange Carrots|500 g|30
Fresh Beetroot|500 g|28
English Cucumber|500 g|32
Fresh Ginger|250 g|38""",
    """Aashirvaad Shudh Chakki Atta|5 kg|245|atta|280|5|1101
India Gate Basmati Rice|1 kg|132|rice|160|5|1006
Kolam Rice|5 kg|365
Sona Masoori Rice|1 kg|74
Jowar Flour|1 kg|68
Bajra Flour|1 kg|65
Nachni Flour|500 g|48
Fine Rava|1 kg|60
Thick Poha|1 kg|64
Rice Flour|500 g|34
Besan|500 g|55
Daliya Broken Wheat|500 g|42
Pearl Barley|500 g|70""",
    """Tata Sampann Toor Dal|1 kg|149|toor|185|5|0713
Split Moong Dal|1 kg|130
Chana Dal|1 kg|92
Masoor Dal|1 kg|108
Whole Urad|500 g|80
Kabuli Chana|500 g|75
Kala Chana|1 kg|96
Red Rajma|500 g|90
Matki Beans|500 g|76
Green Moong|500 g|72
White Vatana|500 g|59
Black Eyed Peas|500 g|68""",
    """Amul Taaza Toned Milk|1 L|72|milk|75|0|0401
Amul Salted Butter|100 g|58
Fresh Paneer|200 g|95
Amul Cheese Slices|200 g|138
Plain Curd|400 g|42
Masala Chaas|200 ml|14
Sweet Lassi|250 ml|28
Whole Wheat Bread|400 g|48
Pav Buns|6 pack|32
Multigrain Bread|400 g|55
Plain Khari|200 g|62
Shrikhand Kesar|250 g|85""",
    """Fortune Sunlite Sunflower Oil|1 L|135|oil|160|5|1512
Filtered Groundnut Oil|1 L|185
Cold Pressed Sesame Oil|500 ml|185
Fortune Soyabean Oil|1 L|122
Mustard Oil|1 L|149
Coconut Oil|500 ml|120
Rice Bran Oil|1 L|142
Amul Pure Ghee|500 ml|325
Cow Ghee|200 ml|175
Groundnut Oil Tin|5 L|890
Sunflower Oil Jar|5 L|650
Virgin Olive Oil|250 ml|320""",
    """Everest Turmeric Powder|200 g|62
Kashmiri Chilli Powder|100 g|74
Coriander Powder|200 g|58
Goda Masala|100 g|55
Garam Masala|100 g|78
Whole Cumin|100 g|51
Mustard Seeds|100 g|22
Ajwain Seeds|100 g|45
Green Cardamom|25 g|98
Black Pepper|50 g|67
Cinnamon Sticks|50 g|49
Pav Bhaji Masala|100 g|79
Kitchen King Masala|100 g|82""",
    """Parle-G Biscuits|250 g|28
Haldiram Bhujia Sev|200 g|55
Roasted Chana|200 g|42
Banana Chips|200 g|68
Poha Chivda|250 g|64
Tata Tea Premium|250 g|126
Instant Coffee|50 g|155
Mango Juice|1 L|105
Salted Peanuts|200 g|52
Cream Crackers|200 g|45
Chakli|250 g|85
Marie Gold Biscuits|250 g|42""",
    """Vim Dishwash Gel|500 ml|105
Surf Excel Detergent|1 kg|142
Floor Cleaner|1 L|155
Toilet Cleaner|500 ml|92
Scrub Pads|3 pack|45
Laundry Soap|250 g|32
Kitchen Tissue|2 pack|89
Garbage Bags|30 pack|60
Glass Cleaner|500 ml|100
Fabric Conditioner|200 ml|62
Dishwash Bar|200 g|22
Cotton Mop Refill|1 pack|110""",
    """Sandalwood Soap|125 g|45
Coconut Shampoo|180 ml|128
Herbal Toothpaste|150 g|89
Soft Toothbrush|2 pack|65
Hand Wash|250 ml|79
Body Lotion|200 ml|155
Hair Oil|200 ml|110
Aloe Vera Gel|100 g|85
Talcum Powder|100 g|95
Cotton Buds|100 pack|45
Lip Balm|10 g|65
Neem Face Wash|100 ml|120""",
]


def seed(db):
    if db.execute("select count(*) from products").fetchone()[0]:
        return
    order = [(0, 0), (1, 0), (3, 0), (2, 0), (4, 0), (1, 1)]
    records = [s.splitlines() for s in ROWS]
    order += [
        (c, i)
        for c, rec in enumerate(records)
        for i in range(len(rec))
        if (c, i) not in order
    ]
    for num, (c, i) in enumerate(order):
        cat, img, _, gst, hsn = CATEGORIES[c]
        fields = records[c][i].split("|")
        name, unit, price = fields[:3]
        price = int(price)
        if len(fields) > 3:
            img, mrp, gst, hsn = fields[3:]
        else:
            mrp = round(price * 1.12)
        db.execute(
            "insert into products(name,category,unit,mrp,price,wholesale,gst,stock,image,hsn) values(?,?,?,?,?,?,?,?,?,?)",
            (
                name,
                cat,
                unit,
                int(mrp) * 100,
                price * 100,
                round(price * 0.9) * 100,
                int(gst),
                45 + num % 80,
                img,
                hsn,
            ),
        )
    for i, (n, m, r) in enumerate(
        [
            ("Anita Deshmukh", "9000000000", "Owner"),
            ("Ravi Patil", "9000000001", "Employee"),
            ("Meera Joshi", "9000000002", "Employee"),
            ("Om Shinde", "9000000003", "Employee"),
        ]
    ):
        db.execute("insert into users(name,mobile,role) values(?,?,?)", (n, m, r))
    db.execute(
        "insert into offers(kind,name,code,percent,category,minimum) values('Promo','Welcome to MandiMart','WELCOME10',10,'',19900)"
    )
    db.execute(
        "insert into offers(kind,name,code,percent,category,minimum) values('Festival','Harvest market offer','',5,'Spices & Masala',0)"
    )
