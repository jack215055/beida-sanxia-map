import pathlib,json,mimetypes
root=pathlib.Path(__file__).parent
assets={}
for p in (root/'public').iterdir():
 if p.is_file():assets['/'+p.name]={'body':p.read_text(),'type':(mimetypes.guess_type(p.name)[0] or 'application/octet-stream')+'; charset=utf-8'}
(root/'dist/server').mkdir(parents=True,exist_ok=True)
(root/'dist/server/index.js').write_text('const ASSETS='+json.dumps(assets,ensure_ascii=False,separators=(',',':'))+';\n'+(root/'worker/template.js').read_text())
p=root/'.openai/hosting.json';m=json.loads(p.read_text());m.pop('static',None);p.write_text(json.dumps(m,indent=2)+'\n')
print('Built worker with',len(assets),'assets')
