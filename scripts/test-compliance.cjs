/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/compliance.ts and src/lib/licence-status.ts.   npm run test:compliance
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));
const load = (f) => {
  const js = ts.transpileModule(fs.readFileSync(path.join(root, f), "utf8"), { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, require);
  return mod.exports;
};
const c = load("src/lib/compliance.ts");
const l = load("src/lib/licence-status.ts");

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

eq("classify H1", c.classifySchedule("H1", false), "H1");
eq("classify schedule wins over rx", c.classifySchedule("X", true), "X");
eq("classify rx fallback", c.classifySchedule(null, true), "RX");
eq("classify otc", c.classifySchedule(null, false), null);
eq("classify bad value falls back", c.classifySchedule("Z", false), null);
eq("narcotic X", c.isNarcoticSchedule("X"), true);
eq("narcotic H1 no", c.isNarcoticSchedule("H1"), false);
eq("flags complete", c.registerFlags("Dr A", "MH-1"), { missingDoctor: false, missingRegNo: false, complete: true });
eq("flags blank reg", c.registerFlags("Dr A", "  "), { missingDoctor: false, missingRegNo: true, complete: false });
eq("flags null both", c.registerFlags(null, null), { missingDoctor: true, missingRegNo: true, complete: false });

// stock now 10; since period start bought 5, sold 8 => opening 13.
eq("narcotics balance", c.narcoticsBalance({ currentStock: 10, receivedSinceStart: 5, soldSinceStart: 8, receivedInPeriod: 5, soldInPeriod: 8 }), { opening: 13, received: 5, sold: 8, closing: 10 });
eq("narcotics past period", c.narcoticsBalance({ currentStock: 10, receivedSinceStart: 5, soldSinceStart: 8, receivedInPeriod: 2, soldInPeriod: 6 }), { opening: 13, received: 2, sold: 6, closing: 9 });
eq("narcotics idle", c.narcoticsBalance({ currentStock: 4, receivedSinceStart: 0, soldSinceStart: 0, receivedInPeriod: 0, soldInPeriod: 0 }), { opening: 4, received: 0, sold: 0, closing: 4 });

eq("temp 2 ok", c.tempStatus(2), "ok");
eq("temp 8 ok", c.tempStatus(8), "ok");
eq("temp 5.5 ok", c.tempStatus(5.5), "ok");
eq("temp 8.5 warn", c.tempStatus(8.5), "warn");
eq("temp 9 warn", c.tempStatus(9), "warn");
eq("temp 1 warn", c.tempStatus(1), "warn");
eq("temp 9.1 alert", c.tempStatus(9.1), "alert");
eq("temp -3 alert", c.tempStatus(-3), "alert");

// 2026-10-21 23:00 IST = 17:30Z same day; 2026-10-22 00:30 IST = 2026-10-21T19:00Z
const s = c.fridgeDailySeries(
  [
    { recorded_at: "2026-10-21T17:30:00Z", temperature_c: "4.0" },
    { recorded_at: "2026-10-21T19:00:00Z", temperature_c: 6 },
    { recorded_at: "2026-10-22T03:00:00Z", temperature_c: 9.5 },
    { recorded_at: "2026-09-01T03:00:00Z", temperature_c: 3 },
  ],
  "2026-10-22",
  3,
);
eq("series days", s.map((d) => d.day), ["2026-10-20", "2026-10-21", "2026-10-22"]);
eq("series empty day", s[0], { day: "2026-10-20", count: 0, min: null, max: null, avg: null });
eq("series IST bucket", [s[1].count, s[1].min, s[1].max, s[1].avg], [1, 4, 4, 4]);
eq("series today", [s[2].count, s[2].min, s[2].max, s[2].avg], [2, 6, 9.5, 7.8]);

eq("csv quote", c.csvCell('a,"b"'), '"a,""b"""');
eq("csv formula guard", c.csvCell("=1+1"), "'=1+1");
eq("csv negative number untouched", c.csvCell(-5), "-5");
eq("csv rows", c.toCsv(["a", "b"], [[1, "x,y"]]), 'a,b\r\n1,"x,y"');

eq("ist day key", l.istDayKey(new Date("2026-10-21T19:00:00Z")), "2026-10-22");
eq("licence valid", l.licenceStatus("2027-01-30", "2026-10-22").status, "valid");
eq("licence expiring 60d", l.licenceStatus("2026-12-21", "2026-10-22"), { status: "expiring", daysLeft: 60 });
eq("licence 61d valid", l.licenceStatus("2026-12-22", "2026-10-22").status, "valid");
eq("licence today", l.licenceStatus("2026-10-22", "2026-10-22"), { status: "expiring", daysLeft: 0 });
eq("licence expired", l.licenceStatus("2026-10-21", "2026-10-22"), { status: "expired", daysLeft: -1 });
eq("expiring list order", l.expiringLicences([{ expires_on: "2027-05-01" }, { expires_on: "2026-11-01" }, { expires_on: "2026-10-01" }], "2026-10-22").map((r) => r.expires_on), ["2026-10-01", "2026-11-01"]);

const now = new Date("2026-10-22T20:00:00Z"); // 2026-10-23 01:30 IST
const p7 = c.periodRange({ days: "7" }, 30, now);
eq("period days 7", [p7.fromKey, p7.toKey, p7.days, p7.custom], ["2026-10-17", "2026-10-23", 7, false]);
eq("period iso start is IST midnight", p7.fromIso, "2026-10-16T18:30:00.000Z");
eq("period iso end", p7.toIso, "2026-10-23T18:29:59.999Z");
eq("period default", c.periodRange({}, 30, now).days, 30);
eq("period custom", c.periodRange({ from: "2026-10-01", to: "2026-10-05" }, 30, now).days, 5);
eq("period bad custom falls back", c.periodRange({ from: "2026-10-09", to: "2026-10-05" }, 30, now).custom, false);
eq("period too long falls back", c.periodRange({ from: "2020-01-01", to: "2026-10-05" }, 30, now).days, 30);
eq("period days clamp", c.periodRange({ days: "9999" }, 30, now).days, 366);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
