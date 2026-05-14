/* =============================================
   PET! — Personal Expense Tracker
   app.js — Full Application Logic
   ============================================= */

'use strict';

// ── State ────────────────────────────────────
let expenses = [];
let monthlyBudget = 0;
let chartInstance = null;
let currentChartType = 'doughnut';
let editingId = null;
let confirmCallback = null;
let recognition = null;

const CATEGORY_ICONS = {
  Food: '🍔', Transport: '🚌', School: '📚',
  Shopping: '🛍️', Health: '💊', Entertainment: '🎮',
  Bills: '📄', Other: '📦'
};

const CATEGORY_COLORS = {
  Food: '#f6ad55', Transport: '#63b3ed', School: '#9f7aea',
  Shopping: '#fc8181', Health: '#68d391', Entertainment: '#f687b3',
  Bills: '#76e4f7', Other: '#a0aec0'
};

// ── Helpers ───────────────────────────────────
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const fmt = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().split('T')[0];
const getEl = id => document.getElementById(id);

// ── LocalStorage ──────────────────────────────
function saveData() {
  localStorage.setItem('pet_expenses', JSON.stringify(expenses));
  localStorage.setItem('pet_budget', monthlyBudget);
}

function loadData() {
  try {
    expenses = JSON.parse(localStorage.getItem('pet_expenses') || '[]');
    monthlyBudget = parseFloat(localStorage.getItem('pet_budget') || '0');
    const savedKey = localStorage.getItem('pet_api_key');
    const savedProvider = localStorage.getItem('pet_api_provider');
    if (savedKey) getEl('apiKey').value = savedKey;
    if (savedProvider) getEl('apiProvider').value = savedProvider;
    const theme = localStorage.getItem('pet_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    getEl('themeToggle').querySelector('.theme-icon').textContent = theme === 'dark' ? '🌙' : '☀️';
  } catch { expenses = []; }
}

// ── Toast Notifications ───────────────────────
function toast(msg, type = 'info', duration = 3000) {
  const container = getEl('toastContainer');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.animation = 'none';
    el.style.opacity = '0';
    el.style.transform = 'translateX(30px)';
    el.style.transition = '0.3s';
    setTimeout(() => el.remove(), 300);
  }, duration);
}

// ── Confirm Dialog ────────────────────────────
function showConfirm(title, msg, cb) {
  confirmCallback = cb;
  getEl('confirmTitle').textContent = title;
  getEl('confirmMsg').textContent = msg;
  getEl('confirmModal').style.display = 'flex';
}

