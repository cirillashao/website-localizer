// Check only a freshly built local output. Never run a script downloaded from a site.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw Error('node scripts/check.mjs OUTPUT_DIR');
const runtime = fs.readFileSync(fileURLToPath(new URL('./runtime.js',import.meta.url)),'utf8').trim();
const guide = fs.readFileSync(path.join(out,'website-zh.html'),'utf8');
const zip = fs.readFileSync(path.join(out,'website-zh.zip'));
assert.equal(guide.match(/href="data:application\/zip;base64,([^"]+)"/)[1],zip.toString('base64'));
const bookmark = decodeURIComponent(guide.match(/href="javascript:([^"]+)"/)[1]);
new vm.Script(bookmark);
assert(bookmark.includes('('+runtime+')(config)'));
const raw = gunzipSync(Buffer.from(bookmark.match(/atob\("([^"]+)"\)/)[1],'base64')).toString('utf8');
const site = JSON.parse(raw);
const verifyZip = `
import json,sys,zipfile,pathlib
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p/'website-zh.zip') as z:
    assert z.testzip() is None
    assert sorted(z.namelist())==['manifest.json','translate.js']
    m=json.loads(z.read('manifest.json'))
    js=z.read('translate.js').decode()
with zipfile.ZipFile(p/'website-zh-source.zip') as z:
    assert z.testzip() is None
    assert set(z.namelist())=={'site.json','rebuild.txt','scripts/build.py','scripts/check.mjs','scripts/runtime.js','assets/guide.html','references/adapter.md'}
    s=json.loads(z.read('site.json'))
print(json.dumps([m,js,s]))
`;
const [manifest,js,sourceSite] = JSON.parse(execFileSync(process.env.PYTHON || 'python3',
  ['-c',verifyZip,out],{encoding:'utf8',maxBuffer:64*1024*1024}));
assert.deepEqual(sourceSite,site);
assert.equal(manifest.manifest_version,3);
assert.deepEqual(manifest.content_scripts,[{matches:[site.origin+'/*'],js:['translate.js'],run_at:'document_idle'}]);
assert(!manifest.permissions && !manifest.host_permissions && !manifest.background);
assert.equal(js,'('+runtime+')(JSON.parse('+JSON.stringify(raw)+'));\n');
new vm.Script(js);

// Synthetic nodes independent of the submitted translation data.
const el=(text,skip=false)=>{
  const e={closest:()=>skip,childNodes:[]};
  e.childNodes=[{nodeType:3,data:text,isConnected:true,parentElement:e},{nodeType:1,icon:true}];
  return e;
};
const action=el('  Show hint '), field=el('Run',true), dynamic=el('Next');
const fixtures={'.action':[action],'.input':[field],'.other':[el('Run'),el('Run')],
  '.nav':[dynamic],'.late':[],'.item':[el('Tag'),el('Tag')],'.old':[el('Save now')]};
const mock={origin:'https://example.org',version:'1.0.0',exclude:[],spa:true,hashRoutes:true,
  pages:{'/quiz#start':{watch:['.nav'],rules:[['.action','Show hint','显示提示'],['.input','Run','运行'],
    ['.other','Run','运行'],['.nav','Next','下一步'],['.nav','Done','完成'],['.old','Save','保存'],
    ['.item','Tag','标签','each']]}}};
const flags=new Set(),callbacks=[],timers=[];
const window={addEventListener(){}};
const ctx={location:{origin:'https://wrong.example',pathname:'/quiz',hash:'#start'},window,
  document:{documentElement:{hasAttribute:k=>flags.has(k),setAttribute:k=>flags.add(k),matches:()=>false},
    querySelectorAll:k=>fixtures[k]||[]},
  requestAnimationFrame:f=>f(),setInterval:f=>timers.push(f),
  MutationObserver:class {constructor(cb){callbacks.push(cb)} observe(){} disconnect(){}}
};
window.self=window.top=window;
const invoke=()=>vm.runInNewContext('('+runtime+')('+JSON.stringify(mock)+')',ctx);
const label=e=>e.childNodes[0].data, icon=action.childNodes[1];
invoke(); assert.equal(flags.size,0);
ctx.location.origin=mock.origin; invoke(); invoke();
assert.equal(callbacks.length,1);
assert.equal(label(action),'  显示提示 '); assert.equal(action.childNodes[1],icon);
assert.equal(label(field),'Run'); assert.equal(label(fixtures['.other'][0]),'Run');
assert.equal(label(fixtures['.old'][0]),'Save now');
assert.equal(label(fixtures['.item'][1]),'标签');
assert.equal(label(dynamic),'下一步');
dynamic.childNodes[0].data='Done'; callbacks[0](); assert.equal(label(dynamic),'完成');
fixtures['.nav']=[el('Next')];timers[0]();assert.equal(label(fixtures['.nav'][0]),'下一步');
ctx.location.hash='#else';timers[0]();assert.equal(label(action),'  Show hint ');
ctx.location.hash='#start';timers[0]();assert.equal(label(action),'  显示提示 ');
console.log('OK: archive integrity, source parity, bookmark syntax, extension scope, simulated DOM and SPA states.');
console.log('Check actual selectors, translations, interaction and installability on the intended site separately.');
