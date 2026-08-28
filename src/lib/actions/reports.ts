"use server";

import { createClient } from "@/lib/supabase/server";

export async function getDetailedSalesCSV(days: number) {
  const supabase = await createClient();
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (days - 1));
  startDate.setHours(0, 0, 0, 0);

  const { data: sales, error } = await supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      total,
      payment_mode,
      status,
      customers (name),
      sale_items (
        id,
        quantity,
        unit_price,
        line_total,
        gst_percent,
        medicines (name)
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .order("sale_date", { ascending: false });

  if (error) {
    console.error("Failed to fetch detailed sales", error);
    throw new Error("Failed to fetch detailed sales");
  }

  // Generate CSV content
  const headers = [
    "Sale Number",
    "Sale Date",
    "Customer",
    "Medicine",
    "Quantity",
    "Unit Price",
    "GST %",
    "Line Total",
    "Sale Subtotal",
    "Sale Discount",
    "Sale CGST",
    "Sale SGST",
    "Sale Grand Total",
    "Payment Mode"
  ];
  
  const rows: string[] = [];
  rows.push(headers.map(h => `"${h}"`).join(","));

  for (const sale of sales ?? []) {
    const customerName = sale.customers ? (sale.customers as any).name : "Walk-in";
    const date = new Date(sale.sale_date).toLocaleString("en-IN");
    
    // Check if sale has items
    const items = sale.sale_items as any[];
    if (items && items.length > 0) {
      for (const item of items) {
        const medicineName = item.medicines ? item.medicines.name : "Unknown";
        const row = [
          sale.sale_number,
          date,
          customerName,
          medicineName,
          item.quantity,
          item.unit_price,
          item.gst_percent,
          item.line_total,
          sale.subtotal,
          sale.discount_amount,
          sale.cgst_amount,
          sale.sgst_amount,
          sale.total,
          sale.payment_mode
        ];
        rows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
      }
    } else {
      // Sale with no items in DB (shouldn't happen but just in case)
      const row = [
        sale.sale_number,
        date,
        customerName,
        "-",
        "-",
        "-",
        "-",
        "-",
        sale.subtotal,
        sale.discount_amount,
        sale.cgst_amount,
        sale.sgst_amount,
        sale.total,
        sale.payment_mode
      ];
      rows.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  }

  return rows.join("\n");
}

export async function getGSTRReportCSV(exportType: "b2b" | "b2c" | "hsn" | "gstr3b", days: number) {
  const supabase = await createClient();

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (days - 1));
  startDate.setHours(0, 0, 0, 0);

  const { data: sales, error } = await supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      total,
      payment_mode,
      status,
      customers (
        name,
        phone,
        address
      ),
      sale_items (
        id,
        quantity,
        free_quantity,
        unit_price,
        line_total,
        discount_percent,
        gst_percent,
        medicines (
          id,
          name,
          hsn_code,
          unit_label
        )
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .order("sale_date", { ascending: false });

  if (error) {
    console.error("Failed to fetch sales for GSTR export:", error);
    throw new Error(`Failed to fetch sales for GSTR export: ${error.message || "Query error"}`);
  }

  const { data: userRes } = await supabase.auth.getUser();
  const { data: userProfile } = userRes?.user
    ? await supabase.from("profiles").select("store_id").eq("id", userRes.user.id).single()
    : { data: null };

  const { data: store } = userProfile?.store_id
    ? await supabase.from("stores").select("gstin, address").eq("id", userProfile.store_id).maybeSingle()
    : { data: null };

  const storeGstin = store?.gstin || "Unregistered";
  const stateCode = storeGstin.length >= 2 && !isNaN(Number(storeGstin.slice(0, 2)))
    ? `${storeGstin.slice(0, 2)}-State`
    : "27-Maharashtra";

  const rows: string[] = [];

  if (exportType === "b2b") {
    const headers = [
      "GSTIN/UIN of Recipient",
      "Receiver Name",
      "Invoice Number",
      "Invoice Date",
      "Invoice Value",
      "Place Of Supply",
      "Reverse Charge",
      "Applicable % of Tax Rate",
      "Invoice Type",
      "Rate",
      "Taxable Value",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    for (const sale of sales ?? []) {
      const custGstin = (sale.customers as any)?.gstin?.trim();
      if (!custGstin) continue;

      const dateStr = new Date(sale.sale_date).toISOString().slice(0, 10);
      const items = (sale.sale_items as any[]) ?? [];
      const rateGroups = new Map<number, { taxable: number; gst: number }>();
      for (const item of items) {
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const taxable = lineInc / (1 + gstRate / 100);
        const gstVal = lineInc - taxable;

        const curr = rateGroups.get(gstRate) || { taxable: 0, gst: 0 };
        rateGroups.set(gstRate, { taxable: curr.taxable + taxable, gst: curr.gst + gstVal });
      }

      for (const [rate, val] of rateGroups.entries()) {
        const halfGst = val.gst / 2;
        rows.push([
          custGstin,
          (sale.customers as any)?.name || "B2B Customer",
          sale.sale_number,
          dateStr,
          sale.total.toFixed(2),
          stateCode,
          "N",
          "",
          "Regular",
          rate,
          val.taxable.toFixed(2),
          halfGst.toFixed(2),
          halfGst.toFixed(2),
          "0.00"
        ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
      }
    }
  } else if (exportType === "b2c") {
    const headers = [
      "Type",
      "Place Of Supply",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    const rateTotals = new Map<number, { taxable: number; gst: number }>();

    for (const sale of sales ?? []) {
      const custGstin = (sale.customers as any)?.gstin?.trim();
      if (custGstin) continue;

      const items = (sale.sale_items as any[]) ?? [];
      for (const item of items) {
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const taxable = lineInc / (1 + gstRate / 100);
        const gstVal = lineInc - taxable;

        const curr = rateTotals.get(gstRate) || { taxable: 0, gst: 0 };
        rateTotals.set(gstRate, { taxable: curr.taxable + taxable, gst: curr.gst + gstVal });
      }
    }

    for (const [rate, val] of rateTotals.entries()) {
      const halfGst = val.gst / 2;
      rows.push([
        "OE",
        stateCode,
        "",
        rate,
        val.taxable.toFixed(2),
        halfGst.toFixed(2),
        halfGst.toFixed(2),
        "0.00"
      ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  } else if (exportType === "hsn") {
    const headers = [
      "HSN",
      "Description",
      "UQC",
      "Total Quantity",
      "Total Value",
      "Taxable Value",
      "Central Tax Amount",
      "State Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    type HsnSummary = {
      hsn: string;
      desc: string;
      uqc: string;
      qty: number;
      totalVal: number;
      taxableVal: number;
      gstVal: number;
    };

    const hsnMap = new Map<string, HsnSummary>();

    for (const sale of sales ?? []) {
      const items = (sale.sale_items as any[]) ?? [];
      for (const item of items) {
        const hsn = item.medicines?.hsn_code?.trim() || "3004";
        const desc = item.medicines?.name || "Medicines";
        const unit = item.medicines?.unit_label?.toUpperCase() || "NOS";
        const uqc = unit.includes("STRIP") ? "STR-STRIPS" : unit.includes("TAB") ? "TAB-TABLETS" : unit.includes("BOT") ? "BOT-BOTTLES" : "NOS-NUMBERS";
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const taxable = lineInc / (1 + gstRate / 100);
        const gstVal = lineInc - taxable;

        const key = `${hsn}-${desc}`;
        const existing = hsnMap.get(key) || {
          hsn,
          desc,
          uqc,
          qty: 0,
          totalVal: 0,
          taxableVal: 0,
          gstVal: 0,
        };

        hsnMap.set(key, {
          ...existing,
          qty: existing.qty + item.quantity + (item.free_quantity || 0),
          totalVal: existing.totalVal + lineInc,
          taxableVal: existing.taxableVal + taxable,
          gstVal: existing.gstVal + gstVal,
        });
      }
    }

    for (const val of hsnMap.values()) {
      const halfGst = val.gstVal / 2;
      rows.push([
        val.hsn,
        val.desc,
        val.uqc,
        val.qty,
        val.totalVal.toFixed(2),
        val.taxableVal.toFixed(2),
        halfGst.toFixed(2),
        halfGst.toFixed(2),
        "0.00"
      ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
    }
  } else if (exportType === "gstr3b") {
    const headers = [
      "Nature of Supplies",
      "Total Taxable Value",
      "Integrated Tax Amount",
      "Central Tax Amount",
      "State/UT Tax Amount",
      "Cess Amount"
    ];
    rows.push(headers.map(h => `"${h}"`).join(","));

    let taxableSuppliesValue = 0;
    let taxableCgst = 0;
    let taxableSgst = 0;
    let nilSuppliesValue = 0;

    for (const sale of sales ?? []) {
      const items = (sale.sale_items as any[]) ?? [];
      for (const item of items) {
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const taxable = lineInc / (1 + gstRate / 100);
        const gstVal = lineInc - taxable;

        if (gstRate === 0) {
          nilSuppliesValue += taxable;
        } else {
          taxableSuppliesValue += taxable;
          taxableCgst += gstVal / 2;
          taxableSgst += gstVal / 2;
        }
      }
    }

    rows.push([
      "(a) Outward taxable supplies (other than zero rated, nil rated and exempted)",
      taxableSuppliesValue.toFixed(2),
      "0.00",
      taxableCgst.toFixed(2),
      taxableSgst.toFixed(2),
      "0.00"
    ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));

    rows.push([
      "(c) Other outward supplies (Nil rated, exempted)",
      nilSuppliesValue.toFixed(2),
      "0.00",
      "0.00",
      "0.00",
      "0.00"
    ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","));
  }

  return rows.join("\n");
}

export async function getGSTR1JsonExport(days: number) {
  const supabase = await createClient();

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (days - 1));
  startDate.setHours(0, 0, 0, 0);

  const { data: sales, error } = await supabase
    .from("sales")
    .select(`
      id,
      sale_number,
      sale_date,
      subtotal,
      discount_amount,
      cgst_amount,
      sgst_amount,
      total,
      payment_mode,
      status,
      customers (
        name,
        phone,
        address
      ),
      sale_items (
        id,
        quantity,
        free_quantity,
        unit_price,
        line_total,
        discount_percent,
        gst_percent,
        medicines (
          id,
          name,
          hsn_code,
          unit_label
        )
      )
    `)
    .eq("status", "completed")
    .gte("sale_date", startDate.toISOString())
    .order("sale_date", { ascending: false });

  if (error) {
    console.error("Failed to fetch sales for GSTR-1 JSON export:", error);
    throw new Error(`Failed to fetch sales for GSTR-1 JSON export: ${error.message || "Query error"}`);
  }

  const { data: userRes } = await supabase.auth.getUser();
  const { data: userProfile } = userRes?.user
    ? await supabase.from("profiles").select("store_id").eq("id", userRes.user.id).single()
    : { data: null };

  const { data: store } = userProfile?.store_id
    ? await supabase.from("stores").select("gstin, address").eq("id", userProfile.store_id).maybeSingle()
    : { data: null };

  const storeGstin = store?.gstin || "27BJKPD6080K1ZX";
  const storePos = storeGstin.length >= 2 && !isNaN(Number(storeGstin.slice(0, 2)))
    ? storeGstin.slice(0, 2)
    : "27";

  const month = String(new Date().getMonth() + 1).padStart(2, "0");
  const year = String(new Date().getFullYear());
  const fp = `${month}${year}`;

  const b2bList: any[] = [];
  const b2csMap = new Map<string, { sply_ty: string; rt: number; pos: string; txval: number; camt: number; samt: number; iamt: number }>();
  const hsnB2bMap = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number }>();
  const hsnB2cMap = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number }>();

  for (const sale of sales ?? []) {
    const custAddress = (sale.customers as any)?.address || "";
    const gstinMatch = custAddress.match(/GSTIN:\s*([0-9A-Z]{15})/i)?.[1];
    const isB2B = Boolean(gstinMatch);

    const targetPos = isB2B && gstinMatch ? gstinMatch.slice(0, 2) : storePos;
    const isInterState = targetPos !== storePos;
    const sply_ty = isInterState ? "INTER" : "INTRA";

    const items = (sale.sale_items as any[]) ?? [];

    if (isB2B && gstinMatch) {
      const saleDateObj = new Date(sale.sale_date);
      const dd = String(saleDateObj.getDate()).padStart(2, "0");
      const mm = String(saleDateObj.getMonth() + 1).padStart(2, "0");
      const yyyy = saleDateObj.getFullYear();
      const idt = `${dd}-${mm}-${yyyy}`;

      const invItems: any[] = [];
      let itemNum = 501;

      for (const item of items) {
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const txval = Math.round((lineInc / (1 + gstRate / 100)) * 100) / 100;
        const totalGst = Math.round((lineInc - txval) * 100) / 100;

        let iamt = 0;
        let camt = 0;
        let samt = 0;

        if (isInterState) {
          iamt = totalGst;
        } else {
          camt = Math.round((totalGst / 2) * 100) / 100;
          samt = Math.round((totalGst / 2) * 100) / 100;
        }

        invItems.push({
          num: itemNum++,
          itm_det: {
            txval,
            rt: gstRate,
            ...(isInterState ? { iamt } : { camt, samt }),
            csamt: 0,
          },
        });
      }

      b2bList.push({
        ctin: gstinMatch,
        inv: [
          {
            inum: sale.sale_number,
            idt,
            val: Number(sale.total.toFixed(2)),
            pos: targetPos,
            rchrg: "N",
            inv_typ: "R",
            itms: invItems,
          },
        ],
      });
    } else {
      for (const item of items) {
        const gstRate = item.gst_percent || 0;
        const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
        const txval = Math.round((lineInc / (1 + gstRate / 100)) * 100) / 100;
        const totalGst = Math.round((lineInc - txval) * 100) / 100;

        let iamt = 0;
        let camt = 0;
        let samt = 0;

        if (isInterState) {
          iamt = totalGst;
        } else {
          camt = Math.round((totalGst / 2) * 100) / 100;
          samt = Math.round((totalGst / 2) * 100) / 100;
        }

        const b2cKey = `${sply_ty}-${gstRate}-${targetPos}`;
        const curr = b2csMap.get(b2cKey) || { sply_ty, rt: gstRate, pos: targetPos, txval: 0, camt: 0, samt: 0, iamt: 0 };
        b2csMap.set(b2cKey, {
          ...curr,
          txval: Math.round((curr.txval + txval) * 100) / 100,
          camt: Math.round((curr.camt + camt) * 100) / 100,
          samt: Math.round((curr.samt + samt) * 100) / 100,
          iamt: Math.round((curr.iamt + iamt) * 100) / 100,
        });
      }
    }

    const targetHsnMap = isB2B ? hsnB2bMap : hsnB2cMap;

    for (const item of items) {
      const hsn_sc = item.medicines?.hsn_code?.trim() || "3004";
      const gstRate = item.gst_percent || 0;
      const lineInc = item.quantity * item.unit_price * (1 - (item.discount_percent || 0) / 100);
      const txval = Math.round((lineInc / (1 + gstRate / 100)) * 100) / 100;
      const totalGst = Math.round((lineInc - txval) * 100) / 100;

      let iamt = 0;
      let camt = 0;
      let samt = 0;

      if (isInterState) {
        iamt = totalGst;
      } else {
        camt = Math.round((totalGst / 2) * 100) / 100;
        samt = Math.round((totalGst / 2) * 100) / 100;
      }

      const hsnKey = `${hsn_sc}-${gstRate}`;
      const curr = targetHsnMap.get(hsnKey) || {
        hsn_sc,
        desc: "",
        uqc: "OTH",
        qty: 0,
        rt: gstRate,
        txval: 0,
        iamt: 0,
        camt: 0,
        samt: 0,
      };

      targetHsnMap.set(hsnKey, {
        ...curr,
        qty: curr.qty + item.quantity + (item.free_quantity || 0),
        txval: Math.round((curr.txval + txval) * 100) / 100,
        iamt: Math.round((curr.iamt + iamt) * 100) / 100,
        camt: Math.round((curr.camt + camt) * 100) / 100,
        samt: Math.round((curr.samt + samt) * 100) / 100,
      });
    }
  }

  const b2csList = Array.from(b2csMap.values()).map((entry) => ({
    sply_ty: entry.sply_ty,
    rt: entry.rt,
    typ: "OE",
    pos: entry.pos,
    txval: entry.txval,
    ...(entry.sply_ty === "INTER" ? { iamt: entry.iamt } : { camt: entry.camt, samt: entry.samt }),
    csamt: 0,
  }));

  const hsn_b2b = Array.from(hsnB2bMap.values()).map((item, idx) => ({
    num: idx + 1,
    ...item,
    csamt: 0,
  }));

  const hsn_b2c = Array.from(hsnB2cMap.values()).map((item, idx) => ({
    num: idx + 1,
    ...item,
    csamt: 0,
  }));

  const payload = {
    version: "GST3.2.4",
    gstin: storeGstin,
    fp,
    b2b: b2bList,
    b2cs: b2csList,
    hsn: {
      hsn_b2b,
      hsn_b2c,
    },
  };

  return JSON.stringify(payload, null, 2);
}
