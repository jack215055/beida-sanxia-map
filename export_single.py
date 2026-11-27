from pathlib import Path
import re,json,base64
p=Path(__file__).parent/'public';html=(p/'index.html').read_text()
for css in ['maplibre.css','style.css']:html=html.replace('<link rel="stylesheet" href="'+css+'">','<style>'+(p/css).read_text()+'</style>')
icons={f.name:'data:image/svg+xml;base64,'+base64.b64encode(f.read_bytes()).decode() for f in p.glob('icon-*.svg')}
icons.update({f.name:'data:image/png;base64,'+base64.b64encode(f.read_bytes()).decode() for f in p.glob('ref-*.png')})
for name,uri in icons.items():html=html.replace('src="'+name+'"','src="'+uri+'"')
assets={n:json.loads((p/(n+'.json')).read_text()) for n in ['communities','buildings','pois','addresses','transactions','government','basemap']}
bootstrap='const EMBEDDED='+json.dumps(assets,ensure_ascii=False,separators=(',',':'))+';const ICONS='+json.dumps(icons)+';'
js=(p/'app.js').read_text().replace("style:'basemap.json'","style:EMBEDDED.basemap").replace("const r=await fetch(n+'.json');if(!r.ok)throw Error(n);data[n]=await r.json()","data[n]=EMBEDDED[n]")
# Dynamic icons are library assets embedded as data URIs.
js=js.replace('src="icon-${icon}.svg"','src="${ICONS["icon-"+icon+".svg"]}"').replace('src="icon-${def[2]}.svg"','src="${ICONS["icon-"+def[2]+".svg"]}"')
js=js.replace('src="ref-${icon}.png"','src="${ICONS["ref-"+icon+".png"]}"').replace('src="ref-${def[2]}.png"','src="${ICONS["ref-"+def[2]+".png"]}"')
html=html.replace('<script src="maplibre.js"></script>','<script>'+(p/'maplibre.js').read_text().replace('</script','<\\/script')+'</script>').replace('<script src="app.js"></script>','<script>'+bootstrap+js.replace('</script','<\\/script')+'</script>')
out=Path('/Users/yungchunlo/Documents/Codex/2026-11-26/x20/outputs/北大特區互動地圖.html');out.write_text(html);print(out, out.stat().st_size)
