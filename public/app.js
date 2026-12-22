'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const home=[121.374,24.942],empty={type:'FeatureCollection',features:[]};
let data={},ready=false,selected=null,walkPoints=null,street=false,walkMarkers=[],walkRoutes=[],nameMarkers=[],presaleMarkers=[],forSaleMarkers=[],poiMarkers=[],nearCenter=null,nearYears=1,nearRadius=150,nearRoom='all',buildingPopup=null,builderStats=[],selectedBuilders=new Map();
const BUILDER_COLORS=['#2563eb','#dc2626','#059669','#d97706','#7c3aed','#db2777','#0891b2','#65a30d'];
const PAUJAR_SUBS=new Set(['佳鋐建設','益騏建設','佳陞建設','櫻花建設','協和建設','協合建設','和毅建設','益展建設','合謙建設','合康建設','寶誠建設','和築建設','和發建設','和耀建設','和瑞建設','和鼎建設']);
const canonicalBuilder=raw=>{const s=String(raw||'').trim().replace(/股份有限公司$|有限公司$/,'').trim();if(!s)return'';if(s==='遠雄人壽保險事業')return'遠雄人壽';return s};
const rawCommunityBuilders=f=>{const raw=String(f?.properties?.builder||f?.properties?.lejuFacts?.['建設公司']||'').trim();if(!raw)return[];return[...new Set(raw.split(/[、,，]/).map(canonicalBuilder).filter(Boolean))]};
const communityBuilders=f=>{const list=rawCommunityBuilders(f);if(!list.length)return['未登錄建商'];const out=[];for(const b of list){if(b==='寶佳機構'){if(!out.includes('寶佳機構'))out.push('寶佳機構')}else if(PAUJAR_SUBS.has(b)){if(!out.includes('寶佳機構'))out.push('寶佳機構');const sub=`寶佳機構｜${b}`;if(!out.includes(sub))out.push(sub)}else if(!out.includes(b))out.push(b)}return out};
const communitySubBuilders=f=>rawCommunityBuilders(f).filter(b=>b!=='寶佳機構');
const selectedBuilderColor=f=>{let subColor='';for(const b of communityBuilders(f)){const c=selectedBuilders.get(b);if(!c)continue;if(b!=='寶佳機構')return c;subColor=c}return subColor};
const map=new maplibregl.Map({container:'map',style:'basemap.json?v=20261127-polish1',center:home,zoom:15.45,pitch:46,bearing:-27.2,maxZoom:19});
map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');
const toast=t=>{$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,5500)};
const com=id=>data.communities.features.find(f=>f.properties.id===id);
const communityCount=()=>data.communities.features.filter(f=>f.properties.lejuCanonical).length;
const ageText=d=>d.lejuFacts?.['屋齡']||(d.lejuFacts?.['預計完工日']?'預計完工 '+d.lejuFacts['預計完工日']:d.age!=null?'約 '+d.age+' 年':missing(d));
const missing=d=>d.lejuCanonical?'樂居未提供':'尚未核對';
const txs=id=>data.transactions.features.filter(f=>f.properties.community===id).sort((a,b)=>b.properties.date.localeCompare(a.properties.date));
function communityPriceSummary(id){
  const list=txs(id).map(f=>f.properties).filter(t=>!t.special&&t.residential!==false&&Number(t.unit)>0);
  if(!list.length)return null;
  const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'})),cutoff=new Date(now);
  cutoff.setFullYear(now.getFullYear()-1);
  const recent=list.filter(t=>{const s=t.date,d=/^\d{7}$/.test(s)?new Date(+s.slice(0,3)+1911,+s.slice(3,5)-1,+s.slice(5)):null;return d&&d>=cutoff&&d<=now});
  const pool=recent.length?recent:list;
  const units=pool.map(t=>Number(t.unit)).sort((a,b)=>a-b);
  const mid=Math.round(((units[Math.floor((units.length-1)/2)]+units[Math.floor(units.length/2)])/2)*10)/10;
  const hasUnsplitParking=pool.some(t=>Number(t.parking)===0&&Number(t.parkingArea)>0);
  return {median:mid,count:pool.length,period:recent.length?'近一年':'歷史',hasUnsplitParking};
}
const date=s=>s&&/^\d{7}$/.test(s)?`${Number(s.slice(0,3))+1911}.${s.slice(3,5)}.${s.slice(5,7)}`:s||'—';
const distance=(a,b)=>{const r=Math.PI/180,u=(b[1]-a[1])*r,v=(b[0]-a[0])*r;return 6371000*2*Math.asin(Math.sqrt(Math.sin(u/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(v/2)**2))};
const categories=[['metro','捷運站','metro'],['bus_stop','公車站','bus'],['bicycle_rental','微笑單車','youbike'],['parking','停車場','parking'],['cctv','即時影像','cctv'],['speedcam','測速照相','speedcam'],['hospital,clinic','醫院','hospital'],['park','公園','park'],['school,kindergarten','學校','school'],['post_office','郵局・i郵箱','post'],['police,fire_station,townhall','公機關','gov'],['garbage','垃圾車','garbage'],['garbage-fixed','定點收運','garbage-fixed',true]];
const shops=[['7-11','7-Eleven','7-11'],['family','全家','family'],['hilife','萊爾富','hilife'],['ok','OK','ok'],['shopee','蝦皮店到店・智取店','shopee']];
const markets=[['marketplace','早夜市','market'],['pxmart','全聯','pxmart'],['carrefour','家樂福','market'],['uniprosperity','萬家福','uniprosperity']];
const brandPatterns={'7-11':/7[-－ ]?(?:ELEVEN|11)/i,family:/全家|FamilyMart/i,hilife:/萊爾富|HiLife/i,ok:/^OK|OK便利/i,shopee:/蝦皮|Shopee/i,pxmart:/全聯|PX.?MART/i,carrefour:/家樂福(?!.*停車場)|Carrefour/i,uniprosperity:/萬家福|樂家康/};
const sanyingStations={
  '龍埔':{code:'LB05',towardDingpu:'橫溪',towardYingtao:'三峽'},
  '三峽':{code:'LB06',towardDingpu:'龍埔',towardYingtao:'臺北大學'},
  '臺北大學':{code:'LB07',towardDingpu:'三峽',towardYingtao:'鶯歌車站'}
};
function metroDescription(name){
  const {code,towardDingpu,towardYingtao}=sanyingStations[name];
  return `<strong>${esc(name)}站</strong>
    <p>三鶯線 ${code}</p>
    <p><b>往頂埔站</b><br>下一站：${towardDingpu}</p>
    <p><b>往鶯桃福德站</b><br>下一站：${towardYingtao}</p>
    <p>即時到站時間：暫無資料<br>公告班距：尖峰約 6 分鐘、離峰及假日約 8 分鐘</p>
    <a href="https://www.ntmetro.com.tw/basic/?node=10164" target="_blank" rel="noopener">新北捷運車站資訊</a>`;
}
const matchesPOI=(f,key)=>brandPatterns[key]?brandPatterns[key].test(f.properties.name):key==='metro'?f.properties.category==='station'&&Object.hasOwn(sanyingStations,f.properties.name):key.split(',').includes(f.properties.category);
function option([cat,name,icon,unavailable]){return `<label${unavailable?' class="unavailable" title="尚未串接資料來源"':''}><input type="checkbox" value="${cat}"${unavailable?' disabled':''}><img src="ref-${icon}.png" alt="">${name}${unavailable?'<span class="sr-only">（尚未串接）</span>':''}</label>`}
$('#services').innerHTML=categories.map(option).join('');$('#shops').innerHTML=shops.map(option).join('');$('#markets').innerHTML=markets.map(option).join('');
const toolDefs=[['north','轉回正北','compass'],['reset','回到起始畫面','house'],['walk','步行時間','footprints'],['street','街景','person-standing'],['sun','日照示意','sun'],['locate','地址／社區定位','map-pin']];
$('#tools').innerHTML=toolDefs.map(([id,label,icon])=>`<button id="${id}" aria-label="${label}" title="${label}"${['walk','street','sun'].includes(id)?' aria-pressed="false"':''}><img src="ref-tool-${id}.svg" alt=""></button>`).join('');
function visible(id,value){if(map.getLayer(id))map.setLayoutProperty(id,'visibility',value?'visible':'none')}
function select(id){selected=id;map.setFilter('selected',['==',['get','id'],id||'__none__']);map.setFilter('selected-buildings',['==',['get','community'],id||'__none__']);renderNames()}
function closePanels(){detailMarkers.forEach(marker=>marker.remove());detailMarkers=[];clearDetailRoute();if(ready)map.setFilter('detail-building-outline',['==',['get','id'],'__none__']);if(buildingPopup){buildingPopup.remove();buildingPopup=null}if(ready){map.getSource('near-rings').setData(empty);map.getSource('near-sales').setData(empty)}for(const id of ['popup','nearby','searchPanel','detail'])$('#'+id).hidden=true;document.body.classList.remove('detail-open');map.easeTo({padding:{top:0,right:0,bottom:0,left:0},duration:200});}
const communityForSale=id=>data['for-sale']?.byCommunity?.[id]||[];
function forSaleSection(id){
  const list=communityForSale(id);
  if(!list.length)return '';
  const units=list.map(x=>+x.u).filter(v=>v>0);
  const avgU=units.length?(units.reduce((s,v)=>s+v,0)/units.length).toFixed(1):'';
  return `<details class="forsale-box"${list.length<=8?' open':''}><summary>目前在架待售（${list.length} 件${avgU?` · 均開價 ${avgU} 萬/坪`:''}）</summary><div class="forsale-list">${list.map(x=>{
    const meta=[x.rm,x.fl,x.tp?`總${x.tp}坪`:'',x.mp?`主${x.mp}坪`:'',x.pk?'含車位':''].filter(Boolean).join(' · ');
    return `<div class="forsale-item"><div class="forsale-item-top"><strong>${esc(x.t||'待售物件')}</strong>${x.src?`<span>${esc(x.src)}${x.cnt?` · ${esc(x.cnt)}`:''}</span>`:''}</div>${meta?`<div class="forsale-item-meta">${esc(meta)}</div>`:''}<div class="forsale-item-price">${x.p?`${Number(x.p).toLocaleString()} 萬`:'開價洽詢'}<small>${x.u?`${x.u} 萬／坪`:''}</small></div></div>`;
  }).join('')}</div></details>`;
}
function showPopup(id,point,building){const f=com(id);if(!f)return;closePanels();select(id);const d=f.properties,b=building||{},content=$('#popup'),builder=d.lejuFacts?.['建設公司']||d.builder,households=d.households?d.households+' 戶':null,floors=b.levels?esc(b.levels)+' 層':(d.lejuFacts?.['總樓高']||d.otherFacts?.['總樓高']),buildingType=d.lejuFacts?.['建物型態'],priceInfo=communityPriceSummary(id),fs=communityForSale(id),fsPrices=fs.map(x=>+x.p).filter(v=>v>0),fsRange=fs.length?(fsPrices.length?`${fs.length} 件（${Math.min(...fsPrices).toLocaleString()}～${Math.max(...fsPrices).toLocaleString()}萬）`:`${fs.length} 件`):null;content.hidden=false;content.innerHTML=`<h2>${esc(d.lejuName||d.name)}</h2><dl class="facts"><dt>地址</dt><dd>${esc(d.address||d.addresses?.[0]||'待補')}</dd>${b.address?`<dt>本棟門牌</dt><dd>${esc(b.address)}</dd>`:''}<dt>參考單價</dt><dd>${priceInfo?`<strong>${priceInfo.median} 萬／坪</strong> <span class="popup-price-meta">（${priceInfo.period} ${priceInfo.count} 筆${priceInfo.hasUnsplitParking?' · 含未拆車位':''}）</span>`:'暫無可對應成交'}</dd>${fsRange?`<dt>在架待售</dt><dd>${esc(fsRange)}</dd>`:''}${builder?`<dt>建商</dt><dd>${esc(builder)}</dd>`:''}${households?`<dt>戶數</dt><dd>${esc(households)}</dd>`:''}${floors?`<dt>樓高</dt><dd>${esc(floors)}</dd>`:''}<dt>屋齡</dt><dd>${esc(ageText(d))}</dd>${buildingType?`<dt>型態</dt><dd>${esc(buildingType)}</dd>`:''}</dl><small>${d.lejuChecked?'樂居公開資料 · 核對 '+esc(d.lejuChecked):'基本資料尚待核對'}<br>${esc(d.locationNote&&d.area?d.locationNote:'門牌與建物：OSM 圖資')}</small><div class="popup-actions"><button id="more">看詳細資料 →</button><a class="popup-report" href="community.html?id=${encodeURIComponent(id)}" target="_blank" rel="noopener">獨立分析頁 ↗</a><button id="market">區域行情</button></div>`;$('#more').onclick=()=>showDetail(id);$('#market').disabled=!d.center;$('#market').onclick=()=>showNearby(d.center,id);const location=point||d.center;if(location){const card=new maplibregl.Popup({className:'location-card',maxWidth:'260px',offset:12,closeOnClick:false}).setLngLat(location).setDOMContent(content).addTo(map);buildingPopup=card;card.on('close',()=>{document.body.append(content);content.hidden=true;if(buildingPopup===card)buildingPopup=null})}}

const normalizeAddress=value=>String(value||'').normalize('NFKC').replace(/\s+/g,'').replace(/^新北市/,'').replace(/^(?:三峽區|樹林區)/,'').replace(/(\d+)號[-之](\d+)$/,'$1-$2號').replace(/(?<=\d)之(?=\d)/g,'-');
function search(){if(!ready)return;const q=normalizeAddress($('#search').value);const fs=data.communities.features.filter(f=>q?[f.properties.name,f.properties.lejuName,f.properties.address,...(f.properties.addresses||[])].some(s=>normalizeAddress(s).includes(q)):f.properties.lejuCanonical).sort((a,b)=>(a.properties.lejuName||a.properties.name).localeCompare(b.properties.lejuName||b.properties.name,'zh-Hant'));const ads=q?data.addresses.features.filter(f=>normalizeAddress(f.properties.name).includes(q)).slice(0,8):[];$('#results').innerHTML=`<p class="sub">${q?'找到 '+(fs.length+ads.length)+' 個結果':'樂居名錄 '+fs.length+' 個社區 · 含三峽舊市區'}，請選擇。</p>`;for(const f of fs){const d=f.properties,b=document.createElement('button');b.innerHTML=`<strong>${esc(d.lejuName||d.name)}</strong><small>${esc(d.address||d.addresses?.[0]||'北大特區')}${d.center?'':' · 位置待核對，可查資料'}</small>`;b.onclick=()=>showDetail(d.id);$('#results').append(b)}for(const f of ads){const b=document.createElement('button');b.textContent=f.properties.name;b.onclick=()=>{closePanels();map.flyTo({center:f.geometry.coordinates,zoom:18});new maplibregl.Popup().setLngLat(f.geometry.coordinates).setText(f.properties.name).addTo(map)};$('#results').append(b)}}
function splitDoorNumbers(value){
  const address=normalizeAddress(value);
  if(!address)return [];
  const parts=address.split(/(?<=號)[;；、,，]+/).filter(Boolean);
  if(parts.length>1)return parts.flatMap(splitDoorNumbers);
  const match=address.match(/^(.*[路街巷弄段])((?:[0-9]+(?:-[0-9]+)?)(?:[;；、][0-9]+(?:-[0-9]+)?)*)號$/);
  return match?match[2].split(/[;；、]/).map(number=>match[1]+number+'號'):[address];
}

function doorKey(addr){
  const m=normalizeAddress(addr).match(/^(.*[路街巷弄段]\d+(?:-\d+)?)/);
  return m?m[1]:normalizeAddress(addr);
}
function baseDoorKey(addr){
  return doorKey(addr).replace(/(?:-\d+)+$/,'');
}
function streetPrefix(addr){
  const m=normalizeAddress(addr).match(/^(.+?[路街段])/);
  return m?m[1]:'';
}
function lanePrefix(addr){
  const m=normalizeAddress(addr).match(/^(.+?[路街段](?:\d+巷(?:\d+弄)?)?)/);
  return m?m[1]:'';
}
function shortDoorLabel(addr,singleStreet,singleLane){
  const s=normalizeAddress(addr);
  if(!s)return '';
  if(singleLane){
    const rest=s.replace(/^.+?[路街段](?:\d+巷(?:\d+弄)?)?/,'');
    return rest||s;
  }
  if(singleStreet){
    const rest=s.replace(/^.+?[路街段]/,'');
    return rest||s;
  }
  const lane=s.match(/(\d+巷(?:\d+弄)?\d+(?:-\d+)?號?)$/);
  if(lane)return lane[1];
  const m=s.match(/^([^\d]{2}).*[路街段](.+)$/);
  return m?m[1]+m[2]:s;
}
function doorFloorNetAreas(door){
  const key=doorKey(door);
  if(!key)return '';
  const byArea=new Map();
  for(const f of data.transactions.features){
    const t=f.properties;
    if(t.special)continue;
    if(doorKey(t.address)!==key)continue;
    const net=Math.round((Number(t.area||0)-Number(t.parkingArea||0))*10)/10;
    if(net<=0)continue;
    const fl=String(t.floor||'').replace(/\s+/g,'');
    if(!byArea.has(net))byArea.set(net,new Set());
    if(fl)byArea.get(net).add(fl);
  }
  const hist=data['door-areas']?.[key];
  if(Array.isArray(hist)){
    for(const [area,fls] of hist){
      if(!byArea.has(area))byArea.set(area,new Set());
      if(Array.isArray(fls))for(const fl of fls)if(fl)byArea.get(area).add(fl);
    }
  }
  if(!byArea.size){
    const fd=data['foundi-door-areas']?.[key];
    if(!Array.isArray(fd)||!fd.length)return '';
    if(fd.length===1){
      const [mp,tp]=fd[0];
      return mp>0?`登記面積：主 ${mp}坪 / 總 ${tp}坪`:`登記總面積 ${tp}坪`;
    }
    return '登記：'+fd.slice(0,3).map(([mp,tp,fls])=>{
      const flText=Array.isArray(fls)&&fls.length?fls.slice(0,2).join('、')+(fls.length>2?'等':''):'';
      const areaText=mp>0?`主${mp}/總${tp}坪`:`總${tp}坪`;
      return flText?`${flText} ${areaText}`:areaText;
    }).join(' · ')+(fd.length>3?' 等':'');
  }
  const entries=[...byArea.entries()].sort((a,b)=>a[0]-b[0]);
  if(entries.length===1){
    const [area]=entries[0];
    return `不含車位 ${area}坪`;
  }
  return '不含車位：'+entries.map(([area,fls])=>{
    const flText=[...fls].slice(0,3).join('、')+(fls.size>3?'等':'');
    return flText?`${flText} ${area}坪`:`${area}坪`;
  }).join(' · ');
}

function communityAddressSection(d){
  const primary=splitDoorNumbers(d.lejuFacts?.['地址']||d.address);
  const mapped=new Set((d.addresses||[]).flatMap(splitDoorNumbers));
  const otherPrimary=new Set(data.communities.features.filter(f=>f.properties.id!==d.id&&f.properties.lejuCanonical)
    .flatMap(f=>splitDoorNumbers(f.properties.lejuFacts?.['地址']||f.properties.address)));
  const other=(!primary.length||primary.some(address=>mapped.has(address)))?
    [...mapped].filter(address=>!primary.includes(address)&&!otherPrimary.has(address))
      .sort((a,b)=>a.localeCompare(b,'zh-Hant',{numeric:true})):[];
  const rows=addresses=>addresses.map(address=>{const area=doorFloorNetAreas(address);return `<li><span>${esc(address)}</span>${area?`<span class="door-area">${esc(area)}</span>`:''}</li>`}).join('');
  return `<section class="community-addresses" aria-label="詳細門牌"><h3>詳細門牌</h3>
    ${primary.length?`<p>主要門牌${d.leju?` · <a href="${esc(d.leju)}" target="_blank" rel="noopener">樂居 ↗</a>`:''}</p><ul>${rows(primary)}</ul>`:
      `<p>${d.address?`現有資料標示 ${esc(d.address)}，詳細門牌待查證。`:'主要門牌待查證。'}</p>`}
    ${other.length?`<details${other.length<=8?' open':''}><summary>圖資門牌（${other.length} 筆）</summary>
      <p>${d.osm?`依 <a href="${esc(d.osm)}" target="_blank" rel="noopener">OpenStreetMap ↗</a> 的社區範圍整理。`:'依建物輪廓與門牌點位圖資整理。'}</p><ul>${rows(other)}</ul></details>`:
      primary.length?'<p>其他門牌待查證。</p>':''}
  </section>`;
}
let detailMarkers=[],detailRoute=null,detailRouteMarkers=[];

function clearDetailRoute(){
  detailRoute?.abort();
  detailRoute=null;
  if(!detailRouteMarkers.length)return;
  detailRouteMarkers.forEach(marker=>marker.remove());
  detailRouteMarkers=[];
  map.getSource('route').setData(empty);
}

function communityGeometry(feature){
  return ['Polygon','MultiPolygon'].includes(feature.geometry?.type);
}

function footprintPolygons(feature){
  return feature.geometry.type==='MultiPolygon'?feature.geometry.coordinates:[feature.geometry.coordinates];
}

function footprintAnchor(feature){
  const rings=footprintPolygons(feature).map(polygon=>polygon[0]);
  const ring=rings.reduce((largest,current)=>footprintArea(current)>footprintArea(largest)?current:largest);
  const ymin=Math.min(...ring.map(point=>point[1]));
  const ymax=Math.max(...ring.map(point=>point[1]));
  const y=(ymin+ymax)/2;
  const crossings=[];
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [ax,ay]=ring[j],[bx,by]=ring[i];
    if((ay>y)!==(by>y))crossings.push(ax+(y-ay)*(bx-ax)/(by-ay));
  }
  crossings.sort((a,b)=>a-b);
  let best=ring[0],width=0;
  for(let i=0;i+1<crossings.length;i+=2){
    const a=crossings[i],b=crossings[i+1],point=[(a+b)/2,y];
    if(b-a>width&&contains(point,feature)){width=b-a;best=point}
  }
  return best;
}

