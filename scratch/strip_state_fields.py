import os
import glob
import re

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # Replace defaultValue={state.fields?.propertyName ?? 
    # with defaultValue={
    new_content = re.sub(
        r'defaultValue=\{state\.fields\?\.[\w_]+\s*\?\?\s*',
        r'defaultValue={',
        content
    )
    
    # Replace defaultChecked={state.fields ? state.fields.prop === "on" : (entity?.prop ?? false)}
    # with defaultChecked={entity?.prop ?? false}
    # This is a bit tricky, let's just use a more generic regex for defaultChecked
    new_content = re.sub(
        r'defaultChecked=\{state\.fields\s*\?\s*state\.fields\.[\w_]+\s*===\s*"on"\s*:\s*\((.*?)\)\}',
        r'defaultChecked={\1}',
        new_content
    )

    if new_content != content:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(new_content)
        print(f"Updated {filepath}")

if __name__ == "__main__":
    files = glob.glob('src/app/dashboard/**/*.tsx', recursive=True)
    for f in files:
        process_file(f)
