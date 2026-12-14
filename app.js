import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, getDocs, setDoc, doc, deleteDoc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
const firebaseConfig = {
  apiKey: "AIzaSyD5ZfzCnm-cgeCtcmiDMnmM9lYYBbss_NY",
  authDomain: "word-d92eb.firebaseapp.com",
  projectId: "word-d92eb",
  storageBucket: "word-d92eb.firebasestorage.app",
  messagingSenderId: "37800049744",
  appId: "1:37800049744:web:cddb37a67d24d5da902555",
  measurementId: "G-M4QV8G9GGS"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app); 

// ── State ─────────────────────────────────────────────────────────────────────
let words = []; 
let activeCategory = 'All';
let currentView = 'study';
let studyIndex = 0;
let studyWords = [];
let editingId = null;
let isCustomMode = false; 
let localSearchQuery = '';
let currentSort = 'time_asc';
let draggedCat = null;
let draggedFromTheme = null;
let draggedTheme = null; 
let dragType = null;     
let isQuizMode = false;   
let lastQuizWords = [];   

let themes = { "未分類": ["未分類"] };
let categories = ["未分類"];
let collapsedThemes = [];

let currentUser = null;       
let userProfile = { streak: 0, lastCheckIn: "" }; 
let unsubscribeSettings = null; 
let unsubscribeWords = null;

// ── 帳號與簽到系統 ────────────────────────────────────────────────────────
// ── 帳號與簽到系統 ────────────────────────────────────────────────────────
window.loginWithEmail = async () => {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value.trim();
  if (!email || !password) { await customAlert("請輸入信箱與密碼！", "錯誤"); return; }
  try {
    await signInWithEmailAndPassword(auth, email, password);
    document.getElementById('loginEmail').value = ''; document.getElementById('loginPassword').value = '';
  } catch (error) {
    let msg = "登入失敗，請檢查信箱或密碼。";
    if (error.code === 'auth/invalid-credential') msg = "帳號或密碼錯誤！";
    if (error.code === 'auth/user-not-found') msg = "找不到此帳號，請先註冊。";
    await customAlert(msg, "登入錯誤");
  }
};

window.registerWithEmail = async () => {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value.trim();
  if (!email || !password) { await customAlert("請填寫信箱與密碼來註冊！", "錯誤"); return; }
  if (password.length < 6) { await customAlert("密碼長度至少需要 6 碼！", "錯誤"); return; }
  try {
    await createUserWithEmailAndPassword(auth, email, password);
    await customAlert("註冊成功！已自動為您登入。", "成功");
    document.getElementById('loginEmail').value = ''; document.getElementById('loginPassword').value = '';
  } catch (error) {
    let msg = "註冊失敗：" + error.message;
    if (error.code === 'auth/email-already-in-use') msg = "此信箱已經註冊過了！請直接按登入。";
    if (error.code === 'auth/invalid-email') msg = "信箱格式錯誤！";
    await customAlert(msg, "註冊錯誤");
  }
};

window.logout = async () => {
  const isOk = await customConfirm("確定要登出嗎？", "登出");
  if (isOk) signOut(auth);
};

function getTodayStr() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; }
function getYesterdayStr() { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; }

async function loadUserProfile() {
  const snap = await getDoc(doc(db, "users", currentUser.uid, "settings", "profile"));
  if (snap.exists()) userProfile = snap.data();
  else userProfile = { streak: 0, lastCheckIn: "" };
  updateCheckInUI();
}

function updateCheckInUI() {
  const streakEl = document.getElementById('streakCount');
  if (streakEl) streakEl.innerHTML = `🔥 ${userProfile.streak || 0}`;
}

window.handleCheckIn = async () => {
  const today = getTodayStr();
  if (userProfile.lastCheckIn === today) {
    await customAlert(`你今天已經簽到過了！<br>目前連續簽到：<strong style="color:var(--accent); font-size:1.2rem;">${userProfile.streak}</strong> 天`, '今日已簽到');
    return;
  }
  const yesterday = getYesterdayStr();
  let newStreak = (userProfile.lastCheckIn === yesterday) ? (userProfile.streak || 0) + 1 : 1;
  userProfile.lastCheckIn = today;
  userProfile.streak = newStreak;
  await setDoc(doc(db, "users", currentUser.uid, "settings", "profile"), userProfile, { merge: true });
  updateCheckInUI();
  await customAlert(`🎉 簽到成功！<br>連續簽到：<strong style="color:var(--accent); font-size:1.2rem;">${newStreak}</strong> 天`, '簽到成功');
};

// ── Firebase 雲端操作邏輯 ──────────────────────────────────────────────────
async function saveSettingsToCloud() {
  if (!currentUser) return;
  categories = getAllCategories();
  try {
    await setDoc(doc(db, "users", currentUser.uid, "settings", "global"), {
      themes: themes, themeOrder: Object.keys(themes), categories: categories, collapsedThemes: collapsedThemes
    });
  } catch (error) { console.error("儲存分類設定失敗：", error); }
}

function saveThemes() { saveSettingsToCloud(); }
function saveCollapsed() { saveSettingsToCloud(); }

function loadDataFromCloud() {
  if (!currentUser) return;
  if (unsubscribeSettings) unsubscribeSettings();
  if (unsubscribeWords) unsubscribeWords();

  unsubscribeSettings = onSnapshot(doc(db, "users", currentUser.uid, "settings", "global"), (docSnap) => {
    if (docSnap.exists()) {
      const data = docSnap.data();
      if (data.themes) {
        if (data.themeOrder) {
          let orderedThemes = {};
          data.themeOrder.forEach(key => { if (data.themes[key]) orderedThemes[key] = data.themes[key]; });
          Object.keys(data.themes).forEach(key => { if (!orderedThemes[key]) orderedThemes[key] = data.themes[key]; });
          themes = orderedThemes;
        } else { themes = data.themes; }
        if (!themes['未分類']) themes['未分類'] = [];
        if (!themes['未分類'].includes('未分類')) themes['未分類'] = ['未分類'];
      }
      if (data.categories) categories = data.categories;
      if (data.collapsedThemes) collapsedThemes = data.collapsedThemes;
      renderSidebar(); populateCatSelect();
      if(typeof updateSidebarThemeSelect === 'function') updateSidebarThemeSelect();
    }
  });

  unsubscribeWords = onSnapshot(collection(db, "users", currentUser.uid, "words"), (querySnapshot) => {
    words = [];
    querySnapshot.forEach((docItem) => { words.push(docItem.data()); });
    renderSidebar(); renderContent();
  });
}

