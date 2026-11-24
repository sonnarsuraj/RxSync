/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/chat-offline.ts (the no-AI assistant's intent rules).   Run: node scripts/test-chat-offline.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const c = load("src/lib/chat-offline.ts");
const p = (text) => c.parseOfflineIntent(text);
const kind = (text) => p(text).kind;

eq("hi", kind("hi"), "greeting");
eq("Hello!", kind("Hello!"), "greeting");
eq("namaste ji", kind("namaste ji"), "greeting");
eq("thanks", kind("thank you"), "thanks");
eq("help", kind("help"), "help");
eq("what can you do", kind("what can you do?"), "help");
eq("read this page", kind("read this page"), "pageInfo");
eq("what is this page", kind("what is this page"), "pageInfo");

eq("today sales", kind("today sales"), "todaySales");
eq("today's sales?", kind("What's today's sales?"), "todaySales");
eq("aaj ki sale", kind("aaj ki sale kitni hai"), "todaySales");
eq("low stock", kind("show low stock"), "lowStock");
eq("out of stock", kind("what is out of stock"), "lowStock");
eq("expiring", kind("which medicines are expiring"), "expiring");
eq("expiry", kind("near expiry"), "expiring");
eq("top selling", kind("top selling medicines"), "topSelling");

eq("dolo stock", p("dolo stock"), { kind: "medicineStock", query: "dolo" });
eq("stock of dolo 650", p("stock of dolo 650"), { kind: "medicineStock", query: "dolo 650" });
eq("is crocin available", p("is crocin available?"), { kind: "medicineStock", query: "crocin" });
eq("/stock pan 40", p("/stock pan 40"), { kind: "medicineStock", query: "pan 40" });
eq("/stock alone = low stock", kind("/stock"), "lowStock");

eq("rahul udhaar", p("rahul udhaar"), { kind: "customerBalance", query: "rahul" });
eq("balance of ramesh", p("balance of Ramesh"), { kind: "customerBalance", query: "ramesh" });
eq("who owes the most", kind("who owes the most"), "customerDues");
eq("/udhaar alone", kind("/udhaar"), "customerDues");
eq("supplier dues", p("supplier dues"), { kind: "supplierPayables", query: undefined });
eq("cipla supplier balance", p("cipla supplier balance"), { kind: "supplierPayables", query: "cipla" });

eq("INV number", p("show INV-20261124-0001"), { kind: "invoice", id: "INV-20261124-0001" });
eq("bill 42", p("bill 42"), { kind: "invoice", id: "42" });
eq("this invoice", p("explain this invoice"), { kind: "invoice" });

eq("open expenses", p("open expenses"), { kind: "navigate", target: { href: "/dashboard/expenses", label: "Expenses" } });
eq("go to billing", p("go to billing").target.href, "/dashboard/billing");
eq("new purchase page", p("open new purchase").target.href, "/dashboard/purchases/new");
eq("bare page name", p("reports").target.href, "/dashboard/reports");

eq("how to return", p("how to return a bill"), { kind: "howTo", topic: "saleReturn" });
eq("how do i add purchase", p("how do I add a purchase"), { kind: "howTo", topic: "purchase" });
eq("how to edit bill", p("how to edit bill"), { kind: "howTo", topic: "editBill" });
eq("gst kaise", p("gst kaise file kare"), { kind: "howTo", topic: "gst" });
eq("how much udhaar is a data question", kind("how much udhaar does rahul have"), "customerBalance");

eq("bare word goes to unknown search", p("paracetamol"), { kind: "unknown", query: "paracetamol" });

eq("page info for billing", c.pageInfoText("/dashboard/billing").includes("Billing"), true);
eq("page info for home", c.pageInfoText("/dashboard").includes("Dashboard"), true);
eq("every how-to has text", Object.keys(c.HOW_TO).every((k) => c.howToText(k).length > 20), true);

// Devanagari (voice input in Hindi / Marathi)
eq("नमस्ते", kind("नमस्ते"), "greeting");
eq("आज की बिक्री", kind("आज की बिक्री कितनी है"), "todaySales");
eq("आजची विक्री", kind("आजची विक्री किती"), "todaySales");
eq("कम स्टॉक", kind("कम स्टॉक दिखाओ"), "lowStock");
eq("एक्सपायरी", kind("कौन सी दवा एक्सपायर हो रही है"), "expiring");
eq("डोलो स्टॉक", p("डोलो स्टॉक"), { kind: "medicineStock", query: "डोलो" });
eq("रमेश का उधार", p("रमेश का उधार कितना है"), { kind: "customerBalance", query: "रमेश" });
eq("सप्लायर बाकी", p("सप्लायर बाकी"), { kind: "supplierPayables", query: undefined });
eq("बिल कैसे बनाएं", p("बिल कैसे बनाएं").kind, "howTo");
eq("मदद", kind("मदद"), "help");

// Regressions found in review
eq('greeting + question answers the question', kind('hi today sales'), 'todaySales');
eq('ok + question answers the question', p('ok dolo stock'), { kind: 'medicineStock', query: 'dolo' });
eq('greeting + chatter is still a greeting', kind('hello there friend'), 'greeting');
eq('help + search is a search', p('help me find dolo'), { kind: 'unknown', query: 'dolo' });
eq('gst return is GST, not a credit note', p('how to file gst return'), { kind: 'howTo', topic: 'gst' });
eq('open bill 42 opens the bill', p('open bill 42'), { kind: 'invoice', id: '42' });
eq('short invoice number is padded', p('INV-20261124-1'), { kind: 'invoice', id: 'INV-20261124-0001' });
eq('due today = everyone who owes', kind('what is due today'), 'customerDues');
eq('Vitamin A keeps its A', p('vitamin a stock'), { kind: 'medicineStock', query: 'vitamin a' });
eq('Hindi top sellers today', kind('आज सबसे ज्यादा बिकने वाली दवा'), 'topSelling');
eq('credit note is a return how-to', p('credit note 12'), { kind: 'howTo', topic: 'saleReturn' });
eq('Hindi full stop is ignored', kind('आज की बिक्री।'), 'todaySales');

// New questions
eq('yesterday sales', p('yesterday sales'), { kind: 'salesPeriod', period: 'yesterday' });
eq('kal ki sale', p('kal ki sale'), { kind: 'salesPeriod', period: 'yesterday' });
eq('this week sales', p('this week sales'), { kind: 'salesPeriod', period: 'week' });
eq('is mahine ki bikri', p('is mahine ki bikri'), { kind: 'salesPeriod', period: 'month' });
eq('इस महीने की बिक्री', p('इस महीने की बिक्री'), { kind: 'salesPeriod', period: 'month' });
eq('last 7 days sales', p('sales last 7 days'), { kind: 'salesPeriod', period: 'last7' });
eq('bare yesterday', p('yesterday'), { kind: 'salesPeriod', period: 'yesterday' });
eq('/week', p('/week'), { kind: 'salesPeriod', period: 'week' });
eq('today still today', kind('today sales'), 'todaySales');
eq('payment split', kind('payment split'), 'paymentSplit');
eq('how much cash today', kind('how much cash today'), 'paymentSplit');
eq('upi today', kind('upi today'), 'paymentSplit');
eq('batches of dolo', p('batches of dolo'), { kind: 'medicineBatches', query: 'dolo' });
eq('mrp of crocin', p('mrp of crocin'), { kind: 'medicineBatches', query: 'crocin' });
eq('dolo 650 batch', p('dolo 650 batch'), { kind: 'medicineBatches', query: 'dolo 650' });
eq('expiry date of pan 40', p('expiry date of pan 40'), { kind: 'medicineBatches', query: 'pan 40' });
eq('near expiry still expiring', kind('near expiry'), 'expiring');
eq('bills of rahul', p('bills of rahul'), { kind: 'customerBills', query: 'rahul' });
eq('rahul ke bills', p('rahul ke bills'), { kind: 'customerBills', query: 'rahul' });
eq('ramesh history', p('ramesh history'), { kind: 'customerBills', query: 'ramesh' });
eq('what did suresh buy', p('what did suresh buy'), { kind: 'customerBills', query: 'suresh' });
eq('today bills is today sales', kind('today bills'), 'todaySales');
eq('this bill is the invoice', p('this bill'), { kind: 'invoice' });
eq('how-to without a topic is a miss', p('how to fly'), { kind: 'help', miss: true });

// Follow-up buttons must parse back to the intent they promise
const a = load('src/lib/chat-answers.ts');
const says = (topic, output, period) => a.followUpsFor(topic, output, period).filter((x) => x.say).map((x) => [x.say, kind(x.say)]);
eq('start buttons', says('help'), [['today sales', 'todaySales'], ['low stock', 'lowStock'], ['expiring', 'expiring'], ['/udhaar', 'customerDues']]);
eq('sales buttons', says('todaySales'), [['yesterday sales', 'salesPeriod'], ['this week sales', 'salesPeriod'], ['payment split today', 'paymentSplit']]);
eq('medicine button', p(a.followUpsFor('medicineStock', { medicines: [{ id: 1, name: 'Dolo 650 Tablet' }] })[0].say), { kind: 'medicineBatches', query: 'dolo 650 tablet' });
eq('customer button', p(a.followUpsFor('customerBalance', { customers: [{ id: 1, name: 'Rahul Patil' }] })[0].say), { kind: 'customerBills', query: 'rahul patil' });
eq('bills -> udhaar button', p(a.followUpsFor('customerBills', { customers: [{ id: 1, name: 'Rahul Patil' }] })[0].say), { kind: 'customerBalance', query: 'rahul patil' });
eq('expiry how-to button', p('how to handle expiry'), { kind: 'howTo', topic: 'expiry' });
eq('collect how-to button', p('how to collect udhaar'), { kind: 'howTo', topic: 'collectUdhaar' });
eq('return how-to button', p('how to return a bill'), { kind: 'howTo', topic: 'saleReturn' });

// Second review
eq('cash book opens the page', p('cash book').kind === 'paymentSplit', false);
eq('open cash book', p('open cash book').target.href, '/dashboard/accounts/cash-book');
eq('purchase history is not a customer', kind('purchase history') === 'customerBills', false);
eq('sales history is not a customer', kind('sales history') === 'customerBills', false);
eq('customer details is not a medicine', kind('customer details') === 'medicineBatches', false);
eq('gst rate is not a medicine', kind('gst rate') === 'medicineBatches', false);
eq('kal ka udhaar = all dues', kind('kal ka udhaar'), 'customerDues');
eq('yesterday udhaar = all dues', kind('yesterday udhaar'), 'customerDues');
eq('long greeting + question', p('hi can you please tell me how much dolo stock we have'), { kind: 'medicineStock', query: 'dolo' });
eq('bare month = sales', p('this month'), { kind: 'salesPeriod', period: 'month' });
eq('monthly report is not sales', kind('monthly report') === 'salesPeriod', false);
eq('delete bill is the cancel how-to', p('delete bill'), { kind: 'howTo', topic: 'cancelBill' });
eq('cancel invoice', p('cancel invoice'), { kind: 'howTo', topic: 'cancelBill' });
eq('how to cancel bill', p('how to cancel a bill'), { kind: 'howTo', topic: 'cancelBill' });
eq('wrong bill', p('wrong bill made'), { kind: 'howTo', topic: 'cancelBill' });
eq('edit bill', p('edit bill'), { kind: 'howTo', topic: 'editBill' });
eq('cancel bill 42 still shows the bill', p('cancel bill 42'), { kind: 'invoice', id: '42' });
eq('new bill still opens billing', p('new bill').target.href, '/dashboard/billing');
eq('sales alone', kind('sales'), 'todaySales');
eq('order opens orders', p('order').target.href, '/dashboard/orders');
eq('who has to pay', kind('who has to pay'), 'customerDues');
eq('return bill', p('return bill'), { kind: 'howTo', topic: 'saleReturn' });
eq('print bill', p('print bill'), { kind: 'howTo', topic: 'print' });
eq('share bill on whatsapp', p('share bill on whatsapp'), { kind: 'howTo', topic: 'print' });
eq('rahul udhaar still a balance', p('rahul udhaar'), { kind: 'customerBalance', query: 'rahul' });
done();