function footprintArea(ring){
  const [x,y]=ring[0];
  return Math.abs(ring.reduce((total,[ax,ay],i)=>{
    const [bx,by]=ring[(i+1)%ring.length];
    return total+(ax-x)*(by-y)-(bx-x)*(ay-y);
  },0));
}

function communityCameraPadding(){
  const panel=$('#detail').getBoundingClientRect();
  return matchMedia('(max-width: 700px)').matches?
    {left:24,right:24,top:26,bottom:Math.round(panel.height)+22}:
    {left:56,right:Math.round(panel.width)+48,top:64,bottom:64};
}

function focusCommunity(coordinates,center){
  const padding=communityCameraPadding();
  if(coordinates.length<2){
    if(center)map.flyTo({center,zoom:18.5,padding});
    return;
  }
  const bounds=new maplibregl.LngLatBounds(coordinates[0],coordinates[0]);
  coordinates.forEach(point=>bounds.extend(point));
  // fitBounds resets bearing unless supplied. Preserve the user's map orientation.
  map.fitBounds(bounds,{padding,bearing:map.getBearing(),pitch:map.getPitch(),maxZoom:19,linear:true});
}

function buildingFloorDetails(shape,doors,communityFloors){
  const sourceLevels=String(shape.properties.levels??'').trim();
  if(/^[1-9]\d*$/.test(sourceLevels))return {value:sourceLevels+' 層',source:'建物圖資'};

  const observed=new Set();
  for(const record of data.transactions.features){
    const {address,totalFloors}=record.properties;
    if(!totalFloors||!contains(record.geometry.coordinates,shape))continue;
    const door=normalizeAddress(address.match(/^(?:新北市)?(?:三峽區|樹林區)([^號]+號(?:之\d+)?)/)?.[1]);
    if(doors.has(door))observed.add(totalFloors.replace(/\s+/g,''));
  }
  if(observed.size===1)return {value:[...observed][0],source:'同門牌實價登錄'};
  if(observed.size>1)return {value:'樓層待核對',source:'同棟門牌的登錄資料有差異'};
  if(communityFloors)return {value:'樓層待查證',source:'社區資料 '+communityFloors};
  return {value:'樓層待查證',source:''};
}

function nearestPointOnShape(point,shape){
  const polys=footprintPolygons(shape);
  if(!polys.length)return null;
  const aspect=Math.cos(point[1]*Math.PI/180);
  let best=null,bestDist=Infinity;
  for(const poly of polys){
    const ring=poly[0];
    if(!ring||ring.length<2)continue;
    for(let i=0;i<ring.length-1;i++){
      const [ax,ay]=ring[i],[bx,by]=ring[i+1];
      const dx=(bx-ax)*aspect,dy=by-ay;
      const len2=dx*dx+dy*dy;
      const t=len2>0?Math.max(0,Math.min(1,((point[0]-ax)*aspect*dx+(point[1]-ay)*dy)/len2)):0;
      const px=ax+t*(bx-ax),py=ay+t*(by-ay);
      const d2=Math.pow((point[0]-px)*aspect,2)+Math.pow(point[1]-py,2);
      if(d2<bestDist){bestDist=d2;best=[px,py]}
    }
  }
  return best?{point:best,dist2:bestDist}:null;
}

