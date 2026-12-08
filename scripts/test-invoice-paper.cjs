/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/app/dashboard/sales/[id]/invoice/paper.ts (paper parsing + one-page fit estimate for printing).
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const p = load("src/app/dashboard/sales/[id]/invoice/paper.ts");

eq("unknown paper -> a4", [p.parsePaper(undefined), p.parsePaper("x"), p.parsePaper("a5"), p.parsePaper("a5p")], ["a4", "a4", "a5", "a5p"]);

const nine = ["AMRITPRASHAM GHRITAM 150GM", "ARICOM 10S", "ALERWIN TAB 100 TAB", "BALAASHWAGANDHA LAKSHADI THAIL 100ML",
  "BALA THAILAM CAP 10*10", "BONCISS-BH TABLET 10*10", "BRAHMI THAILAM 10*10", "ASHWAGANDHA TAB", "BHAVANA P.CAP 10*6"];
eq("owner's 9-item bill fits one A5 landscape page", p.fitsOnePage("a5", nine), true);
eq("same bill fits one A4 page (wrapped names counted)", p.fitsOnePage("a4", nine), true);
eq("same bill fits one A5 portrait page", p.fitsOnePage("a5p", nine), true);
eq("10 items on A5 landscape -> page-by-page", p.fitsOnePage("a5", [...nine, "ONE MORE"]), false);
eq("9 items + 2 GST rates on A5 landscape -> page-by-page", p.fitsOnePage("a5", nine, 0, 2), false);
eq("30 items on A4 -> page-by-page", p.fitsOnePage("a4", Array(30).fill("PARACETAMOL 500")), false);
eq("17 short items on A4 fit", p.fitsOnePage("a4", Array(17).fill("DOLO 650")), true);
eq("printed edit history counts", p.fitsOnePage("a4", Array(15).fill("DOLO 650"), 3), false);
eq("empty bill fits", p.fitsOnePage("a4", []), true);
done();
