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

def draw_rxsync_app_interface(draw_target, x, y, width, height, slide_num, meta):
    """Draw a hyper-detailed, pixel-perfect RxSync Pharmacy ERP application UI mockup."""
    font_logo = get_font(22, bold=True)
    font_header = get_font(16, bold=True)
    font_bold = get_font(13, bold=True)
    font_regular = get_font(12, bold=False)
    font_mono = get_font(11, bold=True)
    font_small = get_font(10, bold=False)

    # 1. Outer Laptop / Monitor Glass Frame
    draw_target.rounded_rectangle([x - 6, y - 6, x + width + 6, y + height + 6], radius=22, fill=(6, 20, 14, 250), outline=(132, 204, 22, 160), width=2)
    draw_target.rounded_rectangle([x, y, x + width, y + height], radius=16, fill=(10, 26, 18, 255), outline=(52, 211, 153, 100), width=1)

    # 2. RxSync Top Navigation Bar
    nav_h = 44
    draw_target.rounded_rectangle([x, y, x + width, y + nav_h], radius=16, fill=(14, 38, 26, 255))
    
    # Traffic light dots
    draw_target.ellipse([x + 16, y + 16, x + 26, y + 26], fill=(239, 68, 68))
    draw_target.ellipse([x + 32, y + 16, x + 42, y + 26], fill=(245, 158, 11))
    draw_target.ellipse([x + 48, y + 16, x + 58, y + 26], fill=(34, 197, 94))
    
    # Logo text: RxSync Pharmacy ERP
    draw_target.text((x + 72, y + 10), "Rx", fill=(255, 255, 255), font=font_logo)
    draw_target.text((x + 98, y + 10), "Sync", fill=(132, 204, 22), font=font_logo)
    
    draw_target.rounded_rectangle([x + 160, y + 12, x + 265, y + 32], radius=10, fill=(34, 197, 94, 30), outline=(52, 211, 153, 150), width=1)
    draw_target.text((x + 168, y + 14), "Pharmacy ERP v2", fill=(187, 247, 208), font=font_mono)

    # Store Location Badge & Status
    draw_target.text((x + 280, y + 14), "📍 Apollo MedStore • Branch #104", fill=(209, 213, 219), font=font_regular)
    
    # Active Status Pill
    draw_target.rounded_rectangle([x + width - 150, y + 10, x + width - 15, y + 34], radius=12, fill=(34, 197, 94, 40), outline=(132, 204, 22, 220), width=1)
    draw_target.ellipse([x + width - 142, y + 18, x + width - 134, y + 26], fill=(132, 204, 22))
    draw_target.text((x + width - 128, y + 13), "ONLINE POS", fill=(187, 247, 208), font=font_mono)

    # 3. Main Body Screen Layout
    body_y = y + nav_h + 4
    body_h = height - nav_h - 12
    cx = x + 12
    cw = width - 24

    if slide_num in [1, 2, 4]:
        # ==================== COUNTER POS BILLING SCREEN ====================
        # Barcode Search Input Bar
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 44], radius=8, fill=(20, 52, 38, 255), outline=(132, 204, 22, 140), width=1)
        draw_target.text((cx + 14, body_y + 12), "🔍 Scan Barcode or type medicine name... (Press F2)", fill=(156, 163, 175), font=font_regular)
        
        # Scan Badge
        draw_target.rounded_rectangle([cx + cw - 140, body_y + 6, cx + cw - 8, body_y + 38], radius=6, fill=(132, 204, 22, 255))
        draw_target.text((cx + cw - 130, body_y + 13), "⚡ 0.2s FAST POS", fill=(9, 43, 23), font=font_bold)
        
        # Table Headers
        ty = body_y + 52
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 30], radius=6, fill=(16, 42, 30, 255))
        draw_target.text((cx + 12, ty + 7), "MEDICINE / DRUG NAME", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 250, ty + 7), "BATCH (FEFO)", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 380, ty + 7), "EXPIRY", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 470, ty + 7), "QTY", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 540, ty + 7), "AMOUNT (₹)", fill=(187, 247, 208), font=font_bold)

        # Scanned Indian Medicines
        items = [
            ("Dolo 650mg Paracetamol", "DL-2026-A1", "12/2028", "2 Strips", "₹34.00", (34, 197, 94)),
            ("Pantocid 40mg (Pan-40)", "PN-8812-B2", "08/2027", "1 Box", "₹155.00", (34, 197, 94)),
            ("Crocin Advance 500mg", "CR-4410-FEFO", "11/2026 ⚠️", "3 Strips", "₹45.00", (250, 204, 21)),
            ("Azithral 500mg Tablet", "AZ-9011-C4", "05/2027", "1 Strip", "₹119.50", (34, 197, 94)),
            ("Augmentin 625 Duo", "AG-5501-D5", "09/2027", "1 Strip", "₹201.20", (34, 197, 94)),
        ]
        
        row_y = ty + 34
        for name, batch, exp, qty, price, tag_color in items:
            draw_target.rounded_rectangle([cx, row_y, cx + cw, row_y + 34], radius=4, fill=(12, 34, 24, 210))
            draw_target.text((cx + 12, row_y + 8), name, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 250, row_y + 8), batch, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 380, row_y + 8), exp, fill=tag_color, font=font_mono)
            draw_target.text((cx + 470, row_y + 8), qty, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 540, row_y + 8), price, fill=(132, 204, 22), font=font_bold)
            row_y += 38

        # Summary & Checkout Actions Bar
        sy = y + height - 60
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 50], radius=8, fill=(18, 52, 36, 255), outline=(132, 204, 22, 200), width=1)
        draw_target.text((cx + 15, sy + 14), "5 ITEMS | QTY: 8", fill=(209, 213, 219), font=font_bold)
        draw_target.text((cx + 150, sy + 14), "GST (18%): ₹84.50", fill=(209, 213, 219), font=font_bold)
        
        # Payment Buttons
        draw_target.rounded_rectangle([cx + cw - 320, sy + 8, cx + cw - 170, sy + 42], radius=6, fill=(34, 197, 94, 255))
        draw_target.text((cx + cw - 305, sy + 14), "📲 Dynamic UPI QR", fill=(9, 43, 23), font=font_bold)
        
        draw_target.rounded_rectangle([cx + cw - 160, sy + 8, cx + cw - 10, sy + 42], radius=6, fill=(132, 204, 22, 255))
        draw_target.text((cx + cw - 148, sy + 14), "🖨️ Print Tax Bill", fill=(9, 43, 23), font=font_bold)

    elif slide_num in [3, 8]:
        # ==================== WHATSAPP KHATA & CUSTOMER LEDGER ====================
        # Customer Header Card
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 55], radius=8, fill=(18, 48, 34, 255), outline=(34, 197, 94, 160), width=1)
        draw_target.text((cx + 15, body_y + 10), "👤 CUSTOMER KHATA LEDGER", fill=(187, 247, 208), font=font_mono)
        draw_target.text((cx + 15, body_y + 30), "Ramesh Sharma • Mobile: +91 98230 11223", fill=(255, 255, 255), font=font_bold)
        draw_target.text((cx + cw - 190, body_y + 18), "DUE BALANCE: ₹1,450", fill=(239, 68, 68), font=font_header)

        # WhatsApp Message Preview Box
        wy = body_y + 68
        draw_target.rounded_rectangle([cx, wy, cx + cw, wy + 200], radius=12, fill=(12, 38, 28, 255), outline=(34, 197, 94, 220), width=2)
        
        # WhatsApp Logo / Banner
        draw_target.rounded_rectangle([cx + 15, wy + 15, cx + cw - 15, wy + 45], radius=6, fill=(34, 197, 94, 230))
        draw_target.text((cx + 25, wy + 21), "💬 1-Click WhatsApp Digital Bill & Payment Link Generator", fill=(9, 43, 23), font=font_bold)

        msg_lines = [
            "Namaste Rameshji! Your medicine invoice #INV-20260904 is generated.",
            "Items: Dolo 650 (2), Pantocid 40 (1), Diabetic Care Refill.",
            "Total Amount Due: ₹1,450.00",
            "Click here to view invoice PDF & pay via UPI / GPay / PhonePe:",
            "👉 https://rxsync.in/pay/udhaar-982301",
        ]
        
        my = wy + 55
        for line in msg_lines:
            color = (147, 197, 253) if "https://" in line else (229, 231, 235)
            draw_target.text((cx + 25, my), line, fill=color, font=font_regular)
            my += 26

        # Send Button
        sy = y + height - 55
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 44], radius=8, fill=(34, 197, 94, 255))
        draw_target.text((cx + (cw // 2) - 110, sy + 12), "📲 SEND WHATSAPP BILL & RECEIPT", fill=(9, 43, 23), font=font_header)

    elif slide_num in [5, 10]:
        # ==================== GSTR-1 & 3B FINANCIAL TAX ERP ====================
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 50], radius=8, fill=(20, 50, 36, 255), outline=(132, 204, 22, 160), width=1)
        draw_target.text((cx + 15, body_y + 12), "📊 Automated GSTR-1 & GSTR-3B Tax Filing ERP", fill=(255, 255, 255), font=font_header)
        draw_target.text((cx + 15, body_y + 32), "100% Government GSTIN Compliant • Excel Audit Export", fill=(187, 247, 208), font=font_regular)

        # 3 Key Financial Stat Cards
        card_w = (cw - 20) // 3
        cy1 = body_y + 64
        
        stats = [
            ("GROSS SALES REVENUE", "₹4,82,500.00", (34, 197, 94)),
            ("TOTAL CGST + SGST", "₹43,425.00", (250, 204, 21)),
            ("NET MARGIN PROFIT", "22.4% PROFIT", (132, 204, 22)),
        ]
        for idx, (stitle, sval, scolor) in enumerate(stats):
            scx = cx + idx * (card_w + 10)
            draw_target.rounded_rectangle([scx, cy1, scx + card_w, cy1 + 100], radius=10, fill=(12, 34, 24, 255), outline=scolor, width=1)
            draw_target.text((scx + 12, cy1 + 14), stitle, fill=(156, 163, 175), font=font_mono)
            draw_target.text((scx + 12, cy1 + 45), sval, fill=scolor, font=font_header)

        # Tax Table Preview
        ty = cy1 + 112
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 28], radius=4, fill=(16, 42, 30, 255))
        draw_target.text((cx + 10, ty + 6), "GST SLAB", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 150, ty + 6), "TAXABLE VALUE", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 320, ty + 6), "CGST (₹)", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 450, ty + 6), "SGST (₹)", fill=(187, 247, 208), font=font_bold)

        tax_rows = [
            ("5% Standard Meds", "₹2,40,000.00", "₹6,000.00", "₹6,000.00"),
            ("18% Equipment & Drops", "₹1,80,000.00", "₹16,200.00", "₹16,200.00"),
            ("0% Nil Rated / Life Saving", "₹62,500.00", "₹0.00", "₹0.00"),
        ]
        try_y = ty + 32
        for slab, tval, cgst, sgst in tax_rows:
            draw_target.rounded_rectangle([cx, try_y, cx + cw, try_y + 30], radius=4, fill=(12, 32, 24, 200))
            draw_target.text((cx + 10, try_y + 7), slab, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 150, try_y + 7), tval, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 320, try_y + 7), cgst, fill=(250, 204, 21), font=font_mono)
            draw_target.text((cx + 450, try_y + 7), sgst, fill=(250, 204, 21), font=font_mono)
            try_y += 34

    else:
        # ==================== FEFO EXPIRY & MULTI-STORE MANAGEMENT ====================
        draw_target.rounded_rectangle([cx, body_y, cx + cw, body_y + 50], radius=8, fill=(18, 45, 32, 255), outline=(132, 204, 22, 160), width=1)
        draw_target.text((cx + 15, body_y + 14), "📦 FEFO Expiry Tracking & Inventory Engine", fill=(255, 255, 255), font=font_header)
        
        # Batch Table
        ty = body_y + 60
        draw_target.rounded_rectangle([cx, ty, cx + cw, ty + 30], radius=6, fill=(16, 42, 30, 255))
        draw_target.text((cx + 10, ty + 7), "MEDICINE STOCK", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 250, ty + 7), "BATCH NO", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 380, ty + 7), "EXPIRY DATE", fill=(187, 247, 208), font=font_bold)
        draw_target.text((cx + 500, ty + 7), "FEFO STATUS", fill=(187, 247, 208), font=font_bold)

        batches = [
            ("Combiflam Ibuprofen", "CMB-1092", "10/2026 (Next Up)", "⚠️ SELL FIRST", (239, 68, 68)),
            ("Calpol 500mg Suspension", "CLP-4401", "12/2026", "🟡 60-Day Alert", (245, 158, 11)),
            ("Becosules Capsules", "BC-8812", "06/2027", "🟢 Safe Stock", (34, 197, 94)),
            ("Ecosprin 75mg Tablet", "EC-9901", "08/2027", "🟢 Safe Stock", (34, 197, 94)),
        ]
        by = ty + 34
        for bname, bno, bexp, bstatus, bcolor in batches:
            draw_target.rounded_rectangle([cx, by, cx + cw, by + 34], radius=4, fill=(12, 34, 24, 210))
            draw_target.text((cx + 10, by + 8), bname, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 250, by + 8), bno, fill=(187, 247, 208), font=font_mono)
            draw_target.text((cx + 380, by + 8), bexp, fill=(255, 255, 255), font=font_regular)
            draw_target.text((cx + 500, by + 8), bstatus, fill=bcolor, font=font_bold)
            by += 38

        # Bottom Banner
        sy = y + height - 55
        draw_target.rounded_rectangle([cx, sy, cx + cw, sy + 44], radius=8, fill=(20, 55, 38, 255), outline=(132, 204, 22, 200), width=1)
        draw_target.text((cx + 20, sy + 12), "🛡️ ZERO EXPIRY LOSS GUARANTEE • AUTOMATED SUPPLIER RETURN NOTES", fill=(132, 204, 22), font=font_bold)

