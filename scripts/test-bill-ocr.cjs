/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/bill-ocr/parse.ts: OCR words (text + position) -> verified bill / not a bill / unclear.
// The two bills below are the real Sadhana Agencies and Kirti Enterprises bills, word by word at their printed x
// positions (different column orders on purpose), so a change that breaks either layout fails here.
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const p = load("src/lib/bill-ocr/parse.ts");

/** One printed line: [text, x0, x1?] cells at height y. Width defaults to ~11px per character. */
function L(y, cells, h = 22, conf = 92) {
  return cells.map(([text, x0, x1]) => ({ text, conf, x0, x1: x1 ?? x0 + text.length * 11, y0: y, y1: y + h }));
}

// ---------------------------------------------------------------- Sadhana Agencies (GST added below the rows)
const sadhana = [
  ...L(170, [["SADHANA", 388], ["AGENCIES", 480]], 28),
  ...L(176, [["To", 1066], [":", 1092], ["SAMRUDDHI", 1124], ["MEDICAL", 1250], ["&", 1350], ["GENRAL", 1372], ["STORE", 1460]], 26),
  ...L(158, [["GST", 1876], ["TAX", 1920], ["INVOICE", 1966]]),
  ...L(200, [["CASH", 1958]]),
  ...L(208, [["SADHANA", 388], ["COMPLEX", 480], [",", 560], ["HIRALAL", 626], ["CHOWK", 720]]),
  ...L(258, [["Inv.No.:", 1812], ["SAB02463", 1940]]),
  ...L(305, [["Date:", 1816], ["04/12/2026", 1958]]),
  ...L(352, [["Due", 1832], ["Dt", 1876], [":", 1905], ["04/12/2026", 1958]]),
  ...L(325, [["DL", 386], ["NO", 414], ["-20B-MH-BEE-439/97,21B-MH-BEE-423/97,", 448, 900]]),
  ...L(362, [["GSTIN", 384], [":27ABJPG5413D1Z1,PAN", 446, 690], [":ABJPG5413D", 700]]),
  ...L(397, [["CONTACT:-", 384], ["02442-223216", 514]]),
  ...L(404, [["Mob.", 1366], ["8380918782", 1428]]),
  ...L(478, [["Sr.", 382], ["HSN", 448], ["MFG", 548], ["Name", 628], ["of", 684], ["Product", 712], ["Pkg.", 1046], ["Batch", 1166], ["Exp.", 1296], ["MRP", 1400], ["Qty.", 1506], ["Free", 1654], ["Rate", 1758], ["Amount", 1892], ["Disc", 2026], ["GST%", 2092]]),
  ...L(514, [["1", 404], ["30049099", 426], ["RBI", 552], ["DETTOL", 620], ["LIQUID", 702], ["60ML", 785], ["60ML", 1040], ["WN130", 1120], ["02/30", 1290], ["45.63", 1418], ["6", 1584], ["0", 1696], ["38.12", 1766], ["228.72", 1920], ["0.00", 2030], ["5", 2128]]),
  ...L(547, [["2", 404], ["3401", 426], ["RBI", 552], ["DETTOL", 620], ["SOAP3+1*75", 702], ["GN", 830], ["(SC)", 865], ["3+1*", 1036], ["156.00", 1406], ["2", 1584], ["0", 1696], ["137.56", 1756], ["275.12", 1920], ["0.00", 2030], ["5", 2128]]),
  ...L(579, [["3", 404], ["38089400", 426], ["RBI", 552], ["HARPIC", 620], ["200ML", 700], ["200M", 1038], ["46.00", 1418], ["6", 1584], ["0", 1696], ["35.44", 1766], ["212.64", 1920], ["0.00", 2030], ["18", 2116]]),
  ...L(611, [["4", 404], ["40141010", 426], ["RBI", 552], ["KOHINOOR", 620], ["XTRATIME", 728], ["10PCS", 868], ["10PC", 1038], ["119.70", 1408], ["8", 1584], ["2", 1696], ["99.75", 1766], ["798.00", 1920], ["0.00", 2030], ["0", 2128]]),
  ...L(643, [["5", 404], ["34022010", 426], ["RBI", 552], ["VANISH", 620], ["LIQUID", 700], ["180ML", 780], ["180M", 1038], ["80.00", 1418], ["2", 1584], ["0", 1696], ["61.63", 1766], ["123.26", 1920], ["0.00", 2030], ["18", 2116]]),
  ...L(675, [["6", 404], ["33079010", 426], ["RBI", 552], ["VEET", 620], ["WAX", 680], ["STRIPS", 726], ["1", 1038], ["129.00", 1406], ["6", 1584], ["0", 1696], ["99.39", 1766], ["596.34", 1920], ["0.00", 2030], ["18", 2116]]),
  ...L(984, [["GST", 398], ["%", 440], ["Goods", 594], ["Value", 666], ["Discount", 812], ["Taxable", 978], ["Value", 1068], ["SGST%", 1182], ["SGST", 1328], ["Rs.", 1390], ["CGST%", 1486], ["CGST", 1630], ["Rs.", 1690]]),
  ...L(1024, [["GST", 394], ["0%", 438], ["798.00", 658], ["0.00", 860], ["798.00", 1056], ["0.0", 1228], ["0.00", 1390], ["0.0", 1528], ["0.00", 1698]]),
  ...L(1062, [["GST", 390], ["5%", 434], ["503.84", 656], ["0.00", 860], ["503.84", 1056], ["2.5", 1228], ["12.60", 1378], ["2.5", 1528], ["12.60", 1686]]),
  ...L(1100, [["GST", 386], ["18%", 430], ["932.24", 654], ["0.00", 860], ["932.24", 1054], ["9.0", 1228], ["83.90", 1378], ["9.0", 1528], ["83.90", 1686]]),
  ...L(1160, [["SGST", 1412], ["96.50", 1610], ["Gross", 1722], ["2234.08", 2014]]),
  ...L(1200, [["CGST", 1410], ["96.50", 1610], ["Net", 1722], ["Amt.:", 1772], ["2427.00", 2010]]),
  ...L(1275, [["Two", 368], ["Thousand", 410], ["Four", 520], ["Hundred", 574], ["Twenty", 666], ["Seven", 748], ["Rupees", 822], ["Only", 908]]),
];

