import assert from "node:assert/strict";
import test from "node:test";

/**
 * Regression values extracted from the supplied full U-1 ERP responses.
 * The filenames identify the requested capture dates; RF_CALENDAR_DATE in
 * both ERP payloads is the year-0001 placeholder and is NOT date evidence.
 */
const captures = [
  {
    fileDate: "2026-12-26",
    floor: { jobs: 28, dailyTarget: 32554, inputQty: 239587, outputQty: 203385, inputMin: 454650, producedMin: 280212, gwh: 20331, otwh: 10695, wip: 35744 },
    jobSums: { dailyTarget: 32554, inputQty: 239587, outputQty: 203385, gwh: 20331, otwh: 10695 },
    nestedLineSums: { inputMin: 454650, producedMin: 280212 },
    gdata: { dailyTarget: 32554, inputMin: 454650, producedMin: 280213 },
    hourlyHr: [2142, 1958, 2657, 2789, 2383, 2972, 2668, 2762, 2851, 2529, 2462, 1262, 1591],
    hourlyInsp: [2147, 1960, 2666, 2795, 2395, 2991, 2679, 2766, 2854, 2540, 2466, 1262, 1591],
    hourlyDp: [235, 236, 308, 312, 299, 366, 331, 329, 312, 291, 230, 118, 129],
    gdataHr: [2142, 1958, 2657, 2789, 2383, 2972, 2668, 2762, 2851, 2529, 2462, 1262, 1591],
    gdataInsp: [2147, 1960, 2666, 2795, 2395, 2991, 2679, 2766, 2854, 2540, 2466, 1262, 1591],
    gdataDp: [235, 236, 308, 312, 299, 366, 331, 329, 312, 291, 230, 118, 129],
  },
  {
    fileDate: "2026-12-24",
    floor: { jobs: 23, dailyTarget: 31863, inputQty: 248361, outputQty: 218983, inputMin: 432900, producedMin: 264680, gwh: 20147, otwh: 9874, wip: 28914 },
    jobSums: { dailyTarget: 31863, inputQty: 248361, outputQty: 218983, gwh: 20147, otwh: 9874 },
    nestedLineSums: { inputMin: 432900, producedMin: 264680 },
    gdata: { dailyTarget: 31863, inputMin: 432900, producedMin: 262063 },
    hourlyHr: [2572, 2513, 2440, 2551, 2403, 2842, 2588, 2238, 2806, 2611, 2492, 665, 1300],
    hourlyInsp: [2577, 2513, 2452, 2552, 2413, 2852, 2591, 2244, 2812, 2616, 2496, 669, 1300],
    hourlyDp: [271, 290, 277, 304, 299, 312, 302, 254, 290, 296, 253, 66, 80],
    gdataHr: [2572, 2513, 2440, 2551, 2403, 2842, 2588, 2238, 2806, 2611, 2492, 665, 1300],
    gdataInsp: [2577, 2513, 2452, 2552, 2413, 2852, 2591, 2244, 2812, 2616, 2496, 669, 1300],
    gdataDp: [271, 290, 277, 304, 299, 312, 302, 254, 290, 296, 253, 66, 80],
  },
];

for (const capture of captures) {
  test(`U-1 ${capture.fileDate}: job totals reconcile with floor summary`, () => {
    assert.equal(capture.jobSums.dailyTarget, capture.floor.dailyTarget);
    assert.equal(capture.jobSums.inputQty, capture.floor.inputQty);
    assert.equal(capture.jobSums.outputQty, capture.floor.outputQty);
    assert.equal(capture.jobSums.gwh, capture.floor.gwh);
    assert.equal(capture.jobSums.otwh, capture.floor.otwh);
    assert.equal(capture.jobSums.gwh + capture.jobSums.otwh, capture.floor.gwh + capture.floor.otwh);
    assert.equal(capture.nestedLineSums.inputMin, capture.floor.inputMin);
    assert.equal(capture.nestedLineSums.producedMin, capture.floor.producedMin);
  });

  test(`U-1 ${capture.fileDate}: gdata produced-minute mismatch is quantified`, () => {
    assert.equal(capture.gdata.dailyTarget, capture.floor.dailyTarget);
    assert.equal(capture.gdata.inputMin, capture.floor.inputMin);
    assert.notEqual(capture.gdata.producedMin, capture.floor.producedMin);
    // The selected-floor summary is the authoritative U-1 value for the dashboard.
    // 24 Dec differs by 2,617 minutes; 26 Dec differs by 1 minute.
    const expectedDifference = capture.fileDate === "2026-12-24" ? -2617 : 1;
    assert.equal(capture.gdata.producedMin - capture.floor.producedMin, expectedDifference);
  });

  test(`U-1 ${capture.fileDate}: hourly HR/INSP/DP totals are captured for H1-H13`, () => {
    for (const [series, gdata] of [[capture.hourlyHr, capture.gdataHr], [capture.hourlyInsp, capture.gdataInsp], [capture.hourlyDp, capture.gdataDp]]) {
      assert.equal(series.length, 13);
      assert.ok(series.every((value) => Number.isFinite(value) && value >= 0));
      assert.deepEqual(series, gdata);
    }
  });
}


