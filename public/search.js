'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=t=>{$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,3000)};

const state={
  q:'',
  area:'',
  rooms:new Set(),
  pMin:'',pMax:'',
  uMin:'',uMax:'',
  areaMode:'tp',
  aMin:'',aMax:'',
  ageMin:'',ageMax:'',
  types:new Set(),
  park:'',
  floor:'',
  sort:'p-asc',
  limit:36
};

let allItems=[];

function parseCompletionAge(d){
  const raw=d.lejuFacts?.['屋齡']||d.otherFacts?.['屋齡'];
  if(raw){const m=String(raw).match(/(\d+(?:\.\d+)?)/);if(m)return Math.round(+m[1])}
  const c=d.completion||d.lejuFacts?.['完工日期']||d.otherFacts?.['完工日期'];
  if(!c)return null;
  const s=String(c);
  const roc=s.match(/(\d{2,3})\s*年/);
  if(roc){
    const yr=+roc[1]<1900?+roc[1]+1911:+roc[1];
    return Math.max(0,new Date().getFullYear()-yr);
  }
  const iso=s.match(/(19\d{2}|20\d{2})/);
  return iso?Math.max(0,new Date().getFullYear()-+iso[1]):null;
}

function parseRoomNum(rm){
  const s=String(rm||'');
  const m=s.match(/(\d+)\s*房/);
  if(m)return +m[1];
  if(/套房/.test(s))return 1;
  return null;
}

function parseFloorBucket(fl){
  const s=String(fl||'');
  const m=s.match(/(-?\d+)\s*樓\s*\/\s*共\s*(\d+)\s*樓/);
  if(!m)return {cur:null,tot:null,isTop:false};
  const cur=+m[1],tot=+m[2];
  return {cur,tot,isTop:tot>0&&cur===tot};
}

function matchType(ty,sel){
  const s=String(ty||'');
  if(!sel.size)return /(住宅|套房)/.test(s);
  for(const t of sel){
    if(t==='店辦'&&/(店面|辦公)/.test(s))return true;
    if(t!=='店辦'&&s.includes(t))return true;
  }
  return false;
}

function computeCommunityMedians(txs){
  const now=new Date(),y1=new Date(now.getFullYear()-1,now.getMonth(),now.getDate());
  const parseRoc=s=>{const t=String(s||'').trim();if(/^\d{7}$/.test(t))return new Date(+t.slice(0,3)+1911,+t.slice(3,5)-1,+t.slice(5,7));if(/^\d{6}$/.test(t))return new Date(+t.slice(0,2)+1911,+t.slice(2,4)-1,+t.slice(4,6));return null};
  const byCom=new Map();
  for(const f of txs){
    const p=f.properties;
    if(p.special||!p.communityId||p.type==='車位'||!p.unitPriceWan)continue;
    const d=parseRoc(p.date);
    if(!d||d<y1)continue;
    if(!byCom.has(p.communityId))byCom.set(p.communityId,[]);
    byCom.get(p.communityId).push(Number(p.unitPriceWan));
  }
  const med=new Map();
  for(const [cid,arr] of byCom){
    arr.sort((a,b)=>a-b);
    const mid=Math.floor(arr.length/2);
    const v=arr.length%2?arr[mid]:(arr[mid-1]+arr[mid])/2;
    med.set(cid,{median:Math.round(v*10)/10,count:arr.length});
  }
  return med;
}

function classifyArea(com,rd){
  const r=String(rd||'');
  if(com.area==='北大特區'){
    return r.includes('樹林區')?'beida-sl':'beida-sx';
  }
  return r.includes('樹林區')?'beida-sl':'sanxia-other';
}