function renderCommunityPlan(feature,buildings){
  const panel=$('#communityPlan');
  const list=$('#communityBuildingRows');
  if(!buildings.length)list.textContent='個別建物輪廓待查證，請先查看社區樓高與下方門牌資料。';
  const outlines=buildings.length?buildings:communityGeometry(feature)?[feature]:[];
  const coordinates=outlines.flatMap(outline=>footprintPolygons(outline).flat(2));
  $('#fitCommunity').disabled=!coordinates.length&&!feature.properties.center;
  $('#fitCommunity').onclick=()=>focusCommunity(coordinates,feature.properties.center);
  if(!coordinates.length){
    panel.innerHTML='<div class="plan-empty"><strong>建物輪廓待查證</strong><span>可先查看已收錄的門牌和周邊資料。</span></div>';
    const {center,address}=feature.properties;
    if(center){
      const marker=document.createElement('span');
      marker.className='community-location-pin';
      marker.textContent='社區位置';
      marker.title=address||'社區定位';
      detailMarkers.push(new maplibregl.Marker({element:marker,anchor:'bottom'}).setLngLat(center).addTo(map));
    }
    focusCommunity([],center);
    return;
  }
  const d=feature.properties;
  const communityFloors=d.otherFacts?.['總樓高']||d.lejuFacts?.['總樓高'];
  const addressCoordMap=new Map(),baseCoordMap=new Map();
  for(const a of data.addresses.features){
    const k=doorKey(a.properties.name),bk=baseDoorKey(a.properties.name);
    if(k&&!addressCoordMap.has(k))addressCoordMap.set(k,a.geometry.coordinates);
    if(bk&&!baseCoordMap.has(bk))baseCoordMap.set(bk,a.geometry.coordinates);
  }
  const rawDoors=(d.lejuDoorsVerified&&d.addresses?.length)?d.addresses:[d.address,d.lejuFacts?.['地址'],...(d.addresses||[])];
  const allDoors=[...new Set(rawDoors.flatMap(splitDoorNumbers))]
    .sort((a,b)=>a.localeCompare(b,'zh-Hant',{numeric:true}));
  let ordered=[];
  if(allDoors.length){
    ordered=allDoors.map(door=>{
      const dk=doorKey(door),bk=baseDoorKey(door);
      const coord=addressCoordMap.get(dk)||baseCoordMap.get(bk);
      let shape=null,linkTo=null,useCoord=coord;
      if(buildings.length){
        shape=buildings.find(b=>b.properties.address&&splitDoorNumbers(b.properties.address).some(ad=>doorKey(ad)===dk||baseDoorKey(ad)===bk))||null;
        if(shape&&useCoord&&buildings.some(b=>b!==shape&&contains(useCoord,b)))useCoord=null;
        if(!shape&&useCoord)shape=buildings.find(b=>contains(useCoord,b))||null;
        if(!shape&&useCoord){
          let bestDist=Infinity;
          for(const b of buildings){
            const hit=nearestPointOnShape(useCoord,b);
            if(hit&&hit.dist2<bestDist){bestDist=hit.dist2;shape=b;linkTo=hit.point}
          }
        }
        if(!shape){
          const st=streetPrefix(door);
          if(st)shape=buildings.find(b=>b.properties.address&&b.properties.address.includes(st))||null;
        }
        if(!shape)shape=buildings[0];
        if(useCoord&&shape&&!contains(useCoord,shape)&&!linkTo){
          linkTo=nearestPointOnShape(useCoord,shape)?.point||footprintAnchor(shape);
        }
      }
      const point=useCoord||(shape?footprintAnchor(shape):d.center);
      const floors=shape?buildingFloorDetails(shape,new Set([door]),communityFloors):{value:communityFloors||'樓層待查證',source:communityFloors?'社區資料':''};
      const netArea=doorFloorNetAreas(door);
      return {shape,point,linkTo,address:door,mappedDoor:false,floors,netArea};
    }).filter(item=>item.point);
  }
  if(!ordered.length){
    ordered=buildings.map(shape=>{
      const properties=shape.properties;
      const doors=new Set(splitDoorNumbers(properties.address));
      const address=properties.address||[...doors].join('、');
      const floors=buildingFloorDetails(shape,doors,buildings.length===1?communityFloors:'');
      const netArea=address?doorFloorNetAreas(address):'';
      return {shape,point:footprintAnchor(shape),linkTo:null,address,mappedDoor:false,floors,netArea};
    });
  }

  const width=800,height=390;
  const cWest=Math.min(...coordinates.map(p=>p[0])),cEast=Math.max(...coordinates.map(p=>p[0]));
  const cSouth=Math.min(...coordinates.map(p=>p[1])),cNorth=Math.max(...coordinates.map(p=>p[1]));
  const boundsCoords=[...coordinates];
  for(const item of ordered){
    const [lng,lat]=item.point;
    if(lng>=cWest-0.0025&&lng<=cEast+0.0025&&lat>=cSouth-0.0025&&lat<=cNorth+0.0025)boundsCoords.push(item.point);
  }
  const west=Math.min(...boundsCoords.map(p=>p[0])),east=Math.max(...boundsCoords.map(p=>p[0]));
  const south=Math.min(...boundsCoords.map(p=>p[1])),north=Math.max(...boundsCoords.map(p=>p[1]));
  const aspect=Math.cos((north+south)/2*Math.PI/180);
  const xspan=(east-west)*aspect,yspan=north-south;
  const scale=Math.min(640/(xspan||1),265/(yspan||1));
  const project=([lng,lat])=>[width/2+(lng-(west+east)/2)*scale*aspect,height/2+((north+south)/2-lat)*scale];

  const singleStreet=new Set(ordered.map(o=>streetPrefix(o.address)).filter(Boolean)).size<=1;
  const singleLane=singleStreet&&new Set(ordered.map(o=>lanePrefix(o.address)).filter(Boolean)).size<=1;
  const labels=ordered.map((o,i)=>shortDoorLabel(o.address,singleStreet,singleLane)||String(i+1));
  const estW=i=>Math.max(40,labels[i].length*17+14);
  const pinPos=ordered.map(item=>project(item.point));
  const groups=[];
  for(let i=0;i<pinPos.length;i++){
    const g=groups.find(grp=>Math.hypot(pinPos[i][0]-pinPos[grp[0]][0],pinPos[i][1]-pinPos[grp[0]][1])<3);
    if(g)g.push(i);else groups.push([i]);
  }
  for(const g of groups){
    if(g.length<2)continue;
    const cols=Math.ceil(Math.sqrt(g.length));
    const rows=Math.ceil(g.length/cols);
    const [cx,cy]=pinPos[g[0]];
    const stepX=Math.max(58,Math.max(...g.map(estW))+8);
    g.forEach((idx,k)=>{
      const col=k%cols,row=Math.floor(k/cols);
      pinPos[idx]=[cx+(col-(cols-1)/2)*stepX,cy+(row-(rows-1)/2)*44];
    });
  }
  for(let iter=0;iter<70;iter++){
    for(let i=0;i<pinPos.length;i++){
      for(let j=i+1;j<pinPos.length;j++){
        const dx=pinPos[j][0]-pinPos[i][0],dy=pinPos[j][1]-pinPos[i][1];
        const minX=(estW(i)+estW(j))/2+6,minY=42;
        if(Math.abs(dx)<minX&&Math.abs(dy)<minY){
          const ox=(minX-Math.abs(dx))/2,oy=(minY-Math.abs(dy))/2;
          if(ox<oy){
            const sx=dx>=0?1:-1;
            pinPos[i][0]-=sx*ox;pinPos[j][0]+=sx*ox;
          }else{
            const sy=dy>=0?1:-1;
            pinPos[i][1]-=sy*oy;pinPos[j][1]+=sy*oy;
          }
        }
      }
      pinPos[i][0]=Math.max(44,Math.min(width-44,pinPos[i][0]));
      pinPos[i][1]=Math.max(24,Math.min(height-24,pinPos[i][1]));
    }
  }

  const groupedMode=buildings.length>=2&&ordered.length>14;
  const buildingGroups=[];
  const shapeToGroup=new Map();
  ordered.forEach((item,idx)=>{
    const key=item.shape||null;
    if(!shapeToGroup.has(key)){
      shapeToGroup.set(key,buildingGroups.length);
      buildingGroups.push({shape:key,indices:[],anchor:key?footprintAnchor(key):item.point});
    }
    buildingGroups[shapeToGroup.get(key)].indices.push(idx);
  });
  buildingGroups.forEach((g,gi)=>{
    const first=ordered[g.indices[0]].address,last=ordered[g.indices[g.indices.length-1]].address;
    g.short=`${gi+1}棟`;
    g.title=`第 ${gi+1} 棟`;
    g.range=g.indices.length>1?`${first}～${last.replace(/^.+?[路街巷弄段]/,'')}`:first;
    g.floors=ordered[g.indices[0]].floors;
  });

  panel.innerHTML='<div class="plan-map"><canvas width="800" height="390" aria-label="社區建物配置圖"></canvas><span class="plan-north" aria-hidden="true">↑ 北</span></div><div id="planSelection" class="plan-selection" aria-live="polite" hidden></div>';
  const diagram=panel.querySelector('.plan-map');
  const ctx=diagram.querySelector('canvas').getContext('2d');
  const draw=(shape,fill,stroke,lineWidth)=>{
    ctx.beginPath();
    for(const polygon of footprintPolygons(shape))for(const ring of polygon){
      ring.forEach((point,i)=>ctx[i?'lineTo':'moveTo'](...project(point)));
      ctx.closePath();
    }
    ctx.fillStyle=fill;
    ctx.strokeStyle=stroke;
    ctx.lineWidth=lineWidth;
    ctx.fill('evenodd');
    ctx.stroke();
  };
  const surrounding=data.buildings.features.filter(shape=>!buildings.includes(shape)&&communityGeometry(shape)&&
    footprintPolygons(shape).some(polygon=>polygon[0].some(point=>{
      const [x,y]=project(point);
      return x>=0&&x<=width&&y>=0&&y<=height;
    })));
  let active=-1,activeGroup=-1;
  const repaint=()=>{
    ctx.clearRect(0,0,width,height);
    surrounding.forEach(shape=>draw(shape,'#e3e6df','#d0d6cc',1.4));
    const activeShape=active>=0?ordered[active]?.shape:(activeGroup>=0?buildingGroups[activeGroup]?.shape:null);
    outlines.forEach(shape=>{
      const isHit=activeShape&&shape===activeShape;
      draw(shape,isHit?'#e8a867':buildings.length?'#f4d8af':'#efe4d1',isHit?'#94531b':'#ad7846',isHit?4:2);
    });
    ordered.forEach((item,i)=>{
      if(!item.linkTo)return;
      if(groupedMode&&shapeToGroup.get(item.shape||null)!==activeGroup)return;
      const [px,py]=pinPos[i];
      const [tx,ty]=project(item.linkTo);
      const isSel=i===active;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(px,py);
      ctx.lineTo(tx,ty);
      ctx.strokeStyle=isSel?'#94531b':'rgba(148,83,27,0.5)';
      ctx.lineWidth=isSel?2.6:1.4;
      if(!isSel)ctx.setLineDash([4,3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(tx,ty,isSel?4:2.6,0,Math.PI*2);
      ctx.fillStyle=isSel?'#94531b':'rgba(148,83,27,0.75)';
      ctx.fill();
      ctx.restore();
    });
  };
  repaint();
  const controls=[];
  const groupControls=[];
  const syncModeVisibility=()=>{
    if(!groupedMode)return;
    const overview=activeGroup===-1;
    groupControls.forEach(({pill,mapPill,header},gi)=>{
      pill.hidden=!overview;
      mapPill.hidden=!overview;
      header.setAttribute('aria-pressed',String(gi===activeGroup));
    });
    controls.forEach(({label,badge,gIdx})=>{
      const show=!overview&&gIdx===activeGroup;
      label.hidden=!show;
      badge.hidden=!show;
    });
  };
  const selectGroup=(gi,fromMap)=>{
    active=-1;
    activeGroup=gi;
    const g=gi>=0?buildingGroups[gi]:null;
    map.setFilter('detail-building-outline',['==',['get','id'],g?.shape?g.shape.properties.id:'__none__']);
    controls.forEach(({label,badge,row})=>{
      for(const c of [label,badge,row])c.setAttribute('aria-pressed','false');
    });
    syncModeVisibility();
    repaint();
    const info=$('#planSelection');
    if(!g){
      info.hidden=true;
      if(!fromMap)focusCommunity(coordinates,feature.properties.center);
      return;
    }
    info.hidden=false;
    info.innerHTML=`<strong>${esc(g.title)}（${g.indices.length} 個門牌）</strong><span>${esc(g.range)}</span><button type="button" class="plan-reset-btn">顯示全部棟別</button>`;
    info.querySelector('.plan-reset-btn').onclick=()=>selectGroup(-1,false);
    if(!fromMap)focusCommunity(g.shape?footprintPolygons(g.shape).flat(2):[],g.anchor);
  };
  const choose=(index,fromMap)=>{
    active=index;
    const gIdx=shapeToGroup.get(ordered[index].shape||null);
    if(groupedMode)activeGroup=gIdx;
    const {shape,point,address,floors,netArea}=ordered[index];
    map.setFilter('detail-building-outline',['==',['get','id'],shape?shape.properties.id:'__none__']);
    syncModeVisibility();
    repaint();
    controls.forEach(({label,badge,row},i)=>{
      for(const control of [label,badge,row])control.setAttribute('aria-pressed',String(i===index));
    });
    const info=$('#planSelection');
    info.hidden=false;
    info.innerHTML=`<strong>${esc(address||'門牌待查證')}</strong>${netArea?`<span>${esc(netArea)}</span>`:''}<span>${esc(floors.value)}${floors.source?' · '+esc(floors.source):''}</span>${groupedMode?'<button type="button" class="plan-reset-btn">顯示全部棟別</button>':''}`;
    if(groupedMode)info.querySelector('.plan-reset-btn').onclick=()=>selectGroup(-1,false);
    if(!fromMap)focusCommunity(shape?footprintPolygons(shape).flat(2):[],point);
  };
  const mapPoints=ordered.map(item=>[...item.point]);
  const mapGroups=[];
  for(let i=0;i<mapPoints.length;i++){
    const g=mapGroups.find(grp=>Math.hypot(mapPoints[i][0]-mapPoints[grp[0]][0],mapPoints[i][1]-mapPoints[grp[0]][1])<0.000015);
    if(g)g.push(i);else mapGroups.push([i]);
  }
  for(const g of mapGroups){
    if(g.length<2)continue;
    const cols=Math.ceil(Math.sqrt(g.length));
    const rows=Math.ceil(g.length/cols);
    const [cx,cy]=mapPoints[g[0]];
    const stepLng=0.000055,stepLat=0.000048;
    g.forEach((idx,k)=>{
      const col=k%cols,row=Math.floor(k/cols);
      mapPoints[idx]=[cx+(col-(cols-1)/2)*stepLng,cy+((rows-1)/2-row)*stepLat];
    });
  }
  if(groupedMode){
    buildingGroups.forEach((g,gi)=>{
      const [px,py]=project(g.anchor);
      const pill=document.createElement('button');
      const mapPill=document.createElement('button');
      for(const btn of [pill,mapPill]){
        btn.type='button';
        btn.className='building-pill';
        btn.textContent=g.short;
        btn.title=`${g.title}（${g.indices.length} 個門牌）· ${g.range}`;
        btn.setAttribute('aria-pressed','false');
      }
      pill.classList.add('plan-pill');
      pill.style.left=`${100*px/width}%`;
      pill.style.top=`${100*py/height}%`;
      pill.onclick=()=>selectGroup(gi,false);
      mapPill.onclick=event=>{event.stopPropagation();selectGroup(gi,true)};
      diagram.append(pill);
      detailMarkers.push(new maplibregl.Marker({element:mapPill}).setLngLat(g.anchor).addTo(map));

      const header=document.createElement('button');
      header.type='button';
      header.className='building-group-header';
      header.setAttribute('aria-pressed','false');
      header.innerHTML=`<span>${esc(g.title)} · ${esc(g.range)}</span><small>${g.indices.length} 個門牌 · ${esc(g.floors.value)}</small>`;
      header.onclick=()=>selectGroup(gi,false);
      groupControls.push({pill,mapPill,header});
    });
  }
  const makeDoorItem=(index)=>{
    const {address,floors,netArea,shape}=ordered[index];
    const [x,y]=pinPos[index];
    const mapPoint=mapPoints[index];
    const gIdx=shapeToGroup.get(shape||null);
    const label=document.createElement('button');
    const badge=document.createElement('button');
    const row=document.createElement('button');
    row.type='button';
    row.className='community-building-row';
    row.setAttribute('aria-pressed','false');
    row.innerHTML=`<span class="building-row-number">${index+1}</span>
      <span>${esc(address||'門牌待查證')}${netArea?`<small class="building-door-area">${esc(netArea)}</small>`:''}</span>
      <span class="building-row-floor">${esc(floors.value)}${floors.source?`<small>${esc(floors.source)}</small>`:''}</span>`;
    row.onclick=()=>choose(index,false);
    list.append(row);
    const shortLabel=shortDoorLabel(address,singleStreet,singleLane)||String(index+1);
    for(const button of [label,badge]){
      button.type='button';
      button.textContent=shortLabel;
      button.className='community-building-number';
      button.title=`${address||'門牌待查證'} · ${floors.value}`;
      button.setAttribute('aria-label',button.title);
      button.setAttribute('aria-pressed','false');
    }
    label.classList.add('plan-number');
    label.style.left=`${100*x/width}%`;
    label.style.top=`${100*y/height}%`;
    label.onclick=()=>choose(index,false);
    badge.onclick=event=>{event.stopPropagation();choose(index,true)};
    controls[index]={label,badge,row,gIdx};
    diagram.append(label);
    detailMarkers.push(new maplibregl.Marker({element:badge}).setLngLat(mapPoint).addTo(map));
  };
  if(groupedMode){
    buildingGroups.forEach((g,gi)=>{
      list.append(groupControls[gi].header);
      g.indices.forEach(makeDoorItem);
    });
    syncModeVisibility();
  }else{
    ordered.forEach((_,index)=>makeDoorItem(index));
  }
  $('#planNote').textContent=groupedMode?
    `共 ${buildingGroups.length} 棟、${ordered.length} 個門牌。點選任一棟別或下方門牌，即可展開該棟個別門牌位置。${feature.properties.footprintSource?' 輪廓來源：'+feature.properties.footprintSource+'。':''}`:
    buildings.length?
      `地圖與配置圖的序號可互相對照。序號是看圖用，門牌依圖資收錄。${feature.properties.footprintSource?' 輪廓來源：'+feature.properties.footprintSource+'。':''}`:
      '目前收錄社區範圍，個別建物輪廓待查證。';
  focusCommunity(coordinates,feature.properties.center);
}

function renderCommunityDestinations(center){
  const list=$('#destinations');
  if(!center){list.textContent='社區位置待查證，暫無法計算距離。';return}
  const groups=[
    ['採買',[['超市','supermarket'],['市場','marketplace'],['便利商店','convenience']]],
    ['通勤',[['捷運','metro'],['公車站','bus_stop'],['YouBike','bicycle_rental']]],
    ['學校與生活',[['學校','school'],['公園','park'],['醫療','hospital','clinic']]],
  ];
  const nearest=new Map();
  for(const place of data.pois.features){
    const {category,name}=place.properties;
    if(!name)continue;
    const dist=distance(center,place.geometry.coordinates);
    if(dist<(nearest.get(category)?.dist??Infinity))nearest.set(category,{place,dist});
  }
  for(const [name,categories] of groups){
    const section=document.createElement('section');
    section.className='detail-destination-group';
    const title=document.createElement('h4');
    title.textContent=name;
    section.append(title);
    for(const [label,...types] of categories){
      const entry=types.map(type=>nearest.get(type)).filter(Boolean).sort((a,b)=>a.dist-b.dist)[0];
      if(!entry)continue;
      const {place,dist}=entry;
      const button=document.createElement('button');
      button.className='place-row';
      button.setAttribute('aria-pressed','false');
      button.innerHTML=`<span class="tag">${label}</span><strong>${esc(place.properties.name)}</strong><small>${Math.round(dist)} 公尺 ↗</small>`;
      button.onclick=()=>showCommunityRoute(center,place,button);
      section.append(button);
    }
    if(section.children.length>1)list.append(section);
  }
  if(!list.children.length)list.textContent='地圖尚無附近設施資料。';
}

async function getWalkingRoute(start,end,signal){
  const response=await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${start.join(',')};${end.join(',')}?overview=full&geometries=geojson`,{signal});
  if(!response.ok)throw Error('Walking route unavailable');
  const {routes}=await response.json();
  if(!routes?.length)throw Error('Walking route unavailable');
  return routes[0];
}

async function showCommunityRoute(center,place,button){
  clearDetailRoute();
  if(walkPoints){
    walkPoints=null;
    walkMarkers.forEach(marker=>marker.remove());
    walkMarkers=[];
    $('#walk').classList.remove('active');
    $('#walk').setAttribute('aria-pressed','false');
  }
  map.getSource('route').setData(empty);
  const controller=new AbortController();
  detailRoute=controller;
  const target=place.geometry.coordinates;
  const status=$('#communityRouteStatus');
  for(const row of $('#destinations').querySelectorAll('button'))row.setAttribute('aria-pressed',String(row===button));
  status.textContent=`正在查詢前往 ${place.properties.name} 的步行路線…`;
  detailRouteMarkers=[center,target].map((point,i)=>new maplibregl.Marker({color:i?'#ad472c':'#267d73',scale:.7}).setLngLat(point).addTo(map));
  try{
    const route=await getWalkingRoute(center,target,AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
    if(controller.signal.aborted)return;
    map.getSource('route').setData({type:'Feature',geometry:route.geometry,properties:{}});
    focusCommunity(route.geometry.coordinates,center);
    status.textContent=`${place.properties.name} · 步行約 ${Math.ceil(route.duration/60)} 分鐘 · ${Math.round(route.distance)} 公尺`;
  }catch{
    if(controller.signal.aborted)return;
    focusCommunity([center,target],center);
    status.textContent='暫時無法取得步行路線，地圖已標出起點和目的地。';
  }
}

function parseRocDate(s){
  const t=String(s||'').trim();
  if(/^\d{7}$/.test(t))return new Date(+t.slice(0,3)+1911,+t.slice(3,5)-1,+t.slice(5,7));
  if(/^\d{6}$/.test(t))return new Date(+t.slice(0,2)+1911,+t.slice(2,4)-1,+t.slice(4,6));
  return null;
}
function roomBucket(rooms){
  const r=String(rooms??'').trim();
  if(r==='0'||r==='1')return '1房/套房';
  if(r==='2')return '2房';
  if(r==='3')return '3房';
  if(/^\d+$/.test(r)&&+r>=4)return '4房以上';
  return '未分房';
}
const TREND_SERIES=[
  ['1房/套房','#0891b2'],
  ['2房','#2563eb'],
  ['3房','#d97706'],
  ['4房以上','#7c3aed'],
  ['未分房','#64748b'],
];
function renderCommunityTrendChart(id){
  const host=$('#communityTrend');
  if(!host)return;
  const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'}));
  const cutoff=new Date(now.getFullYear()-2,now.getMonth(),now.getDate());
  const rows=txs(id).map(f=>({t:f.properties,dt:parseRocDate(f.properties.date)}))
    .filter(({t,dt})=>!t.special&&t.residential!==false&&+t.unit>0&&dt&&dt>=cutoff&&dt<=now)
    .sort((a,b)=>a.dt-b.dt);
  if(!rows.length){
    host.innerHTML='<p class="trend-empty">近兩年暫無可對應的住宅實價登錄紀錄。</p>';
    return;
  }
  const byBucket=new Map();
  for(const item of rows){
    const b=roomBucket(item.t.rooms);
    if(!byBucket.has(b))byBucket.set(b,[]);
    byBucket.get(b).push(item);
  }
  const active=new Set([...byBucket.keys()]);
  host.innerHTML='<div class="trend-legend" role="group" aria-label="房型篩選"></div><div class="trend-canvas-wrap"><canvas width="800" height="360" aria-label="社區近兩年各房型單價走勢圖"></canvas><div class="trend-tip" hidden></div></div>';
  const legend=host.querySelector('.trend-legend');
  const canvas=host.querySelector('canvas');
  const tip=host.querySelector('.trend-tip');
  let plottedPoints=[];
  function draw(){
    const dpr=window.devicePixelRatio||1;
    const w=canvas.clientWidth||430,h=canvas.clientHeight||190;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    const visibleRows=rows.filter(r=>active.has(roomBucket(r.t.rooms)));
    if(!visibleRows.length){
      ctx.fillStyle='#7a838a';ctx.font='12px sans-serif';ctx.textAlign='center';
      ctx.fillText('請至少選取一種房型',w/2,h/2);plottedPoints=[];return;
    }
    const pad={l:42,r:16,t:16,b:28};
    const pw=w-pad.l-pad.r,ph=h-pad.t-pad.b;
    const units=visibleRows.map(r=>+r.t.unit);
    let minU=Math.floor(Math.min(...units)-2),maxU=Math.ceil(Math.max(...units)+2);
    if(maxU-minU<6){minU=Math.max(0,minU-2);maxU+=2}
    const minT=cutoff.getTime(),maxT=Math.max(now.getTime(),visibleRows[visibleRows.length-1].dt.getTime());
    const xOf=dt=>pad.l+((dt.getTime()-minT)/Math.max(1,maxT-minT))*pw;
    const yOf=u=>pad.t+(1-(u-minU)/(maxU-minU))*ph;
    ctx.strokeStyle='#e4e6df';ctx.lineWidth=1;ctx.fillStyle='#6b7280';ctx.font='10px sans-serif';ctx.textAlign='right';ctx.textBaseline='middle';
    const steps=4;
    for(let i=0;i<=steps;i++){
      const u=minU+(maxU-minU)*(i/steps),y=yOf(u);
      ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();
      ctx.fillText(u.toFixed(0)+'萬',pad.l-6,y);
    }
    ctx.textAlign='center';ctx.textBaseline='top';
    for(let i=0;i<=4;i++){
      const tMs=minT+(maxT-minT)*(i/4),dt=new Date(tMs),x=xOf(dt);
      const rocY=dt.getFullYear()-1911,m=String(dt.getMonth()+1).padStart(2,'0');
      ctx.fillText(`${rocY}/${m}`,x,h-pad.b+8);
    }
    plottedPoints=[];
    for(const [bucket,color] of TREND_SERIES){
      if(!active.has(bucket)||!byBucket.has(bucket))continue;
      const list=byBucket.get(bucket);
      const byMonth=new Map();
      for(const item of list){
        const mk=`${item.dt.getFullYear()}-${item.dt.getMonth()}`;
        if(!byMonth.has(mk))byMonth.set(mk,{dt:new Date(item.dt.getFullYear(),item.dt.getMonth(),15),vals:[]});
        byMonth.get(mk).vals.push(+item.t.unit);
      }
      const linePts=[...byMonth.values()].sort((a,b)=>a.dt-b.dt).map(m=>({
        x:xOf(m.dt),
        y:yOf(m.vals.reduce((s,v)=>s+v,0)/m.vals.length)
      }));
      if(linePts.length>1){
        ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();
        linePts.forEach((p,idx)=>idx?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
        ctx.stroke();
      }
      for(const item of list){
        const x=xOf(item.dt),y=yOf(+item.t.unit);
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,3.8,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.stroke();
        plottedPoints.push({x,y,bucket,color,item});
      }
    }
  }
  for(const [bucket,color] of TREND_SERIES){
    const list=byBucket.get(bucket);
    if(!list)continue;
    const avg=(list.reduce((s,r)=>s+ +r.t.unit,0)/list.length).toFixed(1);
    const btn=document.createElement('button');
    btn.type='button';btn.className='trend-pill';
    btn.innerHTML=`<i style="background:${color}"></i><span>${bucket}</span><small>(${avg}萬 · ${list.length}筆)</small>`;
    btn.onclick=()=>{if(active.has(bucket))active.delete(bucket);else active.add(bucket);btn.classList.toggle('off',!active.has(bucket));draw()};
    legend.appendChild(btn);
  }
  canvas.onmousemove=e=>{
    const rect=canvas.getBoundingClientRect();
    const mx=e.clientX-rect.left,my=e.clientY-rect.top;
    let best=null,bestD=144;
    for(const pt of plottedPoints){
      const d=(pt.x-mx)**2+(pt.y-my)**2;
      if(d<bestD){bestD=d;best=pt}
    }
    if(!best){tip.hidden=true;return}
    const t=best.item.t;
    const addr=normalizeAddress(t.address||'');
    tip.hidden=false;
    tip.innerHTML=`<strong>${esc(best.bucket)} · ${t.unit} 萬/坪</strong>${addr?`<br>${esc(addr)}`:''}<br>${date(t.date)} · ${Number(t.price).toLocaleString()}萬${t.floor?` · ${esc(t.floor)}`:''}`;
    tip.style.left=Math.min(Math.max(8,best.x-60),Math.max(8,canvas.clientWidth-220))+'px';
    tip.style.top=Math.max(4,best.y-58)+'px';
  };
  canvas.onmouseleave=()=>{tip.hidden=true};
  draw();
}

function showDetail(id){
  const feature=com(id);
  if(!feature)return;
  closePanels();
  select(id);
  const d=feature.properties;
  const facts={...d.lejuFacts,...d.otherFacts};
  const builder=facts['建設公司']||d.builder;
  const address=facts['地址']||d.address||d.addresses?.[0];
  const buildings=data.buildings.features.filter(shape=>shape.properties.community===id&&communityGeometry(shape));
  buildings.sort((a,b)=>String(a.properties.id).localeCompare(String(b.properties.id),'en',{numeric:true}));
  const priceInfo=communityPriceSummary(id);
  const metrics=[
    ['戶數',facts['總戶數']||(d.households?`${d.households} 戶`:'待查證')],
    ['樓高',facts['總樓高']||'待查證'],
    ['屋齡',ageText(d)],
    [priceInfo?`${priceInfo.period}行情`:'實價行情',priceInfo?`${priceInfo.median} 萬/坪（${priceInfo.count}筆）`:'暫無成交'],
  ];
  const factOrder=['土地使用分區','基地面積','公設比','建物型態','構造種類','格局與坪數','坪數規劃','管理費','車位類別','車位數量','國小學區','國中學區','建築設計','營造公司'];
  const extra=[...new Set([...factOrder,...Object.keys(facts)])]
    .filter(key=>facts[key]&&!['地址','總戶數','總樓高','屋齡','預計完工日','建設公司'].includes(key));
  const panel=$('#detail');
  document.body.classList.add('detail-open');
  panel.hidden=false;
  panel.innerHTML=`<header>
    <div class="detail-handle" aria-hidden="true"></div>
    <button class="close" aria-label="關閉社區詳細資料">關閉</button>
    <small>${esc(d.area||'北大特區生活圈')}</small>
    <h2>${esc(d.lejuName||d.name)}</h2>
    <p class="detail-address">${esc(address||'主要門牌待查證')}</p>
    <p class="detail-builder">建商 ${esc(builder||'待查證')}${d.builderSource?` <a href="${esc(d.builderSource)}" target="_blank" rel="noopener">來源 ↗</a>`:''}</p>
    <div class="detail-report-actions">
      <a class="btn-report" href="community.html?id=${encodeURIComponent(id)}" target="_blank" rel="noopener">開啟獨立分析頁 ↗</a>
      <button type="button" class="btn-copy-link" id="copyComLink">複製分享連結</button>
    </div>
    <div class="detail-metrics">${metrics.map(([label,value])=>`<div><small>${label}</small><strong>${esc(value)}</strong></div>`).join('')}</div>
  </header>
  <div class="detail-content">
    <div class="section-heading"><h3>社區建物配置</h3><button id="fitCommunity">回到社區範圍 ↗</button></div>
    <div id="communityPlan"></div><p id="planNote"></p>
    <section class="trend-section" aria-labelledby="communityTrendHeading">
      <h3 id="communityTrendHeading">近兩年各房型單價走勢</h3>
      <div id="communityTrend"></div>
    </section>
    ${forSaleSection(id)}
    <section class="community-building-list" aria-labelledby="communityBuildingHeading">
      <h3 id="communityBuildingHeading">各門牌坪數與地上樓層</h3>
      <div id="communityBuildingRows"></div>
    </section>
    ${communityAddressSection(d)}
    <section class="detail-walk"><h3>周邊生活與步行路線</h3>
    <p>從社區中心出發，列表顯示直線距離。</p>
    <output id="communityRouteStatus" aria-live="polite"></output><div id="destinations"></div></section>
    <details class="basic-facts" open><summary>社區基本資料</summary>
      <dl class="facts">
      ${extra.map(key=>`<dt>${esc(key)}</dt><dd>${esc(facts[key])}</dd>`).join('')}</dl>
      ${d.factsNote?`<p>${esc(d.factsNote)}</p>`:''}
      <p>${esc(d.locationNote||'位置依 OSM 圖資對應。')}${d.locationSource?` <a href="${esc(d.locationSource)}" target="_blank" rel="noopener">定位來源 ↗</a>`:''}</p>
      <div class="chips">${d.leju?`<a href="${esc(d.leju)}" target="_blank" rel="noopener">樂居資料 ↗</a>`:''}
      ${d.otherFactsSource?`<a href="${esc(d.otherFactsSource)}" target="_blank" rel="noopener">補充來源 ↗</a>`:''}
      ${d.osm?`<a href="${esc(d.osm)}" target="_blank" rel="noopener">OSM 圖資 ↗</a>`:''}</div>
      ${d.lejuChecked?`<p>樂居資料核對 ${esc(d.lejuChecked)}</p>`:''}
    </details>
    <button class="place-row" id="detailMarket"><span class="tag">成交</span><strong>查看附近實價登錄</strong><small>→</small></button>
  </div>`;
  panel.querySelector('.close').onclick=()=>{closePanels();select(null)};
  $('#copyComLink').onclick=()=>{const u=`${location.origin}${location.pathname.replace(/[^/]*$/,'')}community.html?id=${encodeURIComponent(id)}`;navigator.clipboard?.writeText(u).then(()=>toast('已複製社區獨立分析頁連結')).catch(()=>toast(u))};
  $('#detailMarket').disabled=!d.center;
  $('#detailMarket').onclick=()=>showNearby(d.center,id);
  renderCommunityPlan(feature,buildings);
  renderCommunityTrendChart(id);
  renderCommunityDestinations(d.center);
}
function ring(center,radius){return {type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[Array.from({length:73},(_,i)=>{const a=i/72*Math.PI*2;return [center[0]+Math.cos(a)*radius/(111320*Math.cos(center[1]*Math.PI/180)),center[1]+Math.sin(a)*radius/111320]})]}}}
function showNearby(center,id){closePanels();nearCenter=center;nearRoom='all';select(id);$('#nearby').hidden=false;const d=com(id)?.properties;$('#nearby').innerHTML=`<button class="close" aria-label="關閉附近成交">×</button><h2>附近成交 <b id="salesCount"></b></h2><p class="sub">${esc(d?.name||'所選位置')} · 依交易日期篩選</p><div id="nearRooms" class="near-rooms" role="group" aria-label="依房數分析"></div><p id="nearRoomSummary" class="near-room-summary" hidden></p><div id="salesList"></div><div class="near-controls"><button data-years="1">最近一年</button><button data-years="2">最近二年</button><button data-radius="150">150 公尺</button><button data-radius="300">300 公尺</button></div><small class="sub">內政部實價登錄 · 可對應門牌之部分案件</small>`;$('#nearby .close').onclick=()=>{$('#nearby').hidden=true;map.getSource('near-rings').setData(empty);map.getSource('near-sales').setData(empty)};$('#nearRooms').onclick=e=>{const btn=e.target.closest('button[data-room]');if(!btn)return;nearRoom=btn.dataset.room;renderNearby()};$('#nearby .near-controls').onclick=e=>{if(e.target.dataset.years)nearYears=+e.target.dataset.years;if(e.target.dataset.radius)nearRadius=+e.target.dataset.radius;renderNearby()};renderNearby();map.flyTo({center,zoom:16.3,pitch:35})}
function renderNearby(){
  const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'})),cutoff=new Date(now);
  cutoff.setFullYear(now.getFullYear()-nearYears);
  const allRows=data.transactions.features.map(f=>({f,d:distance(nearCenter,f.geometry.coordinates)})).filter(({f,d})=>{
    const t=parseRocDate(f.properties.date);
    return d<=nearRadius&&t&&t>=cutoff&&t<=now;
  }).sort((a,b)=>b.f.properties.date.localeCompare(a.f.properties.date));
  const byRoom=new Map();
  for(const r of allRows){
    const b=roomBucket(r.f.properties.rooms);
    if(!byRoom.has(b))byRoom.set(b,[]);
    byRoom.get(b).push(r);
  }
  if(nearRoom!=='all'&&!byRoom.has(nearRoom))nearRoom='all';
  const roomsEl=$('#nearRooms');
  if(roomsEl){
    roomsEl.innerHTML='';
    const mkBtn=(room,label,sub)=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.dataset.room=room;
      if(nearRoom===room)btn.className='active';
      btn.innerHTML=`<span>${esc(label)}</span>${sub?`<small>${esc(sub)}</small>`:''}`;
      roomsEl.appendChild(btn);
    };
    mkBtn('all','全部',`${allRows.length}筆`);
    for(const [bucket] of TREND_SERIES){
      const list=byRoom.get(bucket);
      if(!list)continue;
      const valid=list.map(x=>x.f.properties).filter(p=>!p.special&&p.residential!==false&&+p.unit>0);
      const avg=valid.length?(valid.reduce((s,p)=>s+ +p.unit,0)/valid.length).toFixed(1):'';
      mkBtn(bucket,bucket,avg?`${list.length}筆 · 均${avg}萬`:`${list.length}筆`);
    }
  }
  const rows=nearRoom==='all'?allRows:(byRoom.get(nearRoom)||[]);
  const sumEl=$('#nearRoomSummary');
  if(sumEl){
    const valid=rows.map(x=>x.f.properties).filter(p=>!p.special&&p.residential!==false&&+p.unit>0);
    if(valid.length){
      const units=valid.map(p=>+p.unit),prices=valid.map(p=>+p.price).filter(v=>v>0);
      const avg=(units.reduce((s,v)=>s+v,0)/units.length).toFixed(1);
      const minU=Math.min(...units).toFixed(1),maxU=Math.max(...units).toFixed(1);
      const priceRange=prices.length?` ｜ 總價 ${Math.round(Math.min(...prices)).toLocaleString()}～${Math.round(Math.max(...prices)).toLocaleString()} 萬`:'';
      sumEl.hidden=false;
      sumEl.textContent=`${nearRoom==='all'?'全房型':nearRoom}均價 ${avg} 萬/坪（${minU}～${maxU} 萬）${priceRange}`;
    }else sumEl.hidden=true;
  }
  $('#salesCount').textContent=rows.length+' 筆';
  $('#salesList').innerHTML=rows.length?'':'<p class="sub">此條件沒有收錄到可對應門牌的成交，不代表沒有交易。</p>';
  rows.forEach(({f,d})=>{const t=f.properties,b=document.createElement('button'),netArea=Math.round((Number(t.area||0)-Number(t.parkingArea||0))*10)/10,areaLabel=netArea>0?`不含車位 ${netArea}坪`:`${t.area}坪`,unsplit=Number(t.parking)===0&&Number(t.parkingArea)>0,isPre=t.use==='預售屋',roomPart=t.rooms?`${esc(t.rooms)}房`:(isPre?'預售屋':''),parkingText=unsplit?`含車位 ${t.parkingArea}坪 <span class="parking-warn">車位價未拆算</span>`:(isPre&&Number(t.parkingArea)===0?(Number(t.parking)>0?`車位 ${t.parking}萬`:'無車位'):`車位 ${t.parking}萬 / ${t.parkingArea}坪`);b.className='sale';b.innerHTML=`<div class="date"><span>${date(t.date)}</span><span>${Math.round(d)} 公尺</span></div><strong>${esc(t.address)}</strong><p>${[esc(t.floor),roomPart,areaLabel].filter(Boolean).join(' · ')}</p><p>${parkingText}${t.special?' · 特殊交易':''}</p><div class="price">${Number(t.price).toLocaleString()}萬 <span>${t.unit} 萬／坪</span></div>`;b.onclick=()=>{$('#salesList .selected')?.classList.remove('selected');b.classList.add('selected');map.flyTo({center:f.geometry.coordinates,zoom:18,pitch:40});new maplibregl.Popup().setLngLat(f.geometry.coordinates).setHTML(`<strong>${esc(t.address)}</strong><p>${date(t.date)} · ${t.unit} 萬／坪</p>`).addTo(map)};$('#salesList').append(b)});
  map.getSource('near-sales').setData({type:'FeatureCollection',features:rows.map(x=>x.f)});
  map.getSource('near-rings').setData({type:'FeatureCollection',features:[ring(nearCenter,nearRadius)]});
  for(const b of $('#nearby').querySelectorAll('[data-years]'))b.classList.toggle('active',+b.dataset.years===nearYears);
  for(const b of $('#nearby').querySelectorAll('[data-radius]'))b.classList.toggle('active',+b.dataset.radius===nearRadius);
}
let bikeStations=new Map(),bikeFetching=false,bikeMessage='',bikeTimer=null;
const bikeMarkers=new Map();
const bikeSelected=()=>!!$('#services input[value="bicycle_rental"]:checked');
function bikeTime(raw){const m=String(raw||'').match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})$/);return m?new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`):null}
function poiDescription(f){const d=f.properties;
  if(d.category==='post_office'&&d.sourceUrl){
    return `<strong>${esc(d.name)}</strong><p>${esc(d.address)}<br>${esc(d.hours)}<br>${esc(d.phone)}</p><a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener">中華郵政營業據點</a>`;
  }
  if(d.source==='蝦皮官方門市查詢'||d.storeType==='智取店')return `<strong>${esc(d.name)}</strong><p>${esc(d.address)}</p>${d.hours?`<p>${esc(d.hours)}</p>`:''}<small>門市類型：${esc(d.storeType)} · 核對 ${esc(d.checked)}<br><a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener">門市名稱與地址來源 ↗</a>；營運狀態請以蝦皮公告為準。</small>`;if(d.category==='speedcam')return `<strong>${esc(d.name)}</strong><p>速限 ${esc(d.limit)} km/h · ${esc(d.direction)}</p><small>新北市政府警察局 · ${esc(d.checked)} 擷取，非即時執法狀態</small>`;if(d.stationId)return bikeDetails(d);return `${esc(d.name)} · OSM據點資料`}
const collectionTypes=[['garbageDays','一般垃圾'],['recyclingDays','資源回收'],['foodscrapsDays','廚餘']];
const collectionClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function collectionToday(){
  const parts=Object.fromEntries(collectionClock.formatToParts(new Date()).map(({type,value})=>[type,value]));
  return {day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday),time:parts.hour+':'+parts.minute};
}
function collectionRuns(point,day){
  return (point.schedules||[]).map(run=>({run,types:collectionTypes.filter(([key])=>run[key]?.includes(day)).map(([,label])=>label)}))
    .filter(({types})=>types.length).sort((a,b)=>a.run.time.localeCompare(b.run.time));
}
function collectionDetails(point){
  const {day}=collectionToday();
  const runs=collectionRuns(point,day);
  const weekdays='日一二三四五六';
  const days=values=>values?.length?'週'+values.map(n=>weekdays[n]).join('、'):'—';
  return `<div class="collection-card"><small>沿線收運點 · ${esc(point.district)} ${esc(point.village)}</small>
    <h2>${esc(point.name)}</h2><p>今天星期${weekdays[day]}的表定時間</p>
    ${runs.length?`<ul class="collection-today">${runs.map(({run,types})=>`<li><b>${esc(run.time)}</b> ${types.join('、')}<small>${esc(run.route)}${run.memo?' · '+esc(run.memo):''}</small></li>`).join('')}</ul>`:'<p>今天無表定班次。</p>'}
    <details><summary>每週收運時間</summary><div class="collection-schedules">${(point.schedules||[]).map(run=>`<section><b>${esc(run.time)} · ${esc(run.route)}</b><dl>${collectionTypes.map(([key,label])=>`<dt>${label}</dt><dd>${days(run[key])}</dd>`).join('')}</dl></section>`).join('')}</div></details>
    <p class="collection-note">班表核對 ${esc(point.checked)}。臨時停收或改道請查看環保局公告。</p>
    <a href="https://crd-rubbish.epd.ntpc.gov.tw/dispPageBox/Ntpcepd/NtpMP.aspx?ddsPageID=MAP" target="_blank" rel="noopener">新北市官方收運查詢 ↗</a>
  </div>`;
}
function bikeCount(value){
  return value!=null && /^\d+$/.test(String(value)) ? Number(value) : null;
}
function bikeFresh(live){
  const time=bikeTime(live?.mday);
  const age=time ? Date.now()-time.getTime() : Infinity;
  return age>=-60000 && age<300000;
}
function bikeDetails(station){
  const live=bikeStations.get(station.stationId);
  const fresh=bikeFresh(live);
  const count=bikeCount(live?.sbi_quantity), free=bikeCount(live?.bemp);
  const total=bikeCount(live?.tot_quantity);
  const standard=bikeCount(live?.yb2_quantity), electric=bikeCount(live?.eyb_quantity);
  const status=!fresh ? '即時站況暫無資料' : String(live.act)!=='1' ? '場站暫停營運'
    : `可借 <b>${count ?? '—'}</b> 台 · 可還 <b>${free ?? '—'}</b> 位`;
  const time=fresh ? bikeTime(live.mday).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Taipei'}) : '';
  return `<strong>微笑單車 · ${esc(station.name)}</strong>
    <p class="bike-status">${status}</p>
    ${fresh && String(live.act)==='1' && standard!=null && electric!=null ? `<p>一般車 ${standard} 台 · 電輔車 ${electric} 台</p>` : ''}
    <p>${esc(live?.ar || station.address)}${total!=null ? ` · ${total} 個車柱` : ''}</p>
    <small>${time ? `站點 ${esc(time)} 回報 · ` : ''}YouBike 微笑單車</small>`;
}
function updateBikeMarkers(){
  for(const {station,el,badge,popup} of bikeMarkers.values()){
    const live=bikeStations.get(station.stationId);
    const fresh=bikeFresh(live), paused=fresh && String(live.act)!=='1';
    const count=fresh && !paused ? bikeCount(live.sbi_quantity) : null;
    badge.textContent=paused ? '暫停' : count ?? '—';
    badge.dataset.stock=count===null ? 'unknown' : count===0 ? 'empty' : count<5 ? 'low' : 'available';
    el.setAttribute('aria-label',`${station.name}，${paused ? '暫停營運' : count===null ? '站況暫缺' : `可借 ${count} 台`}`);
    if(popup.isOpen())popup.setHTML(bikeDetails(station));
  }
}
async function refreshBikes(){
  if(!bikeSelected() || bikeFetching || !ready || document.hidden)return;
  bikeFetching=true;
  try{
    const response=await fetch('https://apis.youbike.com.tw/json/station-yb2.json',{signal:AbortSignal.timeout(15000),cache:'no-cache'});
    if(!response.ok)throw Error();
    const stations=(await response.json()).filter(station=>station.area_code==='05').map(station=>({
      sno:station.station_no, ar:station.address_tw, tot_quantity:station.parking_spaces,
      sbi_quantity:station.available_spaces, bemp:station.empty_spaces, act:station.status,
      mday:station.updated_at?.replace(/[-:]/g,'').replace(' ','T'),
      yb2_quantity:station.available_spaces_detail?.yb2, eyb_quantity:station.available_spaces_detail?.eyb
    }));
    bikeStations=new Map(stations.map(station=>[String(station.sno),station]));
    bikeMessage=stations.some(bikeFresh) ? '點站牌查看可借、可還與回報時間。' : '站況回報已過期。';
  }catch{
    bikeMessage='即時站況暫時無法更新。';
  }finally{
    bikeFetching=false;
  }
  updateBikeMarkers();
  if(bikeSelected())$('#bikeStatus').textContent=bikeMessage;
}
function syncBikeRefresh(){
  clearInterval(bikeTimer);
  if(!ready || !bikeSelected())return;
  refreshBikes();
  bikeTimer=setInterval(refreshBikes,60000);
}
let parkingCounts={},parkingTimer,parkingFetching=false,parkingReadAt=0,parkingFailed=false;
const parkingMarkers=[];
const parkingSelected=()=>!!$('#services input[value="parking"]:checked');
const parkingTime=()=>new Date(parkingReadAt).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false});
const parkingCount=lot=>Date.now()-parkingReadAt<300000 ? bikeCount(parkingCounts[lot.parkingId]) : null;
const parkingOfficial='https://www.parkinginfo.ntpc.gov.tw/parkingrealinfo/';

