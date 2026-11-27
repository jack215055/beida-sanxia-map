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