async function saveWord() {
  const word = document.getElementById('inputWord').value.trim();
  const chinese = document.getElementById('inputChinese').value.trim();
  const meaning = document.getElementById('inputMeaning').value.trim();
  const category = document.getElementById('inputCat').value;
  if (!word || !meaning) { await customAlert('請填寫單字與釋義。', '資料不完整'); return; }
  if (!category) { await customAlert('請選擇有效的分類！', '資料不完整'); return; }
  const wordId = editingId ? editingId : uid();
  const newWordObj = { 
    id: wordId, word, chinese, meaning, category, 
    timestamp: editingId ? words.find(w => w.id === editingId).timestamp : Date.now(),
    isMistake: editingId ? words.find(w => w.id === editingId).isMistake || false : false
  };
  try {
    await setDoc(doc(db, "users", currentUser.uid, "words", wordId), newWordObj);
    closeModal(); 
  } catch (error) { await customAlert("儲存失敗，請檢查網路連線！", '發生錯誤'); }
}

async function deleteWord(id) {
  const w = words.find(x => x.id === id);
  if (!w) return;
  const isOk = await customConfirm(`確定要刪除單字「<strong style="color:var(--danger);">${w.word}</strong>」嗎？`, '刪除單字');
  if (!isOk) return;
  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "words", id));
    words = words.filter(w => w.id !== id);
    renderSidebar(); renderContent();
  } catch (error) { await customAlert("刪除失敗！", '發生錯誤'); }
}

async function toggleMistake(id) {
  const word = words.find(w => w.id === id);
  if (!word) return;
  const newValue = !word.isMistake;
  try {
    await setDoc(doc(db, "users", currentUser.uid, "words", id), { isMistake: newValue }, { merge: true });
    word.isMistake = newValue;
    const studyWord = studyWords.find(w => w.id === id);
    if (studyWord) studyWord.isMistake = newValue;
    renderSidebar(); 
    const btn = document.getElementById('mistakeBtn');
    if (btn) {
      if (isQuizMode) { btn.innerHTML = newValue ? '➖ 移出錯題' : '➕ 加入錯題'; btn.style.color = newValue ? '#FFB3AD' : '#E1F5EE'; } 
      else { btn.innerHTML = newValue ? '➖ 移出錯題本' : '➕ 加入錯題本'; btn.className = newValue ? 'btn-mistake active' : 'btn-mistake'; }
    }
    if (isQuizMode) { setTimeout(() => nextQuizQuestion(), 250); } else { if (currentView === 'list') renderList(); }
  } catch (error) { console.error("更新錯題本失敗", error); }
}

async function addSearchWordToLib(btn) {
  const r = JSON.parse(btn.getAttribute('data-result').replace(/&amp;/g,'&').replace(/&quot;/g,'"'));
  const category = document.getElementById('searchAddCat').value;
  if (!category) { alert('請選擇有效的分類！'); return; }
  const firstEntry = r.entries && r.entries[0];
  const newWord = { 
    id: uid(), word: r.word || '', chinese: r.chinese || '', 
    meaning: firstEntry ? firstEntry.definition : '', category, timestamp: Date.now(), isMistake: false 
  };
  try {
    await setDoc(doc(db, "users", currentUser.uid, "words", newWord.id), newWord);
    btn.textContent = '✓ 已加入單字庫'; btn.classList.add('added'); btn.disabled = true;
  } catch (e) { alert("加入單字庫失敗"); }
}

// ✨ 專屬提示彈窗
window.customAlert = function(message, title = '提示') {
  return new Promise(resolve => {
    const modal = document.getElementById('customAlertModal');
    document.getElementById('customAlertTitle').textContent = title;
    document.getElementById('customAlertMessage').innerHTML = message;
    const actions = document.getElementById('customAlertActions');
    actions.innerHTML = `<button class="btn primary" id="customAlertOkBtn" style="flex: 1; justify-content: center;">確定</button>`;
    modal.classList.add('open');
    document.getElementById('customAlertOkBtn').onclick = () => { modal.classList.remove('open'); resolve(); };
  });
};

window.customConfirm = function(message, title = '確認') {
  return new Promise(resolve => {
    const modal = document.getElementById('customAlertModal');
    document.getElementById('customAlertTitle').textContent = title;
    document.getElementById('customAlertMessage').innerHTML = message;
    const actions = document.getElementById('customAlertActions');
    actions.innerHTML = `
      <button class="btn" id="customAlertCancelBtn" style="flex: 1; justify-content: center;">取消</button>
      <button class="btn primary" id="customAlertConfirmBtn" style="flex: 1; justify-content: center; background: var(--danger); border-color: var(--danger);">確定</button>
    `;
    modal.classList.add('open');
    document.getElementById('customAlertCancelBtn').onclick = () => { modal.classList.remove('open'); resolve(false); };
    document.getElementById('customAlertConfirmBtn').onclick = () => { modal.classList.remove('open'); resolve(true); };
  });
};