// ── Current Month ─────────────────────────────
function currentMonthExpenses() {
  const now = new Date();
  return expenses.filter(e => {
    const d = new Date(e.date);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
}

// ── Stats Update ──────────────────────────────
function updateStats() {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const monthly = currentMonthExpenses().reduce((s, e) => s + e.amount, 0);
  const prediction = calcPrediction();

  getEl('totalSpent').textContent = fmt(total);
  getEl('monthlySpent').textContent = fmt(monthly);
  getEl('predictionValue').textContent = fmt(prediction);
  getEl('txnCount').textContent = expenses.length;

  updateBudgetProgress(monthly);
  updatePredictionBanner(prediction);
}

// ── End-of-Month Prediction ───────────────────
function calcPrediction() {
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthTotal = currentMonthExpenses().reduce((s, e) => s + e.amount, 0);
  if (dayOfMonth === 0 || monthTotal === 0) return 0;
  return (monthTotal / dayOfMonth) * daysInMonth;
}

function updatePredictionBanner(prediction) {
  const banner = getEl('predictionBanner');
  const msg = getEl('predictionMsg');
  if (monthlyBudget > 0 && prediction > monthlyBudget * 0.9) {
    msg.textContent = `⚠️ You're on track to spend ${fmt(prediction)} this month — ${prediction > monthlyBudget ? 'over' : 'near'} your ${fmt(monthlyBudget)} budget!`;
    banner.style.display = 'flex';
  } else if (prediction > 0 && monthlyBudget === 0) {
    msg.textContent = `📈 Projected month-end spending: ${fmt(prediction)}. Set a budget to track limits.`;
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}

// ── Budget Progress ───────────────────────────
function updateBudgetProgress(monthly) {
  if (monthlyBudget <= 0) { getEl('budgetProgressWrap').style.display = 'none'; return; }
  const pct = Math.min((monthly / monthlyBudget) * 100, 100);
  const fill = getEl('budgetFill');
  getEl('budgetProgressWrap').style.display = 'flex';
  getEl('budgetUsedLabel').textContent = fmt(monthly) + ' used';
  getEl('budgetRemLabel').textContent = fmt(Math.max(monthlyBudget - monthly, 0)) + ' left';
  fill.style.width = pct + '%';
  fill.className = 'progress-bar-fill' + (pct >= 90 ? ' warn' : '');
  getEl('budgetPct').textContent = pct.toFixed(1) + '%';
  if (pct >= 90) toast(`⚠️ You've used ${pct.toFixed(0)}% of your monthly budget!`, 'warning', 5000);
}

// ── Category Breakdown ────────────────────────
function updateCategoryBreakdown() {
  const container = getEl('categoryBreakdown');
  if (expenses.length === 0) {
    container.innerHTML = '<p class="empty-state">No expenses yet. Start tracking!</p>';
    return;
  }
  const totals = {};
  expenses.forEach(e => { totals[e.category] = (totals[e.category] || 0) + e.amount; });
  const max = Math.max(...Object.values(totals));
  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);

  container.innerHTML = sorted.map(([cat, amt]) => `
    <div class="cat-row">
      <div class="cat-row-header">
        <span class="cat-name">${CATEGORY_ICONS[cat] || '📦'} ${cat}</span>
        <span class="cat-amount">${fmt(amt)}</span>
      </div>
      <div class="cat-bar-track">
        <div class="cat-bar-fill cat-${cat}" style="width:${(amt / max * 100).toFixed(1)}%"></div>
      </div>
    </div>
  `).join('');
}

// ── Chart ─────────────────────────────────────
function updateChart() {
  const canvas = getEl('spendingChart');
  const emptyEl = getEl('chartEmpty');
  if (expenses.length === 0) {
    emptyEl.style.display = 'flex';
    canvas.style.display = 'none';
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    return;
  }
  emptyEl.style.display = 'none';
  canvas.style.display = 'block';

  const totals = {};
  expenses.forEach(e => { totals[e.category] = (totals[e.category] || 0) + e.amount; });
  const labels = Object.keys(totals);
  const data = Object.values(totals);
  const colors = labels.map(l => CATEGORY_COLORS[l] || '#a0aec0');
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#718096' : '#4a5568';

  if (chartInstance) { chartInstance.destroy(); }

  const commonOptions = {
    responsive: true, maintainAspectRatio: true,
    plugins: {
      legend: { labels: { color: textColor, font: { family: 'Outfit', size: 12 }, boxWidth: 12, padding: 16 } },
      tooltip: {
        callbacks: {
          label: ctx => ` ${ctx.label}: ₱${Number(ctx.parsed).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
        }
      }
    }
  };

  if (currentChartType === 'doughnut') {
    chartInstance = new Chart(canvas, {
      type: 'doughnut',
      data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 2, borderColor: isDark ? '#0a0f1e' : '#f0f4ff', hoverOffset: 8 }] },
      options: { ...commonOptions, cutout: '65%' }
    });
  } else {
    chartInstance = new Chart(canvas, {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Amount (₱)', data, backgroundColor: colors + 'cc', borderColor: colors, borderWidth: 1, borderRadius: 6 }] },
      options: {
        ...commonOptions,
        scales: {
          x: { ticks: { color: textColor }, grid: { color: 'rgba(255,255,255,0.04)' } },
          y: { ticks: { color: textColor, callback: v => '₱' + v.toLocaleString() }, grid: { color: 'rgba(255,255,255,0.04)' } }
        }
      }
    });
  }
}

// ── Expense List Render ───────────────────────
function getFilteredExpenses() {
  const q = getEl('searchInput').value.toLowerCase();
  const cat = getEl('filterCategory').value;
  return expenses.filter(e => {
    const matchQ = !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q);
    const matchCat = !cat || e.category === cat;
    return matchQ && matchCat;
  }).sort((a, b) => new Date(b.date) - new Date(a.date));
}

function renderExpenseList() {
  const list = getEl('expenseList');
  const filtered = getFilteredExpenses();
  if (filtered.length === 0) {
    list.innerHTML = `<p class="empty-state" id="listEmpty">${expenses.length === 0 ? 'No expenses yet. Add your first one!' : 'No results match your search.'}</p>`;
    return;
  }
  list.innerHTML = filtered.map(e => `
    <div class="expense-item" data-id="${e.id}">
      <span class="expense-cat-icon">${CATEGORY_ICONS[e.category] || '📦'}</span>
      <div class="expense-details">
        <div class="expense-desc">${escHtml(e.description)}</div>
        <div class="expense-meta">${e.category} · ${formatDate(e.date)}</div>
      </div>
      <span class="expense-amount">-${fmt(e.amount)}</span>
      <div class="expense-actions">
        <button class="exp-btn edit" data-id="${e.id}" title="Edit" aria-label="Edit expense">✏️</button>
        <button class="exp-btn del" data-id="${e.id}" title="Delete" aria-label="Delete expense">🗑️</button>
      </div>
    </div>
  `).join('');
}

function escHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatDate(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Full Refresh ──────────────────────────────
function refresh() {
  updateStats();
  updateCategoryBreakdown();
  updateChart();
  renderExpenseList();
}

// ── Add Expense ───────────────────────────────
function validateForm(amt, cat, desc, date) {
  let valid = true;
  const clearErrors = () => ['amount', 'category', 'description', 'date'].forEach(f => getEl(f + 'Error').textContent = '');
  clearErrors();
  if (!amt || isNaN(amt) || amt <= 0) { getEl('amountError').textContent = 'Enter a valid positive amount.'; valid = false; }
  if (!cat) { getEl('categoryError').textContent = 'Please select a category.'; valid = false; }
  if (!desc || desc.trim().length < 2) { getEl('descriptionError').textContent = 'Description too short.'; valid = false; }
  if (!date) { getEl('dateError').textContent = 'Please pick a date.'; valid = false; }
  return valid;
}

function addExpense(data) {
  expenses.unshift({ id: uid(), ...data });
  saveData();
  refresh();
  toast('Expense added! 💸', 'success');
}

// ── Delete Expense ────────────────────────────
function deleteExpense(id) {
  showConfirm('Delete Expense', 'Are you sure you want to delete this expense?', () => {
    expenses = expenses.filter(e => e.id !== id);
    saveData();
    refresh();
    toast('Expense deleted.', 'info');
  });
}

// ── Edit Expense ──────────────────────────────
function openEditModal(id) {
  const e = expenses.find(ex => ex.id === id);
  if (!e) return;
  editingId = id;
  getEl('editId').value = id;
  getEl('editAmount').value = e.amount;
  getEl('editCategory').value = e.category;
  getEl('editDescription').value = e.description;
  getEl('editDate').value = e.date;
  getEl('editModal').style.display = 'flex';
}

// ── Export CSV ────────────────────────────────
function exportCSV() {
  if (expenses.length === 0) { toast('No expenses to export.', 'warning'); return; }
  const rows = [['ID', 'Amount', 'Category', 'Description', 'Date']];
  expenses.forEach(e => rows.push([e.id, e.amount, e.category, `"${e.description}"`, e.date]));
  const csv = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `expenses_${today()}.csv`; a.click();
  URL.revokeObjectURL(url);
  toast('CSV exported! 📥', 'success');
}

// ── Voice Input ───────────────────────────────
function initVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { getEl('voiceBtn').style.display = 'none'; return; }
  recognition = new SpeechRecognition();
  recognition.lang = 'en-US'; recognition.continuous = false; recognition.interimResults = false;
  recognition.onresult = e => {
    const transcript = e.results[0][0].transcript;
    parseVoiceInput(transcript);
    stopVoice();
  };
  recognition.onerror = () => { stopVoice(); toast('Voice input failed.', 'error'); };
  recognition.onend = stopVoice;
}

function startVoice() {
  if (!recognition) return;
  recognition.start();
  getEl('voiceHint').style.display = 'flex';
  getEl('voiceStatus').textContent = 'Listening… say "50 food lunch"';
  getEl('voiceBtn').style.background = 'rgba(252,129,129,0.15)';
}

function stopVoice() {
  getEl('voiceHint').style.display = 'none';
  getEl('voiceBtn').style.background = '';
}

function parseVoiceInput(text) {
  const amtMatch = text.match(/\d+(\.\d+)?/);
  if (amtMatch) getEl('amount').value = amtMatch[0];
  for (const cat of Object.keys(CATEGORY_ICONS)) {
    if (text.toLowerCase().includes(cat.toLowerCase())) { getEl('category').value = cat; break; }
  }
  const words = text.split(' ').filter(w => !w.match(/^\d/) && !Object.keys(CATEGORY_ICONS).map(c => c.toLowerCase()).includes(w.toLowerCase()));
  getEl('description').value = words.join(' ').trim() || text;
  getEl('date').value = today();
  toast(`Voice: "${text}"`, 'info');
}

// ── Theme Toggle ──────────────────────────────
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('pet_theme', next);
  getEl('themeToggle').querySelector('.theme-icon').textContent = next === 'dark' ? '🌙' : '☀️';
  setTimeout(updateChart, 100);
}

// ── Date Display ──────────────────────────────
function updateDateDisplay() {
  getEl('currentDate').textContent = new Date().toLocaleDateString('en-PH', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
}

// ── AI Analysis ───────────────────────────────
async function analyzeSpending() {
  const apiKey = getEl('apiKey').value.trim();
  const provider = getEl('apiProvider').value;
  if (!apiKey) { toast('Please enter your API key first.', 'error'); return; }
  if (expenses.length === 0) { toast('Add some expenses first!', 'warning'); return; }

  const body = getEl('insightsBody');
  body.innerHTML = `<div class="insights-loading"><div class="spinner"></div><span>Analyzing your spending…</span></div>`;
  getEl('analyzeBtn').disabled = true;

  const summary = buildExpenseSummary();

  try {
    let result;
    if (provider === 'gemini') result = await callGemini(apiKey, summary);
    else if (provider === 'groq') result = await callGroq(apiKey, summary);
    else result = await callOpenAI(apiKey, summary);
    displayInsights(result);
  } catch (err) {
    body.innerHTML = `<div class="insights-idle"><div class="ai-avatar">😞</div><p style="color:var(--danger)">${err.message}</p></div>`;
    toast('AI analysis failed: ' + err.message, 'error', 5000);
  } finally {
    getEl('analyzeBtn').disabled = false;
  }
}

function buildExpenseSummary() {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const catTotals = {};
  expenses.forEach(e => { catTotals[e.category] = (catTotals[e.category] || 0) + e.amount; });
  const prediction = calcPrediction();
  const monthTotal = currentMonthExpenses().reduce((s, e) => s + e.amount, 0);
  const recent = expenses.slice(0, 10).map(e => `${e.category}: ₱${e.amount} (${e.description})`).join(', ');
  return `
User's expense data:
- Total all-time spending: ₱${total.toFixed(2)}
- This month's spending: ₱${monthTotal.toFixed(2)}
- Projected end-of-month total: ₱${prediction.toFixed(2)}
- Monthly budget: ${monthlyBudget > 0 ? '₱' + monthlyBudget : 'Not set'}
- Category totals: ${Object.entries(catTotals).map(([k, v]) => `${k}: ₱${v.toFixed(2)}`).join(', ')}
- Recent transactions (last 10): ${recent}
Please analyze the spending habits and provide 3-5 short, simple, and easy-to-understand insights or recommendations. Use bullet points. You may use **bold text** to emphasize key words. Be friendly, concise, and avoid complex financial jargon.`;
}

async function callGroq(apiKey, prompt) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ model: 'llama-3.1-8b-instant', messages: [{ role: 'user', content: prompt }], max_tokens: 500 })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Groq API error (${res.status})`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || 'No response received.';
}

function displayInsights(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 2);
  const body = getEl('insightsBody');
  body.innerHTML = `<div class="insights-content">${lines.map(l => {
    let cleanLine = l.replace(/^[-*•]\s*/, '');
    let safeHtml = escHtml(cleanLine).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    return `<div class="insight-item"><span class="insight-bullet">✨</span> ${safeHtml}</div>`;
  }).join('')}</div>`;
}

// ── Navigation ────────────────────────────────
function switchView(targetId) {
  document.querySelectorAll('.view-container').forEach(v => v.classList.remove('active-view'));
  getEl(targetId).classList.add('active-view');

  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.querySelector(`.nav-item[data-target="${targetId}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  // Chart.js needs a kick to render correctly after being hidden
  if (targetId === 'view-home') {
    setTimeout(() => {
      if (chartInstance) chartInstance.resize();
      updateChart();
    }, 50);
  }
}

// ── EVENT LISTENERS ───────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  updateDateDisplay();
  initVoice();

  // Navigation
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.target));
  });

  // Set default date
  getEl('date').value = today();

  // Add expense form
  getEl('expenseForm').addEventListener('submit', e => {
    e.preventDefault();
    const amt = parseFloat(getEl('amount').value);
    const cat = getEl('category').value;
    const desc = getEl('description').value.trim();
    const date = getEl('date').value;
    if (!validateForm(amt, cat, desc, date)) return;
    addExpense({ amount: amt, category: cat, description: desc, date });
    e.target.reset();
    getEl('date').value = today();
    switchView('view-home');
  });

  getEl('clearFormBtn').addEventListener('click', () => {
    getEl('expenseForm').reset();
    getEl('date').value = today();
    ['amount', 'category', 'description', 'date'].forEach(f => getEl(f + 'Error').textContent = '');
  });

  // Expense list actions (delegated)
  getEl('expenseList').addEventListener('click', e => {
    const editBtn = e.target.closest('.edit');
    const delBtn = e.target.closest('.del');
    if (editBtn) openEditModal(editBtn.dataset.id);
    if (delBtn) deleteExpense(delBtn.dataset.id);
  });

  // Edit modal form
  getEl('editForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = getEl('editId').value;
    const idx = expenses.findIndex(ex => ex.id === id);
    if (idx === -1) return;
    expenses[idx] = {
      ...expenses[idx],
      amount: parseFloat(getEl('editAmount').value),
      category: getEl('editCategory').value,
      description: getEl('editDescription').value.trim(),
      date: getEl('editDate').value
    };
    saveData(); refresh();
    getEl('editModal').style.display = 'none';
    toast('Expense updated! ✅', 'success');
  });

  getEl('closeModal').addEventListener('click', () => getEl('editModal').style.display = 'none');
  getEl('cancelEdit').addEventListener('click', () => getEl('editModal').style.display = 'none');
  getEl('editModal').addEventListener('click', e => { if (e.target === getEl('editModal')) getEl('editModal').style.display = 'none'; });

  // Confirm dialog
  getEl('confirmYes').addEventListener('click', () => { confirmCallback?.(); getEl('confirmModal').style.display = 'none'; });
  getEl('confirmNo').addEventListener('click', () => getEl('confirmModal').style.display = 'none');
  getEl('confirmModal').addEventListener('click', e => { if (e.target === getEl('confirmModal')) getEl('confirmModal').style.display = 'none'; });

  // Clear all
  getEl('clearAllBtn').addEventListener('click', () => {
    showConfirm('Clear All', 'Delete ALL expenses? This cannot be undone.', () => {
      expenses = []; saveData(); refresh();
      toast('All expenses cleared.', 'info');
    });
  });

  // Export CSV
  getEl('exportBtn').addEventListener('click', exportCSV);

  // Chart type toggle
  getEl('chartDoughnut').addEventListener('click', () => {
    currentChartType = 'doughnut';
    getEl('chartDoughnut').classList.add('active');
    getEl('chartBar').classList.remove('active');
    updateChart();
  });
  getEl('chartBar').addEventListener('click', () => {
    currentChartType = 'bar';
    getEl('chartBar').classList.add('active');
    getEl('chartDoughnut').classList.remove('active');
    updateChart();
  });

  // Search / Filter
  getEl('searchInput').addEventListener('input', renderExpenseList);
  getEl('filterCategory').addEventListener('change', renderExpenseList);

  // Theme toggle
  getEl('themeToggle').addEventListener('click', toggleTheme);

  // Voice input
  getEl('voiceBtn').addEventListener('click', () => {
    if (recognition) startVoice();
    else toast('Voice input not supported in this browser.', 'warning');
  });

  // AI: Save API key
  getEl('saveApiKey').addEventListener('click', () => {
    const key = getEl('apiKey').value.trim();
    const prov = getEl('apiProvider').value;
    if (!key) { toast('Please enter an API key.', 'error'); return; }
    localStorage.setItem('pet_api_key', key);
    localStorage.setItem('pet_api_provider', prov);
    toast('API key saved securely in browser 🔐', 'success');
  });

  // Toggle API key visibility
  getEl('toggleApiKey').addEventListener('click', () => {
    const inp = getEl('apiKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  // AI
  // AI Analyze
  getEl('analyzeBtn').addEventListener('click', analyzeSpending);

  // Budget
  getEl('setBudgetBtn').addEventListener('click', () => {
    const val = parseFloat(getEl('budgetInput').value);
    if (!val || val <= 0) { toast('Enter a valid budget amount.', 'error'); return; }
    monthlyBudget = val;
    saveData();
    const monthly = currentMonthExpenses().reduce((s, e) => s + e.amount, 0);
    updateBudgetProgress(monthly);
    updatePredictionBanner(calcPrediction());
    toast(`Budget set to ${fmt(val)} 🎯`, 'success');
  });

  if (monthlyBudget > 0) getEl('budgetInput').value = monthlyBudget;

  // AI Setup Toggle
  getEl('toggleAiSetup').addEventListener('click', () => {
    const section = getEl('aiSetupSection');
    const arrow = getEl('toggleAiSetup').querySelector('.toggle-arrow');
    const isHidden = section.style.display === 'none';

    section.style.display = isHidden ? 'block' : 'none';
    if (isHidden) {
      arrow.classList.add('open');
      // Smooth scroll to section when opening
      setTimeout(() => {
        section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 100);
    } else {
      arrow.classList.remove('open');
    }
  });

  // Initial render
  refresh();
});
