import { createClient } from '@supabase/supabase-js';
import './style.css';
import {buildTransactionDocument, receiptMarkup, printTransactionDocument, transactionPdf, downloadTransactionPdf, shareTransactionPdf} from './receipt.js';
import { signInWithIdentifier } from './auth-identifier.js';
import { duplicateCustomerIds, financialCustomerIds, duplicatePaymentIds } from './customer-cleanup.js';
import { paymentMonths, paymentsInPeriod, paymentPeriodOptions, visiblePayments, readPaymentHistory } from './payment-period.js';
import { downloadCustomerTemplate, exportCustomerData, readCustomerFile, validateCustomerRows } from './customer-transfer.js';

const cfg = {
  url: import.meta.env.VITE_SUPABASE_URL || 'https://ypekuhwyjvyyzvedncqh.supabase.co',
  key: import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_lW5aaP9gPZh8flBAB4Hvug_Z_sC46yq'
};
// Keep password-recovery links working even when Supabase redirects to the site root.
const incomingAuthHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
if (['recovery', 'magiclink', 'signup'].includes(incomingAuthHash.get('type')) && incomingAuthHash.has('access_token')) {
  const recoveryMode = incomingAuthHash.get('type') === 'recovery' ? 'email-reset' : 'verify-email';
  window.location.replace('/recovery.html?mode=' + recoveryMode + window.location.hash);
}
const supabase = cfg.url && cfg.key ? createClient(cfg.url, cfg.key) : null;
const app = document.querySelector('#app');
const money = n => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n || 0));
const dateFmt = d => d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${String(d).slice(0,10)}T00:00:00`)) : '—';
const monthFmt = d => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(`${String(d).slice(0,7)}-01T00:00:00`));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = new Date().toISOString().slice(0,10);
const periodNow = `${today.slice(0,7)}-01`;
const state = { user: null, profile: null, page: 'dashboard', customers: [], packages: [], invoices: [], payments: [], templates: [], search: '', modal: null, theme: localStorage.getItem('wifi-theme') || 'light', loading: false, period: periodNow, authChecked: false };
state.importDraft=null;
state.selectedCustomers=new Set();state.duplicatesOnly=false;
state.selectedPayments=new Set();state.paymentDuplicatesOnly=false;state.paymentPeriod='current';
document.documentElement.dataset.theme = state.theme;

const brand = `<span class="brand-mark"><img src="/bantu-beres-icon.svg" alt="Logo Bantu Beres" width="46" height="52" /></span>`;
const nav = [ ['dashboard','Ringkasan','▦'], ['customers','Pelanggan','♙'], ['packages','Paket internet','◉'], ['invoices','Tagihan','▤'], ['payments','Pembayaran','↗'], ['messages','Pesan WhatsApp','◌'] ];

function toast(message, kind='success') { const el=document.createElement('div'); el.className=`toast ${kind}`; el.textContent=message; document.body.append(el); setTimeout(()=>el.remove(),3200); }
function initials(name='Bantu Beres') { return name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase(); }
function loadingView() { return `<main class="loading-screen"><div class="spinner"></div><p>Menyiapkan ruang kerja WiFi Pro…</p></main>`; }
function authView() {
  if (!supabase) return `<main class="auth-layout"><section class="auth-art"><div class="auth-brand">${brand}<div><b>Bantu Beres</b><span>WiFi Pro</span></div></div><div class="art-copy"><span class="eyebrow">OPERASIONAL WIFI DALAM SATU TEMPAT</span><h1>Pelanggan terdata.<br><span>Tagihan terkendali.</span></h1><p>Rapikan layanan internet Anda: dari data pelanggan sampai pesan pengingat, semua lebih mudah dipantau.</p><div class="art-chips"><span>Data pelanggan</span><span>Tagihan bulanan</span><span>Pesan WhatsApp</span></div></div><div class="art-bottom">Bantu Beres WiFi Pro <span>•</span> Kelola usaha dengan lebih ringan</div></section><section class="auth-side"><button type="button" class="icon-button theme-toggle auth-theme-toggle" title="Ganti tema" aria-label="Ganti tema">${state.theme==='light'?'☾':'☼'}</button><div class="auth-mobile-brand">${brand}<b>Bantu Beres WiFi Pro</b></div><div class="auth-card"><span class="eyebrow">MULAI DARI SINI</span><h2>Hubungkan database</h2><p>Konfigurasi Supabase belum terpasang. Tambahkan URL dan publishable key sebagai environment variable Vercel.</p><div class="setup-note"><b>Environment variables</b><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><span>Setelah ditambahkan, build ulang aplikasi.</span></div></div><footer>© ${new Date().getFullYear()} Bantu Beres</footer></section></main>`;
  return `<main class="auth-layout"><section class="auth-art"><div class="auth-brand">${brand}<div><b>Bantu Beres</b><span>WiFi Pro</span></div></div><div class="art-copy"><span class="eyebrow">OPERASIONAL WIFI DALAM SATU TEMPAT</span><h1>Pelanggan terdata.<br><span>Tagihan terkendali.</span></h1><p>Rapikan layanan internet Anda: dari data pelanggan sampai pesan pengingat, semua lebih mudah dipantau.</p><div class="art-chips"><span>Data pelanggan</span><span>Tagihan bulanan</span><span>Pesan WhatsApp</span></div></div><div class="art-bottom">Bantu Beres WiFi Pro <span>•</span> Kelola usaha dengan lebih ringan</div></section><section class="auth-side"><button type="button" class="icon-button theme-toggle auth-theme-toggle" title="Ganti tema" aria-label="Ganti tema">${state.theme==='light'?'☾':'☼'}</button><div class="auth-mobile-brand">${brand}<b>Bantu Beres WiFi Pro</b></div><div class="auth-card"><span class="eyebrow">SELAMAT DATANG</span><h2 id="auth-title">Masuk ke akun</h2><p id="auth-desc">Kelola layanan WiFi Anda dengan lebih rapi.</p><form id="auth-form"><label><span id="auth-id-label">Username atau email</span><input type="text" name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]{3,32}" title="Gunakan 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung." placeholder="contoh: kepsek" autocomplete="username"></label><small class="field-note" id="auth-id-hint">Masuk menggunakan username atau email yang sudah ditautkan ke akun.</small><label>Kata sandi<input type="password" name="password" required minlength="6" placeholder="Minimal 6 karakter" autocomplete="current-password"></label><div class="auth-extra" id="signup-extra" hidden><label>Nama usaha<input name="business" placeholder="Contoh: WiFi Berkah"></label><label>Nama pemilik<input name="owner" placeholder="Nama Anda"></label></div><button class="btn primary full" id="auth-submit">Masuk</button></form><div class="auth-switch"><span id="auth-switch-text">Belum punya akun?</span> <button type="button" class="text-button" id="auth-switch">Daftar sekarang</button></div><p style="margin-top:12px;text-align:center"><a href="/recovery.html" style="color:inherit;text-decoration:underline">Lupa password?</a></p><div class="secure-note"><span>●</span> Data usaha Anda terlindungi per akun</div></div><footer>© ${new Date().getFullYear()} Bantu Beres</footer></section></main>`;
}

