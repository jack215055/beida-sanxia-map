'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=t=>{$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,3200)};
const normalizeAddress=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').replace(/^新北市/,'').replace(/^(?:三峽區|樹林區)/,'').replace(/(\d+)號[-之](\d+)$/,'$1-$2號').replace(/(?<=\d)之(?=\d)/g,'-');
const doorKey=addr=>{const m=normalizeAddress(addr).match(/^(.*[路街巷弄段]\d+(?:-\d+)?)/);return m?m[1]:normalizeAddress(addr)};
const fmtDate=s=>{const t=String(s||'').trim();if(/^\d{7}$/.test(t))return `${+t.slice(0,3)+1911}.${t.slice(3,5)}.${t.slice(5)}`;if(/^\d{6}$/.test(t))return `${+t.slice(0,2)+1911}.${t.slice(2,4)}.${t.slice(4)}`;return t};
const parseRocDate=s=>{const t=String(s||'').trim();if(/^\d{7}$/.test(t))return new Date(+t.slice(0,3)+1911,+t.slice(3,5)-1,+t.slice(5,7));if(/^\d{6}$/.test(t))return new Date(+t.slice(0,2)+1911,+t.slice(2,4)-1,+t.slice(4,6));return null};
const roomBucket=r=>{const s=String(r??'').trim();if(s==='0'||s==='1')return '1房/套房';if(s==='2')return '2房';if(s==='3')return '3房';if(/^\d+$/.test(s)&&+s>=4)return '4房以上';return '未分房'};
const TREND_SERIES=[['1房/套房','#0891b2'],['2房','#2563eb'],['3房','#d97706'],['4房以上','#7c3aed'],['未分房','#64748b']];
const PAUJAR_SUBS=new Set(['佳鋐建設','益騏建設','佳陞建設','櫻花建設','協和建設','協合建設','和毅建設','益展建設','合謙建設','合康建設','寶誠建設','和築建設','和發建設','和耀建設','和瑞建設','和鼎建設']);
const distance=(a,b)=>{const r=Math.PI/180,dx=(b[0]-a[0])*111320*Math.cos((a[1]+b[1])*r/2),dy=(b[1]-a[1])*111320;return Math.hypot(dx,dy)};

let store={};
async function boot(){
  const files=[
    ['communities','communities.json?v=20261203-libao1'],
    ['old','old-communities.json?v=20261203-libao1'],
    ['transactions','transactions.json?v=20261221-auto1'],
    ['forSale','for-sale.json?v=20261222-dedup1'],
    ['doorAreas','door-areas.json?v=20261203-doorareas1'],
    ['foundiDoors','foundi-door-areas.json?v=20261203-foundi2'],
    ['pois','pois.json?v=20261127-rates1'],
  ];
  await Promise.all(files.map(async ([k,u])=>{const r=await fetch(u);if(!r.ok)throw Error(u);store[k]=await r.json()}));
  const merged=[...store.communities.features];
  const byId=new Map(merged.map(f=>[f.properties.id,f]));
  for(const f of store.old.features){
    const d=f.properties;
    if(d.existingMapId&&byId.has(d.existingMapId)){
      const ex=byId.get(d.existingMapId);
      const {id,addresses}=ex.properties;
      ex.properties={...ex.properties,...d,id,addresses:[...new Set([...(d.addresses||[]),...(addresses||[])])]};
    }else merged.push(f);
  }
  store.all=merged.sort((a,b)=>(a.properties.lejuName||a.properties.name).localeCompare(b.properties.lejuName||b.properties.name,'zh-Hant'));
  const picker=$('#comPicker');
  for(const f of store.all){
    const p=f.properties;
    const opt=new Option(`${p.lejuName||p.name}${p.area?' · '+p.area:''}`,p.id);
    picker.appendChild(opt);
  }
  const params=new URLSearchParams(location.search);
  const reqId=params.get('id');
  const target=store.all.find(f=>f.properties.id===reqId)||store.all.find(f=>f.properties.name==='皇翔玉鼎')||store.all[0];
  picker.value=target.properties.id;
  picker.onchange=()=>{if(picker.value)location.search='?id='+encodeURIComponent(picker.value)};
  renderReport(target);
}

