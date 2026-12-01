import re, json, pathlib
from html.parser import HTMLParser
root = pathlib.Path(__file__).resolve().parent.parent
items = set()
class Parser(HTMLParser):
    def handle_data(self, value):
        if re.search('[가-힣]', value): items.add(value.strip())
    def handle_starttag(self, tag, attrs):
        for key,value in attrs:
            if key in ['aria-label','title','alt','placeholder'] and value and re.search('[가-힣]',value): items.add(value)
for name in ['index.html','privacy.html','terms.html','support.html']:
    Parser().feed((root/name).read_text(encoding='utf-8'))
for name in ['app.js','face-quality.js','photo-engine.js','photo-worker.js','photo-zoom.js','native-app.js','onboarding.js','color-palettes.js']:
    source=(root/name).read_text(encoding='utf-8')
    for match in re.finditer(r'''(['"])((?:\\.|(?!\1)[^\\\r\n])*)\1''',source):
        value=match.group(2)
        if re.search('[가-힣]',value) and '<' not in value: items.add(value)
for file in (root/'android/app/src/main/java').rglob('*.java'):
    for match in re.finditer(r'"((?:\\.|[^"\\])*)"',file.read_text(encoding='utf-8')):
        if re.search('[가-힣]',match[1]):items.add(match[1])
out=root/'screenshots/i18n-inventory.json';out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(sorted(items),ensure_ascii=False,indent=2),encoding='utf-8')
print('Total',len(items));print('\n'.join(sorted(x for x in items if len(x)<95)))