function getAllCategories() { return Object.values(themes).flat(); }
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function esc(s) { return String(s).replace(/'/g, "&#39;").replace(/"/g, "&quot;"); }

// ── UI 渲染邏輯 ───────────────────────────────────────────────────────────
function renderSidebar() {
  const list = document.getElementById('catList');
  const allCount = words.length;
  const mistakeCount = words.filter(w => w.isMistake).length;

  let html = `
    <div class="cat-item ${activeCategory === 'All' ? 'active' : ''}" onclick="selectCat('All')">
      <span class="cat-name">所有單字</span><span class="cat-count">${allCount}</span>
    </div>
    <div class="cat-item ${activeCategory === 'Mistakes' ? 'active' : ''}" onclick="selectCat('Mistakes')">
      <span class="cat-name" style="color: var(--danger); font-weight: 600;">🔥 錯題本</span>
      <span class="cat-count">${mistakeCount}</span>
    </div>
    <div class="cat-item ${activeCategory === 'LastQuiz' ? 'active' : ''}" onclick="selectCat('LastQuiz')">
      <span class="cat-name" style="color: var(--accent); font-weight: 600;">🕒 上次抽考</span>
      <span class="cat-count">${lastQuizWords.length}</span>
    </div>`;

  if (themes['未分類']) {
    const validCats = getAllCategories();
    const uncatCount = words.filter(w => w.category === '未分類' || !validCats.includes(w.category)).length;
    html += `
      <div class="cat-item ${activeCategory === '未分類' ? 'active' : ''}" onclick="selectCat('未分類')">
        <span class="cat-name" style="font-weight: 600;">📁 未分類</span>
        <span class="cat-count">${uncatCount}</span>
      </div>`;
  }

  const dynamicThemes = Object.keys(themes).filter(t => t !== '未分類');
  dynamicThemes.forEach(theme => {
    const isCollapsed = collapsedThemes.includes(theme);
    html += `<div class="theme-drop-zone" ondragenter="handleThemeZoneEnter(event)" ondragover="handleThemeZoneOver(event)" ondragleave="handleThemeZoneLeave(event)" ondrop="handleThemeDrop(event, '${esc(theme)}')"></div>`;
    html += `
      <div class="theme-header" draggable="true" ondragstart="handleThemeDragStart(event, '${esc(theme)}')" ondragend="handleDragEnd(event)" onclick="toggleTheme(this, '${esc(theme)}')" ondragenter="handleCatDragEnter(event)" ondragover="handleCatDragOver(event)" ondragleave="handleCatDragLeave(event)" ondrop="handleCatDrop(event, '${esc(theme)}')">
        <div class="sidebar-theme-title">${esc(theme)}</div>
        <div style="display: flex; align-items: center; gap: 0.5rem; pointer-events: auto;">
          <button class="cat-del" style="opacity: 0.5;" onclick="deleteTheme('${esc(theme)}', event)" title="刪除主題">×</button>
          <div class="theme-toggle ${isCollapsed ? 'collapsed' : ''}" style="pointer-events: none;">▼</div>
        </div>
      </div>
      <div class="theme-cats ${isCollapsed ? 'collapsed' : ''}" ondragenter="handleCatDragEnter(event)" ondragover="handleCatDragOver(event)" ondragleave="handleCatDragLeave(event)" ondrop="handleCatDrop(event, '${esc(theme)}')">`;
    
    themes[theme].forEach(cat => {
      const n = words.filter(w => w.category === cat).length;
      html += `
        <div class="cat-item ${activeCategory === cat ? 'active' : ''}" onclick="selectCat('${esc(cat)}')" draggable="true" ondragstart="handleCatDragStart(event, '${esc(cat)}', '${esc(theme)}')" ondragend="handleDragEnd(event)">
          <span class="cat-name" style="padding-left: 0.6rem;">└ ${esc(cat)}</span>
          <span class="cat-count">${n}</span>
          <button class="cat-del" onclick="deleteCat('${esc(theme)}', '${esc(cat)}', event)" title="刪除">×</button>
        </div>`;
    });
    html += `</div>`;
  });
  
  if (dynamicThemes.length > 0) {
    html += `<div class="theme-drop-zone" ondragenter="handleThemeZoneEnter(event)" ondragover="handleThemeZoneOver(event)" ondragleave="handleThemeZoneLeave(event)" ondrop="handleThemeDrop(event, null)"></div>`;
  }
  
  list.innerHTML = html;
  if(typeof updateSidebarThemeSelect === 'function') updateSidebarThemeSelect();
}

function selectCat(cat) {
  activeCategory = cat; studyIndex = 0; isCustomMode = false; isQuizMode = false; 
  renderSidebar(); renderContent();
  let title = cat === 'All' ? '所有單字' : (cat === 'Mistakes' ? '🔥 錯題本' : (cat === 'LastQuiz' ? '🕒 上次抽考' : cat));
  document.getElementById('sectionTitle').textContent = title;
  if (window.innerWidth <= 700) closeSidebar();
}

function updateSidebarThemeSelect() {
  const sel = document.getElementById('sidebarThemeSelect');
  if (!sel) return;
  sel.innerHTML = Object.keys(themes).filter(t => t !== '未分類').map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
}

async function addTheme() {
  const input = document.getElementById('newThemeInput');
  const themeName = input.value.trim();
  if (!themeName) return;
  if (themes[themeName]) { await customAlert('此主題已存在！', '無法新增'); return; }
  themes[themeName] = []; 
  saveThemes(); input.value = ''; updateSidebarThemeSelect(); 
  await customAlert(`✓ 成功建立主題：「<strong style="color:var(--accent);">${themeName}</strong>」`, '新增成功');
}

async function addCategory() {
  const themeSelect = document.getElementById('sidebarThemeSelect');
  const catInput = document.getElementById('newCatInput');
  const themeName = themeSelect.value;
  const catName = catInput.value.trim();
  if (!catName) return;
  if (getAllCategories().includes(catName)) { await customAlert('此分類名稱已存在！', '無法新增'); return; }
  if (!themeName) { await customAlert('請先新增一個大主題！', '無法新增'); return; }
  if (themeName === '未分類') { await customAlert('無法在「未分類」中新增子分類！', '無法新增'); return; }
  
  themes[themeName].push(catName);
  saveThemes(); catInput.value = ''; renderSidebar(); populateCatSelect();
}

async function deleteCat(theme, cat, e) {
  e.stopPropagation();
  const isOk = await customConfirm(`確定要刪除「<strong style="color:var(--danger);">${cat}</strong>」分類嗎？<br>該分類的單字將移至「未分類」。`, '刪除分類');
  if (!isOk) return;
  const wordsToMove = words.filter(w => w.category === cat);
  for (let w of wordsToMove) { await setDoc(doc(db, "users", currentUser.uid, "words", w.id), { category: '未分類' }, { merge: true }); }
  words = words.map(w => w.category === cat ? { ...w, category: '未分類' } : w);
  themes[theme] = themes[theme].filter(c => c !== cat);
  if (activeCategory === cat) activeCategory = 'All';
  saveThemes(); renderSidebar(); renderContent(); populateCatSelect();
}

async function deleteTheme(theme, e) {
  e.stopPropagation();
  const isOk = await customConfirm(`確定要刪除大主題「<strong style="color:var(--danger);">${theme}</strong>」嗎？<br>裡面的所有分類與單字將會被直接歸入「未分類」。`, '刪除主題');
  if (!isOk) return;
  const catsInTheme = themes[theme] || [];
  const wordsToMove = words.filter(w => catsInTheme.includes(w.category));
  for (let w of wordsToMove) { await setDoc(doc(db, "users", currentUser.uid, "words", w.id), { category: '未分類' }, { merge: true }); }
  words = words.map(w => catsInTheme.includes(w.category) ? { ...w, category: '未分類' } : w);
  delete themes[theme];
  if (catsInTheme.includes(activeCategory)) activeCategory = 'All';
  saveThemes(); renderSidebar(); renderContent(); updateSidebarThemeSelect(); populateCatSelect();
}

function getFilteredWords() {
  let filtered = [];
  const validCats = getAllCategories(); 
  
  if (activeCategory === 'All') filtered = [...words];
  else if (activeCategory === 'Mistakes') filtered = words.filter(w => w.isMistake); 
  else if (activeCategory === 'LastQuiz') {
    filtered = lastQuizWords.map(lw => words.find(w => w.id === lw.id)).filter(Boolean);
  }
  else if (activeCategory === '未分類') {
    filtered = words.filter(w => w.category === '未分類' || !validCats.includes(w.category));
  }
  else filtered = words.filter(w => w.category === activeCategory);

  if (localSearchQuery) {
    filtered = filtered.filter(w => w.word.toLowerCase().includes(localSearchQuery) || 
      (w.chinese && w.chinese.toLowerCase().includes(localSearchQuery)) ||
      (w.meaning && w.meaning.toLowerCase().includes(localSearchQuery)));
  }
  filtered.forEach((w, i) => { if (!w.timestamp) w.timestamp = i; });
  filtered.sort((a, b) => {
    if (currentSort === 'alpha_asc') return a.word.localeCompare(b.word);
    else if (currentSort === 'alpha_desc') return b.word.localeCompare(a.word);
    else if (currentSort === 'time_desc') return b.timestamp - a.timestamp;
    else return a.timestamp - b.timestamp; 
  });
  return filtered;
}

function renderContent() { if (currentView === 'study') renderStudy(); else renderList(); }

function renderStudy() {
  const area = document.getElementById('studyArea');
  if (!isCustomMode) studyWords = getFilteredWords();
  if (studyWords.length === 0) {
    area.innerHTML = `<div class="empty-state"><div class="empty-icon">📚</div><div class="empty-title">這裡還沒有單字</div><div class="empty-sub">請新增單字，或選擇其他分類。</div></div>`;
    return;
  }
  if (studyIndex >= studyWords.length) studyIndex = 0;
  const w = studyWords[studyIndex];
  const pct = Math.round(((studyIndex + 1) / studyWords.length) * 100);

  area.innerHTML = `
    <div class="progress-bar-wrap">
      <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
      <div class="progress-label">${studyIndex + 1} / ${studyWords.length}</div>
    </div>
    
    <div class="card-viewer-wrap" style="position: relative; width: 100%; max-width: 680px; margin: 0 auto; flex: 1; display: flex; align-items: center; justify-content: center;">
      
      <div class="flip-card-container" onclick="flipCard()" id="cardContainer">
        <div class="flip-card-inner" id="cardInner">
          
         <div class="flip-card-face flip-card-front">
            <div class="card-label">單字</div>
            <div class="card-word">${esc(w.word)}</div>
            <button class="speak-btn" onclick="speak('${esc(w.word)}'); event.stopPropagation();" title="發音">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
              </svg>
            </button>
          </div>

          <div class="flip-card-face flip-card-back">
            <div class="card-label">釋義</div>
            ${w.chinese ? `<div class="card-chinese">${esc(w.chinese)}</div>` : ''}
            <div class="card-meaning">${esc(w.meaning)}</div>
            
            ${isQuizMode ? `
            <div style="margin-top: auto; padding-top: 1.5rem; width: 100%; display: flex; gap: 0.8rem; justify-content: center;">
              <button id="mistakeBtn" class="btn-mistake ${w.isMistake ? 'active' : ''}" onclick="toggleMistake('${w.id}'); event.stopPropagation();" style="flex: 1; background: rgba(255,255,255,0.1); border-radius: 8px; color: ${w.isMistake ? '#FFB3AD' : '#E1F5EE'}; justify-content: center; border: 1px solid rgba(255,255,255,0.2);">
                ${w.isMistake ? '移出錯題' : '加入錯題'}
              </button>
              <button class="btn primary" onclick="nextQuizQuestion(); event.stopPropagation();" style="flex: 1; justify-content: center; border-radius: 8px; background: #E1F5EE; color: var(--card-back); font-weight: 600; border: none;">下一題 ➔</button>
            </div>
            ` : ''}
          </div>

        </div>
      </div>

      <button class="nav-arrow side left" onclick="navigate(-1); event.stopPropagation();" ${studyIndex === 0 ? 'disabled' : ''} title="上一個">&#8249;</button>
      ${!isQuizMode ? `<button class="nav-arrow side right" onclick="navigate(1); event.stopPropagation();"  ${studyIndex === studyWords.length - 1 ? 'disabled' : ''} title="下一個">&#8250;</button>` : ''}
    </div>
    
    ${!isQuizMode ? `
    <div style="margin-top: 1.5rem; width: 100%; display: flex; justify-content: center;">
      <button id="mistakeBtn" class="btn-mistake ${w.isMistake ? 'active' : ''}" onclick="toggleMistake('${w.id}')">
        ${w.isMistake ? '➖ 移出錯題' : '➕ 加入錯題'}
      </button>
    </div>` : ''}`;
}

function nextQuizQuestion() {
  if (studyIndex < studyWords.length - 1) { studyIndex++; renderStudy(); } 
  else { finishQuiz(); }
}

async function finishQuiz() {
  const total = studyWords.length;
  const mistakes = studyWords.filter(w => {
     const currentWord = words.find(x => x.id === w.id);
     return currentWord && currentWord.isMistake;
  }).length;
  const correct = total - mistakes;

  await customAlert(`🎉 抽考結束！<br><br>📊 總題數：${total}<br>✅ 正確：${correct}<br>❌ 錯誤：${mistakes}`, '測驗結果');
  isQuizMode = false;
  setView('list'); 
}

function flipCard() { document.getElementById('cardInner').classList.toggle('flipped'); }
function navigate(dir) { studyIndex = Math.max(0, Math.min(studyWords.length - 1, studyIndex + dir)); renderStudy(); }
function shuffleCards() { isCustomMode = true; studyWords = getFilteredWords().sort(() => Math.random() - 0.5); studyIndex = 0; renderStudy(); }

async function startRandomQuiz() {
  const pool = getFilteredWords();
  if (pool.length === 0) { await customAlert('目前分類沒有單字可以抽考！', '無法抽考'); return; }
  const defaultCount = Math.min(10, pool.length);
  document.getElementById('quizModalText').innerHTML = `目前分類共有 <strong style="color:var(--accent); font-size: 1.1rem;">${pool.length}</strong> 個單字。<br>請問你要隨機抽考幾個？`;
  const inputEl = document.getElementById('quizCountInput');
  inputEl.max = pool.length; 
  inputEl.value = defaultCount;
  document.getElementById('quizModal').classList.add('open');
  setTimeout(() => inputEl.focus(), 50);
}

function closeQuizModal() { document.getElementById('quizModal').classList.remove('open'); }

async function confirmQuiz() {
  const pool = getFilteredWords();
  const inputVal = document.getElementById('quizCountInput').value;
  const n = parseInt(inputVal, 10);
  if (isNaN(n) || n <= 0) { await customAlert('請輸入大於 0 的有效數字！', '輸入錯誤'); return; }
  
  isCustomMode = true; 
  isQuizMode = true; 
  studyWords = pool.sort(() => Math.random() - 0.5).slice(0, Math.min(n, pool.length));
  lastQuizWords = [...studyWords]; 
  studyIndex = 0;
  
  closeQuizModal();
  setView('study'); 
  renderSidebar(); 
}

function renderList() {
  const grid = document.getElementById('wordGrid');
  const fw = getFilteredWords();
  if (fw.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">📚</div><div class="empty-title">這裡還沒有單字</div><div class="empty-sub">請新增單字，或選擇其他分類。</div></div>`;
    return;
  }
  grid.innerHTML = fw.map(w => `
    
    <div class="word-card" onclick="openWordDetail('${w.id}')" style="cursor: pointer;">
      <div class="word-card-actions">
        <button class="word-action-btn edit" onclick="openEditModal('${w.id}'); event.stopPropagation();" title="編輯">✎</button>
        <button class="word-action-btn" onclick="deleteWord('${w.id}'); event.stopPropagation();" title="刪除">×</button>
      </div>
     <div class="word-card-word">
        ${w.isMistake ? `<span style="color: var(--danger); font-size: 1.2rem; margin-right: 4px;">🔥</span>` : ''}
        ${esc(w.word)}
        <span class="list-speak-icon" onclick="speak('${esc(w.word)}'); event.stopPropagation();" title="發音">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
          </svg>
        </span>
      </div>
      ${w.chinese ? `<div class="word-card-chinese">${esc(w.chinese)}</div>` : ''}
      <div class="word-card-meaning">${esc(w.meaning)}</div>
      <div class="word-card-cat">${esc(w.category)}</div>
    </div>`).join('');
}

function setView(v) {
  currentView = v;
  if (v === 'list') { isCustomMode = false; isQuizMode = false; } 
  document.getElementById('studyView').style.display = v === 'study' ? 'block' : 'none';
  document.getElementById('listView').style.display  = v === 'list'  ? 'block' : 'none';
  document.getElementById('studyViewBtn').classList.toggle('active', v === 'study');
  document.getElementById('listViewBtn').classList.toggle('active',  v === 'list');
  
  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) sortSelect.style.display = v === 'list' ? 'block' : 'none';

  const randomQuizBtn = document.getElementById('randomQuizBtn');
  if (randomQuizBtn) randomQuizBtn.style.display = v === 'list' ? 'block' : 'none';
  const fabSearchBtn = document.getElementById('fabSearchBtn');
  const fabQuizBtn = document.getElementById('fabQuizBtn');
  if (fabSearchBtn) fabSearchBtn.style.display = v === 'list' ? 'flex' : 'none';
  if (fabQuizBtn) fabQuizBtn.style.display = v === 'list' ? 'flex' : 'none';

  updateMobileTogglePosition(v);
  renderContent();
}

