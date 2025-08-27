import React, { useEffect, useState } from "react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Jamuna Prasad Shravan Kumar Jewellers - Invoice App (A4, GST 3%)
 * - Clean screen editor + compact print-only view (no inputs) -> avoids clipping/cuts
 * - Totals: Subtotal + GST 3% - Old Item (after GST) = Grand Total
 * - Amount Paid, Balance, Net Payable
 * - Old Item: Description + Deduction (post-GST)
 * - Save, View Saved / Pending, Receive Payment
 * - Merged buttons: Save & Print, Save & Share WhatsApp (PDF)
 */

const HSN_MAP = [
  { match: /gold|ornament|jewel|bangle|ring|chain|necklace|mangal/i, hsn: "7113" },
  { match: /silver|coin|payal|anklet|toe|bichhiya/i, hsn: "7114" },
  { match: /diamond|stone|gem/i, hsn: "7102" },
  { match: /service|repair|polish/i, hsn: "9988" },
];

function autoHSN(desc) {
  if (!desc) return "";
  for (const r of HSN_MAP) if (r.match.test(desc)) return r.hsn;
  return "7113";
}

function formatINR(n) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function todayISOInIST() {
  const now = new Date();
  const istOffsetMin = 5.5 * 60;
  const localOffsetMin = -now.getTimezoneOffset();
  const diff = (istOffsetMin - localOffsetMin) * 60000;
  return new Date(now.getTime() + diff).toISOString().slice(0, 10);
}

const makeEmptyRow = (i) => ({
  sn: i + 1,
  desc: "",
  hsn: "",
  weight: "",
  rate: "",
});

function cleanPhoneToWhatsApp(p) {
  if (!p) return "";
  const digits = String(p).replace(/\D/g, "");
  if (digits.startsWith("91")) return digits;
  if (digits.length === 10) return "91" + digits;
  return digits;
}

function readStore() {
  try {
    return JSON.parse(localStorage.getItem("jpsk_invoices") || "{}");
  } catch {
    return {};
  }
}
function writeStore(obj) {
  localStorage.setItem("jpsk_invoices", JSON.stringify(obj));
}

