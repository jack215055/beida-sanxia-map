// Official New Taipei bus feeds. No arrival predictions are generated locally.
window.BeidaBus = (() => {
  let network, active=false, arrivalTimer, vehicleTimer, arrivalBusy=false, vehicleBusy=false;
  let eta=null, estimates=new Map(), positions=null, markers=[], popup, selected=null, vehicleFrame;
  const vehicles = new Map();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const url=n=>'https://tcgbusfs.blob.core.windows.net/ntpcbus/Get'+n+'.gz';
  const inside=s=>+s.longitude>=121.356&&+s.longitude<=121.390&&+s.latitude>=24.926&&+s.latitude<=24.956;
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fresh=j=>{const t=Date.parse(j?.EssentialInfo?.UpdateTime?.replaceAll('/','-').replace(' ','T')+'+08:00');return Number.isFinite(t)&&Date.now()-t<300000&&Date.now()-t>=-60000};
  const unavailable = {text:'資料暫缺', state:'unknown', priority:Infinity};
  function arrival(id) {
    return fresh(eta) ? estimates.get(String(id)) ?? unavailable : unavailable;
  }
  function arrivalDetails(value) {
    if (value==null || value==='') return unavailable;
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) return unavailable;
    if (seconds<0) {
      const text = {'-1':'未發車','-2':'交管不停靠','-3':'末班已過','-4':'今日停駛'}[seconds];
      return text ? {text, state:'inactive', priority:Infinity} : unavailable;
    }
    return seconds<60
      ? {text:'進站中', state:'arriving', priority:seconds}
      : {text:Math.floor(seconds/60)+' 分', state:'scheduled', priority:seconds};
  }
  function updateArrival(cell, result) {
    cell.textContent = result.text;
    cell.dataset.state = result.state;
  }
  async function feed(name){const r=await fetch(url(name),{cache:'no-store',signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error(name);const b=await r.arrayBuffer();const body=new Blob([b]);return JSON.parse(await new Response(new Uint8Array(b)[0]===31?body.stream().pipeThrough(new DecompressionStream('gzip')):body.stream()).text())}
  function route(id){return network.routes.find(r=>String(r.Id)===String(id))}
  function stops(id,dir){return network.stops.filter(s=>String(s.routeId)===String(id)&&String(s.goBack)===String(dir)).sort((a,b)=>a.seqNo-b.seqNo)}
  const empty = {type:'FeatureCollection', features:[]};

  function showRoute(map, id, dir) {
    selected = {id, dir};
    const coordinates = network.shapes?.[id+'/'+dir];
    map.getSource('bus-route').setData(coordinates ? {
      type:'FeatureCollection',
      features:[{type:'Feature', properties:{id, dir}, geometry:{type:'LineString', coordinates}}]
    } : empty);
    drawVehicles(map);
    return Boolean(coordinates);
  }
  function placeVehicle(vehicle, point) {
    vehicle.point = point;
    vehicle.marker.setLngLat(point);
    if (vehicle.info.isOpen()) vehicle.info.setLngLat(point);
  }

  function updateHeading(map, vehicle) {
    if (vehicle.azimuth==null) return;
    const [lng, lat] = vehicle.point;
    const radians = vehicle.azimuth * Math.PI / 180;
    const origin = map.project(vehicle.point);
    const tip = map.project([
      lng + .001 * Math.sin(radians) / Math.cos(lat * Math.PI / 180),
      lat + .001 * Math.cos(radians)
    ]);
    vehicle.arrow.style.transform = `rotate(${Math.atan2(tip.x-origin.x, origin.y-tip.y)}rad)`;
  }

  function animateVehicles(now, map) {
    vehicleFrame = undefined;
    let moving = false;
    for (const vehicle of vehicles.values()) {
      const motion = vehicle.motion;
      if (!motion) continue;
      const progress = Math.min(1, (now-motion.start)/2400);
      const fraction = progress * (2-progress);
      placeVehicle(vehicle, motion.from.map((coord,i) => coord+(motion.to[i]-coord)*fraction));
      if (progress===1) vehicle.motion = null;
      else moving = true;
    }
    if (moving) vehicleFrame = requestAnimationFrame(time => animateVehicles(time, map));
    else arrangeStopLabels(map);
  }

  function drawVehicles(map) {
    const visible = new Set();
    const currentFeed = active && fresh(positions);
    const routesByPath = new Map(network?.routes.map(line => [String(line.pathAttributeId), line]));
    for (const bus of currentFeed ? positions.BusInfo : []) {
      // The vehicle feed identifies the service path, while stop records use the parent route.
      const line = routesByPath.get(String(bus.RouteID));
      if (!line || String(bus.DutyStatus)!=='1') continue;
      const direction = String(bus.GoBack);
      if (selected && (String(selected.id)!==String(line.Id) || String(selected.dir)!==direction)) continue;
      if (!selected && !inside({longitude:bus.Longitude, latitude:bus.Latitude})) continue;
      const time = Date.parse(bus.DataTime?.replace(' ','T')+'+08:00');
      const point = [Number(bus.Longitude), Number(bus.Latitude)];
      if (!Number.isFinite(time) || Date.now()-time>300000 || !point.every(Number.isFinite)) continue;
      const key = `${bus.ProviderID}/${bus.CarID}`;
      visible.add(key);
      const destination = direction==='0' ? line.destinationZh : direction==='1' ? line.departureZh : '';
      const azimuth = bus.Azimuth==null || String(bus.Azimuth).trim()==='' ? NaN : Number(bus.Azimuth);
      const heading = azimuth>=0 && azimuth<360
        ? ['北','東北','東','東南','南','西南','西','西北'][Math.round(azimuth/45)%8]
        : '';
      let vehicle = vehicles.get(key);
      if (!vehicle) {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'bus-vehicle';
        const arrow = document.createElement('span');
        arrow.className = 'bus-heading';
        arrow.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        element.append(arrow, name);
        const marker = new maplibregl.Marker({element}).setLngLat(point).addTo(map);
        const info = new maplibregl.Popup({offset:12}).setLngLat(point);
        element.onclick = event => {
          event.stopPropagation();
          if (info.isOpen()) info.remove();
          else info.setLngLat(vehicle.point).addTo(map);
        };
        vehicle = {element, marker, arrow, name, info, point, time: -Infinity};
        vehicles.set(key, vehicle);
      }
      if (time<=vehicle.time) continue;
      const service = `${bus.RouteID}/${direction}`;
      const distance = Math.hypot(point[0]-vehicle.point[0], point[1]-vehicle.point[1]);
      // Smooth only between received GPS fixes for the same trip.
      if (!reducedMotion.matches && vehicle.service===service && distance>0 && distance<.008) {
        vehicle.motion = {from:vehicle.point, to:point, start:performance.now()};
        if (vehicleFrame==null) vehicleFrame = requestAnimationFrame(now => animateVehicles(now, map));
      } else {
        vehicle.motion = null;
        placeVehicle(vehicle, point);
      }
      vehicle.time = time;
      vehicle.service = service;
      vehicle.azimuth = heading ? azimuth : null;
      vehicle.arrow.hidden = !heading;
      vehicle.name.textContent = line.nameZh;
      updateHeading(map, vehicle);
      const destinationLabel = destination ? `往 ${destination}` : '去返程暫缺';
      const headingLabel = heading ? `朝${heading}（${azimuth}°）` : '行進方位暫缺';
      vehicle.info.setHTML(`<b>${escape(line.nameZh)}</b><p>${escape(destinationLabel)}</p><p>${escape(headingLabel)}</p><p>車輛定位時間 ${escape(bus.DataTime)}</p><small>新北市政府車機定位</small>`);
      vehicle.element.setAttribute('aria-label', `${line.nameZh} 公車，${destinationLabel}，${headingLabel}`);
    }
    for (const [key, vehicle] of vehicles) {
      if (visible.has(key)) continue;
      vehicle.info.remove();
      vehicle.marker.remove();
      vehicles.delete(key);
    }
    const status = document.getElementById('busStatus');
    if (status) status.textContent = !active ? '' : currentFeed
      ? `公車 GPS ${positions.EssentialInfo.UpdateTime.slice(-8)} · ${vehicles.size} 輛`
      : positions ? '公車 GPS 暫時無資料' : '正在讀取公車 GPS…';
    arrangeStopLabels(map);
  }

  function keepPopupInView(map, stationPopup) {
    requestAnimationFrame(() => {
      const element = stationPopup?.getElement();
      if (!element?.isConnected) return;
      const bounds = map.getContainer().getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      const sidebar = document.getElementById('sidebar')?.getBoundingClientRect();
      const besideSidebar = sidebar?.right>bounds.left && rect.top<sidebar.bottom &&
        rect.bottom>sidebar.top && bounds.right-sidebar.right>rect.width+24;
      const left = (besideSidebar ? sidebar.right : bounds.left)+12, top = bounds.top+12;
      const right = bounds.right-10, bottom = bounds.bottom-10;
      const dx = rect.left<left ? rect.left-left : Math.max(0,rect.right-right);
      const dy = rect.top<top ? rect.top-top : Math.max(0,rect.bottom-bottom);
      if (dx || dy) map.panBy([dx,dy], {duration:200});
    });
  }
  function card(map, group) {
    popup?.remove();
    const first = group[0];
    const box = document.createElement('div');
    const routeCount = new Set(group.map(stop => stop.routeId)).size;
    box.className = 'bus-station-card';
    box.innerHTML = `<header><h2>${escape(first.nameZh)}</h2><span>${routeCount} 條路線</span></header>
      <div class="bus-column-head" aria-hidden="true"><span>路線</span><span>行駛方向</span><span>預計到站</span></div>
      <div class="bus-arrivals" role="group" aria-label="公車路線與到站時間"></div>
      <div class="bus-sequence" hidden></div>
      <div class="bus-card-footer"><span class="bus-update"></span><small>新北市公車動態資訊 · 點路線查看停靠站</small></div>`;
    const arrivals = box.querySelector('.bus-arrivals');
    for (const stop of group) {
      const line = route(stop.routeId);
      const destination = String(stop.goBack)==='0' ? line?.destinationZh : line?.departureZh;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.stop = stop.Id;
      button.setAttribute('aria-pressed', 'false');
      button.innerHTML = `<b class="bus-route-number">${escape(line?.nameZh || stop.routeId)}</b><span class="bus-destination">${destination ? '往 '+escape(destination) : '方向暫缺'}</span><em data-eta="${escape(stop.Id)}"></em>`;
      arrivals.append(button);
    }
    const refresh = () => {
      for (const cell of box.querySelectorAll('[data-eta]')) {
        updateArrival(cell, arrival(cell.dataset.eta));
      }
      // Preserve keyboard focus and scroll position while someone consults the list.
      if (!arrivals.contains(document.activeElement) && !arrivals.scrollTop) {
        const ordered = Array.from(arrivals.children).sort((a,b) =>
          arrival(a.dataset.stop).priority-arrival(b.dataset.stop).priority);
        ordered.forEach((button, index) => {
          if (arrivals.children[index]!==button) arrivals.insertBefore(button, arrivals.children[index]);
        });
      }
      box.querySelector('.bus-update').textContent = fresh(eta)
        ? `資料時間 ${eta.EssentialInfo.UpdateTime.slice(-8,-3)} · 每分鐘更新`
        : '即時到站資料暫缺';
    };
    for (const button of box.querySelectorAll('[data-stop]')) {
      button.onclick = () => {
        const stop = group.find(item => String(item.Id)===button.dataset.stop);
        const hasShape = showRoute(map, stop.routeId, stop.goBack);
        const sequence = box.querySelector('.bus-sequence');
        sequence.hidden = false;
        sequence.innerHTML = `<p>${hasShape ? '官方主線軌跡 · 停靠站順序' : '路線圖資暫缺 · 停靠站順序'}</p><ol>${
          stops(stop.routeId, stop.goBack).filter(item => !item.nameZh.includes("虛擬站")).map(item => `<li${item.Id===stop.Id ? ' class="here"' : ''}>${escape(item.nameZh)} <b data-eta="${item.Id}"></b></li>`).join('')
        }</ol>`;
        for (const option of box.querySelectorAll('[data-stop]')) {
          option.setAttribute('aria-pressed', String(option===button));
        }
        refresh();
        keepPopupInView(map, popup);
      };
    }
    refresh();
    const stationPopup = new maplibregl.Popup({maxWidth:'min(368px, calc(100vw - 32px))', offset:14, className:'bus-station-popup', closeOnClick:false})
      .setLngLat([+first.longitude,+first.latitude]).setDOMContent(box).addTo(map);
    popup = stationPopup;
    keepPopupInView(map, stationPopup);
    stationPopup.busRefresh = refresh;
    stationPopup.on('close', () => {
      popup = null;
      selected = null;
      map.getSource('bus-route').setData(empty);
      drawVehicles(map);
    });
  }
  function arrangeStopLabels(map) {
    if (!markers.length) return;
    const bounds = map.getContainer().getBoundingClientRect();
    const reserved = Array.from(vehicles.values(), vehicle => vehicle.element.getBoundingClientRect());
    for (const {icon} of markers) reserved.push(icon.getBoundingClientRect());
    for (const {label} of markers) {
      const rect = label.getBoundingClientRect();
      const fits = rect.left>=bounds.left+4 && rect.right<=bounds.right-4 &&
        rect.top>=bounds.top+4 && rect.bottom<=bounds.bottom-4 &&
        !reserved.some(other => rect.left<other.right+3 && rect.right>other.left-3 &&
          rect.top<other.bottom+3 && rect.bottom>other.top-3);
      label.style.visibility = fits ? '' : 'hidden';
      if (fits) reserved.push(rect);
    }
  }

  function drawStops(map) {
    markers.forEach(({marker}) => marker.remove());
    markers = [];
    if (!active) return;
    const groups = new Map();
    for (const stop of network.stops) {
      if (!inside(stop) || stop.nameZh.includes('虛擬站')) continue;
      const key = [stop.nameZh, Number(stop.longitude).toFixed(4), Number(stop.latitude).toFixed(4)].join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(stop);
    }
    for (const group of groups.values()) {
      const first = group[0];
      const [best] = group.map(stop => ({stop, result:arrival(stop.Id)}))
        .sort((a,b) => a.result.priority-b.result.priority);
      const routeName = Number.isFinite(best.result.priority) ? route(best.stop.routeId)?.nameZh : '';
      const labelText = best.result.state==='unknown' ? '···' : best.result.text;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bus-stop-card';
      el.innerHTML = `<span class="bus-stop-label" data-state="${best.result.state}" aria-hidden="true"><b>${escape(routeName)}</b>${escape(labelText)}</span><img src="ref-bus.png" alt="">`;
      const description = [first.nameZh, routeName, best.result.text].filter(Boolean).join('，');
      el.title = description;
      el.onclick = event => {
        event.stopPropagation();
        card(map, group);
      };
      const marker = new maplibregl.Marker({element:el}).setLngLat([+first.longitude,+first.latitude]).addTo(map);
      el.setAttribute('aria-label', `${first.nameZh} 公車到站資訊，${[routeName, best.result.text].filter(Boolean).join('，')}`);
      markers.push({marker, label:el.firstElementChild, icon:el.lastElementChild, priority:best.result.priority});
    }
    markers.sort((a,b) => a.priority-b.priority);
  }

  async function refreshArrivals(map) {
    if (!active || arrivalBusy || document.hidden) return;
    arrivalBusy = true;
    try {
      const result = await feed('EstimateTime');
      if (Array.isArray(result.BusInfo)) {
        eta = result;
        estimates = new Map(eta.BusInfo.map(row => [String(row.StopID), arrivalDetails(row.EstimateTime)]));
      }
    } catch {
      // Keep the last useful feed until it expires.
    } finally {
      arrivalBusy = false;
    }
    if (!active) return;
    drawStops(map);
    arrangeStopLabels(map);
    popup?.busRefresh?.();
  }

  async function refreshVehicles(map) {
    if (!active || vehicleBusy || document.hidden) return;
    vehicleBusy = true;
    try {
      const result = await feed('BusData');
      if (Array.isArray(result.BusInfo)) positions = result;
    } catch {
      // Keep the last useful feed until it expires.
    } finally {
      vehicleBusy = false;
    }
    if (active) drawVehicles(map);
  }
  let networkRequest;
  return {
    async set(map, on) {
      if (active===on) return;
      active = on;
      clearInterval(arrivalTimer);
      clearInterval(vehicleTimer);
      if (!on) {
        popup?.remove();
        drawStops(map);
        drawVehicles(map);
        if (vehicleFrame!=null) cancelAnimationFrame(vehicleFrame);
        vehicleFrame = undefined;
        return;
      }
      try {
        networkRequest ||= fetch('bus-network.json').then(response => {
          if (response.ok===false) throw Error('公車路網下載失敗');
          return response.json();
        });
        network = await networkRequest;
      } catch {
        networkRequest = null;
        active = false;
        return;
      }
      if (!active) return;
      if (!map.getSource('bus-route')) {
        map.addSource('bus-route', {type:'geojson', data:empty});
        map.on('moveend', () => arrangeStopLabels(map));
        map.on('move', () => {
          for (const vehicle of vehicles.values()) updateHeading(map, vehicle);
        });
        document.addEventListener('visibilitychange', () => {
          refreshVehicles(map);
          refreshArrivals(map);
        });
        map.addLayer({
          id:'bus-route', type:'line', source:'bus-route',
          layout:{'line-cap':'round', 'line-join':'round'},
          paint:{'line-color':'#3379b0', 'line-width':5, 'line-opacity':.85}
        });
      }
      drawStops(map);
      drawVehicles(map);
      clearInterval(arrivalTimer);
      clearInterval(vehicleTimer);
      refreshArrivals(map);
      refreshVehicles(map);
      arrivalTimer = setInterval(() => refreshArrivals(map), 60000);
      vehicleTimer = setInterval(() => refreshVehicles(map), 10000);
    }
  };
})();