const s = p.parseBillWords(sadhana);
eq("Sadhana: verified", s.kind, "verified");
if (s.kind === "verified") {
  const b = s.bill;
  eq("Sadhana: 6 items in printed order", b.items.map((i) => i.rawName), [
    "DETTOL LIQUID 60ML", "DETTOL SOAP3+1*75 GN (SC)", "HARPIC 200ML", "KOHINOOR XTRATIME 10PCS", "VANISH LIQUID 180ML", "VEET WAX STRIPS",
  ]);
  eq("Sadhana: long name stays in Name column (10PCS not in Pkg)", [b.items[3].rawName, b.items[3].packText], ["KOHINOOR XTRATIME 10PCS", "10PC"]);
  eq("Sadhana: row 1 fields", [b.items[0].hsnCode, b.items[0].manufacturerCode, b.items[0].batchNo, b.items[0].expiryDate, b.items[0].mrp, b.items[0].quantity, b.items[0].freeQuantity, b.items[0].rate, b.items[0].lineAmount, b.items[0].gstPercent, b.items[0].discountPercent],
    ["30049099", "RBI", "WN130", "2030-02-28", 45.63, 6, 0, 38.12, 228.72, 5, 0]);
  eq("Sadhana: blank batch / expiry stay null (never copied from row 1)", [b.items[1].batchNo, b.items[1].expiryDate, b.items[5].batchNo], [null, null, null]);
  eq("Sadhana: free goods in their own column", [b.items[3].quantity, b.items[3].freeQuantity, b.items[3].gstPercent], [8, 2, 0]);
  eq("Sadhana: GST added below -> exclusive", b.invoice.isGstInclusive, false);
  eq("Sadhana: totals", [b.invoice.grossAmount, b.invoice.taxAmount, b.invoice.netAmount], [2234.08, 193, 2427]);
  eq("Sadhana: invoice no / date (not the Due date) / cash", [b.invoice.invoiceNumber, b.invoice.invoiceDate, b.invoice.paymentMode], ["SAB02463", "2026-12-04", "cash"]);
  eq("Sadhana: supplier name + GSTIN (not the buyer's)", [b.supplier.name, b.supplier.gstin], ["SADHANA AGENCIES", "27ABJPG5413D1Z1"]);
  eq("Sadhana: supplier phone", b.supplier.phone, "02442-223216");
}

