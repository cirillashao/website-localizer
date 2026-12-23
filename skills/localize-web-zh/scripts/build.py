"""Build one local bookmark guide, one MV3 extension, and a reproducible source kit."""
import argparse
import base64
import gzip
import html
import io
import json
from pathlib import Path
import re
from urllib.parse import quote, urlsplit
import zipfile

ROOT = Path(__file__).resolve().parents[1]

def require(condition, message):
    if not condition:
        raise ValueError(message)

def unique(entries):
    result = {}
    for key, value in entries:
        require(key not in result, 'Duplicate JSON key: ' + key)
        result[key] = value
    return result

def string(v):
    return isinstance(v, str) and v.strip() and '\0' not in v

def validate(site):
    require(isinstance(site, dict), 'Expected a JSON object')
    fields = {'origin','name','start','version','pages','spa','hashRoutes','exclude'}
    require(not set(site)-fields, 'Unexpected site keys: ' + str(set(site)-fields))
    for k, v in [('spa',False),('hashRoutes',False),('exclude',[]),('version','1.0.0')]:
        site.setdefault(k, v)
    require(all(string(site.get(k)) for k in ('name','origin','version','start')), 'Missing site fields')
    origin = site['origin']
    host = urlsplit(origin).hostname
    require(host and origin == 'https://'+host and len(host) <= 253 and
            all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', t)
                for t in host.split('.')), 'Use one exact lowercase HTTPS origin')
    require(len(site['name']) <= 60 and '__MSG_' not in site['name'], 'Invalid display name')
    ver = site['version']
    require(re.fullmatch(r'(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}', ver, re.ASCII)
            and all(int(n) <= 65535 for n in ver.split('.')) and any(int(n) for n in ver.split('.')),
            'Invalid extension version')
    require(type(site['spa']) is bool and type(site['hashRoutes']) is bool and
            (not site['hashRoutes'] or site['spa']), 'hashRoutes requires spa')
    require(isinstance(site['exclude'], list) and all(map(string,site['exclude'])), 'Bad exclude selectors')
    pages = site.get('pages')
    require(isinstance(pages,dict) and site['start'] in pages, 'Start route must be in pages')
    for route, page in pages.items():
        require(route.startswith('/') and not route.startswith('//') and
                not re.search(r'[\x00-\x20?\\*]', route) and
                (site['hashRoutes'] or '#' not in route) and
                not re.search(r'(^|/)\.{1,2}(/|$)',route), 'Invalid route: '+route)
        require(isinstance(page,dict) and set(page) == {'watch','rules'}, 'Expected watch and rules')
        require(isinstance(page['watch'],list) and all(map(string,page['watch'])), 'Bad watch selectors')
        require(isinstance(page['rules'],list) and page['rules'], 'Empty rules: '+route)
        seen = set()
        for i, rule in enumerate(page['rules'], 1):
            label = route+' rule '+str(i)
            require(isinstance(rule,list) and len(rule) in (3,4) and all(map(string,rule)) and
                    (len(rule)==3 or rule[3]=='each'), 'Bad '+label)
            css, en, zh = rule[:3]
            require(css.strip().lower() not in ('*','body','html',':root') and
                    not re.search('[\u3400-\u9fff]',en) and re.search('[\u3400-\u9fff]',zh),
                    'Check selector and translation direction: '+label)
            key = (css.strip(),' '.join(en.split()))
            require(key not in seen, 'Duplicate '+label)
            seen.add(key)
    return site

def pack(items):
    out = io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:
        for name, body in items.items():
            entry = zipfile.ZipInfo(name, date_time=(2026,1,1,0,0,0))
            entry.external_attr = 0o100644 << 16
            z.writestr(entry,body,compress_type=zipfile.ZIP_DEFLATED)
    return out.getvalue()

def b64(data):
    return base64.b64encode(data).decode('ascii')

def pretty(data):
    return json.dumps(data,ensure_ascii=False,indent=2)+'\n'

def build(site, output):
    site = validate(site)
    data = json.dumps(site,ensure_ascii=False,separators=(',',':'))
    runtime = (ROOT/'scripts/runtime.js').read_text(encoding='utf-8').strip()
    call = '('+runtime+')'
    js = call+'(JSON.parse('+json.dumps(data,ensure_ascii=False)+'));\n'
    manifest = {
        'manifest_version':3, 'name':site['name']+' · 简体中文', 'version':site['version'],
        'description':'本地中文翻译，仅修改已适配页面的显示文字。非官方版本。',
        'content_scripts':[{'matches':[site['origin']+'/*'], 'js':['translate.js'], 'run_at':'document_idle'}]
    }
    extension = pack({'manifest.json':pretty(manifest),'translate.js':js})
    raw = b64(gzip.compress(data.encode(),mtime=0))
    invoke = ('void (async()=>{if(location.origin!=='+json.dumps(site['origin'])+')return;'
              'const b=Uint8Array.from(atob("'+raw+'"),c=>c.charCodeAt(0));'
              'const stream=new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));'
              'const config=JSON.parse(await new Response(stream).text());'+call+'(config)})()')
    bookmark = 'javascript:'+quote(invoke,safe='')
    host = urlsplit(site['origin']).hostname
    total = sum(len(p['rules']) for p in site['pages'].values())
    values = dict(NAME=site['name'], HOST=host, BOOKMARK=bookmark, START=site['origin']+site['start'],
                  ARCHIVE='data:application/zip;base64,'+b64(extension), PAGES=len(site['pages']), RULES=total)
    template = (ROOT/'assets/guide.html').read_text(encoding='utf-8')
    require(set(re.findall(r'{{([A-Z]+)}}',template)) == set(values), 'Guide placeholders differ')
    guide = re.sub(r'{{([A-Z]+)}}',lambda m: html.escape(str(values[m[1]]),quote=True),template)
    sources = {'site.json':pretty(site), 'rebuild.txt':
               '在源文件目录运行 python3 scripts/build.py site.json out-new\n'
               'Windows 可用 py -3 scripts/build.py site.json out-new\n请使用未被占用的输出目录。\n'}
    for name in ('scripts/build.py','scripts/runtime.js','scripts/check.mjs','assets/guide.html','references/adapter.md'):
        sources[name] = (ROOT/name).read_bytes()
    output.mkdir(parents=True,exist_ok=False)
    (output/'website-zh.html').write_text(guide,encoding='utf-8')
    (output/'website-zh.zip').write_bytes(extension)
    (output/'website-zh-source.zip').write_bytes(pack(sources))
    print(pretty({'host':host,'routes':len(site['pages']),'rules':total,'bookmark_chars':len(bookmark),
                  'directory':str(output)}),end='')

if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('config',type=Path)
    cli.add_argument('output',type=Path)
    args = cli.parse_args()
    try:
        build(json.loads(args.config.read_text(encoding='utf-8-sig'),object_pairs_hook=unique),args.output)
    except (ValueError,OSError) as exc:
        cli.error(str(exc))