async function boot(){
  const [c1,c2,fs,tx]=await Promise.all([
    fetch('communities.json?v=20261203-libao1').then(r=>r.json()),
    fetch('old-communities.json?v=20261203-libao1').then(r=>r.json()),
    fetch('for-sale.json?v=20261222-dedup1').then(r=>r.json()),
    fetch('transactions.json?v=20261221-auto1').then(r=>r.json()),
  ]);
  const comMap=new Map();
  for(const f of c1.features)comMap.set(f.properties.id,f.properties);
  for(const f of c2.features){
    const d=f.properties;
    if(d.existingMapId&&comMap.has(d.existingMapId)){
      comMap.set(d.existingMapId,{...comMap.get(d.existingMapId),...d,id:d.existingMapId});
    }else comMap.set(d.id,d);
  }
  const medians=computeCommunityMedians(tx.features);
  const items=[];
  for(const [cid,list] of Object.entries(fs.byCommunity||{})){
    const com=comMap.get(cid)||{id:cid,name:cid};
    const comName=com.lejuName||com.name||cid;
    const builder=com.lejuFacts?.['建設公司']||com.builder||'';
    const age=parseCompletionAge(com);
    const med=medians.get(cid)||null;
    for(const x of list){
      items.push({
        ...x,
        cid,
        comName,
        comArea:com.area||'',
        areaGroup:classifyArea(com,x.rd),
        builder,
        age,
        med,
        roomNum:parseRoomNum(x.rm),
        floorInfo:parseFloorBucket(x.fl),
        searchStr:`${comName} ${builder} ${x.t||''} ${x.rd||''} ${x.rm||''}`.toLowerCase()
      });
    }
  }
  allItems=items;
  $('#dataMeta').textContent=`目前收錄 ${items.length.toLocaleString()} 戶在架待售（已合併同戶重複物件 · 橫跨 ${Object.keys(fs.byCommunity||{}).length} 個社區）· 更新：${fs.updated||'近期'}`;
  readUrlParams();
  bindEvents();
  applyFilters();
}

function readUrlParams(){
  const p=new URLSearchParams(location.search);
  if(p.get('q'))state.q=p.get('q');
  if(p.get('area'))state.area=p.get('area');
  if(p.get('rooms'))p.get('rooms').split(',').filter(Boolean).forEach(v=>state.rooms.add(v));
  if(p.get('pmin'))state.pMin=p.get('pmin');
  if(p.get('pmax'))state.pMax=p.get('pmax');
  if(p.get('umin'))state.uMin=p.get('umin');
  if(p.get('umax'))state.uMax=p.get('umax');
  if(p.get('amode'))state.areaMode=p.get('amode');
  if(p.get('amin'))state.aMin=p.get('amin');
  if(p.get('amax'))state.aMax=p.get('amax');
  if(p.get('agemin'))state.ageMin=p.get('agemin');
  if(p.get('agemax'))state.ageMax=p.get('agemax');
  if(p.get('types'))p.get('types').split(',').filter(Boolean).forEach(v=>state.types.add(v));
  if(p.get('pk')!=null)state.park=p.get('pk');
  if(p.get('fl'))state.floor=p.get('fl');
  if(p.get('sort'))state.sort=p.get('sort');
  syncControlsFromState();
}

function syncControlsFromState(){
  $('#qInput').value=state.q;
  $('#pMin').value=state.pMin;$('#pMax').value=state.pMax;
  $('#uMin').value=state.uMin;$('#uMax').value=state.uMax;
  $('#areaMode').value=state.areaMode;
  $('#aMin').value=state.aMin;$('#aMax').value=state.aMax;
  $('#sortBy').value=state.sort;
  $$('#areaGroup .pill').forEach(b=>b.classList.toggle('active',b.dataset.val===state.area));
  $$('#roomGroup .pill').forEach(b=>b.classList.toggle('active',b.dataset.val===''?!state.rooms.size:state.rooms.has(b.dataset.val)));
  $$('#typeGroup .pill').forEach(b=>b.classList.toggle('active',b.dataset.val===''?!state.types.size:state.types.has(b.dataset.val)));
  $$('#parkGroup .pill').forEach(b=>b.classList.toggle('active',b.dataset.val===state.park));
  $$('#floorGroup .pill').forEach(b=>b.classList.toggle('active',b.dataset.val===state.floor));
  $$('#ageGroup .pill').forEach(b=>b.classList.toggle('active',(b.dataset.min||'')===state.ageMin&&(b.dataset.max||'')===state.ageMax));
  $$('#pricePreset .pill').forEach(b=>b.classList.toggle('active',(b.dataset.min||'')===state.pMin&&(b.dataset.max||'')===state.pMax));
  $$('#unitPreset .pill').forEach(b=>b.classList.toggle('active',(b.dataset.min||'')===state.uMin&&(b.dataset.max||'')===state.uMax));
  $$('#sizePreset .pill').forEach(b=>b.classList.toggle('active',(b.dataset.min||'')===state.aMin&&(b.dataset.max||'')===state.aMax));
}