function splitDoors(v){
  const a=normalizeAddress(v);if(!a)return[];
  const parts=a.split(/(?<=號)[;；、,，]+/).filter(Boolean);
  if(parts.length>1)return parts.flatMap(splitDoors);
  const m=a.match(/^(.*[路街巷弄段])((?:[0-9]+(?:-[0-9]+)?)(?:[;；、][0-9]+(?:-[0-9]+)?)*)號$/);
  return m?m[2].split(/[;；、]/).map(n=>m[1]+n+'號'):[a];
}

function doorAreaText(door,comTxs){
  const key=doorKey(door);
  if(!key)return '';
  const byArea=new Map();
  for(const f of comTxs){
    const t=f.properties;
    if(t.special||doorKey(t.address)!==key)continue;
    const net=Math.round((Number(t.area||0)-Number(t.parkingArea||0))*10)/10;
    if(net<=0)continue;
    const fl=String(t.floor||'').replace(/\s+/g,'');
    if(!byArea.has(net))byArea.set(net,new Set());
    if(fl)byArea.get(net).add(fl);
  }
  const hist=store.doorAreas?.[key];
  if(Array.isArray(hist)){
    for(const [a,fls] of hist){
      if(!byArea.has(a))byArea.set(a,new Set());
      if(Array.isArray(fls))for(const fl of fls)if(fl)byArea.get(a).add(fl);
    }
  }
  if(byArea.size){
    const entries=[...byArea.entries()].sort((a,b)=>a[0]-b[0]);
    if(entries.length===1)return `不含車位 ${entries[0][0]}坪`;
    return '不含車位：'+entries.map(([a,fls])=>{
      const ft=[...fls].slice(0,2).join('、')+(fls.size>2?'等':'');
      return ft?`${ft} ${a}坪`:`${a}坪`;
    }).join(' · ');
  }
  const fd=store.foundiDoors?.[key];
  if(!Array.isArray(fd)||!fd.length)return '';
  if(fd.length===1){const [mp,tp]=fd[0];return mp>0?`登記主${mp}/總${tp}坪`:`登記總${tp}坪`}
  return '登記：'+fd.slice(0,2).map(([mp,tp,fls])=>{
    const ft=Array.isArray(fls)&&fls.length?fls.slice(0,2).join('、'):'';
    const at=mp>0?`主${mp}/總${tp}坪`:`總${tp}坪`;
    return ft?`${ft} ${at}`:at;
  }).join(' · ');
}

function formatBuilder(raw){
  const s=String(raw||'').trim();
  if(!s)return '待查證';
  const parts=s.split(/[、,，]/).map(x=>x.trim()).filter(Boolean);
  const hasPaujar=parts.some(x=>PAUJAR_SUBS.has(x.replace(/股份有限公司$|有限公司$/,''))||x==='寶佳機構');
  if(hasPaujar&&!parts.includes('寶佳機構'))return `${s}（寶佳機構體系）`;
  return s;
}

