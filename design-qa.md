# 北大特區獨立互動地圖 QA

Reference: https://86872233.net/map/ (observed desktop, mobile, search, building popup, nearby sales, community details, sun and walking states).
Implementation: http://localhost:8767/; downloadable single HTML also browser-tested at port 8766.

Evidence: implementation-desktop.jpg (1440×900), implementation-mobile.jpg (390×844), reference-desktop.jpg / reference-mobile.jpg (390×844). JPEG captures are browser-rendered CSS viewport images; density 1. Source desktop was also examined in the browser at 1280×720. Mobile source/implementation were visually compared at the same 390×844 CSS size. Desktop comparison used the captured reference and measured panel/tool dimensions; no claim of pixel equality.

Full-view comparison: full-viewport map, 264px floating top-left panel, stacked circular tools, light map, mobile MENU tab. Focused comparison: source and implementation popup/table, right-side 480px detail panel and building footprint canvas, nearby-sale cards. Brand, geographic area, icons and data intentionally independent.

History: original fixed 360px green sidebar and result list mismatched the requested source (P1). Replaced with floating controls and right-side contextual panels. Added mobile drawer and bottom detail sheet. Post-change browser captures above confirm those structures. Search entered before data finished loading could show no results (P2); loading completion now reruns active search.

Verified interactions: search 大學耶魯 → building information → community detail/footprint/nearby amenities; nearby sales shows 37 records for one year/150m and 79 for two years/150m; age legend toggles; sun time changes to 下午3:00; mobile MENU toggles; mobile walking route returns approximately 7 minutes / 0.48km; standalone HTML search works. Console error check returned [] after tested states. Source and worker JavaScript syntax checks passed. Worker serves HTML, CSS, JS, JSON and SVG MIME types successfully.

Remaining material differences (P2 against exact source parity): real-time video, garbage collection, public land, zoning, cadastral and rain overlays are not connected. POI options differ according to available OSM data. Building footprints/heights and community facts are less complete than the reference; unknown floors are rendered as low footprints, not invented towers. Sun is an approximate shadow illustration; it does not reproduce the reference's draggable sun arc. No claim of exact visual or feature equality. Deployment remains private and requires the owner's account. Production authenticated UI was not tested.

Final result: blocked

Blocker: full original feature/data parity remains incomplete. Current build is a functional independent review version; core map flows passed, but it must not be represented as a one-to-one finished clone.

## 2026/11/26 樂居資料補充
收集61個不重複社區基本資料，以完整門牌或原有樂居網址唯一對應50個地圖社區。11個未能唯一對應，保留未套入；不依相似名稱猜測。樓高僅顯示社區資料，不套用至各棟3D高度。原有成交來源維持內政部。


## 2026/11/27 樂居全量基本資料補齊
- 樂居兩區生活圈101筆與匯入101筆逐欄核對，唯一來源URL及ID檢查通過；22種公開欄位保留原文。
- 97筆定位；4筆尚無核對座標，名錄可查資料且不標點、不計距離。
- 瀏覽器確認名錄101個按鈕、北大富御完整資料與無座標流程；行動版畫面無橫向溢出。
- JS與Worker語法檢查、建置、單檔匯出及101列CSV核對通過。
