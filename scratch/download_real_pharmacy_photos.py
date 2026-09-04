import urllib.request
import os

urls = {
    1: "https://images.unsplash.com/photo-1586015555751-63bb77f4322a?q=80&w=1600&auto=format&fit=crop", # Female pharmacist in store counter
    2: "https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=1600&auto=format&fit=crop", # Male pharmacist at checkout
    3: "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?q=80&w=1600&auto=format&fit=crop", # Female pharmacist holding tablet
    4: "https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?q=80&w=1600&auto=format&fit=crop", # Pharmacist checking medicine box
    5: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=1600&auto=format&fit=crop", # Female doctor/pharmacist
    6: "https://images.unsplash.com/photo-1582750433449-648ed127bb54?q=80&w=1600&auto=format&fit=crop", # Pharmacy team collaboration
    7: "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=1600&auto=format&fit=crop", # Senior pharmacist with pharmaceuticals
    8: "https://images.unsplash.com/photo-1576091160550-2173dba999ef?q=80&w=1600&auto=format&fit=crop", # Pharmacist consulting patient
    9: "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?q=80&w=1600&auto=format&fit=crop", # Store scanning POS aisle
    10: "https://images.unsplash.com/photo-1587854692152-cbe660dbde88?q=80&w=1600&auto=format&fit=crop" # Modern pharmacy store interior
}

os.makedirs("scratch/human_photos", exist_ok=True)

headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}

for num, url in urls.items():
    dest = f"scratch/human_photos/photo_{num}.jpg"
    print(f"Downloading photo {num} from {url}...")
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req) as resp, open(dest, 'wb') as f:
            f.write(resp.read())
        print(f"Saved photo_{num}.jpg successfully.")
    except Exception as e:
        print(f"Error downloading photo_{num}: {e}")

print("Done downloading pharmacy photos!")
