import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

def draw_gradient(draw, width, height, start_color, end_color):
    """Draw smooth vertical gradient background."""
    for y in range(height):
        r = int(start_color[0] + (end_color[0] - start_color[0]) * y / height)
        g = int(start_color[1] + (end_color[1] - start_color[1]) * y / height)
        b = int(start_color[2] + (end_color[2] - start_color[2]) * y / height)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

def get_font(size, bold=False):
    """Load system font with fallback."""
    font_names = [
        "C:\\Windows\\Fonts\\segoeuib.ttf" if bold else "C:\\Windows\\Fonts\\segoeui.ttf",
        "C:\\Windows\\Fonts\\arialbd.ttf" if bold else "C:\\Windows\\Fonts\\arial.ttf",
    ]
    for fname in font_names:
        if os.path.exists(fname):
            try:
                return ImageFont.truetype(fname, size)
            except Exception:
                pass
    return ImageFont.load_default()

def render_rxsync_app_mockup(draw_target, x, y, width, height, slide_num, meta):
    """Render a pixel-perfect, realistic RxSync Pharmacy ERP application interface."""
    font_logo = get_font(24, bold=True)
    font_title = get_font(18, bold=True)
    font_bold = get_font(14, bold=True)
    font_regular = get_font(12, bold=False)
    font_mono = get_font(11, bold=True)
    font_small = get_font(10, bold=False)

    # 1. Outer Workstation Glass Frame & Laptop Shell
    draw_target.rounded_rectangle([x - 10, y - 10, x + width + 10, y + height + 10], radius=24, fill=(5, 18, 12, 250), outline=(132, 204, 22, 200), width=3)
    draw_target.rounded_rectangle([x, y, x + width, y + height], radius=18, fill=(10, 26, 18, 255), outline=(52, 211, 153, 120), width=1)

    # 2. RxSync App Top Navigation Header
    nav_h = 50
    draw_target.rounded_rectangle([x, y, x + width, y + nav_h], radius=18, fill=(14, 38, 26, 255))
    
    # Window Traffic Lights
    draw_target.ellipse([x + 18, y + 19, x + 28, y + 29], fill=(239, 68, 68))
    draw_target.ellipse([x + 34, y + 19, x + 44, y + 29], fill=(245, 158, 11))
    draw_target.ellipse([x + 50, y + 19, x + 60, y + 29], fill=(34, 197, 94))
    
    # RxSync Brand Title
    draw_target.text((x + 78, y + 12), "Rx", fill=(255, 255, 255), font=font_logo)
    draw_target.text((x + 108, y + 12), "Sync", fill=(132, 204, 22), font=font_logo)
    
    draw_target.rounded_rectangle([x + 175, y + 14, x + 315, y + 36], radius=10, fill=(34, 197, 94, 35), outline=(52, 211, 153, 160), width=1)
    draw_target.text((x + 185, y + 16), "Pharmacy ERP v2.4", fill=(187, 247, 208), font=font_mono)

    # Store Location Badge
    draw_target.text((x + 330, y + 17), "📍 MedPlus Pharmacy #104", fill=(209, 213, 219), font=font_regular)
    
    # Active Status Pill
    draw_target.rounded_rectangle([x + width - 160, y + 12, x + width - 15, y + 38], radius=12, fill=(34, 197, 94, 40), outline=(132, 204, 22, 220), width=1)
    draw_target.ellipse([x + width - 150, y + 21, x + width - 142, y + 29], fill=(132, 204, 22))
    draw_target.text((x + width - 134, y + 16), "LIVE COUNTER", fill=(187, 247, 208), font=font_mono)

    # 3. Main Application Body View
    body_y = y + nav_h + 6
    cx = x + 14
    cw = width - 28

    if slide_num in [1, 2, 4]:
        # ==================== RXSYNC POS BARCODE BILLING COUNTER ====================
        # Barcode Input Search Box
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 48], radius=8, fill=(20, 52, 38, 255), outline=(132, 204, 22, 160), width=1)
        draw_target.text((cx + 16, body_y + 14), "🔍 Scan Barcode or type medicine name... (Press F2)", fill=(156, 163, 175), font=font_regular)
        
        # Scan Badge
        draw_target.rounded_rectangle([cx + cw - 150, body_y + 7, cx + cw - 8, body_y + 41], radius=6, fill=(132, 204, 22, 255))
        draw_target.text((cx + cw - 138, body_y + 14), "⚡ 0.2s FAST SCAN", fill=(9, 43, 23), font=font_bold)
        
        # Table Header
        ty = body_y + 58
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 32], radius=6, fill=(16, 44, 32, 255))
        draw_target.text((cx + 12, ty + 8), "MEDICINE / DRUG NAME", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 280, ty + 8), "BATCH (FEFO)", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 420, ty + 8), "EXPIRY", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 520, ty + 8), "QTY", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 600, ty + 8), "TOTAL (₹)", fill=(187, 247, 208), font=font_bold)

        # Scanned Indian Medicines List
        items = [
            ("Dolo 650mg Paracetamol", "DL-2026-A1", "12/2028", "2 Strips", "₹34.00", (34, 197, 94)),
            ("Pantocid 40mg (Pan-40)", "PN-8812-B2", "08/2027", "1 Box", "₹155.00", (34, 197, 94)),
            ("Crocin Advance 500mg", "CR-4410-FEFO", "11/2026 ⚠️", "3 Strips", "₹45.00", (250, 204, 21)),
            ("Azithral 500mg Tablet", "AZ-9011-C4", "05/2027", "1 Strip", "₹119.50", (34, 197, 94)),
            ("Augmentin 625 Duo", "AG-5501-D5", "09/2027", "1 Strip", "₹201.20", (34, 197, 94)),
            ("Becosules Z Capsules", "BC-3302-E6", "01/2028", "2 Strips", "₹90.00", (34, 197, 94)),
        ]
        
        row_y = ty + 38
        for name, batch, exp, qty, price, tag_color in items:
            draw_target.rounded_rectangle([cx, row_y, cx + cw, row_y + 36], radius=4, fill=(12, 34, 24, 220))
            draw_target.text((cx + 12, row_y + 9), name, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 280, row_y + 9), batch, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 420, row_y + 9), exp, fill=tag_color, font=font_mono)
            draw_target.text((cx + 520, row_y + 9), qty, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 600, row_y + 9), price, fill=(132, 204, 22), font=font_bold)
            row_y += 42

        # Summary & Checkout Actions Bar
        sy = y + height - 68
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 54], radius=8, fill=(18, 54, 38, 255), outline=(132, 204, 22, 220), width=1)
        draw_target.text((cx + 16, sy + 16), "6 ITEMS | TOTAL QTY: 10", fill=(209, 213, 219), font=font_bold)
        draw_target.text((cx + 200, sy + 16), "GST (18%): ₹98.20", fill=(209, 213, 219), font=font_bold)
        
        # Payment Buttons
        draw_target.rounded_rectangle([cx + cw - 360, sy + 8, cx + cw - 195, sy + 46], radius=6, fill=(34, 197, 94, 255))
        draw_target.text((cx + cw - 345, sy + 16), "📲 Dynamic UPI QR", fill=(9, 43, 23), font=font_bold)
        
        draw_target.rounded_rectangle([cx + cw - 185, sy + 8, cx + cw - 10, sy + 46], radius=6, fill=(132, 204, 22, 255))
        draw_target.text((cx + cw - 172, sy + 16), "🖨️ Print Tax Bill", fill=(9, 43, 23), font=font_bold)

    elif slide_num in [3, 8]:
        # ==================== RXSYNC WHATSAPP DIGITAL KHATA ====================
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 60], radius=8, fill=(18, 48, 34, 255), outline=(34, 197, 94, 160), width=1)
        draw_target.text((cx + 15, body_y + 12), "👤 CUSTOMER DIGITAL UDHAAR LEDGER", fill=(187, 247, 208), font=font_mono)
        draw_target.text((cx + 15, body_y + 34), "Ramesh Sharma • Mobile: +91 98230 11223", fill=(255, 255, 255), font=font_bold)
        draw_target.text((cx + cw - 210, body_y + 20), "DUE BALANCE: ₹1,450", fill=(239, 68, 68), font=font_title)

        # WhatsApp Message Preview Box
        wy = body_y + 75
        draw_target.rounded_rectangle([cx, wy, cx + cw, wy + 240], radius=12, fill=(12, 38, 28, 255), outline=(34, 197, 94, 220), width=2)
        
        # WhatsApp Header Banner
        draw_target.rounded_rectangle([cx + 15, wy + 15, cx + cw - 15, wy + 50], radius=6, fill=(34, 197, 94, 230))
        draw_target.text((cx + 25, wy + 24), "💬 1-Click WhatsApp Digital Bill & Payment Link Generator", fill=(9, 43, 23), font=font_bold)

        msg_lines = [
            "Namaste Rameshji! Your medicine invoice #INV-20260904 is ready.",
            "Items: Dolo 650 (2 Strips), Pantocid 40 (1 Box), Diabetic Care Refill.",
            "Total Invoice Amount: ₹1,450.00",
            "Click link below to view Tax Invoice PDF & pay via UPI / GPay / PhonePe:",
            "👉 https://rxsync.in/pay/udhaar-982301",
            "Thank you for choosing MedPlus Pharmacy!",
        ]
        
        my = wy + 64
        for line in msg_lines:
            color = (147, 197, 253) if "https://" in line else (229, 231, 235)
            draw_target.text((cx + 25, my), line, fill=color, font=font_regular)
            my += 28

        # Send Button
        sy = y + height - 60
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 48], radius=8, fill=(34, 197, 94, 255))
        draw_target.text((cx + (cw // 2) - 130, sy + 14), "📲 SEND WHATSAPP BILL & RECEIPT", fill=(9, 43, 23), font=font_title)

    elif slide_num in [5, 10]:
        # ==================== RXSYNC GSTR-1 & 3B FINANCIAL TAX ERP ====================
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 55], radius=8, fill=(20, 50, 36, 255), outline=(132, 204, 22, 160), width=1)
        draw_target.text((cx + 15, body_y + 12), "📊 Automated GSTR-1 & GSTR-3B Tax Filing ERP", fill=(255, 255, 255), font=font_title)
        draw_target.text((cx + 15, body_y + 34), "100% Government GSTIN Format • Instant Excel Audit Export", fill=(187, 247, 208), font=font_regular)

        # 3 Key Financial Stat Cards
        card_w = (cw - 20) // 3
        cy1 = body_y + 70
        
        stats = [
            ("GROSS SALES REVENUE", "₹4,82,500.00", (34, 197, 94)),
            ("TOTAL CGST + SGST", "₹43,425.00", (250, 204, 21)),
            ("NET MARGIN PROFIT", "22.4% PROFIT", (132, 204, 22)),
        ]
        for idx, (stitle, sval, scolor) in enumerate(stats):
            scx = cx + idx * (card_w + 10)
            draw_target.rounded_rectangle([scx, cy1, scx + card_w, cy1 + 110], radius=10, fill=(12, 34, 24, 255), outline=scolor, width=1)
            draw_target.text((scx + 12, cy1 + 16), stitle, fill=(156, 163, 175), font=font_mono)
            draw_target.text((scx + 12, cy1 + 50), sval, fill=scolor, font=font_title)

        # Tax Table Preview
        ty = cy1 + 125
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 30], radius=4, fill=(16, 42, 30, 255))
        draw_target.text((cx + 10, ty + 7), "GST SLAB", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 180, ty + 7), "TAXABLE VALUE", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 380, ty + 7), "CGST (₹)", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 520, ty + 7), "SGST (₹)", fill=(187, 247, 208), font=font_bold)

        tax_rows = [
            ("5% Standard Meds", "₹2,40,000.00", "₹6,000.00", "₹6,000.00"),
            ("18% Equipment & Drops", "₹1,80,000.00", "₹16,200.00", "₹16,200.00"),
            ("0% Nil Rated / Life Saving", "₹62,500.00", "₹0.00", "₹0.00"),
        ]
        try_y = ty + 36
        for slab, tval, cgst, sgst in tax_rows:
            draw_target.rounded_rectangle([cx, try_y, cx + cw, try_y + 34], radius=4, fill=(12, 32, 24, 200))
            draw_target.text((cx + 10, try_y + 8), slab, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 180, try_y + 8), tval, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 380, try_y + 8), cgst, fill=(250, 204, 21), font=font_mono)
            draw_target.text((cx + 520, try_y + 8), sgst, fill=(250, 204, 21), font=font_mono)
            try_y += 38

    else:
        # ==================== RXSYNC FEFO EXPIRY & MULTI-STORE MANAGEMENT ====================
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 55], radius=8, fill=(18, 45, 32, 255), outline=(132, 204, 22, 160), width=1)
        draw_target.text((cx + 15, body_y + 14), "📦 FEFO Expiry Tracking & Stock Protection Engine", fill=(255, 255, 255), font=font_title)
        
        # Batch Table
        ty = body_y + 68
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 32], radius=6, fill=(16, 42, 30, 255))
        draw_target.text((cx + 10, ty + 8), "MEDICINE STOCK", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 280, ty + 8), "BATCH NO", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 420, ty + 8), "EXPIRY DATE", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 560, ty + 8), "FEFO STATUS", fill=(187, 247, 208), font=font_bold)

        batches = [
            ("Combiflam Ibuprofen", "CMB-1092", "10/2026 (Next Up)", "⚠️ SELL FIRST", (239, 68, 68)),
            ("Calpol 500mg Suspension", "CLP-4401", "12/2026", "🟡 60-Day Alert", (245, 158, 11)),
            ("Becosules Z Capsules", "BC-8812", "06/2027", "🟢 Safe Stock", (34, 197, 94)),
            ("Ecosprin 75mg Tablet", "EC-9901", "08/2027", "🟢 Safe Stock", (34, 197, 94)),
            ("Pan-D Capsules", "PND-7710", "11/2027", "🟢 Safe Stock", (34, 197, 94)),
        ]
        by = ty + 38
        for bname, bno, bexp, bstatus, bcolor in batches:
            draw_target.rounded_rectangle([cx, by, cx + cw, by + 36], radius=4, fill=(12, 34, 24, 210))
            draw_target.text((cx + 10, by + 9), bname, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 280, by + 9), bno, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 420, by + 9), bexp, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 560, by + 9), bstatus, fill=bcolor, font=font_bold)
            by += 40

        # Bottom Banner
        sy = y + height - 60
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 48], radius=8, fill=(20, 55, 38, 255), outline=(132, 204, 22, 200), width=1)
        draw_target.text((cx + 20, sy + 14), "🛡️ ZERO EXPIRY LOSS GUARANTEE • AUTOMATED SUPPLIER RETURN CREDIT NOTES", fill=(132, 204, 22), font=font_bold)