// ---------------------------------------------------------------- Kirti Enterprises (rates include GST)
const kirti = [
  ...L(770, [["KIRTI", 254], ["ENTERPRISES", 340]], 30),
  ...L(756, [["BILLED", 846], ["TO", 905]]),
  ...L(786, [["DR.UDAYKUMAR", 846], ["KOLI", 990]]),
  ...L(816, [["A/P-UTTUR,TAL-AJARA,DIST-", 252, 520], ["KOLHAPUR", 530], ["416220", 630]]),
  ...L(843, [["PHONE", 252], [":", 318], ["9370691106", 330]]),
  ...L(886, [["Invoice", 1014], ["No:", 1080], ["INV-20261031-0002", 1138]]),
  ...L(912, [["Date:", 1014], ["31/10/26", 1228]]),
  ...L(918, [["TAX", 856], ["INVOICE", 900]]),
  ...L(922, [["GSTIN", 252], [":", 316], ["27BJKPD6080K1ZX", 330]]),
  ...L(990, [["Sn.", 244], ["MFG", 298], ["HSN", 370], ["PRODUCT", 432], ["NAME", 520], ["Pack", 618], ["Qty", 674], ["Sch.", 722], ["Batch", 790], ["Exp.", 876], ["MRP", 948], ["RATE", 1026], ["Dis%", 1094], ["GST%", 1150], ["Amount", 1236]]),
  ...L(1035, [["1.", 250], ["HIMA", 292], ["H.", 432], ["Narasimha", 452], ["G.", 552], ["Cap", 576], ["10", 626], ["9", 684], ["NGS2507", 776], ["06/28", 868], ["790.00", 932], ["632.00", 1018], ["5.00", 1156], ["5688.00", 1226]]),
  ...L(1168, [["TAXABLE", 954], ["VALUE", 1040], ["5417.14", 1236]]),
  ...L(1206, [["CGST", 954], ["135.43", 1240]]),
  ...L(1232, [["CLASS", 234], ["TAXABLE", 450], ["VAL", 540], ["CGST", 692], ["SGST", 842]]),
  ...L(1244, [["SGST", 954], ["135.43", 1240]]),
  ...L(1272, [["GST", 232], ["5.00%", 270], ["5417.14", 576], ["135.43", 732], ["135.43", 882]]),
  ...L(1292, [["GRAND", 954], ["TOTAL", 1030], ["5688.00", 1212]]),
  ...L(1320, [["TOTAL", 232], ["5417.14", 576], ["135.43", 732], ["135.43", 882]]),
];
const k = p.parseBillWords(kirti);
eq("Kirti: verified", k.kind, "verified");
if (k.kind === "verified") {
  const it = k.bill.items[0];
  eq("Kirti: one item read under its own headers", [k.bill.items.length, it.rawName, it.manufacturerCode, it.packText, it.quantity, it.batchNo, it.expiryDate, it.mrp, it.rate, it.gstPercent, it.lineAmount],
    [1, "H. Narasimha G. Cap", "HIMA", "10", 9, "NGS2507", "2028-06-30", 790, 632, 5, 5688]);
  eq("Kirti: rates include GST", k.bill.invoice.isGstInclusive, true);
  eq("Kirti: grand total beats the GST table's TOTAL row", [k.bill.invoice.netAmount, k.bill.invoice.grossAmount, k.bill.invoice.taxAmount], [5688, 5417.14, 270.86]);
  eq("Kirti: invoice no + date (DD/MM/YY)", [k.bill.invoice.invoiceNumber, k.bill.invoice.invoiceDate], ["INV-20261031-0002", "2026-10-31"]);
  eq("Kirti: supplier, not the doctor it was billed to", [k.bill.supplier.name, k.bill.supplier.gstin], ["KIRTI ENTERPRISES", "27BJKPD6080K1ZX"]);
}