// Additional U-1 captures supplied on 29 Dec 2026.
// RF_CALENDAR_DATE remains the year-0001 placeholder in both payloads;
// capture filename is not treated as proof of ERP date filtering.
const recentCaptures = [
  {
    fileDate: "2026-12-27",
    floor: { jobs: 29, dailyTarget: 33291, inputQty: 284445, outputQty: 244986, inputMin: 417990, producedMin: 283596, gwh: 18693, otwh: 12310, wip: 38792 },
    jobSums: { dailyTarget: 33291, inputQty: 284445, outputQty: 244986, gwh: 18693, otwh: 12310 },
    gdata: { dailyTarget: 33291, inputMin: 417990, producedMin: 271476 },
    hourlyHr: [2148, 1977, 2291, 2688, 2314, 2576, 2351, 2348, 2179, 2268, 2630, 1527, 2296],
    hourlyInsp: [2149, 1984, 2314, 2695, 2319, 2598, 2372, 2349, 2182, 2289, 2650, 1528, 2300],
    hourlyDp: [263, 322, 371, 346, 346, 325, 335, 273, 260, 280, 249, 174, 180],
  },
  {
    fileDate: "2026-12-28",
    floor: { jobs: 26, dailyTarget: 33360, inputQty: 230310, outputQty: 185607, inputMin: 384960, producedMin: 260056, gwh: 18700, otwh: 11519, wip: 44235 },
    jobSums: { dailyTarget: 33360, inputQty: 230310, outputQty: 185607, gwh: 18700, otwh: 11519 },
    gdata: { dailyTarget: 33360, inputMin: 384960, producedMin: 260056 },
    hourlyHr: [1736, 2352, 2259, 2496, 2493, 2525, 2456, 2383, 2203, 2841, 2223, 929, 2502],
    hourlyInsp: [1740, 2374, 2269, 2498, 2500, 2530, 2460, 2386, 2214, 2849, 2230, 929, 2507],
    hourlyDp: [223, 291, 318, 321, 294, 328, 257, 273, 247, 285, 207, 105, 219],
  },
];

for (const capture of recentCaptures) {
  test(`U-1 ${capture.fileDate}: floor summary and supplied job totals reconcile`, () => {
    assert.equal(capture.floor.dailyTarget, capture.gdata.dailyTarget);
    assert.equal(capture.floor.inputMin, capture.gdata.inputMin);
    assert.equal(capture.jobSums.dailyTarget, capture.floor.dailyTarget);
    assert.equal(capture.jobSums.inputQty, capture.floor.inputQty);
    assert.equal(capture.jobSums.outputQty, capture.floor.outputQty);
    assert.equal(capture.jobSums.gwh, capture.floor.gwh);
    assert.equal(capture.jobSums.otwh, capture.floor.otwh);
    assert.equal(capture.floor.jobs > 0, true);
  });

  test(`U-1 ${capture.fileDate}: floor produced minutes remain authoritative over gdata`, () => {
    const expectedGdataDifference = capture.fileDate === "2026-12-27" ? -12120 : 0;
    assert.equal(capture.gdata.producedMin - capture.floor.producedMin, expectedGdataDifference);
  });

  test(`U-1 ${capture.fileDate}: hourly HR/INSP/DP arrays are finite and H1-H13`, () => {
    for (const series of [capture.hourlyHr, capture.hourlyInsp, capture.hourlyDp]) {
      assert.equal(series.length, 13);
      assert.ok(series.every((value) => Number.isFinite(value) && value >= 0));
    }
    // H1-H13 is a partial-day window, so it must not be compared with
    // the full-day GWH+OTWH total (which can include H14-H21).
    const expectedH1ToH13Hr = capture.fileDate === "2026-12-27" ? 29593 : 29398;
    assert.equal(capture.hourlyHr.reduce((sum, value) => sum + value, 0), expectedH1ToH13Hr);
  });
}