def create_banner(photo_num, output_path, meta):
    width = 1920
    height = 1080
    banner = Image.new("RGB", (width, height), (4, 26, 18))
    draw = ImageDraw.Draw(banner)
    
    # 1. Dark Emerald Background Gradient
    draw_gradient(draw, width, height, (3, 22, 15), (1, 12, 8))
    
    # 2. Ambient Green Glow
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse([800, 20, 1900, 1050], fill=(22, 101, 52, 160))
    glow_draw.ellipse([1000, 100, 1850, 950], fill=(132, 204, 22, 110))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    banner.paste(glow, (0, 0), glow)

    # 3. Clean Left Scrim Overlay for Typography readability
    left_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    left_draw = ImageDraw.Draw(left_overlay)
    
    for x in range(950):
        if x < 650:
            alpha = 240
        else:
            alpha = int(240 * (1 - (x - 650) / 300))
        left_draw.line([(x, 0), (x, 1080)], fill=(2, 16, 10, alpha))
        
    banner.paste(left_overlay, (0, 0), left_overlay)
    
    # 4. Render RXSYNC APPLICATION SHOWCASE MOCKUP (PROMINENT RIGHT SIDE: x=820, y=90, w=1040, h=760)
    overlay_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay_layer)
    
    render_rxsync_app_mockup(odraw, 820, 90, 1040, 760, photo_num, meta)

    # 5. Add Top Right Persona Glass Badge & Bottom Feature Card
    font_bold = get_font(20, bold=True)
    font_sub = get_font(15, bold=False)
    
    # Top Right Persona Badge
    badge_text = meta['persona']
    bx1, by1, bx2, by2 = 1300, 30, 1860, 80
    odraw.rounded_rectangle([bx1, by1, bx2, by2], radius=25, fill=(15, 23, 42, 240), outline=(52, 211, 153, 230), width=2)
    odraw.ellipse([bx1 + 15, by1 + 12, bx1 + 35, by1 + 32], fill=(34, 197, 94, 255))
    odraw.text((bx1 + 45, by1 + 10), badge_text, fill=(240, 253, 244, 255), font=font_sub)
    
    # Bottom Floating Card
    cx1, cy1, cx2, cy2 = meta['card_box']
    odraw.rounded_rectangle([cx1, cy1, cx2, cy2], radius=16, fill=(10, 30, 20, 245), outline=(132, 204, 22, 230), width=2)
    odraw.rounded_rectangle([cx1, cy1, cx1 + 8, cy2], radius=4, fill=(132, 204, 22, 255))
    
    odraw.text((cx1 + 25, cy1 + 16), meta['card_title'], fill=(255, 255, 255, 255), font=font_bold)
    odraw.text((cx1 + 25, cy1 + 46), meta['card_subtitle'], fill=(187, 247, 208, 255), font=font_sub)

    banner.paste(overlay_layer, (0, 0), overlay_layer)
    
    # Save final image
    banner.convert("RGB").save(output_path, quality=95)
    print(f"Generated Perfect RxSync Application Showcase Banner: {output_path}")

