import os, glob

action_dir = 'src/lib/actions'
files = glob.glob(os.path.join(action_dir, '*.ts'))
for fpath in files:
    with open(fpath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    if '\\"$\\"' in content:
        new_content = content.replace('\\"$\\"', '"$"')
        with open(fpath, 'w', encoding='utf-8') as f:
            f.write(new_content)
        print(f'Fixed {fpath}')