function renderReport(feature){
  const d=feature.properties;
  const name=d.lejuName||d.name;
  document.title=`${name}｜社區獨立分析報告｜好好說`;
  $('#backToMap').href=`index.html?community=${encodeURIComponent(d.id)}`;
  $('#copyShare').onclick=()=>{
    const url=`${location.origin}${location.pathname}?id=${encodeURIComponent(d.id)}`;
    navigator.clipboard?.writeText(url).then(()=>toast('已複製專屬分析頁網址')).catch(()=>toast(url));
  };

  const facts={...d.lejuFacts,...d.otherFacts};
  const builder=formatBuilder(facts['建設公司']||d.builder);
  const address=facts['地址']||d.address||d.addresses?.[0]||'待查證';
  const households=facts['總戶數']||(d.households?`${d.households} 戶`:'待查證');
  const floors=facts['總樓高']||'待查證';
  const age=facts['屋齡']||(facts['預計完工日']?'預計完工 '+facts['預計完工日']:(d.age!=null?`${d.age} 年`:'待查證'));
  const ratio=facts['公設比']||(d.ratio?`${d.ratio}%`:'待查證');

  const comTxs=store.transactions.features.filter(f=>f.properties.community===d.id)
    .sort((a,b)=>String(b.properties.date).localeCompare(String(a.properties.date)));
  const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'}));
  const y1Cut=new Date(now.getFullYear()-1,now.getMonth(),now.getDate());
  const y2Cut=new Date(now.getFullYear()-2,now.getMonth(),now.getDate());

  const validRes=comTxs.map(f=>({t:f.properties,dt:parseRocDate(f.properties.date)}))
    .filter(({t,dt})=>!t.special&&t.residential!==false&&+t.unit>0&&dt);
  const y1Rows=validRes.filter(x=>x.dt>=y1Cut&&x.dt<=now);
  const baseRows=y1Rows.length>=3?y1Rows:validRes.filter(x=>x.dt>=y2Cut&&x.dt<=now);
  const baseLabel=y1Rows.length>=3?'近一年實價中位數':'近兩年實價中位數';
  const medianOf=arr=>{if(!arr.length)return null;const s=[...arr].sort((a,b)=>a-b);const m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2};
  const medUnit=medianOf(baseRows.map(x=>+x.t.unit));

  const forSaleList=store.forSale?.byCommunity?.[d.id]||[];
  const fsUnits=forSaleList.map(x=>+x.u).filter(v=>v>0);
  const fsAvgUnit=fsUnits.length?(fsUnits.reduce((s,v)=>s+v,0)/fsUnits.length):null;
  const gapPct=(medUnit&&fsAvgUnit)?(((fsAvgUnit-medUnit)/medUnit)*100).toFixed(1):null;

  // Room breakdown (last 2 years, or all recorded if 2yr is empty)
  const y2Rows=validRes.filter(x=>x.dt>=y2Cut&&x.dt<=now);
  const compSource=y2Rows.length?y2Rows:validRes;
  const compTitle=y2Rows.length?'近兩年各房型實價比較':'歷次收錄各房型實價比較';
  const roomRowsHTML=TREND_SERIES.map(([bucket,color])=>{
    const items=compSource.filter(x=>roomBucket(x.t.rooms)===bucket);
    if(!items.length)return '';
    const us=items.map(x=>+x.t.unit),ps=items.map(x=>+x.t.price).filter(v=>v>0);
    const avg=(us.reduce((s,v)=>s+v,0)/us.length).toFixed(1);
    const med=medianOf(us).toFixed(1);
    const minU=Math.min(...us).toFixed(1),maxU=Math.max(...us).toFixed(1);
    const pTxt=ps.length?`${Math.round(Math.min(...ps)).toLocaleString()}～${Math.round(Math.max(...ps)).toLocaleString()} 萬`:'—';
    return `<tr><td><span style="display:inline-flex;align-items:center;gap:6px"><i style="width:9px;height:9px;border-radius:50%;background:${color};display:inline-block"></i><strong>${bucket}</strong></span></td><td class="num">${items.length} 筆</td><td class="num"><strong>${avg}</strong> 萬/坪</td><td class="num">${med} 萬/坪</td><td class="num">${minU}～${maxU} 萬</td><td class="num">${pTxt}</td></tr>`;
  }).filter(Boolean).join('');

  // Doors
  const doorList=[...new Set([...splitDoors(address),...(d.addresses||[]).flatMap(splitDoors)])]
    .sort((a,b)=>a.localeCompare(b,'zh-Hant',{numeric:true}));
  const doorHTML=doorList.length?`<div class="door-grid">${doorList.map(dr=>{
    const area=doorAreaText(dr,comTxs);
    return `<div class="door-card"><strong>${esc(dr)}</strong><span>${esc(area||'坪數待查證')}</span></div>`;
  }).join('')}</div>`:'<p class="muted">尚無門牌明細。</p>';

  // Default calculator price
  const samplePrices=forSaleList.map(x=>+x.p).filter(v=>v>0);
  const txPrices=baseRows.map(x=>+x.t.price).filter(v=>v>0);
  const initPrice=samplePrices.length?Math.round(samplePrices[0]):(txPrices.length?Math.round(medianOf(txPrices)):1800);

  // Nearby POIs within 500m
  const nearbyPois=d.center?(store.pois?.features||[]).map(f=>({f,dist:distance(d.center,f.geometry.coordinates)}))
    .filter(x=>x.dist<=500&&['metro','station','school','park','supermarket','convenience'].includes(x.f.properties.category)||/全聯|家樂福|美廉社|捷運/.test(x.f.properties.name||''))
    .filter(x=>x.dist<=600).sort((a,b)=>a.dist-b.dist).slice(0,14):[];

  const factKeys=['土地使用分區','基地面積','建物型態','構造種類','格局與坪數','坪數規劃','管理費','車位類別','車位數量','國小學區','國中學區','建築設計','營造公司'];
  const extraFacts=factKeys.filter(k=>facts[k]).map(k=>`<div class="fact-item"><dt>${esc(k)}</dt><dd>${esc(facts[k])}</dd></div>`).join('');

  $('#reportRoot').innerHTML=`
    <section class="hero">
      <span class="hero-tag">${esc(d.isPresale?'預售建案':'社區分析報告')} · ${esc(d.area||'北大特區生活圈')}</span>
      <h1>${esc(name)}</h1>
      <p class="hero-sub"><span>${esc(address)}</span><span>建商：${esc(builder)}</span></p>
      <div class="metrics-grid">
        <div class="metric"><small>總戶數</small><strong>${esc(households)}</strong></div>
        <div class="metric"><small>總樓高</small><strong>${esc(floors)}</strong></div>
        <div class="metric"><small>屋齡</small><strong>${esc(age)}</strong></div>
        <div class="metric"><small>公設比</small><strong>${esc(ratio)}</strong></div>
        <div class="metric warm"><small>${baseLabel}</small><strong>${medUnit?`${medUnit.toFixed(1)} 萬/坪`:'暫無成交'}</strong><div class="sub">${baseRows.length?`共 ${baseRows.length} 筆住宅`:''}</div></div>
        <div class="metric accent"><small>目前在架均開價</small><strong>${fsAvgUnit?`${fsAvgUnit.toFixed(1)} 萬/坪`:'暫無在售'}</strong><div class="sub">${forSaleList.length?`${forSaleList.length} 件待售${gapPct?`（${+gapPct>=0?'+':''}${gapPct}%）`:''}`:''}</div></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>${compTitle}與近兩年走勢</h2><small>已排除特殊交易與非住家；可點房型膠囊開關對照</small></div>
      ${roomRowsHTML?`<div class="table-wrap" style="margin-bottom:14px"><table><thead><tr><th>房型</th><th class="num">筆數</th><th class="num">平均單價</th><th class="num">中位數</th><th class="num">單價區間</th><th class="num">總價區間</th></tr></thead><tbody>${roomRowsHTML}</tbody></table></div>`:''}
      <div id="trendHost"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>目前在架待售 vs 社區實價水位</h2><small>${forSaleList.length?`收錄自 Foundi 房地（更新 ${esc(store.forSale?.updated||'')}）`:'目前暫無在架待售案件'}</small></div>
      <div id="forSaleHost"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>自備現金與房貸月付試算器</h2><small>點上方任一待售物件的「帶入試算」或自行輸入總價</small></div>
      <div class="calc-grid">
        <div class="calc-inputs">
          <div class="field"><label for="cPrice">房屋總價（萬元）</label><input id="cPrice" type="number" min="100" step="10" value="${initPrice}"></div>
          <div class="field"><label for="cLtv">貸款成數（%）</label><select id="cLtv"><option value="80" selected>80%（8成）</option><option value="75">75%（7.5成）</option><option value="70">70%（7成）</option><option value="60">60%（6成）</option></select></div>
          <div class="field"><label for="cRate">房貸年利率（%）</label><input id="cRate" type="number" min="0.5" max="10" step="0.01" value="2.185"></div>
          <div class="field"><label for="cYears">貸款年限</label><select id="cYears"><option value="20">20 年</option><option value="30" selected>30 年</option><option value="40">40 年</option></select></div>
        </div>
        <div class="calc-results" id="calcOut"></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>各門牌坪數對照（${doorList.length} 門牌）</h2><small>優先顯示實價不含車位坪數，無成交紀錄者顯示登記主／總坪數</small></div>
      ${doorHTML}
    </section>

    <section class="card">
      <div class="card-head"><h2>社區實價登錄明細（${comTxs.length} 筆）</h2><small>依交易日期由新到舊排列</small></div>
      <div id="txTableHost"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>社區基本資料與周邊機能</h2><small>${d.leju?`<a href="${esc(d.leju)}" target="_blank" rel="noopener">查看樂居原始資料 ↗</a>`:''}</small></div>
      ${extraFacts?`<dl class="facts-grid">${extraFacts}</dl>`:'<p class="muted">尚無其他公開欄位。</p>'}
      ${nearbyPois.length?`<h3 style="font-size:14px;margin:16px 0 8px;color:#414c54">周邊 600 公尺生活機能</h3><div class="poi-chips">${nearbyPois.map(x=>`<span class="poi-chip">${esc(x.f.properties.name)} · ${Math.round(x.dist)}m</span>`).join('')}</div>`:''}
    </section>
  `;

  drawTrendChart(y2Rows);
  renderForSaleBlock(forSaleList);
  bindCalculator();
  renderTxTable(comTxs);
}

