# Reference alignment QA — 2026-11-27

Scope: current UI iteration; full reference parity remains incomplete.

Verified: JavaScript syntax, worker build, 101-community directory in browser, 7-Eleven layer produces 23 markers, no broken sidebar icons after reload, mobile menu expands with aria-expanded=true, no horizontal overflow at 390×844.

Evidence: work/reference/ desktop and mobile source/prototype captures; comparison.jpg.

Remaining: real-time transit, CCTV, garbage collection and government land/weather layers are not connected and are disabled. Four community locations await verification. Full parity is not passed. Deployment pending verification.

## Official transport layers
- Imported 88 YouBike station locations and 2 fixed speed-camera locations from New Taipei official datasets, checked 2026-11-27.
- Browser flow: checkbox → 88 markers → station popup with available bikes, return slots, source timestamp; speed-camera checkbox → 2 markers.
- Mobile 390×844 menu: expanded successfully, zero broken images, no horizontal overflow. Browser error logs empty.
- Worker real upstream returned 88 stations. Verified bounding-box filtering, zero-bike values, malformed upstream payload and network failure (502).
- Bike status refreshes on selection and every five minutes while visible; source times older than ten minutes are suppressed. Downloadable HTML retains locations without live status.
- Remaining full-reference gaps: CCTV, garbage collection, land/weather layers and real-time buses. Full reference parity remains incomplete.


## Reference fidelity repair — 2026-11-27

Assumption: reproduce the reference layout and interactions for Beida, with the user's own brand and independently sourced local data. Geographic content differs intentionally.

Changed:
- Replaced Liberty with the reference Positron basemap, Chinese-first labels, pale blue water, and hidden duplicate base building fills.
- Matched 3 m / 1 m illustrative building heights and 3.4 m selected height. Corrected null community IDs being mistaken for community buildings; campus buildings no longer appear selected/yellow by default.
- Matched source control SVG artwork and measured line weights; compacted sidebar spacing and kept the reference six primary overlays in their original order.
- Search now closes after locating and highlights the building without immediately opening its card. Cards anchor on the map at 260 px; detail reading order matches range, everyday destinations, then collapsed basic data.
- Added visible address numbers at zoom 17 and above, and park/school polygons from the existing 2026-11-26 OSM snapshot (not cadastral boundaries).
- Refreshed the standalone HTML, including all icons, styles, geographic data and scripts. Map tiles still require a network connection.

Verified:
- Browser desktop 1280×720 and mobile 390×844: loaded, zero broken images; no browser console errors. Mobile drawer opened/closed and had no horizontal overflow.
- Search → locate → building click → anchored card → detail → close succeeded. Card width measured 260 px; footprint height 112 px. Address labels rendered after zoom.
- JavaScript syntax, Worker build (74 assets), and standalone export passed.
- Source/prototype side-by-side comparisons: work/reference/fidelity-desktop-comparison.jpg and fidelity-mobile-comparison.jpg. Geographic locations differ by design; no claim of identical feature density.

Remaining findings:
- [P1] Full functional parity is incomplete: CCTV, garbage collection, live bus information, government land/zoning/cadastral and rain/flood layers remain unavailable or disabled.
- [P1] Four community locations still need reliable source confirmation; source-unavailable fields remain explicit rather than estimated.
- [P2] Community geometry is based on OSM rather than the reference's MOI footprint dataset, so outlines and building coverage differ.
- The browser's file URL policy blocked opening the exported HTML directly. Its constituent app was browser-tested; the export has embedded-local-asset and script-syntax checks, not a direct file-browser check.

Final result: blocked for full-reference acceptance. This is a local fidelity revision, not a claim that the complete reference has been reproduced. Live deployment remains unchanged until the full acceptance gaps are resolved.


2026-11-27 services increment: imported 12 official CCTV locations and 204 collection stops (206 schedules). Browser verified layer controls and 204 rendered markers. Popup opening could not be confirmed through automated browser interaction; remains unresolved, so this increment is not deployed. Syntax check, worker build, and standalone export passed. Full reference parity remains incomplete.

## 2026-11-27 公車增補
- 已使用新北官方 GetStop / GetRoute 建立北大範圍路網；GetEstimateTime / GetBusData 瀏覽器每分鐘讀取，逾 5 分鐘不顯示動態資料。
- 桌面實測開啟公車站、點站牌、點 916：顯示去向、到站分鐘、逐站列表。
- 路線目前僅站序虛線，未取得沿道路線形，尚不符合原站完整路線功能；手機公車視窗未驗證。
- 修正手機側欄露出白色長條及建物細灰輪廓。整體原站外觀仍需完整比較，不標記為全站驗收通過。