function parkingStock(lot,count){
  return count===0 ? '小客車已滿（0 格）' :
    count!=null ? `即時空位 <b>${count}</b> 格` :
    location.protocol==='file:' ? '請開啟即時地圖查看車位' :
    !lot.parkingId ? '此停車場未提供即時空位' :
    parkingFetching && !parkingReadAt ? '讀取即時車位中…' :
    parkingFailed ? '即時車位暫時無法取得' : '官方目前無空位回報';
}
function parkingReadTime(count){
  return count==null ? '' : `${parkingTime()} ${parkingFailed ? '上次取得' : '取得'}`;
}
function parkingDetails(lot){
  const count=parkingCount(lot);
  const cars=bikeCount(lot.totalCars);
  const motorcycles=bikeCount(lot.totalMotorcycles);
  const capacity=[
    cars==null ? '' : `汽車 ${cars} 格`,
    motorcycles==null ? '' : `機車 ${motorcycles} 格`
  ].filter(Boolean).join(' · ');
  const times=lot.times;
  const rate=lot.parkingRate;
  const registered=lot.parkingRegisteredFees||lot.parkingFees;
  const feeList=lines=>`<ul>${lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`;
  let fees=rate ? `<dt>臨停費率</dt><dd>${feeList(rate.lines)}${rate.note?`<small>${esc(rate.note)}</small>`:''}</dd>`
    : '<dt>臨停費率</dt><dd>現場實收待確認</dd>';
  if(times){
    const monthly=[times.monthlyFee,times.monthlyStatus,
      times.deposit ? `押金 ${times.deposit}` : '',
      times.minimumMonths ? `最短租期 ${times.minimumMonths} 個月` : ''
    ].filter(Boolean).map(esc).join(' · ');
    fees=times.code ? `<dt>臨停費率</dt><dd>每小時實收未核實。${times.appPayment ? '請查 Times APP 或現場價目牌。' : '請查現場價目牌。'}</dd>
      ${monthly ? `<dt>月租</dt><dd>${monthly}</dd>` : ''}
      <dt>官網查核</dt><dd>${esc(times.checked)}</dd>` :
      `<dt>官網查核</dt><dd>${esc(times.checked)} 未查到此場站，營運與費率待確認。</dd>`;
  }
  return `<div class="parking-card">
    <header><h2>${esc(lot.name)}</h2>
      <div class="parking-live-row"><span class="parking-stock">${parkingStock(lot,count)}</span>
        <small class="parking-read-time">${parkingReadTime(count)}</small></div>
    </header>
    <dl>
      ${lot.address ? `<dt>地址</dt><dd>${esc(lot.address)}</dd>` : ''}
      ${capacity ? `<dt>總車位</dt><dd>${capacity}</dd>` : ''}
      ${lot.parkingHours ? `<dt>開放時間</dt><dd>${esc(lot.parkingHours)}</dd>` : ''}
      ${fees}
      ${!rate&&registered?.length ? `<dt>市府登記</dt><dd>${feeList(registered)}<small>實際收費依現場公告。</small></dd>` : ''}
    </dl>
    <div class="parking-sources">
      ${times?.code ? `<a href="https://www.park24.com.tw/service_locations/${encodeURIComponent(times.code)}/?business=2&amp;traffic=1" target="_blank" rel="noopener">Times 場站官網</a>` : ''}
      ${rate?.url ? `<a href="${esc(rate.url)}" target="_blank" rel="noopener">${esc(rate.label)}</a>` : ''}
      ${lot.parkingId ? `<a href="https://www.parkinginfo.ntpc.gov.tw/parkinginfo/public/?parkinglotid=${encodeURIComponent(lot.parkingId)}" target="_blank" rel="noopener">新北市停車場資料</a>` : ''}
      <a href="${parkingOfficial}" target="_blank" rel="noopener">即時車位查詢</a>
    </div>
  </div>`;
}