metadata = {
    1: {
        'persona': 'Priya Sharma • Senior Pharmacist',
        'card_box': (820, 880, 1860, 970),
        'card_title': '⚡ RxSync Smart Counter POS Active',
        'card_subtitle': '0.2s barcode scanning, FEFO batch selection & tax invoice'
    },
    2: {
        'persona': 'Rajesh Verma • Pharmacy Owner',
        'card_box': (820, 880, 1860, 970),
        'card_title': '⚡ Empowering Retail Pharmacies',
        'card_subtitle': 'Instant UPI payment QR code right at checkout'
    },
    3: {
        'persona': 'Ananya • Digital Khata Lead',
        'card_box': (820, 880, 1860, 970),
        'card_title': '💬 WhatsApp Digital Udhaar Ledger',
        'card_subtitle': '1-click payment links & instant digital receipts'
    },
    4: {
        'persona': 'Vikram Mehta • Billing Specialist',
        'card_box': (820, 880, 1860, 970),
        'card_title': '⚡ 15-Second Queue-Buster Billing',
        'card_subtitle': 'Reduce counter queue times by 60% with instant bills'
    },
    5: {
        'persona': 'Meera & CA • Tax ERP Team',
        'card_box': (820, 880, 1860, 970),
        'card_title': '📊 CA-Ready GSTR Tax ERP',
        'card_subtitle': '100% GST compliance & 1-click audit returns'
    },
    6: {
        'persona': 'Aarav & Neha • Pharmacy Team',
        'card_box': (820, 880, 1860, 970),
        'card_title': '🏬 Centralized Multi-Store Control',
        'card_subtitle': 'Real-time stock transfers between pharmacy branches'
    },
    7: {
        'persona': 'Dr. Ramesh • Expiry Control Mgr',
        'card_box': (820, 880, 1860, 970),
        'card_title': '🛡️ 0% Expiry Stock Loss Engine',
        'card_subtitle': 'Auto batch picking before expiry & return alerts'
    },
    8: {
        'persona': 'Kavita & Senior Patient',
        'card_box': (820, 880, 1860, 970),
        'card_title': '👵 Senior Patient Refill Automation',
        'card_subtitle': 'Monthly dosage schedules & WhatsApp alerts'
    },
    9: {
        'persona': 'Amit Patel • Mobile POS Specialist',
        'card_box': (820, 880, 1860, 970),
        'card_title': '📱 Smartphone Barcode Scanner POS',
        'card_subtitle': 'Turn any phone into a high-speed counter POS'
    },
    10: {
        'persona': 'RxSync Network Command Center',
        'card_box': (820, 880, 1860, 970),
        'card_title': '🌟 1,200+ Pharmacies Powered Across India',
        'card_subtitle': 'Driving speed, accuracy, and higher counter profit'
    }
}

file_mapping = {
    1: 'public/images/hero-1-woman-pos.jpg',
    2: 'public/images/hero-2-man-inventory.jpg',
    3: 'public/images/hero-3-woman-udhaar.jpg',
    4: 'public/images/hero-4-man-checkout.jpg',
    5: 'public/images/hero-5-gstr-financials.jpg',
    6: 'public/images/hero-6-team-multistore.jpg',
    7: 'public/images/hero-7-senior-manager.jpg',
    8: 'public/images/hero-8-senior-customer.jpg',
    9: 'public/images/hero-9-man-mobilepos.jpg',
    10: 'public/images/hero-10-pharmacy-store.jpg',
}

for num in range(1, 11):
    create_banner(num, file_mapping[num], metadata[num])
    alt_path = f"public/images/real-human-hero-{num}.jpg"
    create_banner(num, alt_path, metadata[num])

print("All 10 Perfect RxSync Application Showcase Banners Built Successfully!")
