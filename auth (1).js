import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, getDocs, doc, writeBatch } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js";

const gate = document.querySelector("#authGate");
const planner = document.querySelector("#plannerApp");
const message = document.querySelector("#authMessage");
const login = document.querySelector("#googleLogin");
const logout = document.querySelector("#logout");
const userLabel = document.querySelector("#userLabel");
const aiToggle = document.querySelector("#aiToggle");
const aiPanel = document.querySelector("#aiPanel");

function updateAuthState(user) {
  const nextUser = user || null;
  const previousUid = window.firebaseAuthUser?.uid || null;
  const nextUid = nextUser?.uid || null;
  window.firebaseAuthUser = nextUser;
  if (previousUid !== nextUid) window.dispatchEvent(new Event("firebase-user-ready"));
  const signedIn = !!nextUser;
  gate.hidden = signedIn;
  planner.hidden = !signedIn;
  aiToggle.hidden = !signedIn;
  if (!signedIn) aiPanel.hidden = true;
  login.hidden = signedIn;
  login.disabled = false;
  if (nextUser) {
    userLabel.textContent = nextUser.displayName || nextUser.email || "個人空間";
    message.textContent = "";
  }
}

function showError(error) {
  const messages = {
    "auth/unauthorized-domain": "此網域尚未加入 Firebase 授權網域，請在 Authentication → 設定中加入 deeeee123123.github.io。",
    "auth/popup-blocked": "登入視窗遭瀏覽器封鎖，請允許此網站開啟彈出視窗後重試。",
    "auth/popup-closed-by-user": "登入視窗已關閉，請重新點選登入。",
    "auth/operation-not-allowed": "Firebase 尚未啟用 Google 登入，請在 Authentication → 登入方式啟用 Google。",
    "auth/unauthorized-continue-uri": "目前登入網址未獲授權，請確認已將 deeeee123123.github.io 加入 Firebase Authentication 的授權網域。",
    "auth/network-request-failed": "無法連線至 Firebase，請檢查網路或瀏覽器是否封鎖驗證要求，再重試。"
  };
  message.textContent = messages[error.code] || `登入失敗（${error.code || "未知錯誤"}），請確認 Firebase 設定後重試。`;
}

try {
  if (!window.FIREBASE_CONFIG) throw new Error("尚未設定 Firebase Web App 設定值。");
  if (location.protocol !== "https:" && location.hostname !== "localhost") throw new Error("請透過 GitHub Pages HTTPS 網址開啟網站，再使用 Google 登入。");
  const { appCheckSiteKey = "", ...firebaseConfig } = window.FIREBASE_CONFIG;
  const app = initializeApp(firebaseConfig);
  let appCheckReady = false;
  if (appCheckSiteKey) {
    try {
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
      });
      appCheckReady = true;
    } catch (error) {
      console.error("Firebase App Check 初始化失敗", error);
    }
  }
  const auth = getAuth(app);
  const db = getFirestore(app);
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const model = getGenerativeModel(ai, {
    model: "gemini-4-hydrogen",
    systemInstruction: "你是日常 Planner 的繁體中文行程助理。根據使用者提供的行程資料回答問題，日期時間以 Asia/Taipei 為準。資料只供查詢與規劃建議，絕不聲稱已替使用者新增、修改或刪除行程。若行程資料沒有答案，請坦白說明。回覆簡潔、友善，必要時使用條列。"
  });
  window.firebaseAI = {
    configured: appCheckReady,
    async ask(question, tasks, history = []) {
      if (!appCheckReady) throw new Error("尚未設定網站 App Check。請到 Firebase Console 的 App Check 為網站註冊 reCAPTCHA Enterprise，並把 Site key 填入 firebase-config (1).js 的 appCheckSiteKey。");
      const taskContext = JSON.stringify(tasks.slice(0, 150));
      const context = `今天是 ${new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "full" }).format(new Date())}。以下是使用者的行程資料（JSON，最多 150 筆）：\n${taskContext}`;
      const recent = history.slice(-8);
      if (recent[0]?.role === "model") recent.shift();
      const recentHistory = recent.map(item => ({ role: item.role, parts: [{ text: item.text }] }));
      const chat = model.startChat({ history: [{ role: "user", parts: [{ text: context }] }, { role: "model", parts: [{ text: "我已讀取目前提供的行程資料，可以回答查詢或提供安排建議。" }] }, ...recentHistory] });
      const result = await chat.sendMessage(question);
      return result.response.text();
    }
  };
  window.dispatchEvent(new Event("firebase-ai-ready"));
  window.firebaseCloud = {
    async loadTasks(uid) {
      const snapshot = await getDocs(collection(db, "users", uid, "events"));
      return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
    },
    async saveTasks(uid, tasks) {
      const events = collection(db, "users", uid, "events");
      const snapshot = await getDocs(events);
      const taskIds = new Set(tasks.map(task => task.id));
      const operations = [
        ...snapshot.docs.filter(item => !taskIds.has(item.id)).map(item => ({ type: "delete", ref: item.ref })),
        ...tasks.map(task => ({ type: "set", ref: doc(db, "users", uid, "events", task.id), data: task }))
      ];
      for (let start = 0; start < operations.length; start += 450) {
        const batch = writeBatch(db);
        for (const operation of operations.slice(start, start + 450)) {
          if (operation.type === "delete") batch.delete(operation.ref);
          else batch.set(operation.ref, operation.data);
        }
        await batch.commit();
      }
    }
  };
  auth.useDeviceLanguage();
  logout.addEventListener("click", () => signOut(auth).catch(showError));
  login.addEventListener("click", async () => {
    message.textContent = "正在開啟 Google 登入…";
    login.disabled = true;
    const timeout = setTimeout(() => {
      if (login.disabled) {
        login.disabled = false;
        message.textContent = "登入逾時或登入視窗未完成驗證。請允許彈出視窗後重試。";
      }
    }, 15000);
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      clearTimeout(timeout);
      updateAuthState(result.user);
    }
    catch (error) { clearTimeout(timeout); showError(error); login.disabled = false; }
  });
  onAuthStateChanged(auth, updateAuthState, showError);
} catch (error) {
  message.textContent = error.message;
  login.disabled = true;
}