function updateParkingMarkers(){
  let reported=0;
  for(const {station,el,badge,popup} of parkingMarkers){
    const count=parkingCount(station);
    if(count!=null) reported++;
    badge.hidden=count==null;
    badge.textContent=count===0 ? '滿' : count==null ? '' : `${count} 格`;
    badge.dataset.stock=count===null ? 'unknown' : count===0 ? 'empty' : count<10 ? 'low' : 'available';
    el.classList.toggle('parking-live',count!=null);
    el.setAttribute('aria-label',`${station.name}，${count===null ? '即時車位暫缺' : count===0 ? '已滿' : `可停 ${count} 格`}`);
    if(popup.isOpen()){
      const card=popup.getElement();
      card.querySelector('.parking-stock').innerHTML=parkingStock(station,count);
      card.querySelector('.parking-read-time').textContent=parkingReadTime(count);
    }
  }
  const status=$('#parkingStatus');
  status.hidden=!parkingSelected();
  const message=status.querySelector('span');
  const preview=status.querySelector('a');
  if(preview)preview.hidden=location.protocol!=='file:';
  if(location.protocol==='file:')message.textContent=preview?'下載版的即時車位請在':'下載版無法顯示即時車位';
  else if(reported)message.textContent=`${reported} 處回報車位 · ${parkingFailed ? '上次取得' : '取得時間'} ${parkingTime()}`;
  else if(parkingFailed)message.textContent='即時車位暫時無法取得';
  else if(parkingReadAt)message.textContent='目前沒有停車場回報即時車位';
  else message.textContent='讀取即時車位中…';
}