function updateMobileTogglePosition(view) {
  if (window.innerWidth > 700) return;
  const toggleContainer = document.querySelector('.view-toggle');
  if (!toggleContainer) return;
  const index = view === 'study' ? 0 : 1;
  toggleContainer.style.setProperty('--segment-index', index);
}

let currentDetailId = null;

function openWordDetail(id) {
  const w = words.find(x => x.id === id);
  if (!w) return;
  currentDetailId = id;
  document.getElementById('detailCat').textContent = w.category;
  document.getElementById('detailWord').textContent = w.word;
  document.getElementById('detailChinese').textContent = w.chinese || '';
  document.getElementById('detailMeaning').textContent = w.meaning;
  updateDetailMistakeBtn(w.isMistake);
  document.getElementById('detailModal').classList.add('open');
}

function closeWordDetail() { document.getElementById('detailModal').classList.remove('open'); currentDetailId = null; }
function editFromDetail() { 
  if (!currentDetailId) return; 
  const idToEdit = currentDetailId; 
  closeWordDetail();                
  openEditModal(idToEdit);          
}
function deleteFromDetail() {
  if (!currentDetailId) return;
  deleteWord(currentDetailId); 
  closeWordDetail(); 
}

function toggleDetailMistake() {
  if (!currentDetailId) return;
  toggleMistake(currentDetailId); 
  const w = words.find(x => x.id === currentDetailId);
  if (w) updateDetailMistakeBtn(!w.isMistake); 
}