export default function App() {
  const [invoiceNo, setInvoiceNo] = useState(() => {
    const n = Number(localStorage.getItem("jpsk_nextNo") || 1);
    return `JPSK-${String(n).padStart(4, "0")}`;
  });
  const [invoiceDate, setInvoiceDate] = useState(todayISOInIST());
  const [customer, setCustomer] = useState({
    name: "",
    address: "",
    id: "",
    phone: "+91",
  });
  const [rows, setRows] = useState(() =>
    Array.from({ length: 10 }, (_, i) => makeEmptyRow(i))
  );
  const [oldItemDeduction, setOldItemDeduction] = useState(0);
  const [oldItemDesc, setOldItemDesc] = useState("");
  const [amountPaid, setAmountPaid] = useState(0);
  const [showBills, setShowBills] = useState(false);
  const [showDueOnly, setShowDueOnly] = useState(false);

  // print-mode state to render print-only view
  const [isPrinting, setIsPrinting] = useState(false);
  useEffect(() => {
    const after = () => setIsPrinting(false);
    window.addEventListener("afterprint", after);
    return () => window.removeEventListener("afterprint", after);
  }, []);

  const GST_RATE = 3;

  // Amounts
  const amounts = rows.map(
    (r) => (parseFloat(r.weight) || 0) * (parseFloat(r.rate) || 0)
  );
  const subTotal = amounts.reduce((s, a) => s + a, 0);
  const gstAmount = (subTotal * GST_RATE) / 100; // GST on subtotal
  const totalBeforeOld = subTotal + gstAmount; // add GST first
  const grandTotal =
    totalBeforeOld - Math.abs(Number(oldItemDeduction) || 0); // then deduct old item
  const balanceLeft = Math.max(0, grandTotal - (Number(amountPaid) || 0));
  const netPayable = balanceLeft;

  function updateRow(idx, patch) {
    setRows((rs) => {
      const next = [...rs];
      next[idx] = { ...next[idx], ...patch };
      if (
        patch.desc !== undefined &&
        (!next[idx].hsn || next[idx].hsn === "7113")
      ) {
        next[idx].hsn = autoHSN(patch.desc);
      }
      return next;
    });
  }

  function addLines(n = 5) {
    setRows((rs) =>
      rs.concat(Array.from({ length: n }, (_, i) => makeEmptyRow(rs.length + i)))
    );
  }

  // --- Persistence helpers ---
  function persistInvoice() {
    const store = readStore();
    store[invoiceNo] = {
      invoiceNo,
      invoiceDate,
      customer,
      rows,
      oldItemDeduction: Number(oldItemDeduction) || 0,
      oldItemDesc: oldItemDesc || "",
      gstAmount,
      totalBeforeOld,
      grandTotal,
      amountPaid: Number(amountPaid) || 0,
      balanceLeft,
      netPayable,
    };
    writeStore(store);
    return store[invoiceNo];
  }
  function saveInvoice(showAlert = true) {
    persistInvoice();
    if (showAlert) alert("Invoice Saved: " + invoiceNo);
  }

  function loadInvoice(bill) {
    setInvoiceNo(bill.invoiceNo);
    setInvoiceDate(bill.invoiceDate);
    setCustomer(
      bill.customer || { name: "", address: "", id: "", phone: "+91" }
    );
    setRows(bill.rows || Array.from({ length: 10 }, (_, i) => makeEmptyRow(i)));
    setOldItemDeduction(bill.oldItemDeduction || 0);
    setOldItemDesc(bill.oldItemDesc || "");
    setAmountPaid(bill.amountPaid || 0);
    setShowBills(false);
    setShowDueOnly(false);
  }

  function deleteInvoice(billNo) {
    const store = readStore();
    if (store[billNo]) {
      delete store[billNo];
      writeStore(store);
      alert(`Deleted ${billNo}`);
      setShowBills(true);
      setShowDueOnly(false);
    }
  }

  function receivePayment(billNo, amt) {
    const store = readStore();
    if (!store[billNo]) {
      alert("Bill not found");
      return;
    }
    store[billNo].amountPaid = Number(store[billNo].amountPaid || 0) + amt;
    store[billNo].balanceLeft = Math.max(
      0,
      (store[billNo].grandTotal || 0) - store[billNo].amountPaid
    );
    store[billNo].netPayable = store[billNo].balanceLeft;
    writeStore(store);
    alert(`Payment updated for ${billNo}`);
  }

  async function generatePDFBlob() {
    // Use print-only content for PDF rendering as well (no inputs)
    const node = document.getElementById("print-only-root");
    const canvas = await html2canvas(node, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
    });
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    if (imgHeight <= pageHeight) {
      pdf.addImage(imgData, "PNG", 0, 0, imgWidth, imgHeight);
    } else {
      let y = 0;
      let remaining = imgHeight;
      while (remaining > 0) {
        pdf.addImage(imgData, "PNG", 0, y, imgWidth, imgHeight);
        remaining -= pageHeight;
        if (remaining > 0) {
          pdf.addPage();
          y -= pageHeight;
        }
      }
    }
    return new File([pdf.output("blob")], `${invoiceNo}.pdf`, {
      type: "application/pdf",
    });
  }

  async function shareWhatsApp() {
    const file = await generatePDFBlob();
    const waNumber = cleanPhoneToWhatsApp(customer.phone);

    const thanks = "धन्यवाद! Thank you for shopping with us.";
    const shop = "जमुना प्रसाद श्रवण कुमार ज्वैलर्स";
    const addr = "मेन मार्केट पीपीगंज · मेन जसवल चौराहा";
    const oldNote = oldItemDesc?.trim()
      ? `\nOld Item: ${oldItemDesc} (Deduction after GST: ${formatINR(
          Number(oldItemDeduction) || 0
        )})`
      : "";
    const msg =
      `${thanks}\n${shop}\n${addr}` +
      `\nInvoice: ${invoiceNo} (${invoiceDate})` +
      `\nSubtotal: ${formatINR(subTotal)} | GST @3%: ${formatINR(gstAmount)}` +
      `\nOld Item Deduction (post-GST): ${formatINR(
        Number(oldItemDeduction) || 0
      )}` +
      `\nGrand Total: ${formatINR(grandTotal)}` +
      `\nPaid: ${formatINR(amountPaid)} | Balance: ${formatINR(balanceLeft)}` +
      `\nNet Payable: ${formatINR(netPayable)}` +
      oldNote +
      `\n— Team ${shop}`;

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: msg, title: `${invoiceNo}.pdf` });
    } else {
      const waUrl = waNumber
        ? `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, "_blank");
      alert("If the PDF download prompt appears, save it and attach in WhatsApp chat.");
    }
  }

  // MERGED ACTIONS
  async function saveAndShareWhatsApp() {
    persistInvoice();
    try {
      // ensure print-only node reflects latest state
      await shareWhatsApp();
    } catch (e) {
      console.error(e);
      alert("Unable to share via WhatsApp.");
    }
  }
  function saveAndPrint() {
    persistInvoice();
    setIsPrinting(true);
    // Give React a tick to render print-only, then call print
    setTimeout(() => {
      window.print();
      // isPrinting will reset in afterprint listener
    }, 50);
  }

  const savedBills = readStore();
  const dueBills = Object.values(savedBills).filter(
    (b) => Number(b?.balanceLeft || 0) > 0
  );

  return (
    <div className="min-h-screen bg-gray-100 p-4 print:bg-white">
      {/* Screen + Print styles */}
      <style>{`
        @media print {
          @page { size: A4; margin: 8mm; }
          .no-print { display: none !important; }
          .only-print { display: block !important; }
          .screen-only { display: none !important; }
          /* Keep everything on one page (compact) */
          .print-page { 
            font-size: 10px; 
            line-height: 1.25; 
            transform: scale(0.94); 
            transform-origin: top left; 
            width: 190mm;  /* near A4 content width after margins */
          }
          .box, .hdr { padding: 6px !important; }
          table.print-table th, table.print-table td { padding: 3px 4px !important; }
          .avoid-break { break-inside: avoid; page-break-inside: avoid; }
          .tight { margin-top: 6px !important; }
          .card { box-shadow: none !important; border-radius: 0 !important; }
        }
        /* default screen styles */
        .only-print { display: none; }
        .card { background: #fff; border-radius: 10px; box-shadow: 0 4px 14px rgba(0,0,0,0.05); }
        .hdr { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; font-size: 11px; }
        .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .box { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; font-size: 12px; margin-top: 10px; }
        .table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .table th, .table td { border: 1px solid #e5e7eb; padding: 4px; }
        .table th { background: #f8fafc; text-align: left; font-size: 12px; }
        .muted { color: #6b7280; font-size: 11px; }
        .btn { border: 1px solid #cbd5e1; padding: 4px 10px; border-radius: 6px; background: #fff; cursor: pointer; font-size: 11px; }
        .btn:active { transform: translateY(1px); }
        .totals { display: grid; grid-template-columns: 1fr max-content; gap: 6px; align-items: center; font-size: 12px; }
        input, textarea { border: 1px solid #e5e7eb; border-radius: 6px; padding: 3px 5px; width: 100%; font-size: 12px; }
        label { display: block; font-size: 11px; color: #374151; margin: 3px 0 1px; }
        .title { font-weight: 800; font-size: 18px; letter-spacing: 0.3px; }
        .right { text-align: right; }
      `}</style>

      {/* ======== PRINT-ONLY VIEW (no inputs; compact; never cuts) ======== */}
      <div className="only-print">
        <div id="print-only-root" className="print-page">
          {/* HEADER */}
          <div className="hdr avoid-break">
            <div style={{display:"flex", justifyContent:"space-between"}}>
              <div><b>GST:</b> 09ADJPV8165B4Z2</div>
              <div><b>Admin Ph:</b> 9335853688</div>
            </div>
            <div style={{textAlign:"center", marginTop: 4}}>
              <div style={{fontWeight: 800, fontSize: 16}}>जमुना प्रसाद श्रवण कुमार ज्वैलर्स</div>
              <div className="muted" style={{marginTop: 2}}>पता: मेन मार्केट पीपीगंज · मेन जसवल चौराहा</div>
            </div>
          </div>

          {/* CUSTOMER + INVOICE */}
          <div className="box avoid-break tight">
            <div style={{display:"grid", gridTemplateColumns:"1fr 1fr", gap: 12}}>
              <div>
                <div style={{fontWeight:600, marginBottom:4}}>Customer Details</div>
                <div><b>Name:</b> {customer.name || "-"}</div>
                <div><b>Address:</b> {customer.address || "-"}</div>
                <div><b>Aadhaar/PAN:</b> {customer.id || "-"}</div>
                <div><b>Mobile:</b> {customer.phone || "-"}</div>
              </div>
              <div>
                <div style={{fontWeight:600, marginBottom:4}}>Invoice Details</div>
                <div><b>Date:</b> {invoiceDate}</div>
                <div><b>Invoice No.:</b> {invoiceNo}</div>
              </div>
            </div>
          </div>

          {/* ITEMS TABLE */}
          <div className="box avoid-break tight">
            <div style={{fontWeight:600, marginBottom:4}}>Items</div>
            <table className="table print-table" style={{fontSize: 11}}>
              <thead>
                <tr>
                  <th style={{width:40}}>S.No</th>
                  <th>Item Description</th>
                  <th style={{width:90}}>HSN</th>
                  <th style={{width:90}} className="right">Weight (g)</th>
                  <th style={{width:90}} className="right">Rate</th>
                  <th style={{width:110}} className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const wt = parseFloat(r.weight) || 0;
                  const rt = parseFloat(r.rate) || 0;
                  const amount = wt * rt;
                  return (
                    <tr key={i}>
                      <td>{r.sn}</td>
                      <td>{r.desc || "-"}</td>
                      <td>{r.hsn || autoHSN(r.desc)}</td>
                      <td className="right">{wt ? wt.toFixed(3) : "-"}</td>
                      <td className="right">{rt ? formatINR(rt) : "-"}</td>
                      <td className="right">{amount ? formatINR(amount) : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* TOTALS + TERMS */}
          <div className="box avoid-break tight">
            <div style={{display:"grid", gridTemplateColumns:"1fr 1fr", gap: 12}}>
              <div>
                <div style={{fontWeight:600, marginBottom:4}}>Terms & Conditions</div>
                <ul style={{margin:0, paddingLeft:14}}>
                  <li>Item once sold won't be returned; only exchange within 7 days.</li>
                  <li>No guarantee of broken items; guarantee of purity only.</li>
                  <li>GST as applicable (3%).</li>
                </ul>
                {oldItemDesc ? (
                  <div style={{marginTop:6, fontStyle:"italic"}}>
                    Old Item: {oldItemDesc} (Deduction post-GST: {formatINR(Number(oldItemDeduction)||0)})
                  </div>
                ) : null}
              </div>
              <div>
                <div style={{display:"grid", gridTemplateColumns:"1fr max-content", gap:4}}>
                  <div className="right muted">Subtotal</div>
                  <div className="right">{formatINR(subTotal)}</div>

                  <div className="right muted">GST @ 3%</div>
                  <div className="right">{formatINR(gstAmount)}</div>

                  <div className="right muted">Old Item (Deduction after GST)</div>
                  <div className="right">{formatINR(Number(oldItemDeduction) || 0)}</div>

                  <div className="right" style={{fontWeight:700, borderTop:"1px solid #e5e7eb", paddingTop:4}}>Grand Total</div>
                  <div className="right" style={{fontWeight:700, borderTop:"1px solid #e5e7eb", paddingTop:4}}>{formatINR(grandTotal)}</div>

                  <div className="right muted">Amount Paid</div>
                  <div className="right">{formatINR(Number(amountPaid) || 0)}</div>

                  <div className="right" style={{fontWeight:600}}>Amount Balance</div>
                  <div className="right" style={{fontWeight:600}}>{formatINR(balanceLeft)}</div>

                  <div className="right" style={{fontWeight:700}}>Net Payable</div>
                  <div className="right" style={{fontWeight:700}}>{formatINR(netPayable)}</div>
                </div>
                <div style={{marginTop:12, textAlign:"right"}}>
                  <div className="muted">Authorised Signature</div>
                  <div style={{borderTop:"1px solid #111827", width:150, marginLeft:"auto", marginTop:18}}></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ======== SCREEN (EDITOR) VIEW ======== */}
      {!showBills && !showDueOnly && (
        <div className="screen-only">
          <div id="edit-root" className="card mx-auto" style={{maxWidth: 900, padding: 16}}>
            {/* HEADER */}
            <div className="hdr">
              <div style={{display:"flex", justifyContent:"space-between", fontSize: 11}}>
                <div><b>GST:</b> 09ADJPV8165B4Z2</div>
                <div><b>Admin Ph:</b> 9335853688</div>
              </div>
              <div style={{textAlign:"center", marginTop: 6}}>
                <div className="title">जमुना प्रसाद श्रवण कुमार ज्वैलर्स</div>
                <div className="muted" style={{marginTop: 2}}>पता: मेन मार्केट पीपीगंज · मेन जसवल चौराहा</div>
              </div>
            </div>

            {/* CUSTOMER & INVOICE */}
            <div className="box">
              <div className="grid2">
                <div>
                  <div style={{fontWeight: 600, marginBottom: 6}}>Customer Details</div>

                  <label>Name</label>
                  <input
                    value={customer.name}
                    onChange={(e)=>setCustomer({...customer, name: e.target.value})}
                  />

                  <label>Address</label>
                  <textarea
                    rows={2}
                    value={customer.address}
                    onChange={(e)=>setCustomer({...customer, address: e.target.value})}
                  />

                  <label>Aadhaar / PAN</label>
                  <input
                    value={customer.id}
                    onChange={(e)=>setCustomer({...customer, id: e.target.value})}
                  />
                </div>

                <div>
                  <div style={{fontWeight: 600, marginBottom: 6}}>Invoice Details</div>

                  <label>Invoice Date</label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e)=>setInvoiceDate(e.target.value)}
                  />

                  <label>Invoice No</label>
                  <input
                    value={invoiceNo}
                    onChange={(e)=>setInvoiceNo(e.target.value)}
                  />

                  <label>Customer Mobile</label>
                  <input
                    value={customer.phone}
                    onChange={(e)=>setCustomer({...customer, phone: e.target.value})}
                  />
                </div>
              </div>
            </div>

            {/* ITEMS */}
            <div className="box">
              <div style={{fontWeight: 600, marginBottom: 6}}>Items</div>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{width: 50}}>S.No</th>
                    <th>Item Description</th>
                    <th style={{width: 110}}>HSN Code</th>
                    <th style={{width: 110}} className="right">Weight (g)</th>
                    <th style={{width: 110}} className="right">Rate</th>
                    <th style={{width: 120}} className="right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const amount = (parseFloat(r.weight) || 0) * (parseFloat(r.rate) || 0);
                    return (
                      <tr key={i}>
                        <td>{r.sn}</td>
                        <td>
                          <input
                            value={r.desc}
                            placeholder="e.g., Gold Ring"
                            onChange={(e)=>updateRow(i, { desc: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            value={r.hsn}
                            placeholder="Auto"
                            onChange={(e)=>updateRow(i, { hsn: e.target.value })}
                            onBlur={(e)=>{ if(!e.target.value) updateRow(i, { hsn: autoHSN(rows[i].desc) }); }}
                          />
                        </td>
                        <td className="right">
                          <input
                            type="number"
                            value={r.weight}
                            onChange={(e)=>updateRow(i, { weight: e.target.value })}
                          />
                        </td>
                        <td className="right">
                          <input
                            type="number"
                            value={r.rate}
                            onChange={(e)=>updateRow(i, { rate: e.target.value })}
                          />
                        </td>
                        <td className="right">{formatINR(amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="no-print" style={{marginTop: 6}}>
                <button className="btn" onClick={()=>addLines(5)}>+ Add 5 lines</button>
              </div>
            </div>

            {/* TOTALS & FOOTER */}
            <div className="box">
              <div style={{display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12}}>
                {/* Terms */}
                <div>
                  <div style={{fontWeight: 600, marginBottom: 4}}>Terms & Conditions</div>
                  <ul style={{margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.35}}>
                    <li>Item once sold won't be returned; only exchange within 7 days.</li>
                    <li>No guarantee of broken items; guarantee of purity only.</li>
                    <li>GST as applicable (3%).</li>
                  </ul>
                </div>

                {/* Totals */}
                <div className="totals">
                  <div className="right muted">Subtotal</div>
                  <div className="right">{formatINR(subTotal)}</div>

                  <div className="right muted">GST @ 3%</div>
                  <div className="right">{formatINR(gstAmount)}</div>

                  <div className="right muted">Old Item (Deduction after GST)</div>
                  <div className="right">
                    <input
                      type="number"
                      value={oldItemDeduction}
                      onChange={(e)=>setOldItemDeduction(e.target.value)}
                      style={{width: 120}}
                    />
                  </div>

                  <div className="right muted">Old Item Description</div>
                  <div className="right">
                    <input
                      value={oldItemDesc}
                      onChange={(e)=>setOldItemDesc(e.target.value)}
                      placeholder="e.g., Old gold chain, 10g"
                      style={{width: 180}}
                    />
                  </div>

                  <div className="right" style={{fontWeight: 700, borderTop: "1px solid #e5e7eb", paddingTop: 4}}>Grand Total</div>
                  <div className="right" style={{fontWeight: 700, borderTop: "1px solid #e5e7eb", paddingTop: 4}}>{formatINR(grandTotal)}</div>

                  <div className="right muted">Amount Paid</div>
                  <div className="right">
                    <input
                      type="number"
                      value={amountPaid}
                      onChange={(e)=>setAmountPaid(e.target.value)}
                      style={{width: 120}}
                    />
                  </div>

                  <div className="right" style={{fontWeight: 600}}>Amount Balance</div>
                  <div className="right" style={{fontWeight: 600}}>{formatINR(balanceLeft)}</div>

                  <div className="right" style={{fontWeight: 700}}>Net Payable</div>
                  <div className="right" style={{fontWeight: 700}}>{formatINR(netPayable)}</div>

                  <div className="right muted" style={{marginTop: 18}}>Authorised Signature</div>
                  <div><div style={{borderTop: "1px solid #111827", width: 160, marginTop: 20, marginLeft: "auto"}}></div></div>
                </div>
              </div>
            </div>
          </div>

          {/* MERGED ACTIONS */}
          <div className="no-print" style={{display:"flex", gap: 6, marginTop: 10, flexWrap: "wrap"}}>
            <button className="btn" onClick={saveAndPrint}>Save & Print A4</button>
            <button className="btn" onClick={saveAndShareWhatsApp}>Save & Share WhatsApp (PDF)</button>
            <button className="btn" onClick={()=>{ setShowBills(true); setShowDueOnly(false); }}>View Saved Bills</button>
            <button className="btn" onClick={()=>{ setShowDueOnly(true); setShowBills(false); }}>View Pending Balances</button>
          </div>

          {/* RECEIVE PAYMENT */}
          <div className="no-print card" style={{maxWidth: 900, margin: "10px auto 0", padding: 12}}>
            <b>Receive Payment</b>
            <div style={{display:"flex", gap: 6, marginTop: 6, flexWrap:"wrap"}}>
              <input id="billno" placeholder="Bill No" />
              <input id="amt" type="number" placeholder="Amount" />
              <button className="btn" onClick={()=>{
                const bno = document.getElementById("billno").value;
                const amt = Number(document.getElementById("amt").value || 0);
                receivePayment(bno, amt);
              }}>Update</button>
            </div>
          </div>
        </div>
      )}

      {/* SAVED BILLS */}
      {showBills && !showDueOnly && (
        <div className="card mx-auto" style={{maxWidth: 900, padding: 12}}>
          <h2 style={{fontWeight: 800, fontSize: 16, marginBottom: 6}}>Saved Bills</h2>
          <div className="no-print" style={{display:"flex", gap:6, marginBottom: 6}}>
            <button className="btn" onClick={()=>{ setShowBills(false); }}>Back</button>
            <button className="btn" onClick={()=>{ setShowBills(false); setShowDueOnly(true); }}>View Pending Balances</button>
          </div>
          <div style={{maxHeight: 460, overflow: "auto"}}>
            {Object.keys(savedBills).length === 0 && <div>No bills saved.</div>}
            {Object.values(savedBills).map((bill) => (
              <div key={bill.invoiceNo} style={{borderBottom: "1px solid #e5e7eb", padding: "6px 0", display:"flex", justifyContent:"space-between", alignItems:"center"}}>
                <div style={{fontSize: 12}}>
                  <div><b>{bill.invoiceNo}</b> — {bill.customer?.name} ({bill.customer?.phone || ""}) | {bill.invoiceDate}</div>
                  <div> Total: {formatINR(bill.grandTotal)} | Paid: {formatINR(bill.amountPaid)} | Balance: {formatINR(bill.balanceLeft)} </div>
                  {bill.oldItemDesc ? <div className="muted">Old Item: {bill.oldItemDesc} (Deduction: {formatINR(bill.oldItemDeduction || 0)})</div> : null}
                </div>
                <div style={{display:"flex", gap: 6}}>
                  <button className="btn" onClick={()=>loadInvoice(bill)}>Reopen</button>
                  <button className="btn" style={{color:"#dc2626", borderColor:"#fecaca"}} onClick={()=>deleteInvoice(bill.invoiceNo)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PENDING DUES */}
      {showDueOnly && !showBills && (
        <div className="card mx-auto" style={{maxWidth: 900, padding: 12}}>
          <h2 style={{fontWeight: 800, fontSize: 16, marginBottom: 6}}>Pending Balances</h2>
          <div className="no-print" style={{display:"flex", gap:6, marginBottom: 6}}>
            <button className="btn" onClick={()=>{ setShowDueOnly(false); }}>Back</button>
            <button className="btn" onClick={()=>{ setShowDueOnly(false); setShowBills(true); }}>View All Bills</button>
          </div>
          <div style={{maxHeight: 460, overflow: "auto"}}>
            {dueBills.length === 0 && <div>No pending balances.</div>}
            {dueBills.map((bill) => (
              <div key={bill.invoiceNo} style={{borderBottom: "1px solid #e5e7eb", padding: "6px 0", display:"flex", justifyContent:"space-between", alignItems:"center"}}>
                <div style={{fontSize: 12}}>
                  <div><b>{bill.invoiceNo}</b> — {bill.customer?.name} ({bill.customer?.phone || ""}) | {bill.invoiceDate}</div>
                  <div> Balance Left: {formatINR(bill.balanceLeft)}</div>
                  {bill.customer?.address ? <div className="muted">Addr: {bill.customer.address}</div> : null}
                </div>
                <div style={{display:"flex", gap: 6}}>
                  <button className="btn" onClick={()=>loadInvoice(bill)}>Reopen</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}