async function refreshParking(){
  if(!ready || !parkingSelected() || parkingFetching || document.hidden || location.protocol==='file:')return;
  parkingFetching=true;
  try{
    const response=await fetch('/api/parking',{signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)throw Error();
    const counts=await response.json();
    if(!counts || Array.isArray(counts) || !Object.keys(counts).some(id=>/^\d+$/.test(id)))throw Error();
    parkingCounts=counts;
    parkingReadAt=Date.now();
    parkingFailed=false;
  }catch{
    parkingFailed=true;
  }finally{
    parkingFetching=false;
  }
  updateParkingMarkers();
}

function syncParkingRefresh(){
  clearInterval(parkingTimer);
  if(!ready || !parkingSelected() || location.protocol==='file:')return;
  refreshParking();
  parkingTimer=setInterval(refreshParking,60000);
}

document.addEventListener('visibilitychange',refreshParking);

let cameraPopup;
function showCamera(station,coordinates){
  cameraPopup?.remove();
  const box=document.createElement('div');
  box.innerHTML=`<strong>${esc(station.name)}</strong>
    <video controls autoplay muted playsinline aria-label="${esc(station.name)}即時影像"></video>
    <p class="camera-status" role="status">正在連線至路口攝影機…</p>
    <small><a href="${esc(station.cameraUrl)}" target="_blank" rel="noopener noreferrer">新北市政府即時影像 ↗</a></small>`;
  const video=box.querySelector('video'),status=box.querySelector('.camera-status');
  const popup=new maplibregl.Popup({maxWidth:'min(380px, 86vw)',offset:14,className:'camera-popup'})
    .setLngLat(coordinates).setDOMContent(box).addTo(map);
  cameraPopup=popup;
  let player;
  const unavailable=()=>{status.textContent='目前無法播放這個路口的影像。';};
  video.onplaying=()=>{status.textContent='即時影像';};
  video.onerror=unavailable;
  popup.on('close',()=>{
    cameraPopup=null;
    player?.destroy();
    video.removeAttribute('src');
    video.load();
  });
  if(video.canPlayType('application/vnd.apple.mpegurl')){
    video.src=station.streamUrl;
  }else{
    import('https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.light.mjs').then(({default:Hls})=>{
      if(!popup.isOpen())return;
      if(!Hls.isSupported()){unavailable();return;}
      player=new Hls();
      player.on(Hls.Events.ERROR,(_event,error)=>{if(error.fatal)unavailable();});
      player.loadSource(station.streamUrl);
      player.attachMedia(video);
    }).catch(unavailable);
  }
}
const schoolLayerOn=()=>!!$('#services input[value="school,kindergarten"]:checked');

function highlightAreas(parks,schools){
  map.setPaintProperty('area-fill','fill-color',['match',['get','category'],'school',schools?'#5d9fd4':'#8fb1d6',parks?'#9fc68b':'#ddecd9']);
  map.setPaintProperty('area-fill','fill-opacity',['match',['get','category'],'school',schools ? .65 : .25,.8]);
  map.setPaintProperty('area-outline','line-color',['match',['get','category'],'school',schools?'#3175a9':'#b9cbb1',parks?'#5e8b51':'#b9cbb1']);
  map.setPaintProperty('area-outline','line-width',['match',['get','category'],'school',schools?2:.7,parks?1.2:.7]);
}
function closeSchoolDistrict(){
  $('#schoolDistrict').hidden=true;
  map.getSource('school-district').setData(empty);
}
function showSchoolDistrict(campus,programIndex=0){
  cameraPopup?.remove();
  closePanels();
  select(null);
  const programs=data['school-districts'].schools[campus]||[];
  const program=programs[programIndex];
  const panel=$('#schoolDistrict');
  panel.innerHTML=`<button type="button" class="close" aria-label="關閉學區">×</button><h2>${esc(campus)}</h2>
    ${program ? `<p>115 學年度</p>
      ${programs.length>1 ? `<div class="school-programs">${programs.map((item,i)=>`<button type="button" data-program="${i}" aria-pressed="${i===programIndex}">${esc(item.level)}</button>`).join('')}</div>` : `<p>${esc(program.level)}</p>`}
      <dl><dt>基本學區</dt><dd>${esc(program.basic)}</dd>${program.free? `<dt>自由學區</dt><dd>${esc(program.free)}</dd>`:''}</dl>
      <p class="school-legend">藍色填色為全里基本學區，藍色虛線為只涵蓋部分鄰的里界，紫色虛線為自由學區涉及的里界。同一里同時有基本與自由學區時，圖上顯示基本學區的標記。部分鄰請依公告文字確認。</p>
      <small><a href="${esc(program.source)}" target="_blank" rel="noopener noreferrer">新北市教育局學區資料 ↗</a></small>` : '<p>這所學校目前沒有收錄的公立國中小學區。</p>'}`;
  panel.hidden=false;
  panel.querySelector('.close').onclick=closeSchoolDistrict;
  for(const button of panel.querySelectorAll('[data-program]')){
    button.onclick=()=>showSchoolDistrict(campus,Number(button.dataset.program));
  }
  const features=Object.entries(program?.villages||{}).map(([id,zone])=>{
    const village=data['school-districts'].villages[id];
    return {...village,properties:{...village.properties,zone}};
  });
  map.getSource('school-district').setData({type:'FeatureCollection',features});
  if(features.length){
    const bounds=new maplibregl.LngLatBounds();
    for(const f of features)bounds.extend(f.bbox.slice(0,2)).extend(f.bbox.slice(2));
    map.fitBounds(bounds,{padding:{left:innerWidth>760?Math.min(630,Math.round(innerWidth*.53)):32,right:32,top:70,bottom:50},maxZoom:15.8,duration:400});
  }
}
function campusAt(point){
  if(!schoolLayerOn())return null;
  return map.queryRenderedFeatures(point,{layers:['area-labels','area-fill']})
    .find(f=>f.properties.category==='school'&&f.properties.name)?.properties.name;
}
function renderPOIs(){poiMarkers.forEach(m=>m.remove());poiMarkers=[];bikeMarkers.clear();parkingMarkers.length=0;if(!ready)return;cameraPopup?.remove();window.BeidaBus.set(map,!!document.querySelector('#services input[value=bus_stop]:checked'));const keys=[...document.querySelectorAll('#services :checked,#shops :checked,#markets :checked')].map(x=>x.value);const schools=keys.includes('school,kindergarten');
highlightAreas(keys.includes('park'),schools);
const collection=keys.includes('garbage')?collectionToday():null;
if(!schools && !$('#schoolDistrict').hidden)closeSchoolDistrict();for(const f of data.pois.features){if(['bus_stop','park','school'].includes(f.properties.category))continue;const def=[...categories,...shops,...markets].find(x=>keys.includes(x[0])&&matchesPOI(f,x[0]));if(!def)continue;const el=document.createElement('button');el.className='poi-marker';if(def[2]==='metro')el.classList.add('metro-marker');el.setAttribute('aria-label',f.properties.name);
    if(def[2]==='garbage'){
      const point=f.properties;
      const runs=collectionRuns(point,collection.day);
      const next=runs.find(({run})=>run.time>=collection.time);
      const time=(next||runs.at(-1))?.run.time;
      el.classList.add('collection-marker');
      if(!next)el.classList.add('collection-muted');
      const dot=document.createElement('span');
      dot.className='collection-dot';
      el.append(dot);
      const marker=new maplibregl.Marker({element:el});
      if(time){
        const label=document.createElement('span');
        label.className='collection-time';
        label.textContent='表定 '+time;
        el.append(label);
      }
      const popup=new maplibregl.Popup({className:'collection-popup',maxWidth:'min(330px, calc(100vw - 32px))',offset:10});
      popup.on('open',()=>popup.setHTML(collectionDetails(point)));
      poiMarkers.push(marker.setLngLat(f.geometry.coordinates).setPopup(popup).addTo(map));
      el.setAttribute('aria-label',time?point.name+' 表定 '+time:point.name);
      continue;
    }el.innerHTML=`<img src="ref-${def[2]}.png" alt="">`;if(def[2]==='cctv'){
      el.onclick=e=>{
        e.stopPropagation();
        showCamera(f.properties,f.geometry.coordinates);
      };
      poiMarkers.push(new maplibregl.Marker({element:el}).setLngLat(f.geometry.coordinates).addTo(map));
      el.setAttribute('aria-label',f.properties.name+'即時影像');
      continue;
    }const popup=new maplibregl.Popup(def[2]==='parking'
      ? {className:'parking-popup',maxWidth:'min(345px, calc(100vw - 32px))',offset:27}
      : {maxWidth:'280px'}).setHTML(def[2]==='metro'?metroDescription(f.properties.name):poiDescription(f));if(def[2]==='hospital'){
      const label=document.createElement('span');
      label.className='hospital-name';
      label.textContent=f.properties.name;
      el.classList.add('hospital-marker');
      el.prepend(label);
      poiMarkers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,13]}).setLngLat(f.geometry.coordinates).setPopup(popup).addTo(map));
      el.setAttribute('aria-label',f.properties.name);
      continue;
    }if(def[2]==='youbike'||def[2]==='parking'){
      const isBike=def[2]==='youbike';
      const badge=document.createElement('span');badge.className=isBike?'bike-count':'bike-count parking-count';el.prepend(badge);
      el.classList.add('bike-marker',isBike?'youbike-marker':'parking-marker');
      popup.setLngLat(f.geometry.coordinates);
      el.onclick=e=>{
        e.stopPropagation();
        if(popup.isOpen())popup.remove();
        else{
          popup.setHTML((isBike?bikeDetails:parkingDetails)(f.properties)).addTo(map);
          if(!isBike)requestAnimationFrame(()=>{
            if(!popup.isOpen())return;
            const bounds=map.getContainer().getBoundingClientRect();
            const rect=popup.getElement().getBoundingClientRect();
            const dx=rect.left<bounds.left+8 ? rect.left-bounds.left-8 : Math.max(0,rect.right-bounds.right+8);
            const dy=rect.top<bounds.top+8 ? rect.top-bounds.top-8 : Math.max(0,rect.bottom-bounds.bottom+8);
            if(dx||dy)map.panBy([dx,dy],{duration:200});
          });
        }
      };
      const marker=new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,13]}).setLngLat(f.geometry.coordinates).addTo(map);
      const entry={station:f.properties,el,badge,popup};
      if(isBike)bikeMarkers.set(f.properties.stationId,entry);
      else parkingMarkers.push(entry);
      poiMarkers.push({remove(){popup.remove();marker.remove()}});
      continue;
    }poiMarkers.push(new maplibregl.Marker({element:el}).setLngLat(f.geometry.coordinates).setPopup(popup).addTo(map));el.setAttribute('aria-label',f.properties.name)}$('#poiStatus').textContent=[
      keys.includes('bus_stop') ? '點站牌查看官方到站資訊' : '',
      poiMarkers.length ? '已顯示 '+poiMarkers.length+' 個據點（官方／OSM來源）' : '',
      keys.includes('park') ? '公園範圍已加深' : '',
      schools ? '點選校園查看學區' : '',
      keys.includes('garbage') ? '圓點為沿線收運點，灰色為今天無後續表定班次' : ''
    ].filter(Boolean).join(' · ');updateBikeMarkers();updateParkingMarkers();$('#bikeStatus').textContent=bikeSelected()?bikeMessage||'讀取微笑單車站況…':'';if(keys.length&&!poiMarkers.length&&!keys.includes('bus_stop')&&!keys.includes('park')&&!schools)toast('目前收錄範圍沒有符合的據點，不代表該品牌沒有門市。')}

const zoningLegend=[
  ['住宅區','#e9c45c'],['商業區','#df806f'],['工業區','#ac8dbf'],
  ['學校、文教','#7ea8cf'],['公園、綠地、廣場','#8aba79'],
  ['農業、保護區','#bfd28c'],['河川、水域','#7bc4c8'],
  ['道路、交通用地','#b7c0c8'],['歷史風貌、保存區','#bf8e6d'],
  ['其他用地','#c6b3a3']
];
let zoningData,zoningPopup;
function updateLandView(){
  $('#landView').hidden=!['zoningLayer','publicLandLayer','landSectionsLayer'].some(id=>document.getElementById(id).checked);
}
$('#landBeida').onclick=()=>{zoningPopup?.remove();map.flyTo({center:home,zoom:16.5})};
$('#landOldTown').onclick=()=>{zoningPopup?.remove();map.flyTo({center:[121.3697,24.9355],zoom:16.5})};

function zoningColor(name){
  const groups=[/住宅區/,/商業區/,/工業區/,/學校|大學|文教|體育場/,/公園|綠地|廣場|遊樂場|遊戲場/,/農業區|保護區/,/河川|水域/,/道路|公路|人行步道|捷運|停車場/,/歷史風貌|保存區/];
  const index=groups.findIndex(rule=>rule.test(name));
  return zoningLegend[index<0?groups.length:index][1];
}
async function toggleZoning(){
  const input=$('#zoningLayer');
  const legend=$('#zoningLegend');
  legend.hidden=!input.checked;
  zoningPopup?.remove();
  if(!input.checked){
    visible('zoning-fill',false);
    visible('zoning-outline',false);
    updateLandView();
    return;
  }
  if(!ready){
    input.checked=false;
    legend.hidden=true;
    updateLandView();
    return toast('地圖資料仍在載入。');
  }
  if(!zoningData){
    legend.textContent='正在載入城鄉發展局分區圖資…';
    try{
      zoningData=typeof EMBEDDED!=='undefined'?EMBEDDED.zoning:await fetch('zoning.json?v=20261127-zoning1').then(r=>{
        if(!r.ok)throw Error('zoning');
        return r.json();
      });
      for(const f of zoningData.features)f.properties.color=zoningColor(f.properties.zone);
    }catch(error){
      console.error(error);
      input.checked=false;
      legend.hidden=true;
      updateLandView();
      return toast('使用分區圖資載入失敗，請重新開啟圖層。');
    }
  }
  if(!map.getSource('zoning')){
    map.addSource('zoning',{type:'geojson',data:zoningData});
    map.addLayer({id:'zoning-fill',type:'fill',source:'zoning',paint:{'fill-color':['get','color'],'fill-opacity':.38}},'communities');
    map.addLayer({id:'zoning-outline',type:'line',source:'zoning',paint:{'line-color':['get','color'],'line-width':1,'line-opacity':.7}},'communities');
  }
  visible('zoning-fill',input.checked);
  visible('zoning-outline',input.checked);
  updateLandView();
  if(!input.checked)return;
  legend.innerHTML=`<div class="zoning-key">${zoningLegend.map(([name,color])=>`<span><i style="background:${color}"></i>${name}</span>`).join('')}</div>
    <p>點選色塊查官方分區名稱。<a href="${esc(zoningData.source)}" target="_blank" rel="noopener">城鄉發展局圖資 ↗</a></p>`;
}
function showZoning(e){
  if(!$('#zoningLayer').checked||!map.getLayer('zoning-fill'))return false;
  const zones=map.queryRenderedFeatures(e.point,{layers:['zoning-fill']});
  if(!zones.length)return false;
  const entries=[...new Set(zones.map(({properties:p})=>`<p><strong>${esc(p.zone)}</strong><br><small>${esc(p.plan)}</small></p>`))];
  zoningPopup?.remove();
  zoningPopup=new maplibregl.Popup({maxWidth:'290px'}).setLngLat(e.lngLat).setHTML(
    `<div class="zoning-card"><small>都市計畫土地使用分區</small>${entries.join('')}
    <a href="${esc(zoningData.source)}" target="_blank" rel="noopener">新北市城鄉發展局圖資 ↗</a>
    <small class="zoning-note">分區以發布實施的都市計畫書圖為準。</small></div>`).addTo(map);
  return true;
}
$('#zoningLayer').onchange=toggleZoning;

function togglePublicLand(){
  const input=$('#publicLandLayer');
  if(!ready){
    input.checked=false;
    return toast('地圖資料仍在載入。');
  }
  if(input.checked&&!map.getSource('public-land')){
    const transparentTile=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABmvDolAAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAB9JREFUeNrtwQENAAAAwqD3T20ON6AAAAAAAAAAAL4NIQAAAWDknZcAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
    maplibregl.addProtocol('public-land',async ({url},controller)=>{
      const response=await fetch(url.replace('public-land:','https:'),{signal:controller.signal});
      if(!response.ok)throw new Error(`公有土地圖磚 HTTP ${response.status}`);
      const data=await response.arrayBuffer();
      // NLSC returns HTTP 200 with an empty body for tiles without parcels.
      return {data:data.byteLength?data:transparentTile.buffer.slice(0)};
    });
    map.addSource('public-land',{
      type:'raster',
      tiles:['public-land://wmts.nlsc.gov.tw/wmts/LAND_OPENDATA/default/GoogleMapsCompatible/{z}/{y}/{x}'],
      tileSize:256,minzoom:14,maxzoom:19
    });
    map.addLayer({
      id:'public-land',type:'raster',source:'public-land',minzoom:14,
      paint:{'raster-opacity':.5}
    },'buildings');
  }
  visible('public-land',input.checked);
  $('#publicLandLegend').hidden=!input.checked;
  updateLandView();
}
$('#publicLandLayer').onchange=togglePublicLand;