function updateDetailMistakeBtn(isMistake) {
  const btn = document.getElementById('detailMistakeBtn');
  if (btn) {
    btn.innerHTML = isMistake ? '➖ 移出錯題本' : '➕ 加入錯題本';
    btn.className = isMistake ? 'btn-mistake active' : 'btn-mistake';
    btn.style.background = isMistake ? 'rgba(192, 57, 43, 0.1)' : 'var(--pill-bg)';
  }
}

document.getElementById('detailModal').addEventListener('click', function (e) { if (e.target === this) closeWordDetail(); });

function updateCatSelect(type) {
  const themeSel = document.getElementById(type === 'modal' ? 'inputTheme' : 'searchAddTheme');
  const catSel = document.getElementById(type === 'modal' ? 'inputCat' : 'searchAddCat');
  if (!themeSel || !catSel) return;
  
  const selectedTheme = themeSel.value;
  const cats = themes[selectedTheme] || [];
  
  if (cats.length === 0) {
    catSel.innerHTML = `<option value="" disabled selected>請先新增分類</option>`;
  } else {
    catSel.innerHTML = cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }
}

function populateCatSelect(defaultCat) {
  const themeSel = document.getElementById('inputTheme');
  if (!themeSel) return;
  
  const currentTheme = themeSel.value;
  const catSel = document.getElementById('inputCat');
  const currentCat = defaultCat || (catSel ? catSel.value : null);

  themeSel.innerHTML = Object.keys(themes).map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
  
  if (defaultCat) {
    const foundTheme = Object.keys(themes).find(t => themes[t].includes(defaultCat));
    if (foundTheme) themeSel.value = foundTheme;
  } else if (currentTheme && themes[currentTheme]) {
    themeSel.value = currentTheme;
  } else {
    themeSel.value = Object.keys(themes)[0] || '';
  }
  
  updateCatSelect('modal');
  if (catSel && currentCat && catSel.querySelector(`option[value="${esc(currentCat)}"]`)) { catSel.value = currentCat; }
}

