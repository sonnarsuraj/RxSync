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

METADATA = [
    {
        "id": "1",
        "tag": "01. PRIYA (SENIOR PHARMACIST)",
        "badge": "0.2s POS COUNTER BILLING",
        "title": "Your Counter, Your Stock",
        "highlight": "In Perfect Sync",
        "sub": "1-tap barcode scanning & FEFO batch picking"
    },
    {
        "id": "2",
        "tag": "02. RAJESH (PHARMACY OWNER)",
        "badge": "LIGHTNING RETAIL POS",
        "title": "Empowering Retail Stores",
        "highlight": "With Speed & Accuracy",
        "sub": "Barcode POS, instant UPI QR & inventory deduction"
    },
    {
        "id": "3",
        "tag": "03. ANANYA (CUSTOMER CARE)",
        "badge": "CUSTOMER TRUST & CARE",
        "title": "Delight Every Patient",
        "highlight": "With Printed Tax Bills",
        "sub": "Clear dosage instructions & fast counter checkout"
    },
    {
        "id": "4",
        "tag": "04. LEO (COUNTER EXPRESS)",
        "badge": "FEFO EXPIRY SCANNER",
        "title": "Zero Stock Waste",
        "highlight": "Oldest Expiring First",
        "sub": "Auto-pick oldest batch to prevent dead stock"
    },
    {
        "id": "5",
        "tag": "05. DR. PRIYA (MOBILE ERP)",
        "badge": "SMARTPHONE PHARMACY ERP",
        "title": "Manage Store Anywhere",
        "highlight": "Right From Your Phone",
        "sub": "Real-time stock alerts & daily sales tracker"
    },
    {
        "id": "6",
        "tag": "06. AARAV & NEHA (TEAM)",
        "badge": "MULTI-STAFF COLLABORATION",
        "title": "Connect Your Whole Team",
        "highlight": "In Real Time",
        "sub": "Role permissions for Owner, Pharmacist & Staff"
    },
    {
        "id": "7",
        "tag": "07. SARAH (DIGITAL KHATA)",
        "badge": "1-CLICK WHATSAPP UDHAAR",
        "title": "Collect Customer Dues",
        "highlight": "3x Faster via WhatsApp",
        "sub": "Automated ledger links & receipt vouchers"
    },
    {
        "id": "8",
        "tag": "08. DR. RAMESH (SENIOR MGR)",
        "badge": "CHRONIC PATIENT CARE",
        "title": "Prescription Refills",
        "highlight": "& Schedule H Registers",
        "sub": "Statutory drug registers & auto refill alerts"
    },
    {
        "id": "9",
        "tag": "09. CHLOE (MOBILE CHECKOUT)",
        "badge": "TABLET POS BILLING",
        "title": "Turn Any Phone Into",
        "highlight": "A Mobile Counter",
        "sub": "Floor billing with wireless thermal printers"
    },
    {
        "id": "10",
        "tag": "10. RXSYNC STORE NETWORK",
        "badge": "PAN-INDIA PHARMACY PLATFORM",
        "title": "Trusted Pharmacy ERP",
        "highlight": "Across 1,200+ Stores",
        "sub": "High speed, zero error, higher store profit"
    }
]

def create_mobile_banner(meta):
    width = 1080
    height = 1920
    banner = Image.new("RGB", (width, height), (3, 20, 14))
    draw = ImageDraw.Draw(banner)
    
    # 1. Smooth Dark Emerald Gradient
    draw_gradient(draw, width, height, (3, 22, 15), (1, 12, 8))
    
    # 2. Ambient Lighting Glow
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse([100, 150, 980, 1050], fill=(22, 101, 52, 120))
    glow_draw.ellipse([250, 300, 830, 900], fill=(132, 204, 22, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    banner.paste(glow, (0, 0), glow)
    
    # 3. Load & Process Photorealistic Human Photo for Top Half (0 to 1250px)
    photo_num = meta["id"]
    photo_path = f"scratch/human_photos/photo_{photo_num}.jpg"
    
    if os.path.exists(photo_path):
        photo = Image.open(photo_path).convert("RGBA")
        
        # Color & Contrast Enhancement
        enhancer = ImageEnhance.Color(photo)
        photo = enhancer.enhance(1.15)
        enhancer_bright = ImageEnhance.Brightness(photo)
        photo = enhancer_bright.enhance(1.05)
        
        pw, ph = photo.size
        target_h = 1350
        scale = target_h / ph
        new_w = int(pw * scale)
        new_h = target_h
        
        if new_w < 1080:
            scale = 1080 / pw
            new_w = 1080
            new_h = int(ph * scale)
            
        photo_resized = photo.resize((new_w, new_h), Image.Resampling.LANCZOS)
        
        crop_x = (new_w - 1080) // 2
        crop_y = 0
        photo_cropped = photo_resized.crop((crop_x, crop_y, crop_x + 1080, crop_y + 1350))
        
        # Create Smooth Bottom Fade Mask (y = 800 to y = 1350)
        mask = Image.new("L", (1080, 1350), 255)
        mask_draw = ImageDraw.Draw(mask)
        
        for y in range(1350):
            if y < 750:
                alpha = 255
            else:
                alpha = int(255 * (1 - (y - 750) / 600) ** 1.6)
            mask_draw.line([(0, y), (1080, y)], fill=max(0, min(255, alpha)))
            
        banner.paste(photo_cropped, (0, 0), mask)

    # 4. Vignette & Top Scrim for Top Header Readability
    top_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    top_draw = ImageDraw.Draw(top_overlay)
    
    for y in range(400):
        alpha = int(180 * (1 - y / 400))
        top_draw.line([(0, y), (1080, y)], fill=(2, 16, 10, alpha))
        
    for y in range(1000, 1920):
        alpha = int(240 * ((y - 1000) / 920))
        top_draw.line([(0, y), (1080, y)], fill=(2, 16, 10, min(255, alpha)))
        
    banner.paste(top_overlay, (0, 0), top_overlay)

    # Save to public/images/ai-banner-mobile-X.jpg
    out_dir = "public/images"
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"ai-banner-mobile-{meta['id']}.jpg")
    banner.save(out_path, quality=94)
    print(f"[OK] Generated Mobile Banner {meta['id']} -> {out_path}")

def main():
    for meta in METADATA:
        create_mobile_banner(meta)

if __name__ == "__main__":
    main()
