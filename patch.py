import os
import re

directories = [
    r"E:\Cursor Testing\RxSync\src\app",
    r"E:\Cursor Testing\RxSync\src\components"
]

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # If it's a form using useActionState
    if 'useActionState' not in content:
        return

    print(f"Processing {filepath}")
    
    # We want to replace defaultValue={...} with defaultValue={state.fields?.NAME ?? ...}
    # This is hard via pure regex. Let's do it manually for the known ones by using a replacer function.

    def replace_default_value(match):
        full_match = match.group(0)
        name_match = re.search(r'name="([^"]+)"', full_match)
        if not name_match:
            return full_match
        name = name_match.group(1)
        
        def sub_default(m2):
            inner = m2.group(1)
            if inner.startswith('state.fields'):
                return m2.group(0)
            
            # Handle defaultValue="string" separately if needed, but the regex `defaultValue=\{([^}]+)\}`
            # only matches curly braces.
            return f'defaultValue={{state.fields?.{name} ?? {inner}}}'
        
        new_tag = re.sub(r'defaultValue=\{([^}]+)\}', sub_default, full_match)
        
        # Check for defaultValue="something"
        def sub_default_string(m2):
            inner = m2.group(1)
            return f'defaultValue={{state.fields?.{name} ?? "{inner}"}}'
            
        new_tag = re.sub(r'defaultValue="([^"]+)"', sub_default_string, new_tag)

        def sub_checked(m3):
            inner = m3.group(1)
            if inner.startswith('state.fields'):
                return m3.group(0)
            return f'defaultChecked={{state.fields?.{name} === "on" ?? {inner}}}'
        
        new_tag = re.sub(r'defaultChecked=\{([^}]+)\}', sub_checked, new_tag)
        
        return new_tag

    # Match <Input ...> and <Textarea ...> and <input ...> across newlines if needed, but they might not span.
    # Actually, re.sub with regex over multiple lines for JSX tags requires some care.
    # We'll use re.sub with DOTALL or just match up to />
    
    new_content = re.sub(r'<(Input|Textarea|input)[^>]*>', replace_default_value, content, flags=re.DOTALL)
    
    # Let's handle the case where attributes are on different lines
    # <Input
    #   name="foo"
    #   defaultValue={...}
    # />
    new_content = re.sub(r'<(Input|Textarea|input)\b[^>]*?/>', replace_default_value, content, flags=re.DOTALL)
    
    if new_content != content:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(new_content)
        print(f"Updated {filepath}")

for d in directories:
    for root, dirs, files in os.walk(d):
        for file in files:
            if file.endswith('.tsx') and ('form' in file.lower() or 'dialog' in file.lower()):
                process_file(os.path.join(root, file))