function openAddModal() {
  editingId = null;
  document.getElementById('modalTitle').textContent  = '新增單字';
  document.getElementById('inputWord').value         = '';
  document.getElementById('inputChinese').value      = '';
  document.getElementById('inputMeaning').value      = '';
  setLookupStatus('', ''); document.getElementById('labelSource').textContent = '';
  populateCatSelect(); document.getElementById('wordModal').classList.add('open');
  document.getElementById('inputWord').focus();
}

function openEditModal(id) {
  const w = words.find(x => x.id === id);
  if (!w) return;
  editingId = id;
  document.getElementById('modalTitle').textContent  = '編輯單字';
  document.getElementById('inputWord').value         = w.word;
  document.getElementById('inputChinese').value      = w.chinese || '';
  document.getElementById('inputMeaning').value      = w.meaning;
  setLookupStatus('', ''); document.getElementById('labelSource').textContent = '';
  populateCatSelect(w.category); 
  document.getElementById('wordModal').classList.add('open');
}

function closeModal() { document.getElementById('wordModal').classList.remove('open'); }
function triggerImport() { document.getElementById('excelInput').click(); }
function importExcel(e) { alert("已切換為雲端資料庫，匯入功能需另外設定批次上傳。"); }
function setLookupStatus(text, statusClass) {
  const statusEl = document.getElementById('lookupStatus');
  if (statusEl) { statusEl.textContent = text; statusEl.className = 'lookup-status ' + statusClass; }
}

async function lookupWord() {
  const word = document.getElementById('inputWord').value.trim();
  if (!word) { setLookupStatus('請先輸入單字。', 'error'); return; }
  const btn = document.getElementById('lookupBtn');
  const btnText = document.getElementById('lookupBtnText');
  btn.disabled = true; btnText.textContent = '查詢中…';
  setLookupStatus('正在查詢「' + word + '」…', '');

  try {
    const dictRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`);
    if (!dictRes.ok) throw new Error('查無此字');
    const dictData = await dictRes.json();
    const result = dictData[0];
    const partOfSpeech = result.meanings[0].partOfSpeech;
    const definition = result.meanings[0].definitions[0].definition;

    let chineseTranslation = '';
    try {
      const transRes = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(word)}`);
      const transData = await transRes.json();
      if (transData && transData[0] && transData[0][0]) chineseTranslation = transData[0][0][0];
    } catch (e) {}

    document.getElementById('inputChinese').value = chineseTranslation;
    document.getElementById('inputMeaning').value = definition || '';
    const src = partOfSpeech ? `（${partOfSpeech}）` : '';
    document.getElementById('labelSource').textContent = '📖 Free Dict + Google 翻譯' + src;
    setLookupStatus('✓ 查詢成功！', 'success');
  } catch (err) { setLookupStatus('查無此單字，請檢查拼字。', 'error'); } 
  finally { btn.disabled = false; btnText.textContent = '查詢'; }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSearchPanel(); closeModal(); closeWordDetail(); return; }
  if (document.getElementById('searchPanel').classList.contains('open')) return;
  if (document.getElementById('wordModal').classList.contains('open')) return;
  if (currentView !== 'study') return;
  if (e.key === 'ArrowRight') navigate(1);
  if (e.key === 'ArrowLeft')  navigate(-1);
});