function drawTrendChart(rows){
  const host=$('#trendHost');
  if(!rows.length){host.innerHTML='<p class="muted">近兩年暫無可繪製走勢圖的住宅實價登錄紀錄。</p>';return}
  const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Taipei'}));
  const cutoff=new Date(now.getFullYear()-2,now.getMonth(),now.getDate());
  const sorted=[...rows].sort((a,b)=>a.dt-b.dt);
  const byB=new Map();
  for(const r of sorted){const b=roomBucket(r.t.rooms);if(!byB.has(b))byB.set(b,[]);byB.get(b).push(r)}
  const active=new Set(byB.keys());
  host.innerHTML='<div class="pill-row"></div><div class="trend-canvas-wrap"><canvas width="960" height="230"></canvas><div class="trend-tip" hidden></div></div>';
  const pills=host.querySelector('.pill-row'),canvas=host.querySelector('canvas'),tip=host.querySelector('.trend-tip');
  let pts=[];
  function paint(){
    const dpr=window.devicePixelRatio||1,w=canvas.clientWidth||700,h=canvas.clientHeight||230;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const vis=sorted.filter(r=>active.has(roomBucket(r.t.rooms)));
    if(!vis.length){ctx.fillStyle='#7a838a';ctx.font='13px sans-serif';ctx.textAlign='center';ctx.fillText('請至少選取一種房型',w/2,h/2);pts=[];return}
    const pad={l:48,r:18,t:16,b:28},pw=w-pad.l-pad.r,ph=h-pad.t-pad.b;
    const us=vis.map(r=>+r.t.unit);
    let minU=Math.floor(Math.min(...us)-2),maxU=Math.ceil(Math.max(...us)+2);
    if(maxU-minU<6){minU=Math.max(0,minU-2);maxU+=2}
    const minT=cutoff.getTime(),maxT=Math.max(now.getTime(),vis[vis.length-1].dt.getTime());
    const xOf=dt=>pad.l+((dt.getTime()-minT)/Math.max(1,maxT-minT))*pw;
    const yOf=u=>pad.t+(1-(u-minU)/(maxU-minU))*ph;
    ctx.strokeStyle='#e6e3d8';ctx.lineWidth=1;ctx.fillStyle='#6b7280';ctx.font='11px sans-serif';ctx.textAlign='right';ctx.textBaseline='middle';
    for(let i=0;i<=4;i++){const u=minU+(maxU-minU)*(i/4),y=yOf(u);ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.fillText(u.toFixed(0)+'萬',pad.l-7,y)}
    ctx.textAlign='center';ctx.textBaseline='top';
    for(let i=0;i<=4;i++){const dt=new Date(minT+(maxT-minT)*(i/4)),x=xOf(dt);ctx.fillText(`${dt.getFullYear()-1911}/${String(dt.getMonth()+1).padStart(2,'0')}`,x,h-pad.b+8)}
    pts=[];
    for(const [b,col] of TREND_SERIES){
      if(!active.has(b)||!byB.has(b))continue;
      const list=byB.get(b),byM=new Map();
      for(const r of list){const mk=`${r.dt.getFullYear()}-${r.dt.getMonth()}`;if(!byM.has(mk))byM.set(mk,{dt:new Date(r.dt.getFullYear(),r.dt.getMonth(),15),vals:[]});byM.get(mk).vals.push(+r.t.unit)}
      const lpts=[...byM.values()].sort((a,b)=>a.dt-b.dt).map(m=>({x:xOf(m.dt),y:yOf(m.vals.reduce((s,v)=>s+v,0)/m.vals.length)}));
      if(lpts.length>1){ctx.strokeStyle=col;ctx.lineWidth=2.2;ctx.beginPath();lpts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke()}
      for(const r of list){const x=xOf(r.dt),y=yOf(+r.t.unit);ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.3;ctx.stroke();pts.push({x,y,b,r})}
    }
  }
  for(const [b,col] of TREND_SERIES){
    const list=byB.get(b);if(!list)continue;
    const avg=(list.reduce((s,r)=>s+ +r.t.unit,0)/list.length).toFixed(1);
    const btn=document.createElement('button');btn.type='button';btn.className='pill';
    btn.innerHTML=`<i style="background:${col}"></i><span>${b} (${avg}萬 · ${list.length}筆)</span>`;
    btn.onclick=()=>{if(active.has(b))active.delete(b);else active.add(b);btn.classList.toggle('off',!active.has(b));paint()};
    pills.appendChild(btn);
  }
  canvas.onmousemove=e=>{
    const rc=canvas.getBoundingClientRect(),mx=e.clientX-rc.left,my=e.clientY-rc.top;
    let best=null,bd=169;
    for(const p of pts){const d=(p.x-mx)**2+(p.y-my)**2;if(d<bd){bd=d;best=p}}
    if(!best){tip.hidden=true;return}
    const t=best.r.t;
    tip.hidden=false;
    tip.innerHTML=`<strong>${esc(best.b)} · ${t.unit} 萬/坪</strong><br>${esc(normalizeAddress(t.address||''))}<br>${fmtDate(t.date)} · ${Number(t.price).toLocaleString()}萬${t.floor?` · ${esc(t.floor)}`:''}`;
    tip.style.left=Math.min(Math.max(8,best.x-70),Math.max(8,canvas.clientWidth-240))+'px';
    tip.style.top=Math.max(4,best.y-62)+'px';
  };
  canvas.onmouseleave=()=>{tip.hidden=true};
  paint();
}