function buildQueryString(){
  const p=new URLSearchParams();
  if(state.q)p.set('q',state.q);
  if(state.area)p.set('area',state.area);
  if(state.rooms.size)p.set('rooms',[...state.rooms].join(','));
  if(state.pMin)p.set('pmin',state.pMin);
  if(state.pMax)p.set('pmax',state.pMax);
  if(state.uMin)p.set('umin',state.uMin);
  if(state.uMax)p.set('umax',state.uMax);
  if(state.areaMode!=='tp')p.set('amode',state.areaMode);
  if(state.aMin)p.set('amin',state.aMin);
  if(state.aMax)p.set('amax',state.aMax);
  if(state.ageMin)p.set('agemin',state.ageMin);
  if(state.ageMax)p.set('agemax',state.ageMax);
  if(state.types.size)p.set('types',[...state.types].join(','));
  if(state.park!=='')p.set('pk',state.park);
  if(state.floor)p.set('fl',state.floor);
  if(state.sort!=='p-asc')p.set('sort',state.sort);
  return p.toString();
}

function bindEvents(){
  $('#qInput').oninput=e=>{state.q=e.target.value.trim();state.limit=36;applyFilters()};
  $('#areaGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.area=b.dataset.val;state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#roomGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    const v=b.dataset.val;
    if(!v)state.rooms.clear();
    else state.rooms.has(v)?state.rooms.delete(v):state.rooms.add(v);
    state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#typeGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    const v=b.dataset.val;
    if(!v)state.types.clear();
    else state.types.has(v)?state.types.delete(v):state.types.add(v);
    state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#parkGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.park=b.dataset.val;state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#floorGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.floor=b.dataset.val;state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#ageGroup').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.ageMin=b.dataset.min||'';state.ageMax=b.dataset.max||'';
    state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#pricePreset').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.pMin=b.dataset.min||'';state.pMax=b.dataset.max||'';
    state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#unitPreset').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.uMin=b.dataset.min||'';state.uMax=b.dataset.max||'';
    state.limit=36;syncControlsFromState();applyFilters();
  };
  $('#sizePreset').onclick=e=>{
    const b=e.target.closest('.pill');if(!b)return;
    state.aMin=b.dataset.min||'';state.aMax=b.dataset.max||'';
    state.limit=36;syncControlsFromState();applyFilters();
  };
  [['pMin','pMin'],['pMax','pMax'],['uMin','uMin'],['uMax','uMax'],['aMin','aMin'],['aMax','aMax']].forEach(([el,key])=>{
    $('#'+el).oninput=e=>{state[key]=e.target.value.trim();state.limit=36;syncControlsFromState();applyFilters()};
  });
  $('#areaMode').onchange=e=>{state.areaMode=e.target.value;state.limit=36;applyFilters()};
  $('#sortBy').onchange=e=>{state.sort=e.target.value;applyFilters()};
  $('#loadMoreBtn').onclick=()=>{state.limit+=36;applyFilters()};
  $('#resetFilters').onclick=()=>{
    Object.assign(state,{q:'',area:'',rooms:new Set(),pMin:'',pMax:'',uMin:'',uMax:'',areaMode:'tp',aMin:'',aMax:'',ageMin:'',ageMax:'',types:new Set(),park:'',floor:'',sort:'p-asc',limit:36});
    syncControlsFromState();applyFilters();
  };
  $('#copyFilterUrl').onclick=async()=>{
    const qs=buildQueryString();
    const url=location.origin+location.pathname+(qs?'?'+qs:'');
    try{await navigator.clipboard.writeText(url);toast('已複製目前篩選條件連結，可直接傳給客戶')}
    catch{toast(url)}
  };
}

