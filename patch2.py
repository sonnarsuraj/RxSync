import os
import re

directories = [
    r"E:\Cursor Testing\RxSync\src\app",
    r"E:\Cursor Testing\RxSync\src\components"
]

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    if 'useActionState' not in content:
        return

    print(f"Processing {filepath}")
    
    def replace_default_value(match):
        full_match = match.group(0)
        name_match = re.search(r'name="([^"]+)"', full_match)
        if not name_match:
            return full_match
        name = name_match.group(1)
        
        # If it doesn't have defaultValue or defaultChecked, add defaultValue
        if 'defaultValue' not in full_match and 'defaultChecked' not in full_match and 'type="checkbox"' not in full_match and 'type="radio"' not in full_match:
            # add defaultValue right after name
            new_tag = full_match.replace(f'name="{name}"', f'name="{name}" defaultValue={{state.fields?.{name} ?? ""}}')
            return new_tag
        return full_match

    new_content = re.sub(r'<(Input|Textarea|input)[^>]*>', replace_default_value, content, flags=re.DOTALL)
    new_content = re.sub(r'<(Input|Textarea|input)\b[^>]*?/>', replace_default_value, new_content, flags=re.DOTALL)
    
    if new_content != content:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(new_content)
        print(f"Updated {filepath}")

for d in directories:
    for root, dirs, files in os.walk(d):
        for file in files:
            if file.endswith('.tsx') and ('form' in file.lower() or 'dialog' in file.lower()):
                process_file(os.path.join(root, file))