function renderForSaleBlock(list){
  const host=$('#forSaleHost');
  if(!list.length){host.innerHTML='<p class="muted">目前在 Foundi 房地沒有收錄到本社區的在架待售物件。</p>';return}
  let curRoom='all';
  const bucketOf=x=>{const m=String(x.rm||'').match(/(\d+)房/);return m?roomBucket(m[1]):'未分房'};
  host.innerHTML='<div class="pill-row" id="fsPills"></div><div class="sale-grid" id="fsGrid"></div>';
  const draw=()=>{
    const pills=$('#fsPills'),grid=$('#fsGrid');
    pills.innerHTML='';
    const counts=new Map();
    for(const x of list){const b=bucketOf(x);counts.set(b,(counts.get(b)||0)+1)}
    const addPill=(k,label)=>{
      const b=document.createElement('button');b.type='button';b.className='pill'+(curRoom===k?' active':'');
      b.textContent=label;b.onclick=()=>{curRoom=k;draw()};pills.appendChild(b);
    };
    addPill('all',`全部 (${list.length})`);
    for(const [b] of TREND_SERIES)if(counts.has(b))addPill(b,`${b} (${counts.get(b)})`);
    const filtered=curRoom==='all'?list:list.filter(x=>bucketOf(x)===curRoom);
    grid.innerHTML=filtered.map(x=>{
      const meta=[x.rm,x.fl,x.tp?`總${x.tp}坪`:'',x.mp?`主${x.mp}坪`:'',x.pk?'含車位':''].filter(Boolean).join(' · ');
      const sellers=Array.isArray(x.sellers)&&x.sellers.length?x.sellers:[{src:x.src||'Foundi',p:x.p,fs:x.fs}];
      const chgDiff=x.chg&&x.chg.diff?Math.round(Number(x.chg.diff)):0;
      const chgRange=x.chg&&x.chg.high&&x.chg.low&&x.chg.high!==x.chg.low?`（${x.chg.high}→${x.chg.low}萬）`:'';
      const chgHtml=chgDiff?`<span class="chg-tag ${chgDiff<0?'drop':'rise'}">${chgDiff<0?`↓降價 ${Math.abs(chgDiff)}萬`:`↑調漲 ${chgDiff}萬`}${chgRange}</span>`:'';
      const fsDate=x.fs||sellers.map(s=>s.fs).filter(Boolean).sort()[0]||'';
      const afsNote=x.afs?`（歷史首刊 ${esc(x.afs)}）`:'';
      const sellersHtml=`<div class="sellers-box"><div class="sellers-head"><span>有誰在賣（${sellers.length}組）</span>${fsDate?`<span>本次開賣 ${esc(fsDate)}${afsNote}</span>`:''}${chgHtml}</div><div class="sellers-list">${sellers.map(s=>{const label=s.st?(s.src&&!s.st.includes(s.src)?`${s.st} (${s.src})`:s.st):(s.src||'平台');return `<span class="seller-chip"><b>${esc(label)}</b> ${s.p?`${Number(s.p).toLocaleString()}萬`:''}${s.fs&&s.fs!==fsDate?` · ${esc(s.fs)}`:''}</span>`}).join('')}</div></div>`;
      return `<div class="sale-card"><div class="sale-top"><strong>${esc(x.t||'待售物件')}</strong><span class="badge">${sellers.length>1?`已合併 ${sellers.length} 家`:`${esc(x.src||'Foundi')}${x.cnt?` · ${esc(x.cnt)}`:''}`}</span></div><div class="sale-meta">${esc(meta)}</div>${sellersHtml}<div class="sale-bottom"><div class="sale-price">${x.p?`${Number(x.p).toLocaleString()} 萬`:'開價洽詢'}<small>${x.u?`${x.u} 萬/坪`:''}</small></div>${x.p?`<button type="button" class="btn btn-outline btn-sm" data-fill-price="${Math.round(x.p)}">帶入試算 →</button>`:''}</div></div>`;
    }).join('');
    grid.querySelectorAll('[data-fill-price]').forEach(btn=>btn.onclick=()=>{
      $('#cPrice').value=btn.dataset.fillPrice;
      $('#cPrice').dispatchEvent(new Event('input'));
      $('#cPrice').scrollIntoView({behavior:'smooth',block:'center'});
      toast(`已帶入總價 ${Number(btn.dataset.fillPrice).toLocaleString()} 萬試算`);
    });
  };
  draw();
}