function toggleLandSections(){
  const input=$('#landSectionsLayer');
  if(!ready){
    input.checked=false;
    return toast('地圖資料仍在載入。');
  }
  if(input.checked&&!map.getSource('land-sections')){
    map.addSource('land-sections',{
      type:'raster',
      tiles:['https://wmts.nlsc.gov.tw/wmts/LANDSECT/default/GoogleMapsCompatible/{z}/{y}/{x}'],
      tileSize:256,minzoom:12,maxzoom:16,
      attribution:'<a href="https://data.gov.tw/dataset/17220" target="_blank" rel="noopener">國土測繪中心段籍圖</a>'
    });
    map.addLayer({
      id:'land-sections',type:'raster',source:'land-sections',
      paint:{'raster-opacity':.9}
    },'area-labels');
  }
  visible('land-sections',input.checked);
  $('#landSectionsLegend').hidden=!input.checked;
  updateLandView();
}
$('#landSectionsLayer').onchange=toggleLandSections;

function toggleEmap(){
  const input=$('#emapLayer');
  if(!ready){
    input.checked=false;
    return toast('地圖資料仍在載入。');
  }
  if(input.checked&&!map.getSource('nlsc-emap')){
    map.addSource('nlsc-emap',{
      type:'raster',
      tiles:['https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}'],
      tileSize:256,minzoom:6,maxzoom:19,
      attribution:'內政部國土測繪中心 臺灣通用電子地圖'
    });
    map.addLayer({
      id:'nlsc-emap',type:'raster',source:'nlsc-emap',
      paint:{'raster-opacity':.92}
    },'buildings');
  }
  visible('nlsc-emap',input.checked);
}
$('#emapLayer').onchange=toggleEmap;

function refreshColors(){
  if(!ready)return;
  if(selectedBuilders.size){
    const matchedIds=[];
    const idPairs=[],comPairs=[];
    for(const f of data.communities.features){
      const color=selectedBuilderColor(f);
      if(!color)continue;
      const id=f.properties.id;
      matchedIds.push(id);
      idPairs.push(id,color);
      comPairs.push(id,color);
    }
    const pointFilter=matchedIds.length?['all',['==',['geometry-type'],'Point'],['in',['get','id'],['literal',matchedIds]]]:['==',['get','id'],'__none__'];
    map.setFilter('community-points',pointFilter);
    const bPaint=comPairs.length?['match',['get','community'],...comPairs,'#eceef1']:'#eceef1';
    const cPaint=idPairs.length?['match',['get','id'],...idPairs,'#f2f3f5']:'#f2f3f5';
    map.setPaintProperty('buildings','fill-extrusion-color',bPaint);
    map.setPaintProperty('communities','fill-color',cPaint);
    map.setPaintProperty('communities','fill-opacity',idPairs.length?['case',['in',['get','id'],['literal',matchedIds]],.55,.12]:.12);
    map.setPaintProperty('community-points','circle-color',idPairs.length?['match',['get','id'],...idPairs,'#c18a60']:'#c18a60');
    map.setPaintProperty('selected','line-color','#cf7a35');
    map.setPaintProperty('selected-buildings','fill-extrusion-color','#f8d3ab');
    $('#legend').hidden=true;
    return;
  }
  map.setFilter('community-points',['all',['==',['geometry-type'],'Point'],['!=',['get','area'],'三峽舊市區'],['!=',['get','isPresale'],true]]);
  const age=$('#ageLayer').checked,price=$('#priceLayer').checked;
  const ageColors=['#d8735c','#e39a60','#efc47c','#e6d6aa','#d9d7c6','#d9d9d4'];
  const priceColors=['#84bd83','#e6cd67','#e69546','#d95b4e','#d9d9d4'];
  const agePaint=['case',['==',['get','age'],null],ageColors[5],['step',['get','age'],ageColors[0],10,ageColors[1],20,ageColors[2],30,ageColors[3],40,ageColors[4]]];
  const pricePaint=['case',['==',['get','unit'],null],priceColors[4],['step',['get','unit'],priceColors[0],40,priceColors[1],50,priceColors[2],60,priceColors[3]]];
  const paint=age?agePaint:price?pricePaint:['case',['!=',['coalesce',['get','community'],''],''],'#f3edd6',['case',['>=',['to-number',['get','levels'],0],6],'#d6d6d6','#e6e6e6']];
  const activePaint=age?agePaint:price?pricePaint:null;
  map.setPaintProperty('buildings','fill-extrusion-color',paint);
  map.setPaintProperty('communities','fill-color',activePaint||'#eee2ae');
  map.setPaintProperty('communities','fill-opacity',activePaint?.62:.26);
  map.setPaintProperty('community-points','circle-color',activePaint||'#c18a60');
  map.setPaintProperty('selected','line-color',activePaint||'#cf7a35');
  map.setPaintProperty('selected-buildings','fill-extrusion-color',activePaint||'#f8d3ab');
  $('#legend').hidden=!(age||price);
  $('#legend').innerHTML=age?['未滿10年','10–19年','20–29年','30–39年','40年以上','不明'].map((label,i)=>`<span class="swatch" style="background:${ageColors[i]}"></span>${label} `).join(''):`<div class="legend-title">一般成交單價中位數（萬／坪）</div>${['&lt;40萬','40–50萬','50–60萬','≥60萬','無資料'].map((label,i)=>`<span class="legend-item"><span class="swatch" style="background:${priceColors[i]}"></span>${label}</span>`).join('')}<div class="legend-note">僅供參考，非估價</div>`;
}
function renderPresales(){
  if(!ready)return;
  presaleMarkers.forEach(m=>m.remove());
  presaleMarkers=[];
  if(!$('#presaleLayer')?.checked||map.getZoom()<13)return;
  const bounds=map.getBounds();
  for(const f of data.communities.features){
    const d=f.properties;
    if(!d.isPresale||!d.center||!bounds.contains(d.center))continue;
    const est=String(d.lejuFacts?.['預計完工日']||d.otherFacts?.['預計完工日']||'').replace('完工','').trim();
    const el=document.createElement('button');
    el.type='button';
    el.className='presale-pin';
    el.innerHTML=`<b>預售</b><span>${esc(d.lejuName||d.name)}</span>${est?`<small>${esc(est)}</small>`:''}`;
    el.title=`預售案 · ${d.lejuName||d.name}${est?'（預計 '+est+'）':''}`;
    el.onclick=e=>{e.stopPropagation();if(walkPoints)return walkClick({lng:d.center[0],lat:d.center[1]});if(street)return openStreet(d.center);showDetail(d.id)};
    presaleMarkers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-4]}).setLngLat(d.center).addTo(map));
  }
}
if($('#presaleLayer'))$('#presaleLayer').onchange=renderPresales;
function renderForSale(){
  if(!ready)return;
  forSaleMarkers.forEach(m=>m.remove());
  forSaleMarkers=[];
  if(!$('#forSaleLayer')?.checked||map.getZoom()<13)return;
  const bounds=map.getBounds();
  for(const f of data.communities.features){
    const d=f.properties;
    const list=communityForSale(d.id);
    if(!list.length||!d.center||!bounds.contains(d.center))continue;
    const el=document.createElement('button');
    el.type='button';
    el.className='forsale-pin';
    el.innerHTML=`<b>待售 ${list.length}</b><span>${esc(d.lejuName||d.name)}</span>`;
    el.title=`${d.lejuName||d.name}：目前在架待售 ${list.length} 件`;
    el.onclick=e=>{e.stopPropagation();if(walkPoints)return walkClick({lng:d.center[0],lat:d.center[1]});if(street)return openStreet(d.center);showDetail(d.id)};
    forSaleMarkers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-4]}).setLngLat(d.center).addTo(map));
  }
}
if($('#forSaleLayer'))$('#forSaleLayer').onchange=renderForSale;

function initBuilders(){
  const byName=new Map();
  for(const f of data.communities.features){
    for(const b of communityBuilders(f)){
      if(!byName.has(b))byName.set(b,{name:b,ids:new Set()});
      byName.get(b).ids.add(f.properties.id);
    }
  }
  builderStats=[...byName.values()].map(x=>({name:x.name,ids:[...x.ids],count:x.ids.size})).sort((a,b)=>{
    if(a.name==='未登錄建商')return 1;
    if(b.name==='未登錄建商')return -1;
    return b.count-a.count||a.name.localeCompare(b.name,'zh-Hant');
  });
  const realCount=builderStats.filter(x=>x.name!=='未登錄建商').length;
  if($('#builderSummary'))$('#builderSummary').textContent=`三峽建商（共 ${realCount} 家）`;
  renderBuilderList();
}
function renderBuilderList(){
  const list=$('#builderList');
  if(!list)return;
  const q=($('#builderSearch')?.value||'').trim().toLowerCase();
  const rows=q?builderStats.filter(b=>b.name.toLowerCase().includes(q)):builderStats;
  if($('#builderClear'))$('#builderClear').hidden=!selectedBuilders.size;
  if(!rows.length){list.innerHTML='<span class="builder-empty">找不到符合的建商</span>';return}
  list.innerHTML='';
  for(const b of rows){
    const color=selectedBuilders.get(b.name);
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='builder-chip'+(color?' active':'');
    if(color)btn.style.borderColor=color;
    btn.innerHTML=`${color?`<i class="b-dot" style="background:${color}"></i>`:''}<span>${esc(b.name)}</span><small>(${b.count})</small>`;
    btn.onclick=()=>toggleBuilder(b.name);
    list.appendChild(btn);
  }
}
function toggleBuilder(name){
  if(selectedBuilders.has(name)){
    selectedBuilders.delete(name);
  }else{
    const used=new Set(selectedBuilders.values());
    const nextColor=BUILDER_COLORS.find(c=>!used.has(c))||BUILDER_COLORS[selectedBuilders.size%BUILDER_COLORS.length];
    selectedBuilders.set(name,nextColor);
  }
  renderBuilderList();
  refreshColors();
  renderNames();
  if(selectedBuilders.size===1){
    const stat=builderStats.find(b=>b.name===name);
    const coords=(stat?.ids||[]).map(id=>com(id)?.properties?.center).filter(Boolean);
    if(coords.length){
      const bounds=map.getBounds();
      if(!coords.some(c=>bounds.contains(c))){
        const b=new maplibregl.LngLatBounds(coords[0],coords[0]);
        for(const c of coords)b.extend(c);
        map.fitBounds(b,{padding:80,maxZoom:16});
      }
    }
  }
}
if($('#builderSearch'))$('#builderSearch').oninput=renderBuilderList;
if($('#builderClear'))$('#builderClear').onclick=()=>{selectedBuilders.clear();renderBuilderList();refreshColors();renderNames()};

