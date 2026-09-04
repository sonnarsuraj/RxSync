import os
from PIL import Image, ImageEnhance

def process_real_human_banner(photo_num, output_path):
    width = 1920
    height = 1080
    
    # Create pure dark emerald canvas
    banner = Image.new("RGB", (width, height), (3, 22, 14))
    
    photo_path = f"scratch/human_photos/photo_{photo_num}.jpg"
    if os.path.exists(photo_path):
        photo = Image.open(photo_path).convert("RGBA")
        
        # Color & brightness boost for gorgeous crisp photographic clarity
        enhancer_col = ImageEnhance.Color(photo)
        photo = enhancer_col.enhance(1.1)
        enhancer_bright = ImageEnhance.Brightness(photo)
        photo = enhancer_bright.enhance(1.02)
        
        pw, ph = photo.size
        target_h = 1080
        scale = target_h / ph
        new_w = int(pw * scale)
        new_h = target_h
        
        if new_w < 1150:
            scale = 1150 / pw
            new_w = 1150
            new_h = int(ph * scale)
            
        photo_resized = photo.resize((new_w, new_h), Image.Resampling.LANCZOS)
        
        # Crop to 1150 width x 1080 height
        crop_x = (new_w - 1150) // 2
        photo_cropped = photo_resized.crop((crop_x, 0, crop_x + 1150, 1080))
        
        # Smooth horizontal blend on left edge of the photograph (x=0 to x=350)
        mask = Image.new("L", (1150, 1080), 255)
        mask_draw = Image.new("L", (1150, 1080), 255)
        
        from PIL import ImageDraw
        mdraw = ImageDraw.Draw(mask)
        fade_w = 380
        for x in range(fade_w):
            alpha = int(255 * (x / fade_w) ** 1.6)
            mdraw.line([(x, 0), (x, 1080)], fill=alpha)
            
        # Paste pure photograph on the right side (x = 770 to 1920)
        banner.paste(photo_cropped, (770, 0), mask)
        
    banner.convert("RGB").save(output_path, quality=95)
    print(f"Saved pure real human photo banner: {output_path}")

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
    process_real_human_banner(num, file_mapping[num])

print("All 10 pure real human photo banners generated without graphics!")
