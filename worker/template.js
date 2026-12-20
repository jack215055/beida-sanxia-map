export default {async fetch(request,env,ctx){const url=new URL(request.url);if(url.pathname==='/api/parking'){
  try{
    const pages=await Promise.all([0,1].map(async page=>{
      const response=await fetch('https://data.ntpc.gov.tw/api/datasets/e09b35a5-a738-48cc-b0f5-570b67ad9c78/json?size=1000&page='+page,{signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      return response.json();
    }));
    const counts=Object.fromEntries(pages.flat().map(row=>[row.ID,row.AVAILABLECAR]));
    if(!Object.keys(counts).length)throw Error();
    return Response.json(counts,{headers:{'Cache-Control':'public, max-age=45'}});
  }catch{
    return Response.json({error:'停車場即時資料暫時無法連線'},{status:502});
  }
}
if(url.pathname==='/api/latest'){const key=new Request(url.origin+'/api/latest');const cache=caches.default;const hit=await cache.match(key);if(hit)return hit;try{const upstream=await fetch('https://plvr.land.moi.gov.tw/Download?type=csv&fileName=f_lvr_land_a.csv',{signal:AbortSignal.timeout(20000)});if(!upstream.ok)return new Response('官方資料暫時無法連線',{status:502});const csv=await upstream.text();if(!csv.includes('交易標的'))return new Response('官方資料格式異常',{status:502});const response=new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'public, max-age=43200','X-Content-Type-Options':'nosniff'}});ctx.waitUntil(cache.put(key,response.clone()));return response}catch{return new Response('官方資料暫時無法連線',{status:502})}}
const path=url.pathname==='/'?'/index.html':url.pathname;const asset=ASSETS[path];if(!asset)return new Response('找不到頁面',{status:404});return new Response(asset.binary?Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0)):asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':path.endsWith('.html')?'no-cache':'public, max-age=300','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'}})}};