function renderNames(){
  if(!ready)return;
  nameMarkers.forEach(m=>m.remove());
  nameMarkers=[];
  const shown=new Set();
  if(selectedBuilders.size){
    const bounds=map.getBounds();
    for(const f of data.communities.features){
      const d=f.properties;
      const color=selectedBuilderColor(f);
      if(!color||!d.center||!bounds.contains(d.center))continue;
      shown.add(d.id);
      const el=document.createElement('button');
      el.className='map-name builder-hit';
      el.style.color=color;
      const baseName=d.lejuName||d.name;
      const subs=selectedBuilders.has('寶佳機構')?communitySubBuilders(f):[];
      el.textContent=subs.length?`${baseName} · ${subs.join('、')}`:baseName;
      el.onclick=e=>{e.stopPropagation();if(walkPoints)return walkClick({lng:d.center[0],lat:d.center[1]});if(street)return openStreet(d.center);showDetail(d.id)};
      nameMarkers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-7]}).setLngLat(d.center).addTo(map));
    }
  }
  if(!selected||shown.has(selected))return;
  const f=com(selected);
  const d=f?.properties;
  if(!d?.center)return;
  const el=document.createElement('button');
  el.className='map-name';
  el.textContent=d.lejuName||d.name;
  el.onclick=e=>{e.stopPropagation();if(walkPoints)return walkClick({lng:d.center[0],lat:d.center[1]});if(street)return openStreet(d.center);showDetail(d.id)};
  nameMarkers.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-7]}).setLngLat(d.center).addTo(map));
}
function openStreet(p){window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[1]},${p[0]}`,'_blank','noopener');street=false;$('#street').classList.remove('active');$('#street').setAttribute('aria-pressed','false')}
async function walkClick(p){
  const coord=[p.lng,p.lat];
  const isDest=walkPoints.length>0;
  walkMarkers.push(new maplibregl.Marker({color:isDest?'#d94b38':'#2f77a6',scale:.9}).setLngLat(coord).addTo(map));
  walkPoints.push(coord);
  if(!isDest){toast('已設起點，請點選一個或多個目的地（右鍵結束）');return}
  const badgeEl=document.createElement('div');
  badgeEl.className='walk-time-badge';
  badgeEl.textContent='計算中…';
  walkMarkers.push(new maplibregl.Marker({element:badgeEl,anchor:'bottom',offset:[0,-34]}).setLngLat(coord).addTo(map));
  try{
    const route=await getWalkingRoute(walkPoints[0],coord,AbortSignal.timeout(12000));
    const mins=Math.ceil(route.duration/60);
    badgeEl.textContent=`${mins} 分鐘`;
    walkRoutes.push(route.geometry);
    map.getSource('route').setData({type:'FeatureCollection',features:walkRoutes.map(geometry=>({type:'Feature',geometry}))});
    toast(`步行約 ${mins} 分鐘 · ${(route.distance/1000).toFixed(2)} 公里（可繼續點選其他目的地）`);
  }catch{
    badgeEl.textContent='無法估算';
    toast('步行路線服務暫時無法連線，請稍後重試。');
  }
}
function sun(){if(!ready)return;const hour=+$('#sunHour').value,season=$('#sunDate').value,day=season==='summer'?172:season==='winter'?355:Math.ceil((Date.now()-new Date(new Date().getFullYear(),0,0))/86400000),rad=Math.PI/180,dec=23.44*Math.sin(2*Math.PI*(284+day)/365)*rad,lat=home[1]*rad,H=(hour-12)*15*rad,alt=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(H)),az=Math.atan2(Math.sin(H),Math.cos(H)*Math.sin(lat)-Math.tan(dec)*Math.cos(lat))+Math.PI;$('#sunTime').textContent=`${hour<12?'上午':'下午'}${Math.floor(hour)%12||12}:${String(Math.round((hour%1)*60)).padStart(2,'0')}`;const features=data.buildings.features.filter(f=>+f.properties.levels>0).map(f=>{const height=+f.properties.levels*3,length=Math.min(200,height/Math.tan(Math.max(.08,alt))),dx=-Math.sin(az)*length/(111320*Math.cos(lat)),dy=-Math.cos(az)*length/111320;const shift=p=>[p[0]+dx,p[1]+dy];return {...f,geometry:{type:f.geometry.type,coordinates:f.geometry.type==='MultiPolygon'?f.geometry.coordinates.map(poly=>poly.map(r=>r.map(shift))):f.geometry.coordinates.map(r=>r.map(shift))}}});map.getSource('shadows').setData({type:'FeatureCollection',features:alt>0?features:[]})}
async function load(){try{const names=['communities','old-communities','buildings','pois','addresses','transactions','government','areas','school-districts','door-areas','foundi-door-areas','for-sale'];await Promise.all(names.map(async n=>{const r=await fetch(n+'.json'+(n==='government'?'?v=20261127-rates1':n==='pois'?'?v=20261127-rates1':n==='transactions'?'?v=20261202-presale2':n==='door-areas'?'?v=20261203-doorareas1':n==='foundi-door-areas'?'?v=20261203-foundi2':n==='for-sale'?'?v=20261214-forsale1':['communities','old-communities','buildings','addresses'].includes(n)?'?v=20261203-libao1':['areas','school-districts'].includes(n)?'?v=20261127-school1':''));if(!r.ok)throw Error(n);data[n]=await r.json()}));
const oldCommunities=data['old-communities'].features;
for(const feature of oldCommunities){
  const d=feature.properties;
  const existing=d.existingMapId&&data.communities.features.find(f=>String(f.properties.id)===d.existingMapId);
  if(existing){
    const {id,addresses}=existing.properties;
    existing.properties={...existing.properties,...d,id,addresses:[...new Set([...d.addresses,...(addresses||[])])]};
  }else data.communities.features.push(feature);
}
const addressNames=new Set(data.addresses.features.map(f=>normalizeAddress(f.properties.name)));
for(const {properties:d} of oldCommunities){
  const name=normalizeAddress(d.address);
  if(!d.center||addressNames.has(name))continue;
  data.addresses.features.push({type:'Feature',geometry:{type:'Point',coordinates:d.center},properties:{name:d.address}});
  addressNames.add(name);
}
for(const f of data.addresses.features){const m=f.properties.name.match(/(\d+(?:[-之]\d+)?)號/);f.properties.number=m?m[1]:''}for(const n of names.filter(name=>!['school-districts','old-communities','door-areas','foundi-door-areas','for-sale'].includes(name)))map.addSource(n,{type:'geojson',data:data[n]});for(const n of ['route','near-rings','near-sales','shadows','school-district'])map.addSource(n,{type:'geojson',data:empty});map.addLayer({id:'school-district-fill',type:'fill',source:'school-district',
  filter:['==',['get','zone'],'basic'],paint:{'fill-color':'#408ed2','fill-opacity':.22}});
map.addLayer({id:'school-district-basic',type:'line',source:'school-district',
  filter:['==',['get','zone'],'basic'],paint:{'line-color':'#2865a3','line-width':2.1}});
map.addLayer({id:'school-district-portion',type:'line',source:'school-district',
  filter:['!=',['get','zone'],'basic'],paint:{'line-color':['match',['get','zone'],'free','#7a52a0','#2865a3'],'line-width':2.7,'line-dasharray':[2,1.3]}});
map.addLayer({id:'area-fill',type:'fill',source:'areas',paint:{'fill-color':['match',['get','category'],'school','#8fb1d6','#e9f2e3'],'fill-opacity':['match',['get','category'],'school',.25,.8]}});map.addLayer({id:'area-outline',type:'line',source:'areas',paint:{'line-color':['match',['get','category'],'school','#8fb1d6','#b9cbb1'],'line-width':.7,'line-opacity':.7}});map.addLayer({id:'communities',type:'fill',source:'communities',paint:{'fill-color':'#eee2ae','fill-opacity':.26}});map.addLayer({id:'community-points',type:'circle',source:'communities',filter:['all',['==',['geometry-type'],'Point'],['!=',['get','area'],'三峽舊市區'],['!=',['get','isPresale'],true]],paint:{'circle-radius':6,'circle-color':'#c18a60','circle-stroke-width':2,'circle-stroke-color':'#fff'}});map.addLayer({id:'shadows',type:'fill',source:'shadows',layout:{visibility:'none'},paint:{'fill-color':'#525765','fill-opacity':.2}});map.addLayer({id:'buildings',type:'fill-extrusion',source:'buildings',paint:{'fill-extrusion-color':'#dddeda','fill-extrusion-height':['case',['any',['!=',['coalesce',['get','community'],''],''],['>=',['to-number',['get','levels'],0],6]],3,1],'fill-extrusion-opacity':.95}});map.addLayer({id:'building-outline',type:'line',source:'buildings',paint:{'line-color':'#aaa99f','line-width':['interpolate',['linear'],['zoom'],15,.35,18,.75]}});map.addLayer({id:'selected',type:'line',source:'communities',filter:['==',['get','id'],''],paint:{'line-color':'#cf7a35','line-width':3}});map.addLayer({id:'selected-buildings',type:'fill-extrusion',source:'buildings',filter:['==',['get','community'],'__none__'],paint:{'fill-extrusion-color':'#f8d3ab','fill-extrusion-height':3.4,'fill-extrusion-opacity':.95}});map.addLayer({id:'detail-building-outline',type:'line',source:'buildings',filter:['==',['get','id'],'__none__'],paint:{'line-color':'#99541e','line-width':3}});map.addLayer({id:'area-labels',type:'symbol',source:'areas',minzoom:14.5,layout:{'text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-padding':8},paint:{'text-color':['match',['get','category'],'school','#3a6894','#5c8759'],'text-halo-color':'#fff','text-halo-width':1.5}});map.addLayer({id:'addresses',type:'circle',source:'addresses',minzoom:17,layout:{visibility:'none'},paint:{'circle-color':'#747b79','circle-radius':2}});map.addLayer({id:'address-labels',type:'symbol',source:'addresses',minzoom:17,layout:{'text-field':['get','number'],'text-font':['Noto Sans Regular'],'text-size':12,'text-padding':3,'text-pitch-alignment':'viewport'},paint:{'text-color':'#777777','text-halo-color':'#ffffff','text-halo-width':1}});map.addLayer({id:'near-rings',type:'line',source:'near-rings',paint:{'line-color':'#8596a7','line-dasharray':[3,3],'line-width':1.5}});map.addLayer({id:'near-sales',type:'circle',source:'near-sales',paint:{'circle-color':'#bd7855','circle-radius':6,'circle-stroke-color':'white','circle-stroke-width':2}});map.addLayer({id:'route',type:'line',source:'route',paint:{'line-color':'#2b6cb0','line-width':3.5}});const officialLots=data.government.features.filter(f=>f.properties.category==='parking');
data.pois.features=data.pois.features.filter(f=>f.properties.category!=='bicycle_rental' &&
  !(f.properties.category==='parking' && officialLots.some(lot=>distance(f.geometry.coordinates,lot.geometry.coordinates)<25 &&
    (f.properties.name==='停車場' || f.properties.name===lot.properties.name)))).concat(data.government.features);ready=true;initBuilders();refreshColors();renderNames();renderPresales();renderForSale();renderPOIs();syncBikeRefresh();syncParkingRefresh();if(!$('#searchPanel').hidden)search();const jumpCid=new URLSearchParams(location.search).get('community');if(jumpCid&&com(jumpCid)){const jf=com(jumpCid);if(jf.properties.center)map.flyTo({center:jf.properties.center,zoom:16.8});showDetail(jumpCid)}$('#status').textContent=`${communityCount()} 樂居社區 · ${data.transactions.features.length} 筆成交｜截至2026/11/26`;if(location.protocol!=='file:')updateSales();map.on('click',e=>{
  if(e.originalEvent.target.closest('.metro-marker')){
    buildingPopup?.remove();
    buildingPopup=null;
    return;
  }
  if(walkPoints)return walkClick(e.lngLat);if(street)return openStreet([e.lngLat.lng,e.lngLat.lat]);const campus=campusAt(e.point);if(campus)return showSchoolDistrict(campus);if(showZoning(e))return;const hits=map.queryRenderedFeatures(e.point,{layers:['near-sales','addresses','buildings','community-points','communities']});if(!hits.length){if($('#popup'))$('#popup').hidden=true;return}const f=hits[0],d=f.properties;if(f.layer.id==='addresses')new maplibregl.Popup().setLngLat(e.lngLat).setText(d.name).addTo(map);else if(f.layer.id==='near-sales')new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<strong>${esc(d.address)}</strong><p>${date(d.date)} · ${d.unit} 萬／坪</p>`).addTo(map);else if(d.community)showPopup(d.community,e.lngLat,d);else if(com(d.id))showPopup(d.id,e.lngLat);else new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<strong>${esc(d.name||'建物資訊')}</strong><p>${esc(d.address||'門牌待補')}<br>樓層 ${esc(d.levels||'待補')}</p>`).addTo(map)});map.on('mousemove',e=>{map.getCanvas().style.cursor=walkPoints||street?'crosshair':campusAt(e.point)||map.queryRenderedFeatures(e.point,{layers:['buildings','community-points','communities',...(map.getLayer('zoning-fill')&&$('#zoningLayer').checked?['zoning-fill']:[])]}).length?'pointer':''});}catch(e){console.error(e);toast('資料載入失敗，請重新整理。');$('#status').textContent='資料載入失敗'}}
map.on('load',load);map.on('moveend',()=>{renderNames();renderPresales();renderForSale()});map.on('rotate',()=>$('#north img').style.transform=`rotate(${-map.getBearing()}deg)`);map.on('contextmenu',()=>{walkPoints=null;$('#walk').classList.remove('active');$('#walk').setAttribute('aria-pressed','false');toast('步行量測已結束')});
function setMenu(open){document.body.classList.toggle('panel-open',open);$('#menu').setAttribute('aria-expanded',String(open));$('#menu').setAttribute('aria-label',open?'收合選單':'拉開選單')}
$('#menu').onclick=()=>setMenu(!document.body.classList.contains('panel-open'));$('#closeMenu')?.addEventListener('click',()=>setMenu(false));$('#scrim').onclick=()=>setMenu(false);
(()=>{
  const detail=$('#detail');
  let startY=null,dragY=0;
  detail.addEventListener('touchstart',e=>{
    if(window.innerWidth>700||!e.target.closest('header'))return;
    startY=e.touches[0].clientY;dragY=0;
  },{passive:true});
  detail.addEventListener('touchmove',e=>{
    if(startY===null)return;
    dragY=Math.max(0,e.touches[0].clientY-startY);
    if(dragY>6)detail.style.transform=`translateY(${dragY}px)`;
  },{passive:true});
  const endSwipe=()=>{
    if(startY===null)return;
    const shouldClose=dragY>64;
    detail.style.transform='';
    startY=null;dragY=0;
    if(shouldClose){closePanels();select(null);}
  };
  detail.addEventListener('touchend',endSwipe);
  detail.addEventListener('touchcancel',endSwipe);
})();$('#north').onclick=()=>map.easeTo({bearing:0});$('#reset').onclick=()=>{closePanels();if(ready){closeSchoolDistrict();select(null);map.getSource('near-rings').setData(empty);map.getSource('near-sales').setData(empty)}map.flyTo({center:home,zoom:15.45,pitch:46,bearing:-27.2,padding:{top:0,right:0,bottom:0,left:0}})};$('#locate').onclick=()=>{const open=$('#searchPanel').hidden;closePanels();$('#searchPanel').hidden=!open;if(open){$('#search').focus();search()}};$('#searchPanel .close').onclick=()=>$('#searchPanel').hidden=true;$('#search').oninput=search;$('#services').onchange=()=>{renderPOIs();syncBikeRefresh();syncParkingRefresh()};$('#shops').onchange=renderPOIs;$('#markets').onchange=renderPOIs;$('#ageLayer').onchange=()=>{if($('#ageLayer').checked)$('#priceLayer').checked=false;refreshColors()};$('#priceLayer').onchange=()=>{if($('#priceLayer').checked)$('#ageLayer').checked=false;refreshColors()};$('#addressLayer').onchange=e=>{if(ready)visible('address-labels',e.target.checked)};$('#flatLayer').onchange=e=>map.easeTo({pitch:e.target.checked?0:46,bearing:e.target.checked?0:-27.2});$('#walk').onclick=()=>{if(!ready)return;const active=walkPoints===null;walkPoints=active?[]:null;$('#walk').classList.toggle('active',active);$('#walk').setAttribute('aria-pressed',String(active));if(active){clearDetailRoute();walkMarkers.forEach(m=>m.remove());walkMarkers=[];walkRoutes=[];map.getSource('route').setData(empty);street=false;$('#street').classList.remove('active');$('#street').setAttribute('aria-pressed','false');document.body.classList.remove('panel-open');toast('點一下放起點；右鍵結束量測')}};$('#street').onclick=()=>{street=!street;walkPoints=null;$('#walk').classList.remove('active');$('#walk').setAttribute('aria-pressed','false');$('#street').classList.toggle('active',street);$('#street').setAttribute('aria-pressed',String(street));if(street)toast('點選地圖位置，另開 Google 街景')};$('#sun').onclick=()=>{if(!ready)return;$('#sunPanel').hidden=!$('#sunPanel').hidden;$('#sun').classList.toggle('active',!$('#sunPanel').hidden);$('#sun').setAttribute('aria-pressed',String(!$('#sunPanel').hidden));visible('shadows',!$('#sunPanel').hidden);sun()};$('#sunHour').oninput=sun;$('#sunDate').onchange=sun;
function parseCSV(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===','&&!quoted){row.push(cell);cell=''}else if((c==='\r'||c==='\n')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=c}if(cell||row.length){row.push(cell);rows.push(row)}const headers=(rows.shift()||[]).map(x=>x.replace(/^\uFEFF/,''));return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||''])))}
function inRing(p,r){let v=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])v=!v}return v}
function contains(p,f){if(!f.geometry||f.geometry.type==='Point')return false;const polys=f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates];return polys.some(poly=>inRing(p,poly[0])&&!poly.slice(1).some(r=>inRing(p,r)))}
async function updateSales(){try{const r=await fetch('/api/latest',{signal:AbortSignal.timeout(16000)});if(!r.ok)throw Error('upstream');const csv=await r.text();if(!csv.includes('交易標的'))throw Error('format');const rows=parseCSV(csv),known=new Set(data.transactions.features.map(t=>t.properties.id)),addressIndex=new Map(data.addresses.features.map(f=>[f.properties.name.replace(/之/g,'-').replace(/號/g,''),f.geometry.coordinates]));let added=0;for(const row of rows){if(known.has(row['編號']))continue;const address=row['土地位置建物門牌'].normalize('NFKC'),m=address.match(/(?:三峽區|樹林區)(.*?號)/);if(!m)continue;const p=addressIndex.get(m[1].replace(/之/g,'-').replace(/號/g,''));if(!p||p[0]<121.356||p[0]>121.390||p[1]<24.926||p[1]>24.956)continue;const area=Number(row['建物移轉總面積平方公尺']),unit=Number(row['單價元平方公尺'])*3.305785/10000;if(!(area>0&&unit>0))continue;const comm=data.communities.features.find(f=>contains(p,f)),note=row['備註'];const d={id:row['編號'],address,date:row['交易年月日'],price:Math.round(Number(row['總價元'])/1000)/10,unit:Math.round(unit*100)/100,area:Math.round(area/3.305785*100)/100,parking:Number(row['車位總價元'])/10000,parkingArea:Math.round(Number(row['車位移轉總面積平方公尺'])/3.305785*100)/100,rooms:row['建物現況格局-房'],floor:row['移轉層次'],totalFloors:/建物0*1(?:車位|$)/.test(row['交易筆棟數'])?row['總樓層數']:'',note,special:/親友|特殊關係|含增建|未登記|部分持分/.test(note),residential:row['主要用途']==='住家用',use:row['主要用途'],community:comm?.properties.id||'__none__',communityName:comm?.properties.name||'未對應社區',built:row['建築完成年月']};data.transactions.features.push({type:'Feature',geometry:{type:'Point',coordinates:p},properties:d});known.add(d.id);added++}
if(added){for(const f of data.communities.features){const ts=txs(f.properties.id).map(t=>t.properties).filter(t=>!t.special&&t.residential),v=ts.map(t=>t.unit).sort((a,b)=>a-b);if(v.length){f.properties.unit=Math.round((v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2*10)/10;f.properties.txCount=v.length}}for(const b of data.buildings.features){const c=com(b.properties.community);b.properties.unit=c?.properties.unit??null}for(const n of ['communities','buildings','transactions'])map.getSource(n).setData(data[n]);renderNames();refreshColors()}
$('#status').textContent=`${communityCount()} 樂居社區 · ${data.transactions.features.length} 筆成交｜已檢查最新一期`;}catch{$('#status').textContent=`${communityCount()} 樂居社區 · ${data.transactions.features.length} 筆成交｜資料截至2026/11/26`}}

$('#communityList').onclick=()=>{closePanels();setMenu(false);$('#searchPanel').hidden=false;$('#search').value='';search();$('#search').focus()};

document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePanels();setMenu(false);if(ready)select(null)}});
