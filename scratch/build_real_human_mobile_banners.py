import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

def draw_gradient(draw, width, height, start_color, end_color):
    """Draw smooth vertical gradient background."""
    for y in range(height):
        r = int(start_color[0] + (end_color[0] - start_color[0]) * y / height)
        g = int(start_color[1] + (end_color[1] - start_color[1]) * y / height)
        b = int(start_color[2] + (end_color[2] - start_color[2]) * y / height)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

def create_mobile_banner(num):
    width = 1080
    height = 1920
    banner = Image.new("RGB", (width, height), (3, 20, 14))
    draw = ImageDraw.Draw(banner)
    
    # 1. Smooth Dark Emerald Background
    draw_gradient(draw, width, height, (3, 22, 15), (1, 12, 8))
    
    # 2. Ambient Glow
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse([100, 150, 980, 1050], fill=(22, 101, 52, 120))
    glow_draw.ellipse([250, 300, 830, 900], fill=(75, 115, 85, 80))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    banner.paste(glow, (0, 0), glow)
    
    # 3. Primary Reference Photo Path
    ref_paths = [
        f"public/images/real-human-hero-{num}.jpg",
        f"scratch/human_photos/photo_{num}.jpg"
    ]
    
    photo_path = None
    for p in ref_paths:
        if os.path.exists(p):
            photo_path = p
            break
            
    if photo_path:
        photo = Image.open(photo_path).convert("RGBA")
        
        # Color & Brightness Enhancement
        enhancer = ImageEnhance.Color(photo)
        photo = enhancer.enhance(1.12)
        enhancer_bright = ImageEnhance.Brightness(photo)
        photo = enhancer_bright.enhance(1.04)
        
        pw, ph = photo.size
        # Target height for top half
        target_h = 1380
        scale = target_h / ph
        new_w = int(pw * scale)
        new_h = target_h
        
        if new_w < 1080:
            scale = 1080 / pw
            new_w = 1080
            new_h = int(ph * scale)
            
        photo_resized = photo.resize((new_w, new_h), Image.Resampling.LANCZOS)
        
        # Center crop horizontally
        crop_x = (new_w - 1080) // 2
        crop_y = 0
        photo_cropped = photo_resized.crop((crop_x, crop_y, crop_x + 1080, crop_y + 1380))
        
        # Create Smooth Bottom Fade Mask (y = 700 to y = 1380)
        mask = Image.new("L", (1080, 1380), 255)
        mask_draw = ImageDraw.Draw(mask)
        
        for y in range(1380):
            if y < 700:
                alpha = 255
            else:
                alpha = int(255 * (1 - (y - 700) / 680) ** 1.5)
            mask_draw.line([(0, y), (1080, y)], fill=max(0, min(255, alpha)))
            
        banner.paste(photo_cropped, (0, 0), mask)

    # 4. Top & Bottom Scrims for mobile legibility
    top_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    top_draw = ImageDraw.Draw(top_overlay)
    
    for y in range(350):
        alpha = int(160 * (1 - y / 350))
        top_draw.line([(0, y), (1080, y)], fill=(2, 16, 10, alpha))
        
    for y in range(950, 1920):
        alpha = int(240 * ((y - 950) / 970))
        top_draw.line([(0, y), (1080, y)], fill=(2, 16, 10, min(255, alpha)))
        
    banner.paste(top_overlay, (0, 0), top_overlay)

    # Save to target naming conventions
    out_dir = "public/images"
    os.makedirs(out_dir, exist_ok=True)
    
    out1 = os.path.join(out_dir, f"real-human-mobile-{num}.jpg")
    out2 = os.path.join(out_dir, f"ai-banner-mobile-{num}.jpg")
    out3 = os.path.join(out_dir, f"real-human-hero-mobile-{num}.jpg")
    
    banner.save(out1, quality=95)
    banner.save(out2, quality=95)
    banner.save(out3, quality=95)
    print(f"[OK] Generated Mobile Banner {num} -> {out1}, {out2} & {out3}")

def main():
    for num in range(1, 11):
        create_mobile_banner(num)

if __name__ == "__main__":
    main()
