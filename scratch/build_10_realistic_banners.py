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

def create_banner(photo_num, output_path, meta):
    width = 1920
    height = 1080
    banner = Image.new("RGB", (width, height), (4, 30, 20))
    draw = ImageDraw.Draw(banner)
    
    # 1. Vibrant Dark Emerald Background on Left
    draw_gradient(draw, width, height, (3, 25, 17), (1, 15, 10))
    
    # 2. Soft Green Ambient Glow in Center-Right
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse([950, 50, 1880, 980], fill=(22, 101, 52, 140))
    glow_draw.ellipse([1100, 200, 1750, 850], fill=(132, 204, 22, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    banner.paste(glow, (0, 0), glow)

    # 3. Load & Process Photorealistic Human Photo
    photo_path = f"scratch/human_photos/photo_{photo_num}.jpg"
    if os.path.exists(photo_path):
        photo = Image.open(photo_path).convert("RGBA")
        
        # Increase brightness & contrast slightly for maximum vibrant visual quality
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
        
        # Crop center top
        crop_x = (new_w - 1050) // 2 if new_w > 1050 else 0
        crop_y = 0
        photo_cropped = photo_resized.crop((crop_x, crop_y, crop_x + 1050, crop_y + 1080))
        
        # Create smooth horizontal fade on left edge of photo (x = 0 to x = 320)
        mask = Image.new("L", (1050, 1080), 255)
        mask_draw = ImageDraw.Draw(mask)
        fade_w = 320
        
        for x in range(fade_w):
            alpha = int(255 * (x / fade_w) ** 1.8)
            mask_draw.line([(x, 0), (x, 1080)], fill=alpha)
            
        # Paste photo starting at x = 870 (occupies 870 to 1920)
        banner.paste(photo_cropped, (870, 0), mask)

    # 4. Clean Left Scrim Overlay for Typography readability (x=0 to x=850 only)
    left_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    left_draw = ImageDraw.Draw(left_overlay)
    
    for x in range(950):
        if x < 650:
            alpha = 230
        else:
            alpha = int(230 * (1 - (x - 650) / 300))
        left_draw.line([(x, 0), (x, 1080)], fill=(2, 18, 12, alpha))
        
    banner.paste(left_overlay, (0, 0), left_overlay)
    
    # 5. Add Premium Floating Glass Badges over the photo
    overlay_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay_layer)
    
    font_bold = get_font(20, bold=True)
    font_sub = get_font(15, bold=False)
    
    # Top Right Persona Badge (e.g. "Priya Sharma • Senior Pharmacist")
    badge_text = meta['persona']
    bx1, by1, bx2, by2 = 1360, 50, 1870, 105
    odraw.rounded_rectangle([bx1, by1, bx2, by2], radius=25, fill=(15, 23, 42, 220), outline=(52, 211, 153, 200), width=2)
    odraw.ellipse([bx1 + 15, by1 + 15, bx1 + 35, by1 + 35], fill=(34, 197, 94, 255))
    odraw.text((bx1 + 45, by1 + 12), badge_text, fill=(240, 253, 244, 255), font=font_sub)
    
    # Bottom Floating Card (e.g. "⚡ 15-Sec Billing | 99.8% Speed")
    cx1, cy1, cx2, cy2 = meta['card_box']
    odraw.rounded_rectangle([cx1, cy1, cx2, cy2], radius=16, fill=(10, 30, 20, 230), outline=(132, 204, 22, 220), width=2)
    
    # Card glow accent bar
    odraw.rounded_rectangle([cx1, cy1, cx1 + 8, cy2], radius=4, fill=(132, 204, 22, 255))
    
    # Card Text
    odraw.text((cx1 + 25, cy1 + 16), meta['card_title'], fill=(255, 255, 255, 255), font=font_bold)
    odraw.text((cx1 + 25, cy1 + 46), meta['card_subtitle'], fill=(187, 247, 208, 255), font=font_sub)

    banner.paste(overlay_layer, (0, 0), overlay_layer)
    
    # Save image
    banner.convert("RGB").save(output_path, quality=95)
    print(f"Updated photorealistic banner: {output_path}")

metadata = {
    1: {
        'persona': 'Priya Sharma • Senior Pharmacist',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '⚡ Smart Counter POS Active',
        'card_subtitle': 'Real-time billing & GST invoice sync in 15 seconds'
    },
    2: {
        'persona': 'Rajesh Verma • Inventory Lead',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '📦 FEFO Stock Engine Active',
        'card_subtitle': 'Zero expiry loss & automated batch tracking'
    },
    3: {
        'persona': 'Ananya & Senior Customer',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '💬 WhatsApp Khata Synced',
        'card_subtitle': 'Instant credit alerts & automatic payment links'
    },
    4: {
        'persona': 'Vikram Mehta • Billing Lead',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '⚡ 15-Sec Express Checkout',
        'card_subtitle': 'Multi-terminal speed billing for busy counters'
    },
    5: {
        'persona': 'Meera & CA Finance Team',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '📊 Automated GSTR Filing',
        'card_subtitle': '100% GST compliance & 1-click audit reports'
    },
    6: {
        'persona': 'Aarav & Neha • Co-Founders',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '🏬 Multi-Store Network Live',
        'card_subtitle': 'Centralized inventory & transfer between branches'
    },
    7: {
        'persona': 'Dr. Ramesh Verma • Director',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '🛡️ 0% Expiry Loss Guarantee',
        'card_subtitle': 'Smart return alerts & supplier credit notes'
    },
    8: {
        'persona': 'Kavita & Senior Patient',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '👵 Senior Refill Auto-Reminder',
        'card_subtitle': 'Chronic care dosage schedule & WhatsApp alerts'
    },
    9: {
        'persona': 'Amit Patel • Mobile POS Specialist',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '📱 Smartphone Barcode Scanner',
        'card_subtitle': 'Turn any phone into a high-speed barcode POS'
    },
    10: {
        'persona': 'RxSync Network Team',
        'card_box': (1280, 880, 1840, 970),
        'card_title': '🌟 15,000+ Pharmacies Powered',
        'card_subtitle': 'Trusted across 450+ cities in India'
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

print("All 10 photorealistic hero banners updated successfully!")