function bindCalculator(){
  const update=()=>{
    const price=Math.max(0,+$('#cPrice').value||0);
    const ltv=(+$('#cLtv').value||80)/100;
    const rate=(+$('#cRate').value||2.185)/100/12;
    const n=(+$('#cYears').value||30)*12;
    const loan=price*ltv,down=price-loan;
    const monthly=loan>0?(rate>0?(loan*10000*rate*Math.pow(1+rate,n))/(Math.pow(1+rate,n)-1):(loan*10000/n)):0;
    const graceMonthly=loan*10000*rate;
    $('#calcOut').innerHTML=`
      <div class="calc-stat"><small>自備頭期款</small><strong>${Math.round(down).toLocaleString()} 萬</strong></div>
      <div class="calc-stat"><small>貸款金額</small><strong>${Math.round(loan).toLocaleString()} 萬</strong></div>
      <div class="calc-stat"><small>本息攤還月付（預估）</small><strong>${Math.round(monthly).toLocaleString()} 元/月</strong></div>
      <div class="calc-stat"><small>寬限期僅繳息（預估）</small><strong>${Math.round(graceMonthly).toLocaleString()} 元/月</strong></div>
    `;
  };
  ['cPrice','cLtv','cRate','cYears'].forEach(id=>{$('#'+id).oninput=update;$('#'+id).onchange=update});
  update();
}