function applyFilters(){
  const qs=buildQueryString();
  history.replaceState(null,'',location.pathname+(qs?'?'+qs:''));
  const kw=state.q.toLowerCase();
  const pMin=state.pMin!==''?+state.pMin:null,pMax=state.pMax!==''?+state.pMax:null;
  const uMin=state.uMin!==''?+state.uMin:null,uMax=state.uMax!==''?+state.uMax:null;
  const aMin=state.aMin!==''?+state.aMin:null,aMax=state.aMax!==''?+state.aMax:null;
  const ageMin=state.ageMin!==''?+state.ageMin:null,ageMax=state.ageMax!==''?+state.ageMax:null;

  const matched=allItems.filter(x=>{
    if(kw&&!x.searchStr.includes(kw))return false;
    if(state.area&&x.areaGroup!==state.area)return false;
    if(state.rooms.size){
      const r=x.roomNum;
      if(r==null)return false;
      let ok=false;
      for(const sel of state.rooms){
        if(sel==='5'&&r>=5)ok=true;
        else if(+sel===r)ok=true;
      }
      if(!ok)return false;
    }
    if(pMin!==null&&(Number(x.p)||0)<pMin)return false;
    if(pMax!==null&&(Number(x.p)||0)>pMax)return false;
    if(uMin!==null&&(Number(x.u)||0)<uMin)return false;
    if(uMax!==null&&(Number(x.u)||0)>uMax)return false;
    const areaVal=state.areaMode==='mp'?Number(x.mp||0):Number(x.tp||0);
    if(aMin!==null&&areaVal<aMin)return false;
    if(aMax!==null&&areaVal>aMax)return false;
    if(ageMin!==null&&(x.age==null||x.age<ageMin))return false;
    if(ageMax!==null&&(x.age==null||x.age>ageMax))return false;
    if(!matchType(x.ty,state.types))return false;
    if(state.park==='1'&&!x.pk)return false;
    if(state.park==='0'&&x.pk)return false;
    if(state.floor){
      const fi=x.floorInfo;
      if(state.floor==='low'&&!(fi.cur>=1&&fi.cur<=4))return false;
      if(state.floor==='mid'&&!(fi.cur>=5&&fi.cur<=11))return false;
      if(state.floor==='high'&&!(fi.cur>=12))return false;
      if(state.floor==='top'&&!fi.isTop)return false;
    }
    return true;
  });

  matched.sort((a,b)=>{
    if(state.sort==='p-asc')return (a.p>10?a.p:9e9)-(b.p>10?b.p:9e9);
    if(state.sort==='p-desc')return (b.p||0)-(a.p||0);
    if(state.sort==='u-asc')return (a.u>5?a.u:9e9)-(b.u>5?b.u:9e9);
    if(state.sort==='u-desc')return (b.u||0)-(a.u||0);
    if(state.sort==='tp-desc')return (b.tp||0)-(a.tp||0);
    if(state.sort==='age-asc')return (a.age??999)-(b.age??999);
    return a.comName.localeCompare(b.comName,'zh-Hant');
  });

  const comCount=new Set(matched.map(x=>x.cid)).size;
  $('#resultCount').innerHTML=`符合條件 <strong>${matched.length.toLocaleString()}</strong> 戶 <small>（橫跨 ${comCount} 個社區）</small>`;

  const grid=$('#resultsGrid');
  if(!matched.length){
    grid.innerHTML='<div class="empty-box">目前沒有符合這組條件的在架物件，可以試著放寬總價、坪數或樓層條件。</div>';
    $('#loadMoreWrap').hidden=true;
    return;
  }

  const slice=matched.slice(0,state.limit);
  grid.innerHTML=slice.map(x=>{
    let diffHtml='<span class="item-diff neutral">社區近一年尚無實價比對</span>';
    if(x.med&&x.u){
      const d=Math.round((Number(x.u)-x.med.median)*10)/10;
      if(d<=0)diffHtml=`<span class="item-diff good">開價低於社區均價 ${Math.abs(d)} 萬/坪（均 ${x.med.median}）</span>`;
      else diffHtml=`<span class="item-diff high">開價高於社區均價 ${d} 萬/坪（均 ${x.med.median}）</span>`;
    }
    const sellers=Array.isArray(x.sellers)&&x.sellers.length?x.sellers:[{src:x.src||'Foundi',p:x.p,fs:x.fs}];
    const chgDiff=x.chg&&x.chg.diff?Math.round(Number(x.chg.diff)):0;
    const chgRange=x.chg&&x.chg.high&&x.chg.low&&x.chg.high!==x.chg.low?`（${x.chg.high}→${x.chg.low}萬）`:'';
    const chgHtml=chgDiff?`<span class="chg-tag ${chgDiff<0?'drop':'rise'}">${chgDiff<0?`↓降價 ${Math.abs(chgDiff)}萬`:`↑調漲 ${chgDiff}萬`}${chgRange}</span>`:'';
    const fsDate=x.fs||sellers.map(s=>s.fs).filter(Boolean).sort()[0]||'';
    const afsNote=x.afs?`（歷史首刊 ${esc(x.afs)}）`:'';
    const sellersHtml=`<div class="sellers-box">
      <div class="sellers-head"><span>有誰在賣（${sellers.length}組）</span>${fsDate?`<span>本次開賣 ${esc(fsDate)}${afsNote}</span>`:''}${chgHtml}</div>
      <div class="sellers-list">${sellers.map(s=>{
        const label=s.st?(s.src&&!s.st.includes(s.src)?`${s.st} (${s.src})`:s.st):(s.src||'平台');
        return `<span class="seller-chip"><b>${esc(label)}</b> ${s.p?`${Number(s.p).toLocaleString()}萬`:''}${s.fs&&s.fs!==fsDate?` · ${esc(s.fs)}`:''}</span>`;
      }).join('')}</div>
    </div>`;
    return `<article class="item-card">
      <div class="item-com-row">
        <span class="item-com">${esc(x.comName)}</span>
        <span class="item-age">${x.age!=null?`屋齡 ${x.age} 年`:esc(x.comArea||'三峽')}</span>
      </div>
      <div class="item-title" title="${esc(x.t)}">${esc(x.t||'未命名物件')}</div>
      <div class="item-price-row">
        <span class="item-price">${x.p?`${Number(x.p).toLocaleString()} 萬`:'洽詢'}</span>
        <span class="item-unit">${x.u?`${x.u} 萬/坪`:''}</span>
      </div>
      ${diffHtml}
      <div class="item-specs">
        <span>格局：${esc(x.rm||'—')}</span>
        <span>樓層：${esc(x.fl||'—')}</span>
        <span>總坪：${x.tp?`${x.tp} 坪`:'—'}</span>
        <span>主建：${x.mp?`${x.mp} 坪`:'—'}</span>
        <span>車位：${x.pk?'含車位':'無車位'}</span>
        <span>同戶刊登：${sellers.length} 家${x.cnt&&sellers.length===1?`（${esc(x.cnt)}）`:''}</span>
      </div>
      ${sellersHtml}
      <div class="item-road">${esc(x.rd||'')}${x.ty?` · ${esc(x.ty)}`:''}</div>
      <div class="item-actions">
        <a class="btn btn-primary btn-sm" href="community.html?id=${encodeURIComponent(x.cid)}#forSaleHost" target="_blank" rel="noopener">社區獨立分析 ↗</a>
        <a class="btn btn-outline btn-sm" href="index.html?community=${encodeURIComponent(x.cid)}">地圖位置</a>
      </div>
    </article>`;
  }).join('');

  const remaining=matched.length-slice.length;
  $('#loadMoreWrap').hidden=remaining<=0;
  if(remaining>0)$('#loadMoreBtn').textContent=`顯示更多物件（還有 ${remaining} 筆）`;
}

boot().catch(e=>{
  $('#dataMeta').textContent='資料載入失敗：'+e.message;
});
