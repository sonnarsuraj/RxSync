import os, glob

action_dir = 'src/lib/actions'
files = glob.glob(os.path.join(action_dir, '*.ts'))
for fpath in files:
    with open(fpath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    if 'const fields = Object.fromEntries(formData.entries());' in content:
        new_content = content.replace(
            'const fields = Object.fromEntries(formData.entries());',
            'const rawFields = Object.fromEntries(formData.entries());\n  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));'
        )
        with open(fpath, 'w', encoding='utf-8') as f:
            f.write(new_content)
        print(f'Patched {fpath}')