function renderTxTable(comTxs){
  const host=$('#txTableHost');
  if(!comTxs.length){host.innerHTML='<p class="muted">本社區暫無收錄到可對應門牌的實價登錄成交。</p>';return}
  let showAll=false;
  const draw=()=>{
    const list=showAll?comTxs:comTxs.slice(0,25);
    host.innerHTML=`<div class="table-wrap"><table><thead><tr><th>日期</th><th>門牌與樓層</th><th>房型</th><th class="num">總價</th><th class="num">單價</th><th class="num">不含車位</th><th>車位 / 備註</th></tr></thead><tbody>${list.map(f=>{
      const t=f.properties,net=Math.round((Number(t.area||0)-Number(t.parkingArea||0))*10)/10;
      const pk=Number(t.parking)>0||Number(t.parkingArea)>0?`車 ${t.parking}萬/${t.parkingArea}坪`:'無車位';
      return `<tr><td>${fmtDate(t.date)}</td><td>${esc(normalizeAddress(t.address||''))}</td><td>${t.rooms?esc(t.rooms)+'房':esc(t.use||'—')}</td><td class="num"><strong>${Number(t.price).toLocaleString()}</strong> 萬</td><td class="num">${t.unit} 萬/坪</td><td class="num">${net>0?net+'坪':t.area+'坪'}</td><td>${esc(pk)}${t.special?' · 特殊交易':''}</td></tr>`;
    }).join('')}</tbody></table></div>${comTxs.length>25&&!showAll?`<p style="margin-top:10px"><button type="button" id="showAllTx" class="btn btn-outline btn-sm">展開全部 ${comTxs.length} 筆成交</button></p>`:''}`;
    if($('#showAllTx'))$('#showAllTx').onclick=()=>{showAll=true;draw()};
  };
  draw();
}

boot().catch(e=>{console.error(e);$('#loadingBox').textContent='資料載入失敗，請重新整理。'});