function releaseNotice(){
 if(!state.user||localStorage.getItem('wifi-payment-edit-v2:'+state.user.id)==='read')return '';
 return '<section class="release-notice"><span class="release-symbol">✦</span><div><strong>Fitur Baru: Edit &amp; Hapus Pembayaran</strong><p>Perbaiki transaksi pembayaran, temukan kemungkinan dobel, atau hapus beberapa transaksi sekaligus. Status tagihan otomatis menyesuaikan.</p></div><button type="button" class="btn secondary small" data-action="show-release">Lihat fitur</button><button type="button" class="icon-button" data-action="close-release" aria-label="Tutup pengumuman">×</button></section>';
}
function statusPill(status) { const map={active:['Aktif','green'],isolated:['Terisolir','amber'],inactive:['Nonaktif','gray'],paid:['Lunas','green'],unpaid:['Belum bayar','red'],partial:['Sebagian','amber']}; const [label,color]=map[status]||[status,'gray']; return `<span class="pill ${color}">${label}</span>`; }
function shell() {
  const activeCustomers=state.customers.filter(c=>c.status==='active').length;
  const unpaid=state.invoices.filter(i=>i.status!=='paid');
  const currentPayments=state.payments.filter(p=>String(p.paid_at).slice(0,7)===today.slice(0,7)).reduce((a,p)=>a+Number(p.amount),0);
  return `<div class="app-shell"><aside class="sidebar"><div class="side-brand">${brand}<div><b>Bantu Beres</b><span>WiFi Pro</span></div></div><div class="workspace-card"><span class="workspace-icon">${initials(state.profile?.business_name)}</span><div><b>${esc(state.profile?.business_name||'WiFi Saya')}</b><span>Ruang kerja</span></div><span class="chevron">⌄</span></div><span class="nav-caption">MENU UTAMA</span><nav class="side-nav">${nav.map(([id,label,icon])=>`<button class="nav-item ${state.page===id?'selected':''}" data-page="${id}"><span class="nav-icon">${icon}</span><span>${label}</span>${id==='invoices'&&unpaid.length?`<small>${unpaid.length}</small>`:''}</button>`).join('')}</nav><div class="side-bottom"><button class="nav-item ${state.page==='settings'?'selected':''}" data-page="settings"><span class="nav-icon">⚙</span><span>Pengaturan</span></button><div class="side-help"><div class="help-icon">?</div><b>Perlu bantuan?</b><span>Panduan WiFi Pro</span><button data-page="guide">Lihat panduan <span>→</span></button></div><div class="user-card"><span class="avatar">${initials(state.profile?.owner_name||state.user.email)}</span><div class="user-meta"><b>${esc(state.profile?.owner_name||'Pemilik')}</b><span>${esc(state.user.user_metadata?.username||state.user.email)}</span></div><button class="icon-button logout" title="Keluar" aria-label="Keluar">↪</button></div></div></aside><div class="main-column"><header class="topbar"><button class="icon-button mobile-menu" aria-label="Buka menu">☰</button><div class="breadcrumbs">Bantu Beres <span>/</span> <b>${nav.find(n=>n[0]===state.page)?.[1]|| (state.page==='guide'?'Panduan':'Pengaturan')}</b></div><div class="top-actions"><button type="button" class="icon-button" data-action="show-release" title="Pengumuman fitur" aria-label="Pengumuman fitur">♧</button><span class="today-label">${new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long'}).format(new Date())}</span><button class="icon-button theme-toggle" title="Ganti tema">${state.theme==='light'?'☾':'☼'}</button><button class="help-top" data-page="guide">Panduan</button></div></header><main class="content">${releaseNotice()}${pageContent()}</main></div><nav class="mobile-nav">${nav.filter(n=>['dashboard','customers','invoices','payments','messages'].includes(n[0])).map(([id,label,icon])=>`<button class="${state.page===id?'selected':''}" data-page="${id}"><span>${icon}</span><small>${label==='Pelanggan'?'Data':label==='Pembayaran'?'Bayar':label==='Pesan WhatsApp'?'Pesan':label==='Ringkasan'?'Beranda':'Tagihan'}</small></button>`).join('')}<button data-page="settings" class="${state.page==='settings'?'selected':''}"><span>⚙</span><small>Pengaturan</small></button></nav></div>${state.modal?modalView():''}`;
}
function pageHead(kicker,title,description,action='') { return `<div class="page-head"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`; }
function pageContent() {
 if(state.page==='dashboard') return dashboard();
 if(state.page==='customers') return customerPage();
 if(state.page==='packages') return packagePage();
 if(state.page==='invoices') return invoicePage();
 if(state.page==='payments') return paymentsPage();
 if(state.page==='messages') return messagePage();
 if(state.page==='settings') return settingsPage();
 if(state.page==='guide') return guidePage();
 return dashboard();
}
function dashboard() {
 const activeCustomers=state.customers.filter(c=>c.status==='active').length;
 const currentPayments=state.payments.filter(p=>String(p.paid_at).slice(0,7)===today.slice(0,7)).reduce((sum,p)=>sum+Number(p.amount),0);
 const open=state.invoices.filter(i=>i.status!=='paid').reduce((s,i)=>s+Number(i.amount),0);
 const late=state.invoices.filter(i=>i.status!=='paid'&&i.due_date<today).length;
 const latest=[...state.payments].sort((a,b)=>new Date(b.paid_at)-new Date(a.paid_at)).slice(0,5);
 const due=state.invoices.filter(i=>i.status!=='paid').sort((a,b)=>a.due_date.localeCompare(b.due_date)).slice(0,5);
 return `${pageHead('RINGKASAN USAHA',`Halo, ${esc((state.profile?.owner_name||'Teman').split(' ')[0])} 👋`,`Ini ringkasan layanan WiFi Anda hari ini.`,`<button class="btn primary" data-action="generate-invoices">＋ Buat tagihan bulanan</button>`)}<div class="welcome-strip"><div class="welcome-mark">${brand}</div><div><b>${esc(state.profile?.business_name||'WiFi Saya')}</b><span>Pantau pelanggan, pembayaran, dan layanan dari satu tempat.</span></div><button class="text-button" data-page="settings">Atur profil usaha →</button></div><section class="stats-grid"><article class="stat-card"><div class="stat-top"><span>Total pelanggan aktif</span><span class="stat-icon purple">♙</span></div><strong>${activeCustomers}</strong><small>dari ${state.customers.length} pelanggan terdata</small></article><article class="stat-card"><div class="stat-top"><span>Pemasukan bulan ini</span><span class="stat-icon blue">↗</span></div><strong>${money(currentPayments)}</strong><small>Pembayaran tercatat bulan ini</small></article><article class="stat-card"><div class="stat-top"><span>Tagihan belum lunas</span><span class="stat-icon amber">▤</span></div><strong>${money(open)}</strong><small>${state.invoices.filter(i=>i.status!=='paid').length} tagihan menunggu pembayaran</small></article><article class="stat-card"><div class="stat-top"><span>Tagihan terlambat</span><span class="stat-icon red">◷</span></div><strong>${late}</strong><small>Perlu tindak lanjut pelanggan</small></article></section><div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h2>Tagihan perlu ditindaklanjuti</h2><p>Prioritaskan tagihan yang jatuh tempo lebih dulu.</p></div><button class="text-button" data-page="invoices">Semua tagihan →</button></div>${due.length?`<div class="table-wrap"><table><thead><tr><th>Pelanggan</th><th>Jatuh tempo</th><th>Jumlah</th><th>Status</th><th></th></tr></thead><tbody>${due.map(i=>{const c=state.customers.find(x=>x.id===i.customer_id);return `<tr><td><b>${esc(c?.full_name||'Pelanggan')}</b><small>${esc(c?.phone||'')}</small></td><td>${dateFmt(i.due_date)}</td><td>${money(i.amount)}</td><td>${statusPill(i.status)}</td><td><button class="mini-action" data-message-invoice="${i.id}" title="Kirim pengingat WhatsApp">↗</button></td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty-state"><span class="empty-icon">✓</span><b>Belum ada tagihan tertunggak</b><p>Tagihan yang perlu ditindaklanjuti muncul di sini.</p></div>`}</section><section class="panel"><div class="panel-head"><div><h2>Pembayaran terbaru</h2><p>Aktivitas pembayaran terakhir.</p></div><button class="text-button" data-page="payments">Lihat semua →</button></div>${latest.length?`<div class="activity-list">${latest.map(p=>{const c=state.customers.find(x=>x.id===p.customer_id);return `<div class="activity-row"><span class="activity-check">✓</span><div><b>${esc(c?.full_name||'Pelanggan')}</b><span>${dateFmt(String(p.paid_at).slice(0,10))} · ${esc(p.method||'Tunai')}</span></div><strong>${money(p.amount)}</strong></div>`}).join('')}</div>`:`<div class="empty-state compact"><span class="empty-icon">↗</span><b>Belum ada pembayaran</b><p>Catat pembayaran pertama Anda.</p><button class="btn secondary small" data-modal="payment">Catat pembayaran</button></div>`}</section></div><div class="quick-row"><button class="quick-card" data-modal="customer"><span class="quick-icon purple">＋</span><span><b>Tambah pelanggan</b><small>Catat pelanggan baru</small></span><span class="quick-arrow">→</span></button><button class="quick-card" data-modal="package"><span class="quick-icon blue">◉</span><span><b>Tambah paket</b><small>Atur pilihan layanan</small></span><span class="quick-arrow">→</span></button><button class="quick-card" data-action="export-customers"><span class="quick-icon green">↓</span><span><b>Ekspor data</b><small>Unduh data pelanggan</small></span><span class="quick-arrow">→</span></button></div>`;
}
function toolbar(placeholder, action, label) {
 return `<div class="table-toolbar customer-transfer-toolbar">
   <label class="searchbox"><span>⌕</span><input id="table-search" placeholder="${placeholder}" value="${esc(state.search)}"></label>
   <div class="toolbar-actions transfer-actions">
     <button class="btn secondary" data-template-format="csv" type="button">↓ Template CSV</button>
     <button class="btn secondary" data-template-format="xlsx" type="button">↓ Template Excel</button>
     <button class="btn secondary" data-export-format="csv" type="button">↧ Ekspor CSV</button>
     <button class="btn secondary" data-export-format="xlsx" type="button">↧ Ekspor Excel</button>
     <label class="btn secondary file-button">↑ <span>Impor CSV / Excel</span><input type="file" id="customer-import-file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
     <button class="btn primary" data-modal="${action}" type="button">＋ ${label}</button>
   </div>
  </div><div class="transfer-help">Isi file menggunakan template resmi. Paket harus sudah dibuat di menu Paket internet; harga akan mengikuti harga paket. Sebelum impor, sistem menampilkan pratinjau dan memeriksa format data.</div>`;
}
function customerPage() {
 const q=state.search.toLowerCase();
 const duplicateIds=duplicateCustomerIds(state.customers);
 const rows=state.customers.filter(c=>[c.full_name,c.phone,c.address].join(' ').toLowerCase().includes(q)).filter(c=>!state.duplicatesOnly||duplicateIds.has(c.id));
 const chosen=state.selectedCustomers.size;
 const allSelected=rows.length>0&&rows.every(c=>state.selectedCustomers.has(c.id));
 return `${pageHead('DATA LAYANAN','Pelanggan','Simpan kontak dan informasi layanan setiap pelanggan.',`<button class="btn primary" data-modal="customer">＋ Tambah pelanggan</button>`)}<div class="summary-line"><span class="summary-count"><b>${state.customers.length}</b> pelanggan terdata</span><div class="status-legend"><span>Aktif <b>${state.customers.filter(c=>c.status==='active').length}</b></span><span>Terisolir <b>${state.customers.filter(c=>c.status==='isolated').length}</b></span><span>Nonaktif <b>${state.customers.filter(c=>c.status==='inactive').length}</b></span></div></div>${toolbar('Cari nama, nomor, atau alamat…','customer','Tambah pelanggan')}<div class="cleanup-bar"><button type="button" class="btn secondary ${state.duplicatesOnly?'cleanup-active':''}" data-action="filter-duplicates">${state.duplicatesOnly?'Semua pelanggan':'Kemungkinan duplikat'} (${duplicateIds.size})</button><span>${chosen} dipilih</span><button type="button" class="btn danger small" data-action="delete-selected" ${chosen?'':'disabled'}>Hapus data terpilih</button><button type="button" class="text-button" data-action="clear-selection" ${chosen?'':'disabled'}>Batal pilih</button></div><section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th class="select-col"><input type="checkbox" id="select-all-customers" aria-label="Pilih semua pelanggan yang tampil" ${allSelected?"checked":""}></th><th>PELANGGAN</th><th>PAKET</th><th>TAGIHAN / BULAN</th><th>JATUH TEMPO</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.length?rows.map(c=>`<tr><td class="select-col"><input type="checkbox" data-select-customer="${c.id}" aria-label="Pilih ${esc(c.full_name)}" ${state.selectedCustomers.has(c.id)?"checked":""}></td><td><div class="person-cell"><span class="avatar">${initials(c.full_name)}</span><span><b>${esc(c.full_name)}</b><small>${esc(c.phone||'Nomor belum diisi')}</small>${duplicateIds.has(c.id)?'<small class="possible-duplicate">Kemungkinan duplikat</small>':''}</span></div></td><td>${esc(state.packages.find(p=>p.id===c.package_id)?.name||'—')}</td><td><b>${money(c.monthly_price)}</b></td><td>Tanggal ${c.due_day}</td><td>${statusPill(c.status)}</td><td><div class="row-actions"><button title="Pesan WhatsApp" data-message-customer="${c.id}">↗</button><button title="Edit" data-edit="customer:${c.id}">✎</button><button type="button" class="visible-delete" title="Hapus data secara permanen" data-delete="customer:${c.id}">Hapus</button></div></td></tr>`).join(''):`<tr><td colspan="7"><div class="empty-state"><b>${q?'Data tidak ditemukan':'Belum ada pelanggan'}</b><p>${q?'Coba kata kunci lain.':'Tambahkan pelanggan untuk mulai mengelola layanan.'}</p></div></td></tr>`}</tbody></table></div></section>`;
}
function packagePage() {
 return `${pageHead('LAYANAN','Paket internet','Atur paket dan harga layanan yang Anda tawarkan.',`<button class="btn primary" data-modal="package">＋ Tambah paket</button>`)}<div class="package-grid">${state.packages.length?state.packages.map(p=>`<article class="package-card"><div class="package-top"><span class="package-symbol">◉</span><button class="more-button" data-edit="package:${p.id}">✎</button></div><h2>${esc(p.name)}</h2><div class="package-speed">${esc(p.speed||'Kecepatan belum diatur')}</div><div class="package-price">${money(p.monthly_price)}<span> / bulan</span></div><p>${esc(p.description||'Paket internet bulanan')}</p><div class="package-bottom"><span>${state.customers.filter(c=>c.package_id===p.id&&c.status==='active').length} pelanggan aktif</span>${statusPill(p.is_active?'active':'inactive')}<button title="Hapus paket" data-delete="package:${p.id}">×</button></div></article>`).join(''):`<div class="panel empty-state package-empty"><span class="empty-icon">◉</span><b>Belum ada paket internet</b><p>Tambahkan pilihan paket beserta harga bulanannya.</p><button class="btn primary" data-modal="package">＋ Buat paket pertama</button></div>`}</div>`;
}
function invoicePage() {
 const q=state.search.toLowerCase(); const rows=state.invoices.filter(i=>{const c=state.customers.find(x=>x.id===i.customer_id);return `${c?.full_name} ${c?.phone} ${i.status}`.toLowerCase().includes(q)}).sort((a,b)=>b.period.localeCompare(a.period)||a.due_date.localeCompare(b.due_date));
 return `${pageHead('PENAGIHAN','Tagihan pelanggan','Buat tagihan bulanan dan pantau status pembayaran.',`<button class="btn primary" data-action="generate-invoices">＋ Buat tagihan bulanan</button>`)}<div class="invoice-summary"><div><span>Belum lunas</span><b>${money(state.invoices.filter(i=>i.status!=='paid').reduce((s,i)=>s+Number(i.amount),0))}</b></div><div><span>Lunas</span><b>${state.invoices.filter(i=>i.status==='paid').length} tagihan</b></div><div><span>Total tagihan</span><b>${state.invoices.length}</b></div></div><div class="table-toolbar"><label class="searchbox"><span>⌕</span><input id="table-search" placeholder="Cari pelanggan…" value="${esc(state.search)}"></label><div class="toolbar-actions"><label class="period-picker"><span>Periode</span><input type="month" id="invoice-period" value="${state.period.slice(0,7)}"></label></div></div><section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>PELANGGAN</th><th>PERIODE</th><th>JATUH TEMPO</th><th>JUMLAH</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.length?rows.map(i=>{const c=state.customers.find(x=>x.id===i.customer_id);return `<tr><td><div class="person-cell"><span class="avatar">${initials(c?.full_name||'?')}</span><span><b>${esc(c?.full_name||'Pelanggan')}</b><small>${esc(c?.phone||'')}</small></span></div></td><td>${monthFmt(i.period)}</td><td>${dateFmt(i.due_date)}</td><td><b>${money(i.amount)}</b></td><td>${statusPill(i.status)}</td><td><div class="row-actions"><button class="receipt-action" type="button" title="Lihat dan cetak invoice" data-document="invoice:${i.id}">Invoice</button>${i.status!=='paid'?`<button title="Catat lunas" data-pay-invoice="${i.id}">✓</button><button title="Kirim pengingat WhatsApp" data-message-invoice="${i.id}">↗</button>`:''}<button title="Edit tagihan" data-edit="invoice:${i.id}">Edit</button><button class="visible-delete" title="Hapus tagihan" data-delete="invoice:${i.id}">Hapus</button></div></td></tr>`}).join(''):`<tr><td colspan="6"><div class="empty-state"><b>Belum ada tagihan untuk ditampilkan</b><p>Gunakan tombol “Buat tagihan bulanan” untuk membuat tagihan pelanggan aktif.</p></div></td></tr>`}</tbody></table></div></section>`;
}
function paymentsPage(){
 const now=new Date(),dup=duplicatePaymentIds(state.payments);
 const monthPayments=paymentsInPeriod(state.payments,state.paymentPeriod,now);
 const rows=visiblePayments(state.payments,state.customers,state.paymentPeriod,state.search,state.paymentDuplicatesOnly,dup,now);
 const selected=state.selectedPayments.size,allSelected=rows.length>0&&rows.every(p=>state.selectedPayments.has(p.id));
 const total=monthPayments.reduce((sum,p)=>sum+Number(p.amount),0);
 const months=paymentMonths(now),options=paymentPeriodOptions(state.payments,now);
 if(!options.some(o=>o.value===state.paymentPeriod))options.push({value:state.paymentPeriod,month:state.paymentPeriod});
 const periodLabel=state.paymentPeriod==='all'?'Semua periode':monthFmt(state.paymentPeriod==='current'?months.current:state.paymentPeriod==='previous'?months.previous:state.paymentPeriod);
 const periodDupCount=monthPayments.filter(p=>dup.has(p.id)).length;
 return `${pageHead('ARUS KAS','Pembayaran','Edit dan hapus transaksi yang salah input, termasuk pembayaran dobel.',`<button class="btn primary" data-modal="payment">＋ Catat pembayaran</button>`)}
 <div class="payment-period-bar"><label class="payment-period-picker" for="payment-period"><span>Periode pemasukan</span><select id="payment-period" aria-label="Periode pemasukan">${options.map(o=>`<option value="${esc(o.value)}" ${state.paymentPeriod===o.value?'selected':''}>${o.value==='current'?'Bulan ini · '+monthFmt(o.month):o.value==='previous'?'Bulan lalu · '+monthFmt(o.month):o.value==='all'?'Semua periode':monthFmt(o.month)}</option>`).join('')}</select></label><small>Filter hanya menampilkan transaksi berdasarkan tanggal pembayaran. Riwayat tetap tersimpan.</small></div>
 <div class="invoice-summary"><div><span>Pemasukan · ${periodLabel}</span><b>${money(total)}</b></div><div><span>Transaksi · ${periodLabel}</span><b>${monthPayments.length}</b></div><div><span>Total transaksi semua periode</span><b>${state.payments.length}</b></div></div>
 <div class="payment-toolbar"><label class="searchbox"><span>⌕</span><input id="table-search" placeholder="Cari pelanggan, tanggal, nominal…" value="${esc(state.search)}"></label><button class="btn secondary ${state.paymentDuplicatesOnly?'cleanup-active':''}" type="button" data-action="filter-payment-duplicates">${state.paymentDuplicatesOnly?'Semua pembayaran di periode ini':'Kemungkinan pembayaran dobel'} (${periodDupCount})</button><span>${selected} dipilih</span><button class="btn danger small" type="button" data-action="delete-selected-payments" ${selected?'':'disabled'}>Hapus terpilih</button><button class="text-button" type="button" data-action="clear-payment-selection" ${selected?'':'disabled'}>Batal pilih</button></div>
 <p class="payment-duplicate-note">Kemungkinan duplikat hanya penanda; pembayaran serupa dapat merupakan transaksi yang sah. Pastikan transaksi salah sebelum menghapus.</p>
 <section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th class="select-col"><input type="checkbox" id="select-all-payments" ${allSelected?'checked':''} aria-label="Pilih semua pembayaran yang tampil"></th><th>PELANGGAN</th><th>TANGGAL</th><th>TAGIHAN</th><th>METODE</th><th>CATATAN</th><th>JUMLAH</th><th>AKSI</th></tr></thead><tbody>${rows.length?rows.map(p=>{const c=state.customers.find(c=>c.id===p.customer_id),i=state.invoices.find(i=>i.id===p.invoice_id);return `<tr><td class="select-col"><input type="checkbox" data-select-payment="${p.id}" ${state.selectedPayments.has(p.id)?'checked':''} aria-label="Pilih pembayaran"></td><td><b>${esc(c?.full_name||'Pelanggan')}</b>${dup.has(p.id)?'<small class="possible-duplicate">Kemungkinan duplikat</small>':''}</td><td>${dateFmt(String(p.paid_at).slice(0,10))}</td><td>${i?monthFmt(i.period):'Tanpa tagihan'}</td><td>${esc(p.method||'Tunai')}</td><td>${esc(p.note||'—')}</td><td><b class="positive">+ ${money(p.amount)}</b></td><td><div class="row-actions"><button class="receipt-action" type="button" title="Cetak struk atau bagikan PDF" data-document="payment:${p.id}">Struk</button><button title="Edit pembayaran" data-edit="payment:${p.id}">Edit</button><button class="visible-delete" title="Hapus pembayaran" data-delete="payment:${p.id}">Hapus</button></div></td></tr>`}).join(''):`<tr><td colspan="8"><div class="empty-state"><b>Pembayaran tidak ditemukan</b><p>Coba pencarian atau filter lainnya.</p></div></td></tr>`}</tbody></table></div></section>`;
}

function messagePage() {
 return `${pageHead('KOMUNIKASI','Pesan WhatsApp','Pilih pelanggan, siapkan pesan, lalu kirim langsung melalui WhatsApp.',`<button class="btn primary" data-modal="template">＋ Buat template</button>`)}<div class="message-layout"><section class="panel message-compose"><div class="panel-head"><div><h2>Kirim pesan ke pelanggan</h2><p>Pesan terbuka di WhatsApp agar Anda bisa memeriksanya sebelum dikirim.</p></div><span class="wa-badge">WA</span></div><label>Pilih pelanggan<select id="message-customer"><option value="">Pilih pelanggan…</option>${state.customers.filter(c=>c.phone).map(c=>`<option value="${c.id}">${esc(c.full_name)} · ${esc(c.phone)}</option>`).join('')}</select></label><label>Gunakan template<select id="message-template"><option value="">Tulis pesan sendiri</option>${state.templates.map(t=>`<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select></label><label>Isi pesan<textarea id="message-body" rows="6" placeholder="Halo {nama}, kami mengingatkan bahwa…"></textarea><small class="field-hint">Variabel tersedia: {nama}, {usaha}, {paket}, {tagihan}</small></label><button class="btn whatsapp full" data-action="send-message">Buka WhatsApp ↗</button><div class="send-note">WhatsApp akan terbuka dengan pesan terisi. Tekan kirim di aplikasi WhatsApp Anda.</div></section><section class="panel templates-panel"><div class="panel-head"><div><h2>Template pesan</h2><p>Simpan pesan yang sering digunakan.</p></div></div>${state.templates.length?state.templates.map(t=>`<article class="template-card"><div><span class="template-type">${esc(t.category)}</span><b>${esc(t.title)}</b></div><p>${esc(t.message)}</p><div><button class="text-button" data-edit="template:${t.id}">Edit</button><button class="text-button danger-text" data-delete="template:${t.id}">Hapus</button></div></article>`).join(''):`<div class="empty-state compact"><span class="empty-icon">◌</span><b>Template belum tersedia</b><p>Buat template pengingat agar mengirim pesan lebih praktis.</p><button class="btn secondary small" data-modal="template">＋ Tambah template</button></div>`}</section></div>`;
}
function settingsPage() {
 const p=state.profile||{};
 const input=(label,key,{type='text',placeholder='',required=false,wide=false,maxlength=120,hint=''}={})=>`<label class="${wide?'wide':''}">${label}<input type="${type}" name="${key}" maxlength="${maxlength}" value="${esc(p[key]||'')}" placeholder="${esc(placeholder)}" ${required?'required':''}>${hint?`<small class="field-hint">${hint}</small>`:''}</label>`;
 const area=(label,key,placeholder,maxlength=500)=>`<label class="wide">${label}<textarea name="${key}" rows="3" maxlength="${maxlength}" placeholder="${esc(placeholder)}">${esc(p[key]||'')}</textarea></label>`;
 const username=state.user.user_metadata?.username||state.user.email?.split('@')[0]||'—';
 const essentials=['business_name','owner_name','business_whatsapp','business_address','business_city','service_area'];
 const completed=essentials.filter(key=>String(p[key]||'').trim()).length;
 return `${pageHead('PREFERENSI','Pengaturan usaha','Lengkapi identitas pemilik dan bisnis agar informasi usaha lebih rapi dan mudah ditemukan.','')}
 <div class="settings-layout">
   <section class="panel settings-panel expanded-settings">
     <div class="settings-heading"><div class="settings-heading-icon">⚙</div><div><span class="eyebrow">PROFIL & IDENTITAS</span><h2>Informasi pengguna dan bisnis</h2><p>Semua detail tersimpan pada profil akun Anda. Kolom selain nama usaha bersifat opsional.</p></div></div>
     <form id="settings-form" class="settings-form">
       <section class="settings-group"><div class="settings-group-title"><span class="settings-step">01</span><div><h3>Informasi pengguna</h3><p>Identitas pemilik atau pengelola utama usaha WiFi.</p></div></div>
         <div class="settings-fields">
           ${input('Nama pemilik / pengelola','owner_name',{placeholder:'Nama lengkap'})}
           ${input('Jabatan / peran','owner_role',{placeholder:'Contoh: Pemilik / Admin'})}
           ${input('Nomor HP pribadi','owner_phone',{type:'tel',placeholder:'08xxxxxxxxxx',maxlength:25})}
           <label>Username untuk masuk<input type="text" value="${esc(username)}" readonly class="readonly-field"><small class="field-hint">Hanya ditampilkan. Mengubah profil tidak mengganti username atau kata sandi.</small></label>
         </div>
       </section>
       <section class="settings-group"><div class="settings-group-title"><span class="settings-step">02</span><div><h3>Identitas bisnis</h3><p>Kontak dan informasi utama layanan internet.</p></div></div>
         <div class="settings-fields">
           ${input('Nama usaha / brand','business_name',{placeholder:'Contoh: WiFi Berkah',required:true})}
           <label>Jenis usaha<input name="business_type" list="business-type-options" maxlength="80" value="${esc(p.business_type||'')}" placeholder="Pilih atau tulis jenis usaha"><datalist id="business-type-options"><option value="RT/RW Net"></option><option value="Penyedia Internet"></option><option value="Reseller WiFi"></option><option value="Hotspot / Voucher"></option></datalist></label>
           ${input('Nomor telepon bisnis','business_phone',{type:'tel',placeholder:'Nomor layanan pelanggan',maxlength:25})}
           ${input('WhatsApp bisnis','business_whatsapp',{type:'tel',placeholder:'08xxxxxxxxxx',maxlength:25})}
           ${input('Email bisnis','business_email',{type:'email',placeholder:'kontak@bisnis.com',maxlength:160})}
           ${input('Website bisnis','business_website',{type:'url',placeholder:'https://contoh.com',maxlength:220})}
           ${input('Kode negara WhatsApp','whatsapp_country_code',{placeholder:'62',maxlength:5,hint:'Gunakan 62 untuk nomor Indonesia pada tautan WhatsApp.'})}
           ${input('Jam operasional','operating_hours',{placeholder:'Senin–Sabtu, 08.00–21.00',maxlength:120})}
           ${area('Deskripsi singkat usaha','business_description','Layanan atau keunggulan usaha Anda.',500)}
         </div>
       </section>
       <section class="settings-group"><div class="settings-group-title"><span class="settings-step">03</span><div><h3>Alamat dan jangkauan</h3><p>Lokasi operasional dan wilayah layanan pelanggan.</p></div></div>
         <div class="settings-fields">
           ${area('Alamat usaha','business_address','Jalan, nomor, RT/RW, dan patokan.',300)}
           ${input('Desa / Kelurahan','business_village',{placeholder:'Nama desa atau kelurahan'})}
           ${input('Kecamatan','business_district',{placeholder:'Nama kecamatan'})}
           ${input('Kota / Kabupaten','business_city',{placeholder:'Contoh: Malang'})}
           ${input('Provinsi','business_province',{placeholder:'Contoh: Jawa Timur'})}
           ${input('Kode pos','business_postal_code',{placeholder:'65100',maxlength:10})}
           ${area('Area layanan / cakupan jaringan','service_area','Contoh: Sawojajar, Mangliawan, dan sekitarnya.',350)}
         </div>
       </section>
       <section class="settings-group"><div class="settings-group-title"><span class="settings-step">04</span><div><h3>Informasi pembayaran</h3><p>Opsional, untuk mempermudah pencatatan dan penyusunan pesan pembayaran.</p></div></div>
         <div class="settings-fields">
           ${input('Nama bank / penyedia pembayaran','bank_name',{placeholder:'Contoh: BRI, BCA, DANA'})}
           ${input('Nomor rekening / akun pembayaran','bank_account_number',{placeholder:'Nomor rekening atau e-wallet',maxlength:60})}
           ${input('Atas nama','bank_account_holder',{placeholder:'Nama penerima'})}
           ${area('Petunjuk pembayaran','payment_instructions','Contoh: Kirim bukti transfer ke WhatsApp admin.',350)}
         </div>
       </section>
       <div class="settings-save"><p>Perubahan tersimpan di akun dan dapat diedit kapan saja.</p><button class="btn primary" type="submit">✓ Simpan perubahan</button></div>
     </form>
   </section>
   <aside class="settings-side">
     <section class="panel" style="padding:20px;margin-bottom:12px"><h2>Pemulihan akun</h2><p>Siapkan kode pemulihan sekali pakai untuk berjaga-jaga saat lupa password. Kode disimpan pribadi, tidak dikirim ke email sistem.</p><a class="btn secondary" href="/recovery.html?mode=setup">Buat kode pemulihan</a></section><section class="panel preferences-card"><h2>Tampilan aplikasi</h2><p>Pilih tema yang nyaman digunakan.</p><div class="theme-options"><button class="theme-option ${state.theme==='light'?'chosen':''}" data-theme-set="light"><span>☼</span><b>Terang</b></button><button class="theme-option ${state.theme==='dark'?'chosen':''}" data-theme-set="dark"><span>☾</span><b>Gelap</b></button></div><hr><h2>Keamanan data</h2><p>Informasi profil hanya dapat diakses oleh pemilik akun melalui perlindungan database.</p><span class="security-chip">✓ Perlindungan aktif</span></section>
     <section class="panel profile-progress"><span class="eyebrow">KELENGKAPAN PROFIL</span><strong>${completed} dari ${essentials.length} informasi utama</strong><div class="profile-progress-track"><span style="width:${completed/essentials.length*100}%"></span></div><p>Lengkapi nama usaha, pemilik, WhatsApp bisnis, alamat, kota, dan area layanan.</p></section>
   </aside>
 </div>`;
}
function guidePage() {
 const steps=[['01','Siapkan paket internet','Buat daftar paket dan harga bulanan agar mudah dipilih saat menambahkan pelanggan.'],['02','Catat pelanggan','Masukkan nama, nomor WhatsApp, alamat, paket, tarif, dan tanggal jatuh tempo.'],['03','Buat tagihan bulanan','Pilih bulan yang ditagihkan. Sistem membuat satu tagihan untuk setiap pelanggan aktif yang belum memiliki tagihan periode tersebut.'],['04','Catat pembayaran','Tandai tagihan lunas melalui tombol centang atau catat pembayaran dengan metode dan tanggal.'],['05','Kirim pengingat','Pilih pelanggan dan template. Pesan akan dibuka di WhatsApp untuk Anda periksa lalu kirim sendiri.'],['06','Impor dan ekspor data','Unduh template CSV/Excel terlebih dahulu, isi sheet Pelanggan, lalu impor CSV/XLSX. Periksa pratinjau sebelum menyimpan. Harga mengikuti paket yang terdaftar.'],['07','Hapus data duplikat','Lihat kemungkinan duplikat di menu Pelanggan, centang data yang ingin dihapus, lalu konfirmasi. Riwayat tagihan dan pembayaran terlindungi.'],['08','Koreksi pembayaran','Pada menu Pembayaran, pilih Edit atau Hapus. Untuk pembayaran ganda gunakan filter dan Hapus terpilih. Status tagihan diperbarui otomatis.'],['09','Edit tagihan','Pada menu Tagihan gunakan tombol Edit untuk mengubah nominal, periode, jatuh tempo, atau catatan.'],['10','Cetak dan bagikan struk','Di menu Pembayaran pilih Struk, kemudian Cetak, Unduh PDF, atau Bagikan PDF. Pilih kertas 58/80 mm sesuai printer. Di menu Tagihan tersedia tombol Invoice.']];
 return `${pageHead('PUSAT BANTUAN','Panduan penggunaan','Langkah singkat menjalankan operasional WiFi Pro dari awal.',`<button class="btn secondary" data-action="export-customers">↓ Ekspor data pelanggan</button>`)}<div class="guide-grid">${steps.map(([n,t,d])=>`<article class="guide-card"><span>${n}</span><div><h2>${t}</h2><p>${d}</p></div></article>`).join('')}</div><section class="panel guide-note"><span class="note-icon">i</span><div><b>Catatan privasi</b><p>Aplikasi tidak mengirim pesan otomatis. Anda selalu meninjau lalu mengirim pesan melalui akun WhatsApp Anda sendiri.</p></div></section>`;
}

function currentTransactionDocument() {
 const m=state.modal;
 if(m?.type!=='transaction-document')return null;
 const isPayment=m.kind==='payment';
 if(!isPayment&&m.kind!=='invoice')return null;
 const record=m.documentRecord||(isPayment?state.payments:state.invoices).find(x=>x.id===m.recordId);
 if(!record)return null;
 const customer=m.documentCustomer||state.customers.find(c=>c.id===record.customer_id);
 if(!customer)return null;
 const invoice=isPayment?(m.documentInvoice||state.invoices.find(i=>i.id===record.invoice_id)||null):record;
 const packageInfo=m.documentPackage||state.packages.find(p=>p.id===customer.package_id)||null;
 return buildTransactionDocument({kind:m.kind,record,customer,invoice,profile:state.profile||{},packageInfo,payments:m.documentPayments||state.payments});
}


async function showTransactionDocument(kind,recordId){
 const uid=state.user?.id;
 if(!uid||!['payment','invoice'].includes(kind)||!recordId)throw new Error('Transaksi tidak tersedia.');
 const table=kind==='payment'?'payments':'invoices';
 const {data:record,error:recordError}=await supabase.from(table).select('*').eq('user_id',uid).eq('id',recordId).maybeSingle();
 if(recordError||!record)throw new Error('Transaksi tidak ditemukan atau tidak dapat dibaca.');
 const {data:customer,error:customerError}=await supabase.from('customers').select('*').eq('user_id',uid).eq('id',record.customer_id).maybeSingle();
 if(customerError||!customer)throw new Error('Data pelanggan untuk dokumen ini tidak ditemukan.');
 let invoice=null;
 if(kind==='payment'&&record.invoice_id){
  const result=await supabase.from('invoices').select('*').eq('user_id',uid).eq('id',record.invoice_id).maybeSingle();
  if(result.error)throw new Error('Tagihan terkait tidak dapat dibaca.');
  invoice=result.data;
 }
 let packageInfo=null;
 if(customer.package_id){
  const result=await supabase.from('internet_packages').select('*').eq('user_id',uid).eq('id',customer.package_id).maybeSingle();
  if(result.error)throw new Error('Informasi paket tidak dapat dibaca.');
  packageInfo=result.data;
 }
 let documentPayments=null;
 if(kind==='invoice'){
  const result=await supabase.from('payments').select('id,invoice_id,amount').eq('user_id',uid).eq('invoice_id',record.id).limit(1000);
  if(result.error)throw new Error('Riwayat pembayaran tagihan tidak dapat dibaca.');
  documentPayments=result.data||[];
 }
 if(state.user?.id!==uid)throw new Error('Sesi berubah. Masuk kembali untuk melihat struk.');
 state.modal={type:'transaction-document',kind,recordId,documentRecord:record,documentCustomer:customer,documentInvoice:invoice,documentPackage:packageInfo,documentPayments};
 render();
}

function modalView() {
 const m=state.modal;
 if(m.type==='transaction-document'){
  const doc=currentTransactionDocument();
  if(!doc)return '<div class="modal-backdrop"><section class="modal-card receipt-dialog" role="dialog" aria-modal="true"><div class="modal-fields"><p>Dokumen tidak tersedia. Muat ulang data transaksi.</p><button type="button" class="btn secondary" data-close-modal>Tutup</button></div></section></div>';
  const isPayment=doc.kind==='payment';
  const customer=doc.lines.find(([label])=>label==='Pelanggan')?.[1]||'Pelanggan';
  const packageName=doc.lines.find(([label])=>label==='Paket internet')?.[1]||'—';
  const period=doc.lines.find(([label])=>label==='Periode layanan')?.[1]||'—';
  const method=doc.lines.find(([label])=>label==='Cara bayar')?.[1]||'—';
  const date=doc.lines.find(([label])=>label==='Tanggal bayar'||label==='Tanggal dibuat')?.[1]||'—';
  const status=doc.lines.find(([label])=>label==='Status tagihan'||label==='Status')?.[1]||'Tercatat';
  const row=(label,value)=>'<div class="receipt-overview-row"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
  return '<div class="modal-backdrop"><section class="modal-card receipt-dialog receipt-dialog-modern" role="dialog" aria-modal="true" aria-label="' + (isPayment?'Detail pembayaran':'Detail invoice') + '">' +
    '<header class="receipt-dialog-header"><div><span class="eyebrow">BANTU BERES WIFI PRO</span><h2>' + (isPayment?'Detail Pembayaran':'Detail Invoice') + '</h2></div><button class="icon-button" type="button" aria-label="Tutup" data-close-modal>×</button></header>' +
    '<div class="receipt-dialog-grid"><section class="receipt-overview">' +
    '<div class="receipt-status"><span class="receipt-status-symbol" aria-hidden="true">' + (isPayment?'✓':'▤') + '</span>' +
    '<h3>' + (isPayment?'Pembayaran Berhasil Dicatat':'Invoice Siap Dicetak') + '</h3>' +
    '<p>' + (isPayment?'Bukti pembayaran tersedia untuk pelanggan.':'Tagihan dapat diunduh, dicetak, atau dibagikan.') + '</p></div>' +
    '<div class="receipt-overview-details">' + row('Pelanggan',customer) + row('Paket',packageName) + row('Periode',period) + row('Tanggal',date) +
    row('No. transaksi',doc.number) + (isPayment?row('Metode bayar',method):row('Status tagihan',status)) +
    '<div class="receipt-overview-total"><span>'+(isPayment?'Total Bayar':'Total Tagihan')+'</span><strong>'+esc(doc.amountText)+'</strong></div></div>' +
    '<label class="receipt-size-field">Ukuran struk<select id="receipt-paper-size" aria-label="Lebar kertas untuk struk"><option value="80">80 mm · Printer thermal</option><option value="58">58 mm · Printer thermal kecil</option></select></label>' +
    '<div class="receipt-action-stack"><button type="button" class="btn primary" data-document-action="print">▣ &nbsp; Cetak Struk</button>' +
    '<button type="button" class="btn secondary" data-document-action="pdf">↓ &nbsp; Unduh PDF</button>' +
    '<button type="button" class="btn secondary" data-document-action="share">↗ &nbsp; Bagikan ke WhatsApp / Aplikasi</button>' +
    '<button type="button" class="receipt-back-btn" data-close-modal>← &nbsp; Kembali</button></div>' +
    '<p class="receipt-printer-hint">Gunakan printer yang sudah terhubung ke HP atau komputer. Kirim PDF melalui menu berbagi perangkat.</p></section>' +
    '<section class="receipt-preview-zone" aria-label="Pratinjau bukti transaksi"><div class="receipt-preview-title"><div><span class="eyebrow">PRATINJAU DOKUMEN</span><strong>' +
    (isPayment?'Struk Pembayaran':'Invoice Tagihan') + '</strong></div><span class="receipt-preview-badge">PDF · CETAK</span></div>' +
    '<div class="receipt-preview" style="--paper-mm:80mm">'+receiptMarkup(doc)+'</div><p class="receipt-paper-note">Pratinjau mengikuti pilihan ukuran kertas 58/80 mm.</p></section>' +
    '</div></section></div>';
 }
 if(m.type==='import-preview'){
  const d=state.importDraft;
  if(!d)return `<div class="modal-backdrop"><section class="modal-card"><div class="modal-fields"><p>File impor tidak tersedia.</p><button class="btn secondary" data-close-modal>Tutup</button></div></section></div>`;
  const hasError=d.errors.length>0, canImport=!hasError&&d.records.length>0;
  return `<div class="modal-backdrop"><section class="modal-card import-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
   <header><div><span class="eyebrow">PRATINJAU IMPOR</span><h2 id="import-title">Periksa data pelanggan</h2></div><button class="icon-button" data-close-modal aria-label="Tutup">×</button></header>
   <div class="modal-fields">
    <p class="modal-intro">File: <b>${esc(d.filename)}</b>. Impor hanya menambahkan pelanggan baru, bukan menimpa data yang ada.</p>
    <div class="import-preview-stats"><div><strong>${d.total}</strong><span>Baris dibaca</span></div><div><strong>${d.records.length}</strong><span>Siap diimpor</span></div><div><strong>${d.skipped.length}</strong><span>Duplikat dilewati</span></div><div class="${hasError?'has-errors':''}"><strong>${d.errors.length}</strong><span>Baris bermasalah</span></div></div>
    ${hasError?`<div class="import-error-list"><b>Perbaiki file, lalu impor ulang:</b>${d.errors.slice(0,8).map(x=>`<p>• ${esc(x)}</p>`).join('')}${d.errors.length>8?`<p>Dan ${d.errors.length-8} masalah lainnya.</p>`:''}</div>`:''}
    ${d.skipped.length?`<div class="soft-callout">${d.skipped.length} data dengan nama dan nomor yang sama tidak akan diduplikasi.</div>`:''}
    ${d.records.length?`<div class="import-sample"><b>Contoh data yang akan masuk:</b>${d.records.slice(0,4).map(x=>`<div><span>${esc(x.full_name)}<small>${esc(state.packages.find(p=>p.id===x.package_id)?.name||'')}</small></span><strong>${money(x.monthly_price)}</strong></div>`).join('')}</div>`:''}
    <p class="field-hint">Harga mengikuti paket yang ada. Tanggal jatuh tempo tetap mengikuti kolom jatuh_tempo, bukan tanggal impor.</p>
   </div>
   <footer class="import-preview-actions"><button type="button" class="btn secondary" data-close-modal>Batal</button><button type="button" class="btn primary" data-confirm-import ${canImport?'':'disabled'}>${hasError?'Perbaiki file terlebih dahulu':d.records.length?'Impor '+d.records.length+' pelanggan':'Tidak ada data baru'}</button></footer>
  </section></div>`;
 }
 if(m.type==='release-news'){
  return '<div class="modal-backdrop"><section class="modal-card" role="dialog" aria-modal="true" aria-label="Fitur baru"><header><div><span class="eyebrow">PEMBARUAN WIFI PRO</span><h2>Baru: Edit &amp; Hapus Pembayaran</h2></div><button type="button" class="icon-button" data-close-modal>×</button></header><div class="modal-fields"><p>Sekarang Anda dapat mengedit transaksi, menghapus pembayaran satu per satu atau massal, dan memfilter kemungkinan pembayaran ganda.</p><p>Status tagihan dan ringkasan pemasukan otomatis menyesuaikan setelah transaksi dikoreksi. Pembayaran lama tidak dihapus otomatis.</p></div><footer class="release-actions"><button type="button" class="btn secondary" data-close-modal>Tutup</button><button type="button" class="btn primary" data-action="go-payments">Buka Pembayaran</button></footer></section></div>';
 }
 if(m.type==='confirm-bulk-delete'){
  const records=state.customers.filter(c=>state.selectedCustomers.has(c.id));
  const blocked=financialCustomerIds(records.map(c=>c.id),state.invoices,state.payments).size;
  return `<div class="modal-backdrop"><section class="modal-card delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="bulk-title"><div class="delete-dialog-body"><div class="delete-icon">!</div><span class="eyebrow">HAPUS PERMANEN</span><h2 id="bulk-title">Hapus ${records.length} pelanggan?</h2><p>${records.slice(0,4).map(c=>esc(c.full_name)).join(', ')}${records.length>4?' dan '+(records.length-4)+' lainnya':''}</p><div class="delete-warning"><span>⚠</span><span>${blocked?blocked+' pelanggan memiliki riwayat tagihan atau pembayaran. Batalkan, lalu keluarkan dari pilihan.':'Pelanggan terpilih akan dihapus langsung dari database dan tidak bisa dipulihkan.'}</span></div></div><footer class="delete-dialog-actions"><button type="button" class="btn secondary" data-close-modal>Batal</button><button type="button" class="btn danger" data-confirm-bulk ${blocked||!records.length?'disabled':''}>Ya, hapus ${records.length} data</button></footer></section></div>`;
 }
 if(m.type==='confirm-payment-bulk'){
  const selected=state.payments.filter(p=>state.selectedPayments.has(p.id));
  const sum=selected.reduce((total,p)=>total+Number(p.amount||0),0);
  return `<div class="modal-backdrop"><section class="modal-card delete-dialog" role="alertdialog" aria-modal="true"><div class="delete-dialog-body"><div class="delete-icon">!</div><span class="eyebrow">HAPUS PEMBAYARAN</span><h2>Hapus ${selected.length} pembayaran?</h2><p>Total nominal: <b>${money(sum)}</b></p><div class="delete-warning"><span>⚠</span><span>Pembayaran terpilih akan dihapus permanen dan tidak bisa dipulihkan. Status tagihan serta total pemasukan akan berubah.</span></div></div><footer class="delete-dialog-actions"><button type="button" class="btn secondary" data-close-modal>Batal</button><button type="button" class="btn danger" data-confirm-payment-bulk ${selected.length?'':'disabled'}>Ya, hapus ${selected.length} pembayaran</button></footer></section></div>`;
 }
 if(m.type==='confirm-delete') {
   const [type,id]=String(m.token||'').split(':');
   const configs={
     customer:{label:'pelanggan',records:state.customers,name:x=>x.full_name,detail:x=>{const invoiceCount=state.invoices.filter(i=>i.customer_id===x.id).length,paymentCount=state.payments.filter(p=>p.customer_id===x.id).length;return invoiceCount||paymentCount?`Tidak dapat dihapus: ${invoiceCount} tagihan dan ${paymentCount} pembayaran terkait harus diamankan.`:'Data pelanggan akan dihapus permanen dari Supabase.';}},
     package:{label:'paket internet',records:state.packages,name:x=>x.name,detail:x=>`${state.customers.filter(c=>c.package_id===x.id).length} pelanggan pengguna paket ini akan kehilangan pilihan paketnya; data pelanggan dan tarif tersimpan tetap ada.`},
     invoice:{label:'tagihan',records:state.invoices,name:x=>`${state.customers.find(c=>c.id===x.customer_id)?.full_name||'Pelanggan'} · ${monthFmt(x.period)}`,detail:x=>`${state.payments.filter(p=>p.invoice_id===x.id).length} pembayaran yang terkait tetap tersimpan tetapi tidak lagi terhubung dengan tagihan ini.`},
     template:{label:'template WhatsApp',records:state.templates,name:x=>x.title,detail:()=> 'Template ini akan dihapus dari daftar pesan dan tidak dapat digunakan lagi.'},
     payment:{label:'pembayaran',records:state.payments,name:x=>money(x.amount)+' · '+(state.customers.find(c=>c.id===x.customer_id)?.full_name||'Pelanggan'),detail:()=> 'Pembayaran akan dihapus permanen, lalu status tagihan terkait diperbarui.'}
   };
   const config=configs[type],record=config?.records.find(x=>x.id===id);
   if(!record)return `<div class="modal-backdrop"><section class="modal-card delete-dialog" role="alertdialog" aria-modal="true"><div class="delete-dialog-body"><h2>Data tidak ditemukan</h2><p>Data mungkin sudah dihapus.</p><button type="button" class="btn secondary" data-close-modal>Tutup</button></div></section></div>`;
   const isBlocked=type==='customer'&&financialCustomerIds([record.id],state.invoices,state.payments).size>0;
   return `<div class="modal-backdrop"><section class="modal-card delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-description"><div class="delete-dialog-body"><div class="delete-icon" aria-hidden="true">!</div><span class="eyebrow">KONFIRMASI PENGHAPUSAN</span><h2 id="delete-dialog-title">Yakin ingin menghapus ${config.label}?</h2><p id="delete-dialog-description">Anda akan menghapus <strong>${esc(config.name(record))}</strong>.</p><div class="delete-warning"><span aria-hidden="true">⚠</span><span>${esc(config.detail(record))} <b>Tindakan ini tidak dapat dibatalkan.</b></span></div></div><footer class="delete-dialog-actions"><button type="button" class="btn secondary" data-close-modal>Batal, simpan data</button><button type="button" class="btn danger" data-confirm-delete="${esc(m.token)}" ${isBlocked?'disabled':''}>${isBlocked?'Tidak dapat dihapus':'Ya, hapus permanen'}</button></footer></section></div>`;
 }
 let title='',fields='',submit='Simpan';
 if(m.type==='customer') {
   const c=m.data||{}, pkg=state.packages.find(p=>p.id===c.package_id);
   const dueDay=Number(c.due_day)||10;
   title=c.id?'Edit pelanggan':'Tambah pelanggan';
   fields=`<label>Nama lengkap<input name="full_name" required value="${esc(c.full_name||'')}" placeholder="Nama pelanggan"></label><div class="form-grid two"><label>Nomor WhatsApp<input name="phone" value="${esc(c.phone||'')}" placeholder="08xxxxxxxxxx"></label><label>Status<select name="status">${['active','isolated','inactive'].map(s=>`<option value="${s}" ${c.status===s?'selected':''}>${s==='active'?'Aktif':s==='isolated'?'Terisolir':'Nonaktif'}</option>`).join('')}</select></label></div><label>Alamat pemasangan<input name="address" value="${esc(c.address||'')}" placeholder="Alamat lengkap"></label><div class="form-grid two"><label>Paket internet<select name="package_id" id="customer-package" required><option value="">Pilih paket…</option>${state.packages.filter(p=>p.is_active!==false||p.id===c.package_id).map(p=>`<option value="${p.id}" ${c.package_id===p.id?'selected':''}>${esc(p.name)} · ${money(p.monthly_price)}${p.is_active===false?' (nonaktif)':''}</option>`).join('')}</select>${!state.packages.length?'<small class="field-hint">Buat paket internet terlebih dahulu di menu Paket internet.</small>':''}</label><label>Harga bulanan (otomatis)<input id="customer-monthly-price" name="monthly_price" type="number" min="0" value="${pkg?Number(pkg.monthly_price):''}" placeholder="Pilih paket dahulu" readonly required><small class="field-hint">Harga terisi otomatis sesuai paket yang dipilih.</small></label></div><div class="form-grid two"><label>Tanggal jatuh tempo setiap bulan<select name="due_day" required>${Array.from({length:31},(_,i)=>`<option value="${i+1}" ${dueDay===i+1?'selected':''}>Tanggal ${i+1}</option>`).join('')}</select><small class="field-hint">Bebas diubah; tidak mengikuti tanggal pelanggan dimasukkan. Tanggal 29–31 menyesuaikan hari terakhir bulan yang lebih pendek.</small></label><label>Tanggal mulai layanan<input name="started_at" type="date" value="${c.started_at||today}"><small class="field-hint">Hanya informasi mulai layanan, bukan penentu jatuh tempo.</small></label></div><label>Catatan opsional<textarea name="notes" rows="2">${esc(c.notes||'')}</textarea></label>`;
  }
  if(m.type==='package') { const p=m.data||{}; title=p.id?'Edit paket':'Tambah paket internet'; fields=`<label>Nama paket<input name="name" required value="${esc(p.name||'')}" placeholder="Paket Hemat"></label><div class="form-grid two"><label>Kecepatan<input name="speed" value="${esc(p.speed||'')}" placeholder="Contoh: 20 Mbps"></label><label>Harga per bulan<input name="monthly_price" type="number" min="0" required value="${esc(p.monthly_price??'')}" placeholder="150000"></label></div><label>Deskripsi<input name="description" value="${esc(p.description||'')}" placeholder="Keterangan paket"></label><label>Status<select name="is_active"><option value="true" ${p.is_active!==false?'selected':''}>Aktif</option><option value="false" ${p.is_active===false?'selected':''}>Nonaktif</option></select></label>`; }
 if(m.type==='payment'){
 const p=m.data||{},activeInvoice=state.invoices.find(i=>i.id===p.invoice_id);
 title=p.id?'Edit pembayaran':'Catat pembayaran';
 fields=`<label>Pelanggan<select name="customer_id" required id="payment-customer"><option value="">Pilih pelanggan…</option>${state.customers.map(c=>`<option value="${c.id}" ${p.customer_id===c.id?'selected':''}>${esc(c.full_name)}</option>`).join('')}</select></label><label>Tagihan terkait<select name="invoice_id" id="payment-invoice"><option value="">Tanpa tagihan khusus</option>${state.invoices.filter(i=>i.status!=='paid'||i.id===activeInvoice?.id).map(i=>`<option value="${i.id}" data-customer="${i.customer_id}" data-amount="${i.amount}" ${p.invoice_id===i.id?'selected':''}>${esc(state.customers.find(c=>c.id===i.customer_id)?.full_name||'Pelanggan')} · ${monthFmt(i.period)} · ${money(i.amount)}</option>`).join('')}</select><small class="field-hint">Tagihan harus berasal dari pelanggan yang sama.</small></label><div class="form-grid two"><label>Jumlah dibayar<input name="amount" type="number" min="0.01" step="0.01" value="${esc(p.amount??'')}" required></label><label>Metode<select name="method">${['Tunai','Transfer bank','E-wallet','Lainnya',...state.payments.map(x=>x.method).filter(Boolean)].filter((x,i,a)=>a.indexOf(x)===i).map(x=>`<option value="${esc(x)}" ${(p.method||'Tunai')===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label></div><label>Tanggal pembayaran<input name="paid_at" type="date" value="${String(p.paid_at||today).slice(0,10)}" required></label><label>Catatan<input name="note" value="${esc(p.note||'')}" placeholder="Opsional"></label>`;
 }
 if(m.type==='invoice'){
  const i=m.data||{},c=state.customers.find(c=>c.id===i.customer_id);
  title='Edit tagihan';
  fields=`<p class="modal-intro">Tagihan pelanggan: <b>${esc(c?.full_name||'Pelanggan')}</b>. Status lunas otomatis dihitung dari pembayaran terkait.</p><label>Periode<input name="period" type="month" value="${String(i.period||today).slice(0,7)}" required></label><label>Jatuh tempo<input name="due_date" type="date" value="${esc(i.due_date||today)}" required></label><label>Jumlah tagihan<input name="amount" type="number" step="0.01" min="0" value="${esc(i.amount)}" required></label><label>Catatan<input name="note" value="${esc(i.note||'')}" placeholder="Opsional"></label>`;
 }

 if(m.type==='template') {
    const t=m.data||{}, categories=[...new Map(['tagihan','gangguan','informasi',...state.templates.map(x=>x.category).filter(Boolean)].map(x=>[String(x).trim().toLocaleLowerCase('id'),String(x).trim()])).values()];
    title=t.id?'Edit template':'Buat template pesan';
    fields=`<label>Judul template<input name="title" required value="${esc(t.title||'')}" placeholder="Pengingat tagihan"></label><label>Kategori<input name="category" list="template-category-options" maxlength="40" required value="${esc(t.category||'tagihan')}" placeholder="Pilih atau ketik kategori baru" autocomplete="off"><datalist id="template-category-options">${categories.map(c=>`<option value="${esc(c)}"></option>`).join('')}</datalist><small class="field-hint">Pilih dari saran atau ketik nama kategori baru (misalnya: Promo, Perawatan, atau Pemberitahuan). Kategori yang disimpan dapat digunakan lagi.</small></label><label>Isi pesan<textarea name="message" rows="6" required placeholder="Halo {nama}, tagihan internet bulan ini sebesar {tagihan}…">${esc(t.message||'')}</textarea><small class="field-hint">Gunakan {nama}, {usaha}, {paket}, dan {tagihan} sebagai variabel.</small></label>`;
  }
  if(m.type==='generate') { title='Buat tagihan bulanan'; submit='Buat tagihan'; fields=`<p class="modal-intro">Buat tagihan untuk pelanggan aktif pada bulan terpilih. Tanggal jatuh tempo mengikuti pilihan masing-masing pelanggan, bukan tanggal input data.</p><label>Periode tagihan<input type="month" name="period" value="${state.period.slice(0,7)}" required></label><div class="soft-callout">${state.customers.filter(c=>c.status==='active').length} pelanggan aktif · Tagihan yang sudah ada tidak akan diduplikasi.</div>`; }
 return `<div class="modal-backdrop"><section class="modal-card" role="dialog" aria-modal="true" aria-label="${title}"><header><div><span class="eyebrow">BANTU BERES WIFI PRO</span><h2>${title}</h2></div><button class="icon-button" data-close-modal aria-label="Tutup">×</button></header><form id="modal-form" data-type="${m.type}" data-id="${m.data?.id||''}"><div class="modal-fields">${fields}</div><footer><button type="button" class="btn secondary" data-close-modal>Batal</button><button class="btn primary">${submit}</button></footer></form></section></div>`;
}


const protectedPages = new Set(['dashboard','customers','packages','invoices','payments','messages','settings','guide']);
const publicPages = new Set(['login','register']);
let intendedPage = 'dashboard';
function routeName() {
 const name = decodeURIComponent((window.location.hash || '').replace(/^#\/?/, '').split('?')[0]).replace(/^\//, '');
 return publicPages.has(name) || protectedPages.has(name) ? name : (state.user ? 'dashboard' : 'login');
}
function goTo(page) {
 window.location.hash = '/'+page;
 syncRoute();
}
function syncRoute() {
 if (!state.authChecked) { app.innerHTML = loadingView(); return; }
 let route = routeName();
 if (state.user) {
  if (publicPages.has(route)) {
   route = 'dashboard';
   window.history.replaceState(null, '', '#/dashboard');
  }
  state.page = route;
 } else if (!publicPages.has(route)) {
  intendedPage = route;
  route = 'login';
  window.history.replaceState(null, '', '#/login');
 }
 render();
}
function render() {
 if (!state.authChecked) { app.innerHTML = loadingView(); return; }
 if (state.user) { try { app.innerHTML = shell(); } catch (error) { console.error('WiFi Pro render error', error); app.innerHTML = `<main class="loading-screen"><div class="error-recovery"><h2>Halaman belum dapat ditampilkan</h2><p>Terjadi kendala saat memuat dashboard. Data akun Anda tetap tersimpan.</p><button class="btn primary" id="recover-reload">Muat ulang aplikasi</button><button class="btn secondary" id="recover-logout">Keluar akun</button></div></main>`; } return; }
 app.innerHTML = authView();
 const signup = routeName() === 'register';
 const extra = document.querySelector('#signup-extra');
 if (!extra) return;
 extra.hidden = !signup;
 document.querySelector('#auth-title').textContent = signup ? 'Buat akun WiFi Pro' : 'Masuk ke akun';
 document.querySelector('#auth-desc').textContent = signup ? 'Daftarkan usaha Anda untuk mulai mengelola pelanggan.' : 'Kelola layanan WiFi Anda dengan lebih rapi.';
 document.querySelector('#auth-submit').textContent = signup ? 'Daftar akun' : 'Masuk';
 document.querySelector('#auth-switch-text').textContent = signup ? 'Sudah punya akun?' : 'Belum punya akun?';
 document.querySelector('#auth-switch').textContent = signup ? 'Masuk' : 'Daftar sekarang';
 document.querySelector('[name=password]').autocomplete = signup ? 'new-password' : 'current-password';
 const identifierInput = document.querySelector('[name=username]');
 identifierInput.pattern = signup ? '[A-Za-z0-9._-]{3,32}' : '.*';
 identifierInput.maxLength = signup ? 32 : 254;
 identifierInput.title = signup ? 'Gunakan 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.' : 'Masukkan username atau email login Anda.';
 document.querySelector('#auth-id-label').textContent = signup ? 'Username' : 'Username atau email';
 document.querySelector('#auth-id-hint').textContent = signup ? 'Username digunakan untuk login tanpa email.' : 'Gunakan username lama atau email yang sudah ditautkan ke akun.';
}
window.addEventListener('hashchange', syncRoute);
async function loadData() {
 state.loading=true; render();
 const uid=state.user.id;
 try {
  let {data:profile}=await supabase.from('profiles').select('*').eq('id',uid).maybeSingle();
  if(!profile) { const meta=state.user.user_metadata||{}; const {data,error}=await supabase.from('profiles').insert({id:uid,business_name:meta.business_name||'WiFi Saya',owner_name:meta.owner_name||null}).select().single(); if(error) throw error; profile=data; }
  if (state.user?.id !== uid) return;
  state.profile=profile;
  const names=['customers','internet_packages','invoices','payments','message_templates'];
  const results=await Promise.all(names.map(n=>n==='payments'?readPaymentHistory((from,to)=>supabase.from(n).select('*').eq('user_id',uid).order('paid_at',{ascending:false}).order('id',{ascending:false}).range(from,to)):supabase.from(n).select('*').order('created_at',{ascending:false}).limit(1500)));
  if (state.user?.id !== uid) return;
  results.forEach((r,i)=>{if(r.error)throw r.error;state[{customers:'customers',internet_packages:'packages',invoices:'invoices',payments:'payments',message_templates:'templates'}[names[i]]]=r.data||[];});
  state.selectedCustomers=new Set([...state.selectedCustomers].filter(id=>state.customers.some(c=>c.id===id)));
  state.selectedPayments=new Set([...state.selectedPayments].filter(id=>state.payments.some(p=>p.id===id)));
  if(!state.templates.length){const defaults=[{title:'Pengingat tagihan',category:'tagihan',message:'Halo {nama}, kami mengingatkan tagihan layanan internet dari {usaha} sebesar {tagihan}. Silakan konfirmasi setelah melakukan pembayaran. Terima kasih.'},{title:'Informasi layanan',category:'informasi',message:'Halo {nama}, kami dari {usaha} ingin menyampaikan informasi terkait layanan internet paket {paket} Anda. Terima kasih.'},{title:'Informasi gangguan',category:'gangguan',message:'Halo {nama}, saat ini kami sedang menangani kendala jaringan di area Anda. Mohon maaf atas ketidaknyamanannya. Kami akan memberi kabar setelah layanan kembali normal.'}].map(x=>({...x,user_id:uid}));const {data,error}=await supabase.from('message_templates').insert(defaults).select();if(error)throw error;state.templates=data||[];}
 } catch(e) { toast(e.message||'Data belum berhasil dimuat. Muat ulang untuk mencoba lagi.','error'); }
 state.loading=false; if (state.user?.id === uid) render();
}
async function refresh() { await loadData(); }
function formObj(form) { return Object.fromEntries(new FormData(form).entries()); }
async function saveRecord(form) {
 const type=form.dataset.type, id=form.dataset.id, v=formObj(form), uid=state.user.id; let table, payload;
 if(type==='customer'){
   const pkg=state.packages.find(p=>p.id===v.package_id),dueDay=Number(v.due_day);
   if(!pkg)throw new Error('Pilih paket internet terlebih dahulu agar harga pelanggan terisi otomatis.');
   if(!Number.isInteger(dueDay)||dueDay<1||dueDay>31)throw new Error('Pilih tanggal jatuh tempo antara 1 sampai 31.');
   table='customers';
   payload={...v,user_id:uid,package_id:pkg.id,monthly_price:Number(pkg.monthly_price),due_day:dueDay};
  }
 if(type==='package'){table='internet_packages';payload={...v,user_id:uid,monthly_price:Number(v.monthly_price),is_active:v.is_active==='true'};}
 if(type==='template'){
   const category=String(v.category||'').trim().replace(/\s+/g,' ');
   if(category.length<2||category.length>40)throw new Error('Nama kategori harus terdiri dari 2–40 karakter.');
   const existing=['tagihan','gangguan','informasi',...state.templates.map(t=>t.category)].find(c=>String(c||'').toLocaleLowerCase('id')===category.toLocaleLowerCase('id'));
   table='message_templates';payload={...v,user_id:uid,category:existing||category};
  }
 if(type==='payment'){
  const amount=Number(v.amount);
  if(!Number.isFinite(amount)||amount<=0)throw new Error('Jumlah pembayaran harus lebih dari nol.');
  if(!state.customers.some(c=>c.id===v.customer_id))throw new Error('Pilih pelanggan yang benar.');
  const linked=state.invoices.find(i=>i.id===v.invoice_id);
  if(v.invoice_id&&(!linked||linked.customer_id!==v.customer_id))throw new Error('Tagihan tidak sesuai pelanggan.');
  const payload={customer_id:v.customer_id,invoice_id:linked?.id||null,amount,method:v.method,paid_at:`${v.paid_at}T12:00:00`,note:v.note||null};
  const {data,error}=id?await supabase.from('payments').update(payload).eq('id',id).eq('user_id',uid).select('id'):await supabase.from('payments').insert({...payload,user_id:uid}).select('id');
  if(error)throw error;
  if(data?.length!==1)throw new Error('Pembayaran gagal disimpan.');
  state.modal=null;await refresh();if(!id){try{await showTransactionDocument('payment',data[0].id);}catch(err){toast('Pembayaran tersimpan, tetapi struk belum dapat dibuka: '+err.message,'error');}}toast(id?'Pembayaran diperbarui.':'Pembayaran dicatat. Pilih Struk untuk mencetak atau membagikan PDF.');return;
 }
 if(type==='invoice'){
  if(!state.invoices.some(i=>i.id===id))throw new Error('Tagihan tidak ditemukan.');
  const amount=Number(v.amount);
  if(!Number.isFinite(amount)||amount<0)throw new Error('Nominal tagihan tidak valid.');
  const {data,error}=await supabase.from('invoices').update({period:`${v.period}-01`,due_date:v.due_date,amount,note:v.note||null}).eq('id',id).eq('user_id',uid).select('id');
  if(error)throw error;
  if(data?.length!==1)throw new Error('Tagihan gagal diperbarui.');
  state.modal=null;await refresh();toast('Tagihan diperbarui.');return;
 }
 if(type==='generate') {
  const [year,month]=v.period.split('-').map(Number); state.period=`${v.period}-01`;
  const active=state.customers.filter(c=>c.status==='active'); const existed=new Set(state.invoices.map(i=>`${i.customer_id}:${i.period.slice(0,7)}`));
  const records=active.filter(c=>!existed.has(`${c.id}:${v.period}`)).map(c=>({user_id:uid,customer_id:c.id,period:`${v.period}-01`,amount:Number(c.monthly_price),due_date:`${v.period}-${String(Math.min(Number(c.due_day)||1,new Date(year,month,0).getDate())).padStart(2,'0')}`,status:'unpaid'}));
  if(!records.length){toast('Tidak ada tagihan baru. Pelanggan mungkin sudah memiliki tagihan periode ini.','error');state.modal=null;render();return;}
  const {error}=await supabase.from('invoices').insert(records);if(error)throw error;toast(`${records.length} tagihan berhasil dibuat`);state.modal=null;await refresh();return;
 }
 const result=id?await supabase.from(table).update(payload).eq('id',id):await supabase.from(table).insert(payload);
 if(result.error)throw result.error; state.modal=null;toast('Data berhasil disimpan');await refresh();
}
async function saveSettings(form) {
 const v=formObj(form);
 const fields=['owner_name','owner_phone','owner_role','business_name','business_type','business_phone','business_whatsapp','business_email','business_website','business_address','business_village','business_district','business_city','business_province','business_postal_code','service_area','business_description','operating_hours','bank_name','bank_account_number','bank_account_holder','payment_instructions','whatsapp_country_code'];
 const payload=Object.fromEntries(fields.map(key=>[key,String(v[key]||'').trim()]));
 if(!payload.business_name)throw new Error('Nama usaha wajib diisi.');
 if(payload.whatsapp_country_code&&!/^\d{1,5}$/.test(payload.whatsapp_country_code))throw new Error('Kode negara WhatsApp hanya boleh berisi angka, contohnya 62.');
 if(payload.business_website&&!/^https?:\/\/\S+$/i.test(payload.business_website))throw new Error('Alamat website harus dimulai dengan https:// atau http://.');
 payload.whatsapp_country_code=payload.whatsapp_country_code||'62';
 payload.updated_at=new Date().toISOString();
 const button=form.querySelector('button[type=submit]');
 if(button){button.disabled=true;button.textContent='Menyimpan…';}
 try{
   const {data,error}=await supabase.from('profiles').update(payload).eq('id',state.user.id).select().single();
   if(error)throw error;
   state.profile=data;
   toast('Profil pengguna dan bisnis berhasil disimpan');
   render();
 }finally{if(button?.isConnected){button.disabled=false;button.textContent='✓ Simpan perubahan';}}
}
async function checkLinkedHistory(ids){
 const [invoices,payments]=await Promise.all([
  supabase.from('invoices').select('customer_id').in('customer_id',ids),
  supabase.from('payments').select('customer_id').in('customer_id',ids)
 ]);
 if(invoices.error)throw invoices.error;
 if(payments.error)throw payments.error;
 return financialCustomerIds(ids,invoices.data||[],payments.data||[]);
}
async function deleteSelectedCustomers(){
 const ids=[...state.selectedCustomers].filter(id=>state.customers.some(c=>c.id===id));
 if(!ids.length)throw new Error('Pilih pelanggan yang akan dihapus.');
 if(ids.length>100)throw new Error('Maksimal 100 pelanggan per penghapusan.');
 const linked=await checkLinkedHistory(ids);
 if(linked.size)throw new Error(linked.size+' pelanggan memiliki riwayat keuangan. Keluarkan dari pilihan dan coba lagi.');
 const {data,error}=await supabase.from('customers').delete().eq('user_id',state.user.id).in('id',ids).select('id');
 if(error)throw error;
 const removed=new Set((data||[]).map(c=>c.id));
 if(!removed.size)throw new Error('Tidak ada record yang dihapus. Periksa izin akun.');
 state.selectedCustomers=new Set(ids.filter(id=>!removed.has(id)));
 state.modal=null;
 await refresh();
 toast(removed.size+' pelanggan berhasil dihapus permanen.'+(removed.size<ids.length?' Sebagian belum terhapus.':''));
}
async function deleteSelectedPayments(){
 const ids=[...state.selectedPayments].filter(id=>state.payments.some(p=>p.id===id));
 if(!ids.length)throw new Error('Pilih pembayaran terlebih dahulu.');
 if(ids.length>100)throw new Error('Maksimal 100 pembayaran sekaligus.');
 const {data,error}=await supabase.from('payments').delete().eq('user_id',state.user.id).in('id',ids).select('id');
 if(error)throw error;
 const removed=new Set((data||[]).map(x=>x.id));
 if(!removed.size)throw new Error('Tidak ada pembayaran yang terhapus.');
 state.selectedPayments=new Set(ids.filter(id=>!removed.has(id)));state.modal=null;
 await refresh();toast(removed.size+' pembayaran dihapus permanen.'+(removed.size<ids.length?' Sebagian belum terhapus.':''));
}
async function deleteRecord(token){
 const [type,id]=String(token||'').split(':');
 const map={customer:'customers',package:'internet_packages',invoice:'invoices',template:'message_templates',payment:'payments'};
 if(!map[type]||!id)throw new Error('Data tidak valid.');
 if(type==='customer'&&(await checkLinkedHistory([id])).size)throw new Error('Data pelanggan masih memiliki tagihan atau pembayaran dan tidak boleh dihapus.');
 const {data,error}=await supabase.from(map[type]).delete().eq('id',id).eq('user_id',state.user.id).select('id');
 if(error)throw error;
 if(data?.length!==1)throw new Error('Record belum terhapus. Periksa izin pengguna.');
 state.selectedCustomers.delete(id);state.selectedPayments.delete(id);state.modal=null;
 await refresh();
 toast('Data berhasil dihapus permanen.');
 return true;
}

function waNumber(phone,country) { let n=String(phone||'').replace(/\D/g,'');if(n.startsWith('0'))n=(country||'62')+n.slice(1);else if(!n.startsWith(country||'62'))n=(country||'62')+n;return n; }
function openWhatsApp(c,message) { if(!c?.phone){toast('Nomor WhatsApp pelanggan belum diisi.','error');return;}const p=state.profile||{};const pkg=state.packages.find(x=>x.id===c.package_id);const text=String(message||'').replaceAll('{nama}',c.full_name||'').replaceAll('{usaha}',p.business_name||'').replaceAll('{paket}',pkg?.name||'').replaceAll('{tagihan}',money(c.monthly_price));window.open(`https://wa.me/${waNumber(c.phone,p.whatsapp_country_code)}?text=${encodeURIComponent(text)}`,'_blank','noopener,noreferrer'); }
function messageInvoice(id){const i=state.invoices.find(x=>x.id===id);const c=state.customers.find(x=>x.id===i?.customer_id);if(!c)return;const defaultMsg=`Halo ${c.full_name}, kami mengingatkan tagihan WiFi bulan ${monthFmt(i.period)} sebesar ${money(i.amount)} jatuh tempo ${dateFmt(i.due_date)}. Terima kasih.`;openWhatsApp(c,defaultMsg);}
async function prepareCustomerImport(file) {
 try {
  const items=await readCustomerFile(file);
  const draft=validateCustomerRows(items,state.packages,state.customers,state.user.id,today);
  state.importDraft={...draft,filename:file.name};
  state.modal={type:'import-preview'};
  render();
 } catch(err){toast(err.message||'Gagal membaca file pelanggan.','error');}
}

app.addEventListener('click', async e=>{
 const page=e.target.closest('[data-page]');if(page){if(!state.user)return;state.search='';state.selectedCustomers.clear();state.duplicatesOnly=false;state.selectedPayments.clear();state.paymentDuplicatesOnly=false;goTo(page.dataset.page);return;}
 if(e.target.closest('[data-action="show-release"]')){state.modal={type:'release-news'};render();return;}
 if(e.target.closest('[data-action="close-release"]')){localStorage.setItem('wifi-payment-edit-v2:'+state.user.id,'read');render();return;}
 if(e.target.closest('[data-action="go-cleanup"]')){localStorage.setItem('wifi-payment-edit-v2:'+state.user.id,'read');state.modal=null;goTo('customers');return;}
 if(e.target.closest('[data-action="go-payments"]')){state.modal=null;goTo('payments');return;}
 if(e.target.closest('[data-action="filter-payment-duplicates"]')){state.selectedPayments.clear();state.paymentDuplicatesOnly=!state.paymentDuplicatesOnly;render();return;}
 if(e.target.closest('[data-action="clear-payment-selection"]')){state.selectedPayments.clear();render();return;}
 if(e.target.closest('[data-action="delete-selected-payments"]')){if(state.selectedPayments.size){state.modal={type:'confirm-payment-bulk'};render();}return;}
 if(e.target.closest('[data-action="filter-duplicates"]')){state.duplicatesOnly=!state.duplicatesOnly;render();return;}
 if(e.target.closest('[data-action="clear-selection"]')){state.selectedCustomers.clear();render();return;}
 if(e.target.closest('[data-action="delete-selected"]')){if(state.selectedCustomers.size){state.modal={type:'confirm-bulk-delete'};render();}return;}
 if(e.target.closest('.mobile-menu')){document.querySelector('.sidebar')?.classList.toggle('mobile-open');return;}
 if(e.target.closest('.theme-toggle')){state.theme=state.theme==='light'?'dark':'light';localStorage.setItem('wifi-theme',state.theme);document.documentElement.dataset.theme=state.theme;render();return;}
 const theme=e.target.closest('[data-theme-set]');if(theme){state.theme=theme.dataset.themeSet;localStorage.setItem('wifi-theme',state.theme);document.documentElement.dataset.theme=state.theme;render();return;}
 const modal=e.target.closest('[data-modal]');if(modal){state.modal={type:modal.dataset.modal};render();return;}
 if(e.target.closest('button[data-close-modal]')){state.modal=null;render();return;}

 const docButton=e.target.closest('[data-document]');
 if(docButton){
  const [kind,recordId]=docButton.dataset.document.split(':');
  try{await showTransactionDocument(kind,recordId);}catch(err){toast(err.message||'Gagal membuka dokumen.','error');}
  return;
 }
 const receiptAction=e.target.closest('[data-document-action]');
 if(receiptAction){
  try{
   const doc=currentTransactionDocument();
   if(!doc)throw new Error('Transaksi tidak ditemukan.');
   const size=Number(document.querySelector('#receipt-paper-size')?.value||80);
   const action=receiptAction.dataset.documentAction;
   if(action==='print'){printTransactionDocument(doc,size);return;}
   receiptAction.disabled=true;
   receiptAction.textContent=action==='share'?'Menyiapkan berkas…':'Membuat PDF…';
   if(action==='pdf'){
    const blob=await transactionPdf(doc,size);
    downloadTransactionPdf(blob,doc.filename);
    toast('PDF siap diunduh.');
   }else if(action==='share'){
    const result=await shareTransactionPdf(doc,size);
    if(result==='downloaded')toast('PDF diunduh. Lampirkan berkas tersebut ke WhatsApp pelanggan.');
   }
  }catch(err){
   if(err?.name!=='AbortError')toast(err?.message||'Gagal memproses struk.','error');
  }finally{
   receiptAction.disabled=false;
   receiptAction.textContent=receiptAction.dataset.documentAction==='pdf'?'↓   Unduh PDF':receiptAction.dataset.documentAction==='share'?'↗   Bagikan ke WhatsApp / Aplikasi':'▣   Cetak Struk';
  }
  return;
 }
 const edit=e.target.closest('[data-edit]');if(edit){const [type,id]=edit.dataset.edit.split(':');const map={customer:'customers',package:'packages',template:'templates',invoice:'invoices',payment:'payments'};const data=state[map[type]]?.find(x=>x.id===id);if(!data){toast('Data tidak ditemukan.','error');return;}state.modal={type,data};render();return;}
 const del=e.target.closest('[data-delete]');if(del){state.modal={type:'confirm-delete',token:del.dataset.delete};render();return;}
 const payBulk=e.target.closest('[data-confirm-payment-bulk]');
 if(payBulk){if(payBulk.disabled)return;payBulk.disabled=true;payBulk.textContent='Menghapus…';try{await deleteSelectedPayments();}catch(err){toast(err.message||'Gagal menghapus pembayaran.','error');payBulk.disabled=false;payBulk.textContent='Coba lagi';}return;}
 const bulkConfirm=e.target.closest('[data-confirm-bulk]');
 if(bulkConfirm){if(bulkConfirm.disabled)return;bulkConfirm.disabled=true;bulkConfirm.textContent='Menghapus…';try{await deleteSelectedCustomers();}catch(err){toast(err.message||'Penghapusan gagal.','error');bulkConfirm.disabled=false;bulkConfirm.textContent='Coba hapus lagi';}return;}
 const confirmDelete=e.target.closest('[data-confirm-delete]');
 if(confirmDelete){
   if(confirmDelete.disabled)return;
   confirmDelete.disabled=true;confirmDelete.textContent='Menghapus…';
   try { const ok=await deleteRecord(confirmDelete.dataset.confirmDelete);if(!ok){confirmDelete.disabled=false;confirmDelete.textContent='Ya, hapus permanen';} }
   catch(err){toast(err.message||'Penghapusan gagal. Coba lagi.','error');confirmDelete.disabled=false;confirmDelete.textContent='Ya, hapus permanen';}
   return;
 }
 const templateDownload=e.target.closest('[data-template-format]');
 if(templateDownload){const btn=templateDownload;btn.disabled=true;try{await downloadCustomerTemplate(btn.dataset.templateFormat);toast('Template berhasil diunduh.');}catch(err){toast(err.message||'Gagal mengunduh template.','error');}finally{btn.disabled=false;}return;}
 const exportButton=e.target.closest('[data-export-format]');
 if(exportButton){const btn=exportButton;btn.disabled=true;try{await exportCustomerData(btn.dataset.exportFormat,state.customers,state.packages,today);toast('Data pelanggan berhasil diekspor.');}catch(err){toast(err.message||'Gagal mengekspor data.','error');}finally{btn.disabled=false;}return;}
 const importButton=e.target.closest('[data-confirm-import]');
 if(importButton){
   const draft=state.importDraft;
   if(importButton.disabled||!draft||draft.errors.length||!draft.records.length)return;
   importButton.disabled=true;importButton.textContent='Mengimpor…';
   try{
     const {error}=await supabase.from('customers').insert(draft.records);
     if(error)throw error;
     const count=draft.records.length;
     state.importDraft=null;state.modal=null;toast(count+' pelanggan berhasil diimpor.');
     await refresh();
   }catch(err){toast(err.message||'Impor gagal. Tidak ada konfirmasi sukses.','error');importButton.disabled=false;importButton.textContent='Coba impor lagi';}
   return;
 }
 const generate=e.target.closest('[data-action="generate-invoices"]');if(generate){state.modal={type:'generate'};render();return;}
 if(e.target.closest('[data-action="export-customers"]')){await exportCustomerData('csv',state.customers,state.packages,today);return;}
 const mi=e.target.closest('[data-message-invoice]');if(mi){messageInvoice(mi.dataset.messageInvoice);return;}
 const mc=e.target.closest('[data-message-customer]');if(mc){const c=state.customers.find(x=>x.id===mc.dataset.messageCustomer);openWhatsApp(c,`Halo ${c.full_name}, kami dari ${state.profile?.business_name||'WiFi kami'}. Ada informasi terkait layanan internet Anda. Terima kasih.`);return;}
 const pi=e.target.closest('[data-pay-invoice]');if(pi){state.modal={type:'payment',invoice:pi.dataset.payInvoice};render();setTimeout(()=>{const i=state.invoices.find(x=>x.id===pi.dataset.payInvoice);const c=document.querySelector('[name=customer_id]');const inv=document.querySelector('[name=invoice_id]');if(i&&c&&inv){c.value=i.customer_id;inv.value=i.id;const amt=document.querySelector('[name=amount]');if(amt)amt.value=i.amount;}},0);return;}
 if(e.target.closest('[data-action="send-message"]')){const id=document.querySelector('#message-customer')?.value;const c=state.customers.find(x=>x.id===id);const t=document.querySelector('#message-body')?.value||'';if(!c||!t){toast('Pilih pelanggan dan isi pesan terlebih dahulu.','error');return;}openWhatsApp(c,t);return;}
 if(e.target.closest('.logout')){const {error}=await supabase.auth.signOut();if(error){toast(error.message,'error');return;}clearPrivateState();goTo('login');return;}
 if(e.target.closest('#auth-switch')){goTo(routeName()==='register'?'login':'register');return;}
});
app.addEventListener('click',async e=>{
 if(e.target.closest('#recover-reload')) { window.location.reload(); return; }
 if(e.target.closest('#recover-logout')) { await supabase.auth.signOut(); clearPrivateState(); goTo('login'); }
});
app.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target;
 if(f.id==='auth-form'){const fd=new FormData(f),identifier=String(fd.get('username')||'').trim().toLowerCase(),password=fd.get('password'),signup=!document.querySelector('#signup-extra').hidden;const btn=document.querySelector('#auth-submit');btn.disabled=true;btn.textContent='Memproses…';try{if(signup&&!/^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/.test(identifier))throw new Error('Username harus 3–32 karakter dan hanya memakai huruf, angka, titik, garis bawah, atau tanda hubung.');const email=signup?`${identifier}@wifi-users.bantuberes.com`:(identifier.includes('@')?identifier:`${identifier}@wifi-users.bantuberes.com`);if(signup){const {data:created,error:registerError}=await supabase.functions.invoke('register-owner',{body:{username:identifier,password:String(password),businessName:String(fd.get('business')||'').trim(),ownerName:String(fd.get('owner')||'').trim()}});if(registerError||!created?.ok){let detail=created?.error||'';if(!detail&&registerError){try{detail=String((await registerError.context?.json?.())?.error||'')}catch{/* Keep a safe fallback. */}}throw new Error(detail||'Pendaftaran belum berhasil. Silakan coba lagi.');}const {data:loggedIn,error:loginError}=await supabase.auth.signInWithPassword({email,password:String(password)});if(loginError||!loggedIn.user)throw new Error('Akun berhasil dibuat. Silakan masuk menggunakan username dan kata sandi yang sama.');state.user=loggedIn.user;goTo(intendedPage);await loadData();}else{const {data,error}=await signInWithIdentifier(supabase,identifier,password);if(error)throw error;state.user=data.user;goTo(intendedPage);await loadData();}}catch(err){const message=String(err?.message||'');toast(message||'Tidak dapat memproses akun.','error');}finally{if(btn){btn.disabled=false;btn.textContent=signup?'Daftar akun':'Masuk';}}return;}
 if(f.id==='modal-form'){const b=f.querySelector('button[type=submit],button:not([type])');if(b){b.disabled=true;b.textContent='Menyimpan…';}try{await saveRecord(f);}catch(err){toast(err.message||'Tidak dapat menyimpan data.','error');if(b){b.disabled=false;b.textContent='Simpan';}}return;}
 if(f.id==='settings-form'){try{await saveSettings(f);}catch(err){toast(err.message||'Tidak dapat menyimpan pengaturan.','error');}return;}
});
app.addEventListener('input',e=>{if(e.target.id==='table-search'){const pos=e.target.selectionStart;if(state.page==='payments')state.selectedPayments.clear();state.search=e.target.value;render();const x=document.querySelector('#table-search');x?.focus();x?.setSelectionRange(pos,pos);}});
app.addEventListener('change',async e=>{
  if(e.target.matches('[data-select-payment]')){const id=e.target.dataset.selectPayment;e.target.checked?state.selectedPayments.add(id):state.selectedPayments.delete(id);render();return;}
 if(e.target.id==='payment-period'){state.paymentPeriod=e.target.value;state.selectedPayments.clear();render();return;}
 if(e.target.id==='select-all-payments'){const visible=visiblePayments(state.payments,state.customers,state.paymentPeriod,state.search,state.paymentDuplicatesOnly,duplicatePaymentIds(state.payments));visible.forEach(p=>e.target.checked?state.selectedPayments.add(p.id):state.selectedPayments.delete(p.id));render();return;}
 if(e.target.matches('[data-select-customer]')){const id=e.target.dataset.selectCustomer;if(e.target.checked)state.selectedCustomers.add(id);else state.selectedCustomers.delete(id);render();return;}
 if(e.target.id==='select-all-customers'){const q=state.search.toLowerCase(),dups=duplicateCustomerIds(state.customers);const visible=state.customers.filter(c=>[c.full_name,c.phone,c.address].join(' ').toLowerCase().includes(q)).filter(c=>!state.duplicatesOnly||dups.has(c.id));visible.forEach(c=>e.target.checked?state.selectedCustomers.add(c.id):state.selectedCustomers.delete(c.id));render();return;}
 if(e.target.id==='customer-package'){
    const pkg=state.packages.find(p=>p.id===e.target.value),price=document.querySelector('#customer-monthly-price');
    if(price)price.value=pkg?Number(pkg.monthly_price):'';
    return;
  }
 if(e.target.id==='customer-import-file'&&e.target.files?.[0]){const file=e.target.files[0];e.target.value='';await prepareCustomerImport(file);return;}
 if(e.target.id==='receipt-paper-size'){const el=document.querySelector('.receipt-preview');if(el)el.style.setProperty('--paper-mm',e.target.value==='58'?'58mm':'80mm');return;}
  if(e.target.id==='invoice-period'){state.period=`${e.target.value}-01`;render();}
 if(e.target.id==='message-template'){const t=state.templates.find(x=>x.id===e.target.value);const body=document.querySelector('#message-body');if(t&&body)body.value=t.message;}
 if(e.target.id==='payment-invoice'){const opt=e.target.selectedOptions[0],customer=document.querySelector('#payment-customer'),amount=document.querySelector('[name=amount]');if(opt?.dataset.customer&&customer)customer.value=opt.dataset.customer;if(opt?.dataset.amount&&amount&&!document.querySelector('#modal-form')?.dataset.id)amount.value=opt.dataset.amount;}
 if(e.target.id==='payment-customer'){const select=document.querySelector('#payment-invoice');if(select?.selectedOptions[0]?.dataset.customer&&select.selectedOptions[0].dataset.customer!==e.target.value)select.value='';}
});

function clearPrivateState() {
 state.user=null; state.profile=null; state.customers=[]; state.packages=[];
 state.invoices=[]; state.payments=[]; state.templates=[]; state.modal=null; state.importDraft=null;
 state.search=''; state.selectedCustomers.clear();state.duplicatesOnly=false;state.selectedPayments.clear();state.paymentDuplicatesOnly=false;state.paymentPeriod='current'; state.authChecked=true;
}
async function boot(){
 if (!supabase) { state.authChecked=true; syncRoute(); return; }
 const {data, error} = await supabase.auth.getUser();
 state.authChecked = true;
 if (!error && data.user) {
  state.user = data.user;
  syncRoute();
  await loadData();
 } else {
  clearPrivateState();
  syncRoute();
 }
 supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
   clearPrivateState();
   goTo('login');
  } else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user && (!state.user || state.user.id !== session.user.id)) {
   // Supabase warns against awaiting another Auth API inside this callback.
   setTimeout(async () => {
    const {data: verified, error: verifyError} = await supabase.auth.getUser();
    if (!verifyError && verified.user && !state.user) {
     state.user = verified.user;
     state.authChecked = true;
     goTo(intendedPage);
     await loadData();
    }
   }, 0);
  }
 });
}
boot();