document.getElementById('wordModal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });

function openSearchPanel() { document.getElementById('searchPanel').classList.add('open'); setTimeout(() => document.getElementById('searchInput').focus(), 50); }
function closeSearchPanel() { document.getElementById('searchPanel').classList.remove('open'); }
document.getElementById('searchPanel').addEventListener('click', function(e) { if (e.target === this) closeSearchPanel(); });

async function searchWord() {
  const word = document.getElementById('searchInput').value.trim();
  if (!word) return;
  const btn = document.getElementById('searchGoBtn');
  const btnText = document.getElementById('searchGoBtnText');
  const resultEl = document.getElementById('searchResult');
  btn.disabled = true; btnText.textContent = '查詢中…';
  resultEl.innerHTML = `<div class="search-loading"><div class="search-spinner"></div><div>正在查詢「${esc(word)}」…</div></div>`;

  try {
    const dictRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`);
    if (!dictRes.ok) throw new Error('查無此字');
    const dictData = await dictRes.json();
    const entry = dictData[0];
    
    let chineseTranslation = '';
    try {
      const transRes = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(entry.word)}`);
      const transData = await transRes.json();
      if (transData && transData[0] && transData[0][0]) {
        chineseTranslation = transData[0][0][0];
      }
    } catch (e) { console.warn("翻譯取得失敗", e); }

    const result = { 
      word: entry.word, pronunciation_uk: entry.phonetic || '', pronunciation_us: '', 
      chinese: chineseTranslation, entries: [] 
    };

    entry.meanings.forEach(m => {
      m.definitions.slice(0, 2).forEach(d => {
        result.entries.push({ partOfSpeech: m.partOfSpeech, level: '', definition: d.definition, example: d.example || '' });
      });
    });

    renderSearchResult(result);
  } catch (err) { resultEl.innerHTML = `<div class="search-error">❌ 查無「${esc(word)}」，請檢查拼字後再試。</div>`; } 
  finally { btn.disabled = false; btnText.textContent = '查詢'; }
}

function renderSearchResult(r) {
  const resultEl = document.getElementById('searchResult');
  const alreadyIn = words.some(w => w.word.toLowerCase() === (r.word || '').toLowerCase());
  const pron = [r.pronunciation_uk && `英 ${r.pronunciation_uk}`, r.pronunciation_us && `美 ${r.pronunciation_us}`].filter(Boolean).join('　');
  const entriesHtml = (r.entries || []).map(e => `
    <div class="dict-entry">
      <div class="dict-pos-row">${e.partOfSpeech ? `<span class="dict-pos">${esc(e.partOfSpeech)}</span>` : ''}</div>
      <div class="dict-definition">${esc(e.definition)}</div>
      ${e.example ? `<div class="dict-example">"${esc(e.example)}"</div>` : ''}
    </div>`).join('');

  const rData = JSON.stringify(r).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  const themeOptions = Object.keys(themes).map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');

  resultEl.innerHTML = `
    <div class="dict-result">
      <div class="dict-result-head">
        <div class="dict-word-block">
          <div class="dict-word">${esc(r.word || '')}</div>
          ${pron ? `<div class="dict-pronunciation">${esc(pron)}</div>` : ''}
        </div>
        ${r.chinese ? `<div class="dict-chinese-big">${esc(r.chinese)}</div>` : ''}
      </div>
      <div class="dict-result-body">${entriesHtml}</div>
      <div class="dict-add-bar">
        <div class="dict-add-label">加入：</div>
        <select class="dict-add-select" id="searchAddTheme" onchange="updateCatSelect('search')" style="max-width: 100px;">${themeOptions}</select>
        <select class="dict-add-select" id="searchAddCat" style="flex: 1;"></select>
        <button class="btn-add-to-lib${alreadyIn ? ' added' : ''}" onclick="addSearchWordToLib(this)" data-result="${rData}" ${alreadyIn ? 'disabled' : ''}>${alreadyIn ? '✓ 已在單字庫' : '＋ 加入單字庫'}</button>
      </div>
    </div>`;
    
  updateCatSelect('search');
}

function handleLocalSearch(query) { localSearchQuery = query.trim().toLowerCase(); studyIndex = 0; isCustomMode = false; renderContent(); }
function focusLocalSearch() {
  const content = document.querySelector('.content');
  if (content) content.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => { const input = document.getElementById('localSearchInput'); if (input) input.focus(); }, 300);
}
function handleSort(sortType) { currentSort = sortType; studyIndex = 0; isCustomMode = false; renderContent(); }
function toggleTheme(headerElement, theme) {
  if (typeof headerElement === 'string') {
    if (collapsedThemes.includes(headerElement)) collapsedThemes = collapsedThemes.filter(t => t !== headerElement); 
    else collapsedThemes.push(headerElement);
    saveCollapsed(); renderSidebar(); return;
  }
  const catsContainer = headerElement.nextElementSibling;
  const arrowElement = headerElement.querySelector('.theme-toggle');
  if (!catsContainer || !arrowElement) return;
  if (catsContainer.classList.contains('collapsed')) {
    catsContainer.classList.remove('collapsed'); arrowElement.classList.remove('collapsed');
    collapsedThemes = collapsedThemes.filter(t => t !== theme); 
  } else {
    catsContainer.classList.add('collapsed'); arrowElement.classList.add('collapsed');
    if (!collapsedThemes.includes(theme)) collapsedThemes.push(theme); 
  }
  if (window.collapseTimer) clearTimeout(window.collapseTimer);
  window.collapseTimer = setTimeout(() => { saveCollapsed(); }, 400); 
}

function toggleSidebar() { const sidebar = document.querySelector('.sidebar'); if (sidebar.classList.contains('open')) closeSidebar(); else openSidebar(); }
function openSidebar() { document.querySelector('.sidebar').classList.add('open'); document.getElementById('sidebarBackdrop').classList.add('open'); document.getElementById('hamBtn').classList.add('open'); }
function closeSidebar() { document.querySelector('.sidebar').classList.remove('open'); const backdrop = document.getElementById('sidebarBackdrop'); if (backdrop) backdrop.classList.remove('open'); const hamBtn = document.getElementById('hamBtn'); if (hamBtn) hamBtn.classList.remove('open'); }