def create_banner(photo_num, output_path, meta):
    width = 1920
    height = 1080
    banner = Image.new("RGB", (width, height), (4, 30, 20))
    draw = ImageDraw.Draw(banner)
    
    # 1. Dark Emerald Background Gradient
    draw_gradient(draw, width, height, (3, 25, 17), (1, 15, 10))
    
    # 2. Ambient Green Glow
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse([900, 30, 1890, 1000], fill=(22, 101, 52, 150))
    glow_draw.ellipse([1050, 150, 1800, 880], fill=(132, 204, 22, 100))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    banner.paste(glow, (0, 0), glow)

    # 3. Load & Process Photorealistic Human Photo
    photo_path = f"scratch/human_photos/photo_{photo_num}.jpg"
    if os.path.exists(photo_path):
        photo = Image.open(photo_path).convert("RGBA")
        
        enhancer = ImageEnhance.Color(photo)
        photo = enhancer.enhance(1.15)
        enhancer_bright = ImageEnhance.Brightness(photo)
        photo = enhancer_bright.enhance(1.05)
        
        pw, ph = photo.size
        target_h = 1080
        scale = target_h / ph
        new_w = int(pw * scale)
        new_h = target_h
        
        if new_w < 1050:
            scale = 1050 / pw
            new_w = 1050
            new_h = int(ph * scale)
            
        photo_resized = photo.resize((new_w, new_h), Image.Resampling.LANCZOS)
        crop_x = (new_w - 1050) // 2 if new_w > 1050 else 0
        photo_cropped = photo_resized.crop((crop_x, 0, crop_x + 1050, 1080))
        
        mask = Image.new("L", (1050, 1080), 255)
        mask_draw = ImageDraw.Draw(mask)
        fade_w = 320
        
        for x in range(fade_w):
            alpha = int(255 * (x / fade_w) ** 1.8)
            mask_draw.line([(x, 0), (x, 1080)], fill=alpha)
            
        banner.paste(photo_cropped, (870, 0), mask)

    # 4. Clean Left Scrim Overlay for Typography readability
    left_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    left_draw = ImageDraw.Draw(left_overlay)
    
    for x in range(950):
        if x < 650:
            alpha = 230
        else:
            alpha = int(230 * (1 - (x - 650) / 300))
        left_draw.line([(x, 0), (x, 1080)], fill=(2, 18, 12, alpha))
        
    banner.paste(left_overlay, (0, 0), left_overlay)
    
    # 5. Render REAL RxSync Software Application Interface Mockup on Right Side (Over photo)
    overlay_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay_layer)
    
    # Draw RxSync Application Screen (x=1140, y=130, w=720, h=510)
    draw_rxsync_app_interface(odraw, 1140, 130, 720, 510, photo_num, meta)

    # 6. Add Persona Badge & Bottom Feature Card
    font_bold = get_font(20, bold=True)
    font_sub = get_font(15, bold=False)
    
    # Top Right Persona Badge
    badge_text = meta['persona']
    bx1, by1, bx2, by2 = 1300, 45, 1860, 100
    odraw.rounded_rectangle([bx1, by1, bx2, by2], radius=25, fill=(15, 23, 42, 235), outline=(52, 211, 153, 220), width=2)
    odraw.ellipse([bx1 + 15, by1 + 15, bx1 + 35, by1 + 35], fill=(34, 197, 94, 255))
    odraw.text((bx1 + 45, by1 + 12), badge_text, fill=(240, 253, 244, 255), font=font_sub)
    
    # Bottom Floating Card
    cx1, cy1, cx2, cy2 = meta['card_box']
    odraw.rounded_rectangle([cx1, cy1, cx2, cy2], radius=16, fill=(10, 30, 20, 240), outline=(132, 204, 22, 230), width=2)
    odraw.rounded_rectangle([cx1, cy1, cx1 + 8, cy2], radius=4, fill=(132, 204, 22, 255))
    
    odraw.text((cx1 + 25, cy1 + 16), meta['card_title'], fill=(255, 255, 255, 255), font=font_bold)
    odraw.text((cx1 + 25, cy1 + 46), meta['card_subtitle'], fill=(187, 247, 208, 255), font=font_sub)

    banner.paste(overlay_layer, (0, 0), overlay_layer)
    
    # Save image
    banner.convert("RGB").save(output_path, quality=95)
    print(f"Generated RxSync App Showcase Banner: {output_path}")