// ---------------------------------------------------------------- OCR slips
// Decimal point lost: "63200" for 632.00 and "79000" for 790.00 -> repaired only because the row then adds up.
const kirtiSlip = kirti.map((w) => (w.text === "632.00" ? { ...w, text: "63200" } : w.text === "790.00" ? { ...w, text: "79000]" } : w));
const ks = p.parseBillWords(kirtiSlip);
eq("lost decimal point repaired when the row adds up", ks.kind === "verified" ? [ks.bill.items[0].rate, ks.bill.items[0].mrp] : ks.kind, [632, 790]);

// A digit misread so the row no longer adds up -> NOT verified (never shown as read).
const kirtiBad = kirti.map((w) => (w.text === "5688.00" && w.y0 === 1035 ? { ...w, text: "5888.00" } : w));
const kb = p.parseBillWords(kirtiBad);
eq("wrong amount -> unclear (rowMaths), never verified", [kb.kind, kb.kind === "unclear" ? kb.reason : null], ["unclear", "rowMaths"]);

// Rows fine but the total misread -> unclear (totalMismatch).
const kirtiTot = kirti.map((w) => (w.text === "5688.00" && w.y0 === 1292 ? { ...w, text: "5988.00" } : w));
const kt = p.parseBillWords(kirtiTot);
eq("total does not match rows -> unclear", [kt.kind, kt.kind === "unclear" ? kt.reason : null], ["unclear", "totalMismatch"]);

// A missed row (OCR skipped it): rows add up individually but not to the total -> unclear.
const sadhanaMissing = sadhana.filter((w) => w.y0 !== 643);
const sm = p.parseBillWords(sadhanaMissing);
eq("a row missed by OCR -> total check catches it", sm.kind, "unclear");

// ---------------------------------------------------------------- Not a bill / unreadable
const appScreen = [
  ...L(180, [["Add", 116], ["a", 170], ["customer", 190]]),
  ...L(218, [["Customer", 116], ["details", 220], ["for", 300], ["billing", 340], ["and", 420], ["Udhaar", 466], ["tracking.", 540]]),
  ...L(298, [["Name", 116]]), ...L(410, [["Phone", 116], ["Area", 512], ["/", 560], ["Locality", 576]]),
  ...L(462, [["e.g.", 530], ["Sector", 580], ["12,", 650], ["MG", 690], ["Road", 730]]),
  ...L(524, [["Address", 116]]), ...L(637, [["GST", 116], ["Number", 160], ["FSSAI", 512], ["Number", 580]]),
  ...L(752, [["Drug", 116], ["Licence", 170], ["No.", 250]]), ...L(865, [["Credit", 116], ["limit", 190]]),
  ...L(916, [["Leave", 134], ["blank", 200], ["for", 266], ["no", 300], ["limit", 330]]),
  ...L(968, [["Sales", 116], ["on", 180], ["Udhaar", 210], ["are", 290], ["blocked", 330], ["once", 420], ["this", 480], ["balance", 530]]),
];
eq("app screenshot -> not a bill", p.parseBillWords(appScreen).kind, "notABill");
eq("almost nothing readable (blurry / not English) -> unclear, not 'not a bill'",
  p.parseBillWords(L(100, [["~~", 10], ["#@", 60]], 22, 20)).kind, "unclear");

// ---------------------------------------------------------------- helpers
eq("parseNum", [p.parseNum("₹1,234.50"), p.parseNum("S688.00"), p.parseNum("79000]"), p.parseNum("12,50"), p.parseNum("abc"), p.parseNum("")], [1234.5, 5688, 79000, 12.5, null, null]);
eq("parseExpiry", [p.parseExpiry("06/28"), p.parseExpiry("2/30"), p.parseExpiry("JUN-28"), p.parseExpiry("06/2028"), p.parseExpiry("13/28"), p.parseExpiry("")], ["2028-06-30", "2030-02-28", "2028-06-30", "2028-06-30", null, null]);
eq("parseBillDate is day-first", [p.parseBillDate("04/12/2026"), p.parseBillDate("31/10/26"), p.parseBillDate("31/02/26"), p.parseBillDate("x")], ["2026-12-04", "2026-10-31", null, null]);
eq("rowMathOk incl. GST-inclusive amount", [p.rowMathOk(6, 38.12, 0, 5, 228.72), p.rowMathOk(2, 100, 0, 12, 224), p.rowMathOk(2, 100, 0, 12, 260)], [true, true, false]);
done();
