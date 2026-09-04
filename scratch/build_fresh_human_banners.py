import os
import shutil
from PIL import Image, ImageEnhance, ImageDraw

def create_fresh_human_banner(photo_num, output_path):
    width = 1920
    height = 1080
    
    # Pure dark emerald background
    banner = Image.new("RGB", (width, height), (3, 22, 14))
    
    photo_path = f"scratch/human_photos/photo_{photo_num}.jpg"
    if os.path.exists(photo_path):
        photo = Image.open(photo_path).convert("RGBA")
        
        # Color & brightness boost for real photograph
        enhancer_col = ImageEnhance.Color(photo)
        photo = enhancer_col.enhance(1.12)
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
        
        # Crop center top
        crop_x = (new_w - 1150) // 2
        photo_cropped = photo_resized.crop((crop_x, 0, crop_x + 1150, 1080))
        
        # Smooth fade mask on left edge (x=0 to x=380)
        mask = Image.new("L", (1150, 1080), 255)
        mdraw = ImageDraw.Draw(mask)
        fade_w = 380
        for x in range(fade_w):
            alpha = int(255 * (x / fade_w) ** 1.6)
            mdraw.line([(x, 0), (x, 1080)], fill=alpha)
            
        # Paste real human photograph on the right side (x = 770 to 1920)
        banner.paste(photo_cropped, (770, 0), mask)
        
    banner.convert("RGB").save(output_path, quality=95)
    print(f"Generated fresh real human photo banner: {output_path}")

file_mapping = {
    1: 'public/images/real-human-hero-1.jpg',
    2: 'public/images/real-human-hero-2.jpg',
    3: 'public/images/real-human-hero-3.jpg',
    4: 'public/images/real-human-hero-4.jpg',
    5: 'public/images/real-human-hero-5.jpg',
    6: 'public/images/real-human-hero-6.jpg',
    7: 'public/images/real-human-hero-7.jpg',
    8: 'public/images/real-human-hero-8.jpg',
    9: 'public/images/real-human-hero-9.jpg',
    10: 'public/images/real-human-hero-10.jpg',
}

for num in range(1, 11):
    create_fresh_human_banner(num, file_mapping[num])

print("All 10 fresh real human photo banners created successfully!")