metadata = {
    1: {
        'persona': 'Priya Sharma • Senior Pharmacist',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '⚡ RxSync Smart Counter POS Active',
        'card_subtitle': '0.2s barcode scanning, FEFO batch selection & tax invoice'
    },
    2: {
        'persona': 'Rajesh Verma • Pharmacy Owner',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '⚡ Empowering Retail Pharmacies',
        'card_subtitle': 'Instant UPI payment QR code right at checkout'
    },
    3: {
        'persona': 'Ananya • Digital Khata Lead',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '💬 WhatsApp Digital Udhaar Ledger',
        'card_subtitle': '1-click payment links & instant digital receipts'
    },
    4: {
        'persona': 'Vikram Mehta • Billing Specialist',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '⚡ 15-Second Queue-Buster Billing',
        'card_subtitle': 'Reduce counter queue times by 60% with instant bills'
    },
    5: {
        'persona': 'Meera & CA • Tax ERP Team',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '📊 CA-Ready GSTR Tax ERP',
        'card_subtitle': '100% GST compliance & 1-click audit returns'
    },
    6: {
        'persona': 'Aarav & Neha • Pharmacy Team',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '🏬 Centralized Multi-Store Control',
        'card_subtitle': 'Real-time stock transfers between pharmacy branches'
    },
    7: {
        'persona': 'Dr. Ramesh • Expiry Control Mgr',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '🛡️ 0% Expiry Stock Loss Engine',
        'card_subtitle': 'Auto batch picking before expiry & return alerts'
    },
    8: {
        'persona': 'Kavita & Senior Patient',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '👵 Senior Patient Refill Automation',
        'card_subtitle': 'Monthly dosage schedules & WhatsApp alerts'
    },
    9: {
        'persona': 'Amit Patel • Mobile POS Specialist',
        'card_box': (1180, 880, 1860, 970),
        'card_title': '📱 Smartphone Barcode Scanner POS',
        'card_subtitle': 'Turn any phone into a high-speed counter POS'
    },
    10: {
        'persona': 'RxSync Network Command Center',
        'card_box': (1180, 880, 1860, 970),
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

print("All 10 RxSync Application Showcase Hero Banners Generated Successfully!")