function handleDragEnd(e) { dragType = null; draggedCat = null; draggedTheme = null; draggedFromTheme = null; document.body.classList.remove('dragging-theme', 'dragging-cat'); }
function handleThemeDrop(e, targetTheme) {
  e.preventDefault(); e.currentTarget.classList.remove('drag-over-theme');
  if (dragType !== 'theme' || !draggedTheme || draggedTheme === targetTheme) return; 
  let keys = Object.keys(themes).filter(k => k !== '未分類');
  const fromIdx = keys.indexOf(draggedTheme);
  if (fromIdx === -1) return;
  keys.splice(fromIdx, 1);
  let toIdx = keys.length; 
  if (targetTheme) toIdx = keys.indexOf(targetTheme);
  keys.splice(toIdx, 0, draggedTheme);
  const newThemes = { "未分類": themes["未分類"] };
  keys.forEach(k => { newThemes[k] = themes[k]; });
  themes = newThemes;
  saveThemes(); renderSidebar(); populateCatSelect(); updateSidebarThemeSelect();
}
function handleCatDragStart(e, cat, theme) { dragType = 'cat'; draggedCat = cat; draggedFromTheme = theme; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', cat); e.stopPropagation(); document.body.classList.add('dragging-cat'); }
function handleCatDragEnter(e) { if (dragType !== 'cat') return; e.preventDefault(); e.currentTarget.classList.add('drag-over-cat'); }
function handleCatDragOver(e) { if (dragType !== 'cat') return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
function handleCatDragLeave(e) { e.currentTarget.classList.remove('drag-over-cat'); }
function handleCatDrop(e, targetTheme) {
  e.preventDefault(); e.currentTarget.classList.remove('drag-over-cat');
  if (dragType !== 'cat' || !draggedCat || !draggedFromTheme || draggedFromTheme === targetTheme) return;
  themes[draggedFromTheme] = themes[draggedFromTheme].filter(c => c !== draggedCat);
  if (!themes[targetTheme]) themes[targetTheme] = [];
  themes[targetTheme].push(draggedCat);
  if (collapsedThemes.includes(targetTheme)) { collapsedThemes = collapsedThemes.filter(t => t !== targetTheme); saveCollapsed(); }
  saveThemes(); renderSidebar(); populateCatSelect(); updateSidebarThemeSelect();
}
function handleThemeDragStart(e, theme) { dragType = 'theme'; draggedTheme = theme; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', theme); document.body.classList.add('dragging-theme'); }
function handleThemeZoneEnter(e) { if (dragType !== 'theme') return; e.preventDefault(); e.currentTarget.classList.add('drag-over-theme'); }
function handleThemeZoneOver(e) { if (dragType !== 'theme') return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
function handleThemeZoneLeave(e) { e.currentTarget.classList.remove('drag-over-theme'); }

// ── 破解模組化結界 ──────────────────────────────
window.openAddModal = openAddModal;
window.closeModal = closeModal;
window.saveWord = saveWord;
window.deleteWord = deleteWord;
window.toggleMistake = toggleMistake;
window.openEditModal = openEditModal;
window.openSearchPanel = openSearchPanel;
window.closeSearchPanel = closeSearchPanel;
window.searchWord = searchWord;
window.lookupWord = lookupWord;
window.addSearchWordToLib = addSearchWordToLib;
window.triggerImport = triggerImport;
window.importExcel = importExcel;
window.toggleSidebar = toggleSidebar;
window.closeSidebar = closeSidebar;
window.selectCat = selectCat;
window.addTheme = addTheme;
window.addCategory = addCategory;
window.deleteCat = deleteCat;
window.deleteTheme = deleteTheme;
window.toggleTheme = toggleTheme;
window.setView = setView;
window.shuffleCards = shuffleCards;
window.startRandomQuiz = startRandomQuiz;
window.closeQuizModal = closeQuizModal;
window.confirmQuiz = confirmQuiz;
window.openWordDetail = openWordDetail;
window.closeWordDetail = closeWordDetail;
window.editFromDetail = editFromDetail;
window.deleteFromDetail = deleteFromDetail;
window.toggleDetailMistake = toggleDetailMistake;
window.handleLocalSearch = handleLocalSearch;
window.handleSort = handleSort;
window.flipCard = flipCard;
window.navigate = navigate;
window.handleCatDragEnter = handleCatDragEnter;
window.handleCatDragOver = handleCatDragOver;
window.handleCatDragLeave = handleCatDragLeave;
window.handleCatDrop = handleCatDrop;
window.handleCatDragStart = handleCatDragStart;
window.handleDragEnd = handleDragEnd;
window.handleThemeDragStart = handleThemeDragStart;
window.handleThemeZoneEnter = handleThemeZoneEnter;
window.handleThemeZoneOver = handleThemeZoneOver;
window.handleThemeZoneLeave = handleThemeZoneLeave;
window.handleThemeDrop = handleThemeDrop;
window.updateCatSelect = updateCatSelect;
window.nextQuizQuestion = nextQuizQuestion;
window.finishQuiz = finishQuiz;
window.focusLocalSearch = focusLocalSearch;
// ── 語音發音功能 ────────────────────────────────────────────────────────
window.speak = (text, lang = 'en-US') => {
  if (!window.speechSynthesis) {
    alert("您的瀏覽器不支援語音功能。");
    return;
  }
  // 停止當前正在播放的聲音
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.9; // 語速稍微放慢一點點，聽得比較清楚
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
};

// ── Init ───────────────────────────────────────────────────────────────────────
window.addEventListener('touchmove', function(e) {
  if (document.body.classList.contains('dragging-theme') || document.body.classList.contains('dragging-cat')) { e.preventDefault(); }
}, { passive: false });

setView('study');

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('userProfileBtn').style.display = 'flex';
    document.getElementById('logoutBtn').style.display = 'block';
    document.getElementById('userAvatar').src = 'https://cdn-icons-png.flaticon.com/512/3208/3208293.png';    
    await loadUserProfile(); 
    loadDataFromCloud();     
  } else {
    currentUser = null;
    words = []; 
    themes = { "未分類": ["未分類"] };
    categories = ["未分類"];
    renderSidebar(); renderContent();
    
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('userProfileBtn').style.display = 'none';
    document.getElementById('logoutBtn').style.display = 'none';
    
    if (unsubscribeSettings) unsubscribeSettings();
    if (unsubscribeWords) unsubscribeWords();
  }
});