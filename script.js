(() => {
    'use strict';

    /* ---------- helpers ---------- */
    const $ = (s, r = document) => r.querySelector(s);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pad = n => String(n).padStart(2, '0');
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const today = () => iso(new Date());
    const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
    const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
    const periodOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const shiftPeriod = (p, n) => { const [y, m] = p.split('-').map(Number); return periodOf(new Date(y, m - 1 + n, 1)); };
    const periodLabel = p => { const [y, m] = p.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); };
    const periodShort = p => { const [y, m] = p.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' }); };
    const dateLabel = s => parseISO(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const ordinal = n => { const v = n % 100; if (v >= 11 && v <= 13) return n + 'th'; return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };
    const sum = a => a.reduce((x, y) => x + y, 0);
    const rd = n => Math.round(n * 100) / 100;
    const uid = p => p + Math.random().toString(36).slice(2, 8);

    const METHODS = { mobile: 'Mobile money', bank: 'Bank transfer', cash: 'Cash' };
    const CURRENCIES = ['USD', 'EUR', 'GBP', 'KES', 'TZS', 'UGX'];
    const ZERO_DEC = new Set(['KES', 'TZS', 'UGX']);

    /* ---------- state ---------- */
    const KEY = 'rentbook.v1';
    function load() { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ } }

    function blank(settings) {
        return {
            v: 1, meta: { sample: false }, seq: 100,
            settings: settings || { property: 'My property', currency: 'USD', graceDays: 5, lateFeePct: 5, mobileMoney: '', bank: '' },
            tenants: [], invoices: [], payments: []
        };
    }

    function seed() {
        const now = new Date(), todayS = iso(now), cur = periodOf(now);
        const db = blank({
            property: 'Jacaranda Court', currency: 'USD', graceDays: 5, lateFeePct: 5,
            mobileMoney: '0700 000 000 (Jacaranda Court)', bank: 'Example Bank, account 0000 0000 00'
        });
        db.meta.sample = true;
        // code per month, oldest first: P paid on time, L paid late with fee, H part-paid, U unpaid, W awaiting confirmation
        const rows = [
            ['Amina Hassan', 'A1', 450, 1, 'PPPPPW'],
            ['Daniel Okoye', 'A2', 520, 1, 'PPLPPU'],
            ['Grace Njoroge', 'B1', 380, 5, 'PPPPPP'],
            ['Samuel Mushi', 'B2', 610, 1, 'PLPLPH'],
            ['Neema Kimaro', 'C1', 700, 20, 'PPPPPU'],
            ['Peter Lwiza', 'C2', 340, 5, 'PPPPUU']
        ];
        rows.forEach((r, i) => db.tenants.push({
            id: 't' + (i + 1), name: r[0], unit: r[1], rent: r[2], dueDay: r[3],
            phone: '0700 000 0' + pad(i + 1), email: r[0].split(' ')[0].toLowerCase() + '@example.com',
            leaseEnd: iso(new Date(now.getFullYear() + 1, (i * 2 + 3) % 12, 28))
        }));
        const mk = ['mobile', 'bank', 'mobile', 'cash'];
        for (let idx = 0; idx < 6; idx++) {
            const period = shiftPeriod(cur, idx - 5);
            rows.forEach((r, ti) => {
                const t = db.tenants[ti];
                const due = `${period}-${pad(r[3])}`;
                const inv = { id: uid('i'), tenantId: t.id, period, amount: r[2], lateFee: 0, waived: false, issued: `${period}-01`, due };
                db.invoices.push(inv);
                const code = r[4][idx];
                const method = mk[(idx + ti) % 4];
                const ref = method === 'cash' ? '' : (method === 'bank' ? 'TRF-' : 'TX') + (4000 + idx * 17 + ti * 31);
                const pay = (amount, date, status) => {
                    if (date > todayS) date = todayS;
                    const p = {
                        id: uid('p'), invoiceId: inv.id, tenantId: t.id, amount, method, ref, date,
                        status: status || 'confirmed', by: status === 'pending' ? 'tenant' : 'landlord', receiptNo: null
                    };
                    if (p.status === 'confirmed') p.receiptNo = `RB-${date.slice(0, 4)}-${String(++db.seq).padStart(4, '0')}`;
                    db.payments.push(p);
                };
                if (code === 'P') pay(r[2], addDays(due, -(idx % 3)));
                if (code === 'L') { inv.lateFee = Math.round(r[2] * 0.05); pay(r[2] + inv.lateFee, addDays(due, 7 + idx % 3)); }
                if (code === 'H') pay(Math.round(r[2] * 0.4), addDays(due, 1));
                if (code === 'W') pay(r[2], due, 'pending');
            });
        }
        return db;
    }

    let S = load() || seed();
    if (!S || !S.settings || !Array.isArray(S.tenants)) S = seed();
    let ui = { role: 'landlord', view: 'dashboard', tenantId: null, invFilter: 'all', invPeriod: 'all' };

    /* ---------- money and ledger logic ---------- */
    const money = n => {
        const c = S.settings.currency, z = ZERO_DEC.has(c), f = z ? 0 : (Number.isInteger(n) ? 0 : 2);
        return new Intl.NumberFormat(undefined, { style: 'currency', currency: c, minimumFractionDigits: f, maximumFractionDigits: f }).format(n);
    };
    const compact = n => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
    const roundMoney = n => ZERO_DEC.has(S.settings.currency) ? Math.round(n) : rd(n);

    const tenById = id => S.tenants.find(t => t.id === id);
    const invById = id => S.invoices.find(i => i.id === id);
    const payById = id => S.payments.find(p => p.id === id);
    const paidOf = inv => sum(S.payments.filter(p => p.invoiceId === inv.id && p.status === 'confirmed').map(p => p.amount));
    const pendingOf = inv => sum(S.payments.filter(p => p.invoiceId === inv.id && p.status === 'pending').map(p => p.amount));
    const totalOf = inv => rd(inv.amount + inv.lateFee);
    const balanceOf = inv => Math.max(0, rd(totalOf(inv) - paidOf(inv)));
    const invRef = inv => `INV-${inv.period.replace('-', '')}-${tenById(inv.tenantId)?.unit ?? ''}`;

    function statusOf(inv) {
        const bal = balanceOf(inv);
        if (bal <= 0) return 'paid';
        if (pendingOf(inv) >= bal) return 'pending';
        if (today() > inv.due) return 'overdue';
        if (paidOf(inv) > 0) return 'part';
        return 'due';
    }

    function applyLateFees() {
        const t = today(), pct = Number(S.settings.lateFeePct) || 0, grace = Number(S.settings.graceDays) || 0;
        let changed = false;
        for (const inv of S.invoices) {
            if (inv.waived || inv.lateFee > 0 || pct <= 0) continue;
            const graceEnd = addDays(inv.due, grace);
            if (t <= graceEnd) continue;
            if (paidOf(inv) >= inv.amount) continue;
            const inTime = sum(S.payments.filter(p => p.invoiceId === inv.id && p.status !== 'rejected' && p.date <= graceEnd).map(p => p.amount));
            if (inTime >= inv.amount) continue;
            inv.lateFee = roundMoney(inv.amount * pct / 100);
            changed = true;
        }
        if (changed) save();
    }

    function nextReceipt(dateStr) { S.seq = (S.seq || 100) + 1; return `RB-${dateStr.slice(0, 4)}-${String(S.seq).padStart(4, '0')}`; }

    function addPayment({ invoice, amount, method, ref, date, status, by }) {
        const p = { id: uid('p'), invoiceId: invoice.id, tenantId: invoice.tenantId, amount: rd(amount), method, ref: ref || '', date, status, by, receiptNo: null };
        if (status === 'confirmed') p.receiptNo = nextReceipt(date);
        S.payments.push(p);
        return p;
    }

    function createInvoice(t, period) {
        const inv = { id: uid('i'), tenantId: t.id, period, amount: t.rent, lateFee: 0, waived: false, issued: today(), due: `${period}-${pad(Math.min(28, Math.max(1, t.dueDay)))}` };
        S.invoices.push(inv);
        return inv;
    }

    /* ---------- UI atoms ---------- */
    const STATUS = {
        paid: ['Paid', 'good'], overdue: ['Overdue', 'bad'], part: ['Part-paid', 'warn'], due: ['Due', 'info'],
        pending: ['Awaiting confirmation', 'warn'], confirmed: ['Confirmed', 'good'], rejected: ['Rejected', 'bad']
    };
    const pill = k => `<span class="pill pill-${STATUS[k][1]}">${STATUS[k][0]}</span>`;
    const who = t => t ? `<div class="who"><strong>${esc(t.name)}</strong><span>Unit ${esc(t.unit)}</span></div>` : '<div class="who"><strong>Removed tenant</strong></div>';

    function field(label, name, o = {}) {
        return `<div class="${o.col || 'col-12'}"><label class="form-label" for="f-${name}">${label}</label>` +
            `<input class="form-control" id="f-${name}" name="${name}" type="${o.type || 'text'}" value="${esc(o.value ?? '')}" ${o.req ? 'required' : ''} ${o.attrs || ''} autocomplete="off">` +
            `${o.help ? `<div class="form-text">${o.help}</div>` : ''}</div>`;
    }
    function sel(label, name, opts, value, o = {}) {
        return `<div class="${o.col || 'col-12'}"><label class="form-label" for="f-${name}">${label}</label>` +
            `<select class="form-select" id="f-${name}" name="${name}" ${o.attrs || ''}>` +
            opts.map(([v, l, a]) => `<option value="${esc(v)}" ${a || ''} ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('') +
            `</select>${o.help ? `<div class="form-text">${o.help}</div>` : ''}</div>`;
    }
    function modalForm({ title, name, body, submit }) {
        return `<form data-form="${name}" novalidate>
    <div class="modal-header"><h2 class="modal-title">${title}</h2><button type="button" class="btn-close" data-close aria-label="Close"></button></div>
    <div class="modal-body"><div class="form-error" role="alert" hidden></div><div class="row g-3">${body}</div></div>
    <div class="modal-footer"><button type="button" class="btn btn-outline-secondary" data-close>Cancel</button><button class="btn btn-primary" type="submit">${submit}</button></div>
  </form>`;
    }
    function simpleModal(title, body, footer) {
        return `<div class="modal-header"><h2 class="modal-title">${title}</h2><button type="button" class="btn-close" data-close aria-label="Close"></button></div>
    <div class="modal-body">${body}</div><div class="modal-footer">${footer}</div>`;
    }
    function formErr(f, msg) { const b = f.querySelector('.form-error'); if (!b) return; b.textContent = msg; b.hidden = false; }

    /* ---------- modal and toast plumbing ---------- */
    let backdropEl = null;
    function showModal(html) {
        $('#modalContent').innerHTML = html;
        const el = $('#appModal');
        if (window.bootstrap) { bootstrap.Modal.getOrCreateInstance(el).show(); return; }
        el.style.display = 'block'; el.classList.add('show');
        if (!backdropEl) { backdropEl = document.createElement('div'); backdropEl.className = 'modal-backdrop fade show'; document.body.appendChild(backdropEl); }
    }
    function hideModal() {
        const el = $('#appModal');
        if (window.bootstrap) { bootstrap.Modal.getOrCreateInstance(el).hide(); return; }
        el.classList.remove('show'); el.style.display = 'none';
        if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    }
    function toast(msg) {
        const el = document.createElement('div');
        el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
        $('#toasts').appendChild(el);
        if (window.bootstrap) {
            el.addEventListener('hidden.bs.toast', () => el.remove());
            new bootstrap.Toast(el, { delay: 3800 }).show();
        } else { el.classList.add('show'); setTimeout(() => el.remove(), 3800); }
    }
    async function copyText(text, src) {
        try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
        catch (e) {
            if (src && src.select) { src.select(); toast('Press Ctrl+C or Cmd+C to copy the selected text'); }
            else toast('Copy is not available here. Select the text and copy it.');
        }
    }

    /* ---------- views ---------- */
    const LANDLORD_VIEWS = [['dashboard', 'Overview'], ['tenants', 'Tenants'], ['invoices', 'Invoices'], ['payments', 'Payments'], ['setup', 'Setup']];
    const TENANT_VIEWS = [['my-rent', 'My rent'], ['my-history', 'Payment history']];

    function topbar(views) {
        const pendingN = S.payments.filter(p => p.status === 'pending').length;
        const tabs = views.map(([k, l]) =>
            `<a class="tab" href="#${k}" ${ui.view === k ? 'aria-current="page"' : ''}>${l}${k === 'payments' && ui.role === 'landlord' && pendingN ? `<span class="tab-count" title="Awaiting confirmation">${pendingN}</span>` : ''}</a>`).join('');
        const picker = ui.role === 'tenant' && S.tenants.length
            ? `<div class="picker"><label for="tenantPick">Viewing as</label><select id="tenantPick" class="form-select form-select-sm">${S.tenants.map(t => `<option value="${t.id}" ${t.id === ui.tenantId ? 'selected' : ''}>${esc(t.name)} (${esc(t.unit)})</option>`).join('')}</select></div>` : '';
        return `<header class="topbar"><div class="shell">
    <div class="topbar-row">
      <a class="brand" href="#${views[0][0]}"><span class="mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></span><span class="brand-name">Rentbook</span><span class="brand-sub">${esc(S.settings.property)}</span></a>
      <div class="seg" role="group" aria-label="View as">
        <button type="button" data-action="role" data-id="landlord" aria-pressed="${ui.role === 'landlord'}">Landlord</button>
        <button type="button" data-action="role" data-id="tenant" aria-pressed="${ui.role === 'tenant'}">Tenant</button>
      </div>
    </div>
    <nav class="navrow" aria-label="Sections"><div class="tabs">${tabs}</div>${picker}</nav>
  </div></header>`;
    }

    function sampleNote() {
        if (!S.meta?.sample || ui.role !== 'landlord') return '';
        return `<div class="sample-note"><span>You are looking at example data for six tenants. Nothing here is real.</span><button class="btn btn-sm btn-outline-secondary" data-action="clear-all">Clear it and start my own</button></div>`;
    }

    function emptyTenants() {
        return `<section class="empty"><h2>Add your first tenant</h2><p>Add a tenant with their rent and due day. Then generate the month's invoice and start recording payments.</p><button class="btn btn-primary" data-action="add-tenant">Add tenant</button></section>`;
    }

    function pageHead(title, lede, actions) {
        return `<div class="page-head"><div><h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}</div>${actions ? `<div class="d-flex gap-2 flex-wrap">${actions}</div>` : ''}</div>`;
    }

    /* Overview */
    function niceMax(v) {
        const mag = Math.pow(10, Math.floor(Math.log10(v))), n = v / mag;
        const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
        return nice * mag;
    }
    function chartSVG(cur) {
        const ps = [0, 1, 2, 3, 4, 5].map(i => shiftPeriod(cur, i - 5));
        const data = ps.map(p => { const inv = S.invoices.filter(i => i.period === p); return { p, billed: sum(inv.map(totalOf)), got: sum(inv.map(paidOf)) }; });
        const max = niceMax(Math.max(1, ...data.map(d => d.billed)));
        const W = 640, H = 250, L = 54, R = 10, T = 12, B = 30, pw = W - L - R, ph = H - T - B;
        const y = v => T + ph - (v / max) * ph;
        let g = '';
        for (let i = 0; i <= 5; i++) {
            const v = max * i / 5, yy = y(v);
            g += `<line class="${i === 0 ? 'axis' : 'grid'}" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end">${compact(v)}</text>`;
        }
        const gw = pw / data.length, bw = Math.min(26, gw * 0.3);
        data.forEach((d, i) => {
            const cx = L + gw * i + gw / 2;
            g += `<rect class="bar-billed" x="${cx - bw - 2}" y="${y(d.billed)}" width="${bw}" height="${Math.max(0, T + ph - y(d.billed))}" rx="3"><title>${periodLabel(d.p)} billed: ${money(d.billed)}</title></rect>`;
            g += `<rect class="bar-got" x="${cx + 2}" y="${y(d.got)}" width="${bw}" height="${Math.max(0, T + ph - y(d.got))}" rx="3"><title>${periodLabel(d.p)} collected: ${money(d.got)}</title></rect>`;
            g += `<text x="${cx}" y="${H - 10}" text-anchor="middle">${periodShort(d.p)}</text>`;
        });
        return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Billed and collected rent for the last six months">${g}</svg>`;
    }

    function vDashboard() {
        if (!S.tenants.length) return pageHead('Overview', '') + emptyTenants();
        const cur = periodOf(new Date());
        const curInv = S.invoices.filter(i => i.period === cur);
        const billed = sum(curInv.map(totalOf)), got = sum(curInv.map(paidOf));
        const open = S.invoices.filter(i => balanceOf(i) > 0);
        const outstanding = sum(open.map(balanceOf));
        const overdue = open.filter(i => statusOf(i) === 'overdue').sort((a, b) => a.due.localeCompare(b.due));
        const overdueAmt = sum(overdue.map(balanceOf));
        const overdueTenants = new Set(overdue.map(i => i.tenantId)).size;
        const pend = S.payments.filter(p => p.status === 'pending');
        const missing = S.tenants.filter(t => !curInv.some(i => i.tenantId === t.id));
        const pct = billed > 0 ? Math.min(100, Math.round(got / billed * 100)) : 0;
        const recent = S.payments.filter(p => p.status === 'confirmed').sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 5);

        const hint = missing.length ? `<div class="hint-banner"><span>${missing.length} ${missing.length === 1 ? 'tenant has' : 'tenants have'} no invoice for ${periodLabel(cur)} yet.</span><button class="btn btn-sm btn-primary" data-action="gen-invoices">Generate invoices</button></div>` : '';

        const pendHtml = pend.length ? `<ul class="list">${pend.map(p => {
            const t = tenById(p.tenantId), inv = invById(p.invoiceId);
            return `<li><div class="item-main"><strong>${esc(t?.name)}</strong> <span class="muted">· ${esc(t?.unit)} · ${inv ? periodLabel(inv.period) : ''}</span>
      <div class="muted small">${METHODS[p.method]} · <span class="mono">${esc(p.ref || 'no reference')}</span> · ${dateLabel(p.date)}</div></div>
      <div class="item-end"><span class="mono">${money(p.amount)}</span>
      <button class="btn btn-sm btn-primary" data-action="confirm-pay" data-id="${p.id}">Confirm</button>
      <button class="btn btn-sm btn-outline-secondary" data-action="reject-pay" data-id="${p.id}">Reject</button></div></li>`;
        }).join('')}</ul>` : `<p class="empty-line">Nothing waiting. Tenant payments will show up here for you to confirm.</p>`;

        const recentHtml = recent.length ? `<ul class="list">${recent.map(p => {
            const t = tenById(p.tenantId);
            return `<li><div class="item-main"><strong>${esc(t?.name)}</strong> <span class="muted">· ${esc(t?.unit)}</span><div class="muted small">${dateLabel(p.date)} · ${METHODS[p.method]}</div></div>
      <div class="item-end"><span class="mono amount-good">${money(p.amount)}</span><button class="btn btn-sm btn-outline-secondary" data-action="receipt" data-id="${p.id}">Receipt</button></div></li>`;
        }).join('')}</ul>` : `<p class="empty-line">No confirmed payments yet.</p>`;

        const overdueHtml = overdue.length ? `<div class="table-responsive"><table class="table"><thead><tr><th>Tenant</th><th>Period</th><th>Days late</th><th class="num">Balance</th><th></th></tr></thead><tbody>${overdue.map(i => {
            const t = tenById(i.tenantId);
            return `<tr><td>${who(t)}</td><td>${periodLabel(i.period)}</td><td>${daysBetween(i.due, today())} days</td>
      <td class="num amount-bad">${money(balanceOf(i))}</td>
      <td><div class="cell-actions"><button class="btn btn-sm btn-primary" data-action="record" data-id="${i.id}">Record payment</button><button class="btn btn-sm btn-outline-secondary" data-action="reminder" data-id="${i.id}">Reminder</button></div></td></tr>`;
        }).join('')}</tbody></table></div>` : `<p class="empty-line">No one is overdue. Nice.</p>`;

        return pageHead('Overview', `${periodLabel(cur)} at ${esc(S.settings.property)}.`, `<button class="btn btn-primary" data-action="record">Record payment</button>`) + hint + `
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Collected this month</div><div class="kpi-value">${money(got)}</div>
      <div class="kpi-sub">${billed ? `of ${money(billed)} billed (${pct}%)` : 'No invoices for this month yet'}</div><div class="meter" style="--pct:${pct}%"></div></div>
    <div class="kpi"><div class="kpi-label">Outstanding</div><div class="kpi-value">${money(outstanding)}</div><div class="kpi-sub">${open.length} open ${open.length === 1 ? 'invoice' : 'invoices'}</div></div>
    <div class="kpi"><div class="kpi-label">Overdue</div><div class="kpi-value ${overdueAmt ? 'bad' : ''}">${money(overdueAmt)}</div><div class="kpi-sub">${overdueTenants} ${overdueTenants === 1 ? 'tenant' : 'tenants'} past the due date</div></div>
    <div class="kpi"><div class="kpi-label">Awaiting confirmation</div><div class="kpi-value">${pend.length}</div><div class="kpi-sub">${pend.length ? money(sum(pend.map(p => p.amount))) + ' logged by tenants' : 'All payments confirmed'}</div></div>
  </div>
  <div class="row g-3">
    <div class="col-lg-7"><section class="panel"><div class="panel-head"><h2>Billed and collected</h2><div class="legend"><span><i style="background:var(--bar-muted)"></i>Billed</span><span><i style="background:var(--accent)"></i>Collected</span></div></div><div class="panel-body">${chartSVG(cur)}</div></section></div>
    <div class="col-lg-5"><section class="panel"><div class="panel-head"><h2>Awaiting your confirmation</h2></div><div class="panel-flush">${pendHtml}</div></section></div>
  </div>
  <div class="row g-3">
    <div class="col-lg-7"><section class="panel"><div class="panel-head"><h2>Overdue invoices</h2></div><div class="panel-flush">${overdueHtml}</div></section></div>
    <div class="col-lg-5"><section class="panel"><div class="panel-head"><h2>Recent payments</h2></div><div class="panel-flush">${recentHtml}</div></section></div>
  </div>`;
    }

    /* Tenants */
    function vTenants() {
        const head = pageHead('Tenants', 'Rent amount, due day and lease details for each unit.', `<button class="btn btn-primary" data-action="add-tenant">Add tenant</button>`);
        if (!S.tenants.length) return head + emptyTenants();
        const rows = S.tenants.map(t => {
            const bal = sum(S.invoices.filter(i => i.tenantId === t.id).map(balanceOf));
            return `<tr><td>${who(t)}</td>
      <td>${esc(t.phone || '')}<div class="muted small">${esc(t.email || '')}</div></td>
      <td class="num">${money(t.rent)}</td><td>${ordinal(t.dueDay)} of month</td>
      <td>${t.leaseEnd ? dateLabel(t.leaseEnd) : '<span class="muted">Not set</span>'}</td>
      <td class="num ${bal ? 'amount-bad' : ''}">${bal ? money(bal) : '<span class="muted">Clear</span>'}</td>
      <td><div class="cell-actions"><button class="btn btn-sm btn-outline-secondary" data-action="edit-tenant" data-id="${t.id}">Edit</button><button class="btn btn-sm btn-outline-danger" data-action="delete-tenant" data-id="${t.id}">Remove</button></div></td></tr>`;
        }).join('');
        return head + `<section class="panel"><div class="table-responsive"><table class="table"><thead><tr><th>Tenant</th><th>Contact</th><th class="num">Rent</th><th>Due</th><th>Lease ends</th><th class="num">Balance</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
    }

    /* Invoices */
    function vInvoices() {
        const periods = [...new Set(S.invoices.map(i => i.period))].sort().reverse();
        const head = pageHead('Invoices', 'One invoice per tenant per month. A late fee is added once the grace period ends.', `<button class="btn btn-primary" data-action="gen-invoices">Generate invoices</button>`);
        if (!S.tenants.length) return head + emptyTenants();
        let list = S.invoices.slice();
        if (ui.invPeriod !== 'all') list = list.filter(i => i.period === ui.invPeriod);
        if (ui.invFilter === 'open') list = list.filter(i => balanceOf(i) > 0);
        if (ui.invFilter === 'overdue') list = list.filter(i => statusOf(i) === 'overdue');
        if (ui.invFilter === 'paid') list = list.filter(i => balanceOf(i) <= 0);
        list.sort((a, b) => b.period.localeCompare(a.period) || (tenById(a.tenantId)?.unit || '').localeCompare(tenById(b.tenantId)?.unit || ''));
        const chips = [['all', 'All'], ['open', 'Open'], ['overdue', 'Overdue'], ['paid', 'Paid']].map(([k, l]) => `<button class="chip" data-action="filter" data-id="${k}" aria-pressed="${ui.invFilter === k}">${l}</button>`).join('');
        const periodSel = `<div class="d-flex align-items-center gap-2"><label class="small muted" for="periodFilter">Month</label><select id="periodFilter" class="form-select form-select-sm" data-filter="invPeriod"><option value="all">All months</option>${periods.map(p => `<option value="${p}" ${ui.invPeriod === p ? 'selected' : ''}>${periodLabel(p)}</option>`).join('')}</select></div>`;
        const rows = list.map(i => {
            const t = tenById(i.tenantId), st = statusOf(i), bal = balanceOf(i);
            return `<tr><td><span class="mono small">${esc(invRef(i))}</span></td><td>${who(t)}</td><td>${periodLabel(i.period)}<div class="muted small">Due ${dateLabel(i.due)}</div></td>
      <td class="num">${money(i.amount)}</td><td class="num">${i.lateFee ? money(i.lateFee) : '<span class="muted">—</span>'}</td>
      <td class="num">${money(paidOf(i))}</td><td class="num ${bal ? 'amount-bad' : ''}">${money(bal)}</td><td>${pill(st)}</td>
      <td><div class="cell-actions">${bal > 0 ? `<button class="btn btn-sm btn-primary" data-action="record" data-id="${i.id}">Record payment</button>` : ''}${i.lateFee > 0 && bal > 0 ? `<button class="btn btn-sm btn-outline-secondary" data-action="waive" data-id="${i.id}">Waive fee</button>` : ''}${st === 'overdue' ? `<button class="btn btn-sm btn-outline-secondary" data-action="reminder" data-id="${i.id}">Reminder</button>` : ''}</div></td></tr>`;
        }).join('');
        return head + `<div class="d-flex justify-content-between align-items-center flex-wrap gap-3"><div class="chip-row">${chips}</div>${periodSel}</div>` +
            `<section class="panel">${list.length ? `<div class="table-responsive"><table class="table"><thead><tr><th>Invoice</th><th>Tenant</th><th>Period</th><th class="num">Rent</th><th class="num">Late fee</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty-line">No invoices match this filter. Use Generate invoices to bill a month.</p>`}</section>`;
    }

    /* Payments */
    function paymentsTable(list, landlord) {
        if (!list.length) return `<p class="empty-line">No payments yet.</p>`;
        const rows = list.map(p => {
            const t = tenById(p.tenantId), inv = invById(p.invoiceId);
            const action = p.status === 'pending' && landlord
                ? `<button class="btn btn-sm btn-primary" data-action="confirm-pay" data-id="${p.id}">Confirm</button><button class="btn btn-sm btn-outline-secondary" data-action="reject-pay" data-id="${p.id}">Reject</button>`
                : p.status === 'confirmed' ? `<button class="btn btn-sm btn-outline-secondary" data-action="receipt" data-id="${p.id}">Receipt</button>` : '';
            return `<tr><td>${dateLabel(p.date)}</td>${landlord ? `<td>${who(t)}</td>` : ''}<td>${inv ? periodLabel(inv.period) : ''}</td>
      <td>${METHODS[p.method]}<div class="muted small mono">${esc(p.ref || 'no reference')}</div></td>
      <td class="num">${money(p.amount)}</td><td>${pill(p.status === 'confirmed' ? 'confirmed' : p.status)}${p.receiptNo ? `<div class="muted small mono">${esc(p.receiptNo)}</div>` : ''}</td>
      <td><div class="cell-actions">${action}</div></td></tr>`;
        }).join('');
        return `<div class="table-responsive"><table class="table"><thead><tr><th>Date</th>${landlord ? '<th>Tenant</th>' : ''}<th>For</th><th>Method</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    function vPayments() {
        const list = S.payments.slice().sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.date.localeCompare(a.date));
        const total = sum(S.payments.filter(p => p.status === 'confirmed').map(p => p.amount));
        return pageHead('Payments', `${S.payments.filter(p => p.status === 'confirmed').length} confirmed payments totalling ${money(total)}. Payments tenants log come first so you can confirm them.`, `<button class="btn btn-primary" data-action="record">Record payment</button>`) +
            `<section class="panel">${paymentsTable(list, true)}</section>`;
    }

    /* Setup */
    function vSetup() {
        const s = S.settings;
        return pageHead('Setup', 'Property details, late fee rules and where tenants should send rent.') + `
  <section class="panel"><div class="panel-body"><form data-form="settings" novalidate>
    <div class="form-error" role="alert" hidden></div>
    <div class="row g-3">
      ${field('Property name', 'property', { value: s.property, col: 'col-md-6', req: true })}
      ${sel('Currency', 'currency', CURRENCIES.map(c => [c, c]), s.currency, { col: 'col-md-6', help: 'Changes how amounts are shown. Existing amounts are not converted.' })}
      ${field('Grace period (days)', 'graceDays', { type: 'number', value: s.graceDays, col: 'col-md-6', attrs: 'min="0" max="60" step="1"', help: 'Days after the due date before a late fee applies.' })}
      ${field('Late fee (% of rent)', 'lateFeePct', { type: 'number', value: s.lateFeePct, col: 'col-md-6', attrs: 'min="0" max="100" step="any"', help: 'Applied once per invoice. Set 0 to turn late fees off.' })}
      ${field('Mobile money number', 'mobileMoney', { value: s.mobileMoney, col: 'col-md-6', help: 'Shown to tenants when they pay.' })}
      ${field('Bank details', 'bank', { value: s.bank, col: 'col-md-6', help: 'Bank name and account, shown to tenants.' })}
    </div>
    <div class="mt-3"><button class="btn btn-primary" type="submit">Save settings</button></div>
  </form></div></section>
  <section class="panel"><div class="panel-head"><h2>Your data</h2></div><div class="panel-body">
    <p class="muted mb-3">Everything is saved in this browser only. It does not sync to other devices and is not visible to your tenants.</p>
    <div class="d-flex gap-2 flex-wrap"><button class="btn btn-outline-secondary" data-action="restore-sample">Restore example data</button><button class="btn btn-outline-danger" data-action="clear-all">Clear all data</button></div>
  </div></section>`;
    }

    /* Tenant portal */
    function tenantEmpty() {
        return pageHead('My rent', '') + `<section class="empty"><h2>No tenants yet</h2><p>Switch to Landlord and add a tenant to see their view here.</p><button class="btn btn-primary" data-action="role" data-id="landlord">Switch to Landlord</button></section>`;
    }
    function methodHint(m) {
        const s = S.settings;
        if (m === 'mobile') return s.mobileMoney ? `Send to <strong>${esc(s.mobileMoney)}</strong>, then enter the transaction ID below.` : 'Your landlord has not set a mobile money number yet.';
        if (m === 'bank') return s.bank ? `Transfer to <strong>${esc(s.bank)}</strong>, then enter the bank reference below.` : 'Your landlord has not set bank details yet.';
        return 'Hand the cash to your landlord and ask them to record it.';
    }
    function vMyRent() {
        const t = tenById(ui.tenantId);
        if (!t) return tenantEmpty();
        const invs = S.invoices.filter(i => i.tenantId === t.id).sort((a, b) => b.period.localeCompare(a.period));
        const openInv = invs.filter(i => balanceOf(i) > 0).sort((a, b) => a.due.localeCompare(b.due));
        const bal = sum(openInv.map(balanceOf));
        const pendAmt = sum(S.payments.filter(p => p.tenantId === t.id && p.status === 'pending').map(p => p.amount));
        const first = openInv[0];
        let sub = 'You are all paid up. Thank you.';
        if (first) sub = statusOf(first) === 'overdue' ? `Overdue since ${dateLabel(first.due)}.` : statusOf(first) === 'pending' ? 'Your payment is waiting for your landlord to confirm it.' : `Next payment due ${dateLabel(first.due)}.`;
        const ref = `${t.unit} ${t.name}`;
        const rows = invs.slice(0, 6).map(i => {
            const st = statusOf(i), b = balanceOf(i);
            return `<li><div class="item-main"><strong>${periodLabel(i.period)}</strong><div class="muted small">Due ${dateLabel(i.due)} · Rent ${money(i.amount)}${i.lateFee ? ` + late fee ${money(i.lateFee)}` : ''}</div></div>
      <div class="item-end">${pill(st)}<span class="mono ${b ? 'amount-bad' : ''}">${money(b)}</span>${b > 0 && st !== 'pending' ? `<button class="btn btn-sm btn-primary" data-action="pay" data-id="${i.id}">Pay</button>` : ''}</div></li>`;
        }).join('');
        return pageHead(`Hello, ${esc(t.name.split(' ')[0])}`, `Unit ${esc(t.unit)} at ${esc(S.settings.property)}. Rent ${money(t.rent)} due on the ${ordinal(t.dueDay)}.`) + `
  <section class="panel balance-hero"><div><div class="kpi-label">Balance due</div><div class="big ${bal ? '' : 'amount-good'}">${money(bal)}</div><p class="muted mt-2">${sub}${pendAmt && first && statusOf(first) !== 'pending' ? ` ${money(pendAmt)} is awaiting confirmation.` : ''}</p></div>
    ${bal > 0 && first && statusOf(first) !== 'pending' ? `<button class="btn btn-primary" data-action="pay" data-id="${first.id}">Pay rent</button>` : ''}</section>
  <section class="panel"><div class="panel-head"><h2>Your invoices</h2></div><div class="panel-flush">${rows ? `<ul class="list">${rows}</ul>` : '<p class="empty-line">No invoices yet. Your landlord will bill you at the start of the month.</p>'}</div></section>
  <section class="panel"><div class="panel-head"><h2>How to pay</h2></div><div class="panel-body">
    <div class="pay-details">
      <div class="pay-detail"><div class="k">Mobile money</div><div class="v">${esc(S.settings.mobileMoney || 'Not set')}</div>${S.settings.mobileMoney ? `<button class="btn btn-sm btn-outline-secondary" data-action="copy" data-text="${esc(S.settings.mobileMoney)}">Copy</button>` : ''}</div>
      <div class="pay-detail"><div class="k">Bank</div><div class="v">${esc(S.settings.bank || 'Not set')}</div>${S.settings.bank ? `<button class="btn btn-sm btn-outline-secondary" data-action="copy" data-text="${esc(S.settings.bank)}">Copy</button>` : ''}</div>
      <div class="pay-detail"><div class="k">Reference to use</div><div class="v">${esc(ref)}</div><button class="btn btn-sm btn-outline-secondary" data-action="copy" data-text="${esc(ref)}">Copy</button></div>
    </div>
    <p class="muted small mt-3">Pay with your mobile money app or bank, then press Pay rent and enter the transaction ID. Your landlord confirms it and you get a receipt.</p>
  </div></section>`;
    }
    function vMyHistory() {
        const t = tenById(ui.tenantId);
        if (!t) return tenantEmpty();
        const list = S.payments.filter(p => p.tenantId === t.id).sort((a, b) => b.date.localeCompare(a.date));
        return pageHead('Payment history', `Payments for unit ${esc(t.unit)}. Receipts appear once your landlord confirms a payment.`) + `<section class="panel">${paymentsTable(list, false)}</section>`;
    }

    function viewHtml() {
        switch (ui.view) {
            case 'dashboard': return vDashboard();
            case 'tenants': return vTenants();
            case 'invoices': return vInvoices();
            case 'payments': return vPayments();
            case 'setup': return vSetup();
            case 'my-rent': return vMyRent();
            case 'my-history': return vMyHistory();
            default: return '';
        }
    }

    function ensureTenant() { if (!tenById(ui.tenantId)) ui.tenantId = S.tenants[0]?.id ?? null; }

    function render() {
        applyLateFees();
        ensureTenant();
        const views = ui.role === 'landlord' ? LANDLORD_VIEWS : TENANT_VIEWS;
        if (!views.some(v => v[0] === ui.view)) ui.view = views[0][0];
        $('#app').innerHTML = topbar(views) +
            `<main class="shell main" id="main">${sampleNote()}${viewHtml()}<p class="foot">Rentbook keeps the record of who owes and who has paid. It does not move money: tenants pay by mobile money or bank and log the reference here for the landlord to confirm.</p></main>`;
    }

    /* ---------- modals ---------- */
    function openTenantForm(id) {
        const t = id ? tenById(id) : null;
        showModal(modalForm({
            title: t ? 'Edit tenant' : 'Add tenant', name: 'tenant', submit: t ? 'Save changes' : 'Add tenant', body:
                `<input type="hidden" name="id" value="${esc(t?.id || '')}">` +
                field('Full name', 'name', { value: t?.name, req: true, col: 'col-md-8' }) +
                field('Unit', 'unit', { value: t?.unit, req: true, col: 'col-md-4', attrs: 'maxlength="12"' }) +
                field('Monthly rent', 'rent', { type: 'number', value: t?.rent ?? '', req: true, col: 'col-md-6', attrs: 'min="0" step="any" inputmode="decimal"' }) +
                field('Due day of month', 'dueDay', { type: 'number', value: t?.dueDay ?? 1, req: true, col: 'col-md-6', attrs: 'min="1" max="28" step="1"', help: 'Between 1 and 28.' }) +
                field('Phone', 'phone', { value: t?.phone, col: 'col-md-6' }) +
                field('Email', 'email', { type: 'email', value: t?.email, col: 'col-md-6' }) +
                field('Lease ends', 'leaseEnd', { type: 'date', value: t?.leaseEnd, col: 'col-md-6' })
        }));
    }

    function openRecord(invId) {
        const open = S.invoices.filter(i => balanceOf(i) > 0).sort((a, b) => a.due.localeCompare(b.due));
        if (!open.length) { toast('There are no open invoices to record a payment against.'); return; }
        const pre = open.find(i => i.id === invId) || open[0];
        showModal(modalForm({
            title: 'Record a payment', name: 'record', submit: 'Record payment', body:
                sel('Invoice', 'invoiceId', open.map(i => { const t = tenById(i.tenantId); return [i.id, `${t?.unit} · ${t?.name} · ${periodLabel(i.period)} · ${money(balanceOf(i))} due`, `data-balance="${balanceOf(i)}"`]; }), pre.id, { attrs: 'data-balance-select' }) +
                field('Amount', 'amount', { type: 'number', value: balanceOf(pre), col: 'col-6', req: true, attrs: 'min="0" step="any" inputmode="decimal"' }) +
                field('Date received', 'date', { type: 'date', value: today(), col: 'col-6', req: true }) +
                sel('Method', 'method', Object.entries(METHODS), 'mobile', { col: 'col-6' }) +
                field('Reference', 'ref', { col: 'col-6', help: 'Transaction or bank reference. Optional for cash.' })
        }));
    }

    function openPay(invId) {
        const t = tenById(ui.tenantId);
        const open = S.invoices.filter(i => i.tenantId === t.id && balanceOf(i) > 0 && statusOf(i) !== 'pending').sort((a, b) => a.due.localeCompare(b.due));
        if (!open.length) { toast('You have nothing to pay right now.'); return; }
        const pre = open.find(i => i.id === invId) || open[0];
        showModal(modalForm({
            title: 'Pay rent', name: 'pay', submit: 'Send for confirmation', body:
                sel('Invoice', 'invoiceId', open.map(i => [i.id, `${periodLabel(i.period)} · ${money(balanceOf(i))} due`, `data-balance="${balanceOf(i)}"`]), pre.id, { attrs: 'data-balance-select' }) +
                sel('Paid with', 'method', [['mobile', 'Mobile money'], ['bank', 'Bank transfer']], 'mobile', { col: 'col-6', attrs: 'data-method-select' }) +
                field('Amount', 'amount', { type: 'number', value: balanceOf(pre), col: 'col-6', req: true, attrs: 'min="0" step="any" inputmode="decimal"' }) +
                `<div class="col-12"><div class="input-note" id="methodHint">${methodHint('mobile')}</div></div>` +
                field('Transaction ID or reference', 'ref', { col: 'col-md-8', req: true, help: 'The code from your confirmation message.' }) +
                field('Date paid', 'date', { type: 'date', value: today(), col: 'col-md-4', req: true })
        }));
    }

    function receiptText(p) {
        const t = tenById(p.tenantId), inv = invById(p.invoiceId);
        return [`${S.settings.property} · Rent receipt`, `Receipt no: ${p.receiptNo}`, `Date: ${dateLabel(p.date)}`, `Received from: ${t?.name} (unit ${t?.unit})`,
        `For: Rent, ${inv ? periodLabel(inv.period) : ''}`, `Method: ${METHODS[p.method]}${p.ref ? ' · ' + p.ref : ''}`, `Amount: ${money(p.amount)}`,
        inv ? `Invoice balance: ${money(balanceOf(inv))}` : ''].filter(Boolean).join('\n');
    }
    function receiptView(p) {
        const t = tenById(p.tenantId), inv = invById(p.invoiceId), bal = inv ? balanceOf(inv) : 0;
        return simpleModal('Receipt', `<div class="receipt-wrap">
      <div class="rc rc-top"><div class="rc-eyebrow"><span>Rent receipt</span><span class="rc-no">${esc(p.receiptNo)}</span></div>
        <div class="rc-prop">${esc(S.settings.property)}</div>
        <div class="rc-eyebrow" style="margin-bottom:6px"><span>Amount received</span></div><div class="rc-amount">${money(p.amount)}</div></div>
      <div class="rc rc-bottom"><dl>
        <dt>From</dt><dd>${esc(t?.name)}</dd><dt>Unit</dt><dd>${esc(t?.unit)}</dd>
        <dt>For</dt><dd>Rent, ${inv ? periodLabel(inv.period) : ''}</dd><dt>Method</dt><dd>${METHODS[p.method]}</dd>
        <dt>Reference</dt><dd class="mono">${esc(p.ref || '—')}</dd><dt>Date</dt><dd>${dateLabel(p.date)}</dd>
        <dt>Invoice balance</dt><dd class="mono">${bal > 0 ? money(bal) : 'Paid in full'}</dd></dl></div></div>`,
            `<button class="btn btn-outline-secondary" data-action="copy-receipt" data-id="${p.id}">Copy receipt text</button><button class="btn btn-primary" data-close>Done</button>`);
    }

    function reminderText(inv) {
        const t = tenById(inv.tenantId), s = S.settings, first = (t?.name || '').split(' ')[0];
        const how = s.mobileMoney ? ` You can pay by mobile money to ${s.mobileMoney}${s.bank ? ' or by bank transfer to ' + s.bank : ''}.` : (s.bank ? ` You can pay by bank transfer to ${s.bank}.` : '');
        return `Hello ${first}, this is a reminder that rent for ${periodLabel(inv.period)} (unit ${t?.unit}) was due on ${dateLabel(inv.due)}. The balance is ${money(balanceOf(inv))}${inv.lateFee ? `, including a late fee of ${money(inv.lateFee)}` : ''}.${how} Please send me the reference once paid. Thank you. ${s.property}`;
    }

    function openGenerate() {
        if (!S.tenants.length) { toast('Add a tenant first.'); return; }
        const cur = periodOf(new Date());
        const opts = [-2, -1, 0, 1].map(n => { const p = shiftPeriod(cur, n); return [p, periodLabel(p) + (n === 0 ? ' (this month)' : '')]; });
        showModal(modalForm({
            title: 'Generate invoices', name: 'generate', submit: 'Generate', body:
                sel('Month', 'period', opts, cur, { help: 'Creates an invoice for every tenant who does not have one for that month. Existing invoices are left alone.' })
        }));
    }

    function confirmModal({ title, text, label, action, id, danger }) {
        showModal(simpleModal(title, `<p>${text}</p>`,
            `<button class="btn btn-outline-secondary" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="${action}" data-id="${id || ''}">${label}</button>`));
    }

    /* ---------- actions ---------- */
    function setHash() { if (location.hash !== '#' + ui.view) location.hash = ui.view; }

    const ACTIONS = {
        role(id) { ui.role = id; ui.view = (id === 'landlord' ? LANDLORD_VIEWS : TENANT_VIEWS)[0][0]; ensureTenant(); setHash(); render(); },
        filter(id) { ui.invFilter = id; render(); },
        'add-tenant'() { openTenantForm(); },
        'edit-tenant'(id) { openTenantForm(id); },
        'delete-tenant'(id) {
            const t = tenById(id); if (!t) return;
            const n = S.invoices.filter(i => i.tenantId === id).length;
            confirmModal({
                title: 'Remove tenant', danger: true, label: 'Remove tenant', action: 'do-delete-tenant', id,
                text: `Remove <strong>${esc(t.name)}</strong> (unit ${esc(t.unit)})? Their ${n} ${n === 1 ? 'invoice' : 'invoices'} and payment records will be deleted too. This cannot be undone.`
            });
        },
        'do-delete-tenant'(id) {
            S.tenants = S.tenants.filter(t => t.id !== id);
            S.invoices = S.invoices.filter(i => i.tenantId !== id);
            S.payments = S.payments.filter(p => p.tenantId !== id);
            save(); hideModal(); render(); toast('Tenant removed');
        },
        'gen-invoices'() { openGenerate(); },
        record(id) { openRecord(id); },
        pay(id) { openPay(id); },
        'confirm-pay'(id) {
            const p = payById(id); if (!p || p.status !== 'pending') return;
            p.status = 'confirmed'; p.receiptNo = nextReceipt(p.date); save(); render(); toast(`Payment confirmed. Receipt ${p.receiptNo}`);
        },
        'reject-pay'(id) {
            const p = payById(id); if (!p || p.status !== 'pending') return;
            p.status = 'rejected'; save(); render(); toast('Payment rejected. The tenant can log it again.');
        },
        receipt(id) { const p = payById(id); if (p && p.receiptNo) showModal(receiptView(p)); },
        'copy-receipt'(id) { const p = payById(id); if (p) copyText(receiptText(p)); },
        waive(id) { const inv = invById(id); if (!inv) return; inv.lateFee = 0; inv.waived = true; save(); render(); toast('Late fee waived'); },
        reminder(id) {
            const inv = invById(id); if (!inv) return;
            showModal(simpleModal('Payment reminder',
                `<p class="muted mb-3">Rentbook does not send messages. Copy this and send it by SMS or WhatsApp.</p><label class="form-label" for="reminderText">Message</label><textarea class="form-control" id="reminderText" readonly>${esc(reminderText(inv))}</textarea>`,
                `<button class="btn btn-outline-secondary" data-close>Close</button><button class="btn btn-primary" data-action="copy-reminder">Copy message</button>`));
        },
        'copy-reminder'() { const ta = $('#reminderText'); if (ta) copyText(ta.value, ta); },
        copy(id, el) { copyText(el.dataset.text || ''); },
        'clear-all'() { confirmModal({ title: 'Clear all data', danger: true, label: 'Clear everything', action: 'do-clear', text: 'Delete every tenant, invoice and payment in this browser? Your settings stay. This cannot be undone.' }); },
        'do-clear'() { const settings = S.settings; if (S.meta?.sample) settings.property = 'My property'; S = blank(settings); save(); hideModal(); ui.view = 'dashboard'; render(); toast('Cleared. Add your first tenant to begin.'); },
        'restore-sample'() { confirmModal({ title: 'Restore example data', label: 'Replace with examples', action: 'do-restore', text: 'This replaces everything in this browser with the example property and six example tenants.' }); },
        'do-restore'() { S = seed(); save(); hideModal(); render(); toast('Example data restored'); }
    };

    const FORMS = {
        tenant(f, fd) {
            const name = String(fd.get('name') || '').trim(), unit = String(fd.get('unit') || '').trim();
            const rent = parseFloat(fd.get('rent')), dueDay = parseInt(fd.get('dueDay'), 10), id = fd.get('id');
            if (!name) return formErr(f, 'Enter the tenant\'s name.');
            if (!unit) return formErr(f, 'Enter the unit or house number.');
            if (S.tenants.some(t => t.unit.toLowerCase() === unit.toLowerCase() && t.id !== id)) return formErr(f, `Unit ${unit} already has a tenant.`);
            if (!(rent > 0)) return formErr(f, 'Enter a monthly rent greater than zero.');
            if (!(dueDay >= 1 && dueDay <= 28)) return formErr(f, 'The due day must be between 1 and 28.');
            const data = { name, unit, rent: rd(rent), dueDay, phone: String(fd.get('phone') || '').trim(), email: String(fd.get('email') || '').trim(), leaseEnd: String(fd.get('leaseEnd') || '') };
            if (id) Object.assign(tenById(id), data); else S.tenants.push({ id: uid('t'), ...data });
            save(); hideModal(); render(); toast(id ? 'Tenant updated' : 'Tenant added');
        },
        record(f, fd) {
            const inv = invById(fd.get('invoiceId')), amount = parseFloat(fd.get('amount')), date = fd.get('date'), method = fd.get('method');
            if (!inv) return formErr(f, 'Choose an invoice.');
            if (!(amount > 0)) return formErr(f, 'Enter an amount greater than zero.');
            if (amount > balanceOf(inv) + 0.001) return formErr(f, `The most you can record against this invoice is ${money(balanceOf(inv))}.`);
            if (!date) return formErr(f, 'Choose the date the payment was received.');
            if (method !== 'cash' && !String(fd.get('ref') || '').trim()) return formErr(f, 'Enter the transaction or bank reference, or choose Cash.');
            const p = addPayment({ invoice: inv, amount, method, ref: String(fd.get('ref') || '').trim(), date, status: 'confirmed', by: 'landlord' });
            save(); render(); showModal(receiptView(p)); toast(`Payment recorded. Receipt ${p.receiptNo}`);
        },
        pay(f, fd) {
            const inv = invById(fd.get('invoiceId')), amount = parseFloat(fd.get('amount')), date = fd.get('date'), ref = String(fd.get('ref') || '').trim();
            if (!inv) return formErr(f, 'Choose an invoice.');
            if (!(amount > 0)) return formErr(f, 'Enter the amount you paid.');
            if (amount > balanceOf(inv) + 0.001) return formErr(f, `This invoice has ${money(balanceOf(inv))} left to pay.`);
            if (!ref) return formErr(f, 'Enter the transaction ID or bank reference so your landlord can match the payment.');
            if (!date) return formErr(f, 'Choose the date you paid.');
            addPayment({ invoice: inv, amount, method: fd.get('method'), ref, date, status: 'pending', by: 'tenant' });
            save(); render();
            showModal(simpleModal('Payment sent', `<p>Your payment of <strong>${money(amount)}</strong> is waiting for your landlord to confirm it. You will see the receipt in Payment history once they do.</p>`, `<button class="btn btn-primary" data-close>Done</button>`));
        },
        generate(f, fd) {
            const period = fd.get('period'); let n = 0;
            S.tenants.forEach(t => { if (!S.invoices.some(i => i.tenantId === t.id && i.period === period)) { createInvoice(t, period); n++; } });
            save(); hideModal(); render(); toast(n ? `${n} ${n === 1 ? 'invoice' : 'invoices'} created for ${periodLabel(period)}` : `Every tenant already has an invoice for ${periodLabel(period)}`);
        },
        settings(f, fd) {
            const property = String(fd.get('property') || '').trim(), grace = parseInt(fd.get('graceDays'), 10), fee = parseFloat(fd.get('lateFeePct'));
            if (!property) return formErr(f, 'Enter a property name.');
            if (!(grace >= 0 && grace <= 60)) return formErr(f, 'The grace period must be between 0 and 60 days.');
            if (!(fee >= 0 && fee <= 100)) return formErr(f, 'The late fee must be between 0 and 100 percent.');
            Object.assign(S.settings, { property, currency: fd.get('currency'), graceDays: grace, lateFeePct: fee, mobileMoney: String(fd.get('mobileMoney') || '').trim(), bank: String(fd.get('bank') || '').trim() });
            save(); render(); toast('Settings saved');
        }
    };

    /* ---------- events ---------- */
    document.addEventListener('click', e => {
        const el = e.target.closest('[data-action],[data-close]');
        if (!el) return;
        if (el.hasAttribute('data-close')) { hideModal(); return; }
        const fn = ACTIONS[el.dataset.action];
        if (fn) fn(el.dataset.id, el);
    });
    document.addEventListener('submit', e => {
        const f = e.target.closest('form[data-form]');
        if (!f) return;
        e.preventDefault();
        const fn = FORMS[f.dataset.form];
        if (fn) fn(f, new FormData(f));
    });
    document.addEventListener('change', e => {
        const t = e.target;
        if (t.matches('#tenantPick')) { ui.tenantId = t.value; render(); }
        else if (t.matches('[data-filter]')) { ui[t.dataset.filter] = t.value; render(); }
        else if (t.matches('[data-balance-select]')) {
            const amt = t.closest('form')?.querySelector('[name="amount"]'), o = t.selectedOptions[0];
            if (amt && o) amt.value = o.dataset.balance;
        } else if (t.matches('[data-method-select]')) {
            const h = $('#methodHint'); if (h) h.innerHTML = methodHint(t.value);
        }
    });
    function readHash() {
        const h = location.hash.slice(1);
        if (LANDLORD_VIEWS.some(v => v[0] === h)) { ui.role = 'landlord'; ui.view = h; }
        else if (TENANT_VIEWS.some(v => v[0] === h)) { ui.role = 'tenant'; ui.view = h; }
    }
    window.addEventListener('hashchange', () => { readHash(); render(); });

    readHash();
    render();
})();