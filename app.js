/* Firebase-powered Online-form portal. */
(() => {
  const $=id=>document.getElementById(id);
  const state={auth:null,db:null,user:null,profile:null,exams:[],exam:null,questions:[],answers:{},timer:null,remaining:0,pendingDisplayName:""};
  const roleLabels={admin:"管理者",teacher:"先生",student:"受験者"};
  const nav={admin:[["dashboard","ダッシュボード"],["exams","試験管理"],["create","試験を作成"],["tasks","課題・宿題"],["surveys","フォーム管理"],["surveyCreate","フォーム作成"],["surveyResults","フォーム集計"],["users","利用者管理"],["password","パスワード変更"]],teacher:[["dashboard","ダッシュボード"],["exams","試験管理"],["create","試験を作成"],["results","受験結果"],["tasks","課題・宿題"],["surveys","フォーム管理"],["surveyCreate","アンケート作成"],["surveyResults","アンケート集計"],["password","パスワード変更"]],student:[["dashboard","ダッシュボード"],["exams","受験できる試験"],["history","受験履歴"],["tasks","課題・宿題"],["surveys","フォーム回答"],["password","パスワード変更"]]};
  const paths={dashboard:"/dashboard",exams:"/exams",create:"/exams/create",tasks:"/tasks",users:"/users",results:"/results",history:"/history",surveys:"/surveys",surveyCreate:"/surveys/create",surveyResults:"/surveys/results",password:"/settings/password"};
  const pathToPage=Object.fromEntries(Object.entries(paths).map(([k,v])=>[v,k]));
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const show=id=>["loading","auth-screen","app-shell"].forEach(x=>$(x).classList.toggle("hidden",x!==id));
  function toast(s){const e=$("toast");e.textContent=s;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),3500)}
  function fail(s){$("auth-error").textContent=s}
  function requireConfig(){const c=window.FIREBASE_CONFIG;return c&&c.apiKey!=="YOUR_API_KEY"&&c.projectId!=="YOUR_PROJECT_ID"}
  async function init(){
    if(!requireConfig()){show("auth-screen");fail("Firebase設定が未入力です。GitHubのconfig.jsにFirebase Webアプリ設定を入力してください。");return}
    if(!firebase.apps.length)firebase.initializeApp(window.FIREBASE_CONFIG);
    state.auth=firebase.auth();state.db=firebase.firestore();
    state.auth.languageCode="ja";
    state.auth.onAuthStateChanged(async user=>{if(user)await enter(user);else{state.user=null;state.profile=null;show("auth-screen");renderAuthRoute()}});
  }
  async function enter(user){
    state.user=user;
    try{
      const ref=state.db.collection("users").doc(user.uid);
      const bootstrapRef=state.db.collection("system").doc("bootstrap");
      await state.db.runTransaction(async tx=>{
        const bootstrapSnap=await tx.get(bootstrapRef);
        const userSnap=await tx.get(ref);
        const designatedAdmin = String(user.email||"").trim().toLowerCase()==="424990yamashitayui.eishinkan@gmail.com";
        if(designatedAdmin){
          // 指定された初回登録者を初期管理者として固定する。
          if(bootstrapSnap.exists && bootstrapSnap.data().adminUid!==user.uid){
            tx.update(bootstrapRef,{adminUid:user.uid,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
          }else if(!bootstrapSnap.exists){
            tx.set(bootstrapRef,{adminUid:user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
          }
          if(userSnap.exists){
            tx.update(ref,{role:"admin",active:true,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
          }else{
            tx.set(ref,{displayName:state.pendingDisplayName||user.displayName||user.email||"利用者",email:user.email||"",role:"admin",active:true,authProvider:user.providerData?.map(p=>p.providerId).join(",")||"unknown",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
          }
        }else if(!userSnap.exists){
          tx.set(ref,{displayName:state.pendingDisplayName||user.displayName||user.email||"利用者",email:user.email||"",role:"student",active:true,authProvider:user.providerData?.map(p=>p.providerId).join(",")||"unknown",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
        }
      });
      const snap=await ref.get();
      state.profile=snap.data();
      state.pendingDisplayName="";
      if(state.profile.active===false){await state.auth.signOut();show("auth-screen");fail("このアカウントは利用停止中です。管理者にお問い合わせください。");return}
      if(!["admin","teacher","student"].includes(state.profile.role)){await state.auth.signOut();show("auth-screen");fail("アカウントの権限が設定されていません。");return}
      $("user-name").textContent=state.profile.displayName||user.email;$("user-role").textContent=roleLabels[state.profile.role];$("user-initial").textContent=(state.profile.displayName||user.email||"U").slice(0,1).toUpperCase();
      buildNav();show("app-shell");await dispatchRoute();
    }catch(e){show("auth-screen");fail("利用者情報の取得に失敗しました: "+e.message)}
  }
  function buildNav(){
    $("navigation").innerHTML=(nav[state.profile.role]||nav.student).map(([k,t])=>'<button class="nav-item" data-page="'+k+'">'+t+'</button>').join("");
    $("navigation").querySelectorAll("button").forEach(b=>b.onclick=()=>navigate(b.dataset.page));
  }
  function pageTitle(p){return (nav[state.profile.role]||[]).find(x=>x[0]===p)?.[1]||"ダッシュボード"}
  function setPath(path){if(location.pathname!==path)history.pushState({}, "", path)}
  function renderAuthRoute(){
    const path=location.pathname.replace(/\/+$/,"")||"/";
    const mode=path==="/signup"?"signup":path==="/forgot-password"?"reset":"login";
    $("login-form").classList.toggle("hidden",mode!=="login");
    $("login-links").classList.toggle("hidden",mode!=="login");
    $("signup-form").classList.toggle("hidden",mode!=="signup");
    $("reset-form").classList.toggle("hidden",mode!=="reset");
    $("auth-title").textContent=mode==="signup"?"新規アカウント登録":mode==="reset"?"パスワード再設定":"ログイン";
    $("auth-subtitle").textContent=mode==="signup"?"メールアドレスでアカウントを作成します。":mode==="reset"?"登録メールアドレスに再設定リンクを送信します。":"アカウントでログインしてください。";
    $("google-login").classList.toggle("hidden",mode==="reset");
    $("auth-divider").classList.toggle("hidden",mode==="reset");
    $("auth-error").textContent="";
  }
  async function dispatchRoute(){
    const path=location.pathname.replace(/\/+$/,"")||"/";
    if(["/login","/signup","/forgot-password"].includes(path)){setPath("/dashboard");return navigate("dashboard",false)}
    if(path.startsWith("/exams/")&&path!=="/exams/create"){
      const id=decodeURIComponent(path.slice("/exams/".length));
      if(id)return openExam(id,false);
    }
    const page=pathToPage[path]||"dashboard";
    if(path==="/"||!pathToPage[path]||!nav[state.profile.role].some(x=>x[0]===page)){setPath(paths.dashboard);return navigate("dashboard",false)}
    return navigate(page,false);
  }
  async function navigate(p,push=true){
    const path=paths[p]||paths.dashboard;
    if(push)setPath(path);
    $("page-title").textContent=pageTitle(p);$("navigation").querySelectorAll("button").forEach(b=>b.classList.toggle("active",b.dataset.page===p));$("sidebar").classList.remove("open");
    if(p==="dashboard")return dashboard();if(p==="exams")return examsPage();if(p==="create")return createPage();if(p==="tasks")return tasksPage();if(p==="users")return usersPage();if(p==="results")return resultsPage();if(p==="history")return historyPage();if(p==="surveys")return surveysPage();if(p==="surveyCreate")return surveyCreatePage();if(p==="surveyResults")return surveyResultsPage();if(p==="password")return passwordPage();
  }
  async function getExams(){
    let q=state.db.collection("exams").orderBy("createdAt","desc");
    if(state.profile.role==="student")q=state.db.collection("exams").where("status","==","published");
    const snap=await q.get();state.exams=snap.docs.map(d=>({id:d.id,...d.data()}));return state.exams;
  }
  function examCard(e){return '<article class="exam-card"><div><h3>'+esc(e.title)+'</h3><p>'+esc(e.description||"説明はありません")+'</p></div><div><span class="pill">'+esc(e.status==="published"?"公開中":e.status==="draft"?"下書き":"終了")+'</span> <button class="secondary-button" data-exam="'+e.id+'">'+(state.profile.role==="student"?"受験する":"詳細")+'</button></div></article>'}
  function wireExamButtons(){$("view").querySelectorAll("[data-exam]").forEach(b=>b.onclick=()=>openExam(b.dataset.exam))}
  async function dashboard(){
    $("view").innerHTML='<div class="page-heading"><div><h1>ダッシュボード</h1><p>オンライン試験システムの利用状況</p></div></div><div class="stats-grid"><div class="stat-card"><span>登録試験</span><strong id="exam-count">—</strong></div><div class="stat-card"><span>利用権限</span><strong>'+esc(roleLabels[state.profile.role])+'</strong></div><div class="stat-card"><span>ログイン状態</span><strong>有効</strong></div></div><section class="panel"><h2>最近の試験</h2><div id="recent" class="list"><div class="empty-state">読み込み中…</div></div></section>';
    try{const a=await getExams();$("exam-count").textContent=a.length;$("recent").innerHTML=a.slice(0,5).map(examCard).join("")||'<div class="empty-state">試験はありません。</div>';wireExamButtons()}catch(e){$("recent").textContent="読み込み失敗: "+e.message}
  }
  async function examsPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(pageTitle("exams"))+'</h1><p>登録されている試験を確認します。</p></div>'+(state.profile.role==="teacher"||state.profile.role==="admin"?'<button id="new-exam" class="primary-button">試験を作成</button>':"")+'</div><div id="exam-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    $("new-exam")?.addEventListener("click",()=>navigate("create"));
    try{const a=await getExams();$("exam-list").innerHTML=a.map(examCard).join("")||'<div class="panel empty-state">試験はありません。</div>';wireExamButtons()}catch(e){$("exam-list").textContent="取得失敗: "+e.message}
  }
  function createPage(){
    if(!["admin","teacher"].includes(state.profile.role))return;
    $("view").innerHTML='<div class="page-heading"><div><h1>試験を作成</h1><p>試験の基本情報を登録します。</p></div></div><section class="panel"><form id="exam-form"><div class="form-grid"><label class="field full">試験名<input name="title" maxlength="120" required></label><label class="field full">説明<textarea name="description"></textarea></label><label class="field">制限時間（分）<input name="duration" type="number" min="1" max="600" value="50" required></label><label class="field">受験コード<input name="code" minlength="4" maxlength="20" required></label><label class="field">開始日時<input name="start" type="datetime-local"></label><label class="field">終了日時<input name="end" type="datetime-local"></label></div><div class="form-actions"><button class="primary-button">下書きで作成</button></div></form></section>';
    $("exam-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await state.db.collection("exams").add({title:f.get("title").trim(),description:f.get("description").trim(),durationMinutes:Number(f.get("duration")),accessCode:f.get("code").trim(),status:"draft",createdBy:state.user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp(),startsAt:f.get("start")?firebase.firestore.Timestamp.fromDate(new Date(f.get("start"))):null,endsAt:f.get("end")?firebase.firestore.Timestamp.fromDate(new Date(f.get("end"))):null});toast("試験を作成しました");navigate("exams")}catch(err){toast("作成失敗: "+err.message)}};
  }
  async function openExam(id,push=true){
    if(push)setPath("/exams/"+encodeURIComponent(id));
    try{
      const ref=state.db.collection("exams").doc(id),snap=await ref.get();if(!snap.exists)return toast("試験が見つかりません");const exam={id,...snap.data()};
      const qs=await ref.collection("questions").orderBy("sortOrder").get();const questions=qs.docs.map(d=>({id:d.id,...d.data()}));
      if(state.profile.role==="student")return takeExam(exam,questions);
      $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(exam.title)+'</h1><p>受験コード：'+esc(exam.accessCode)+' / '+esc(exam.status)+'</p></div><button id="back" class="secondary-button">一覧へ戻る</button></div><section class="panel"><h2>問題一覧</h2><div>'+questions.map((q,i)=>'<div class="question-row"><p><b>Q'+(i+1)+'.</b> '+esc(q.prompt)+'</p><span class="pill">'+esc(q.type==="choice"?"選択式":"記述式")+' / '+esc(q.points)+'点</span></div>').join("")+'</div><form id="qform" class="form-stack"><h2>問題を追加</h2><label class="field">問題文<textarea name="prompt" required></textarea></label><div class="form-grid"><label class="field">形式<select name="type"><option value="choice">選択式</option><option value="text">記述式</option></select></label><label class="field">配点<input name="points" type="number" min="1" value="1"></label></div><label class="field">選択肢（1行に1つ）<textarea name="options"></textarea></label><label class="field">正解（選択式のみ。記述式は空欄）<input name="answer"></label><div class="form-actions"><button class="primary-button">問題を追加</button></div></form><div class="form-actions"><button id="publish" class="primary-button">試験を公開</button></div></section>';
      $("back").onclick=()=>navigate("exams");
      $("qform").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const type=f.get("type"),qid=ref.collection("questions").doc().id;const batch=state.db.batch();batch.set(ref.collection("questions").doc(qid),{prompt:f.get("prompt"),type,options:type==="choice"?String(f.get("options")).split("\n").map(x=>x.trim()).filter(Boolean):[],points:Number(f.get("points")),sortOrder:questions.length+1});if(type==="choice")batch.set(state.db.collection("answerKeys").doc(qid),{examId:id,correctAnswer:f.get("answer")});try{await batch.commit();toast("問題を追加しました");openExam(id)}catch(err){toast(err.message)}};
      $("publish").onclick=async()=>{if(!questions.length)return toast("先に問題を登録してください。");try{await ref.update({status:"published"});toast("試験を公開しました");navigate("exams")}catch(e){toast(e.message)}};
    }catch(e){toast("試験の取得に失敗: "+e.message)}
  }
  async function takeExam(exam,questions){
    if(exam.status!=="published")return toast("この試験は公開されていません。");
    const now=new Date();if(exam.startsAt?.toDate&&exam.startsAt.toDate()>now)return toast("試験開始前です。");if(exam.endsAt?.toDate&&exam.endsAt.toDate()<now)return toast("試験期間が終了しています。");
    const code=prompt("受験コードを入力してください");if(code===null)return;if(code.trim()!==exam.accessCode)return toast("受験コードが一致しません。");if(!questions.length)return toast("問題がありません。");
    try{const prior=await state.db.collection("attempts").where("examId","==",exam.id).where("studentId","==",state.user.uid).limit(1).get();if(!prior.empty)return toast("この試験の受験記録が既にあります。");
      const attempt=state.db.collection("attempts").doc();await attempt.set({examId:exam.id,studentId:state.user.uid,status:"in_progress",createdAt:firebase.firestore.FieldValue.serverTimestamp(),autoScore:0});
      state.exam={exam,questions,attemptId:attempt.id};state.answers={};state.remaining=exam.durationMinutes*60;renderQuestion(0);startTimer();
    }catch(e){toast("受験開始に失敗: "+e.message)}
  }
  let questionIndex=0;
  function startTimer(){clearInterval(state.timer);const tick=()=>{const el=$("timer");if(el)el.textContent=Math.floor(state.remaining/60)+":"+String(state.remaining%60).padStart(2,"0");if(state.remaining<=0){clearInterval(state.timer);submitExam(true);return}state.remaining--};tick();state.timer=setInterval(tick,1000)}
  function renderQuestion(i){
    questionIndex=i;const {exam,questions}=state.exam,q=questions[i],value=state.answers[q.id]||"";$("page-title").textContent="試験受験中";
    $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(exam.title)+'</h1><p>問題 '+(i+1)+' / '+questions.length+'</p></div><div><div id="timer" class="exam-timer"></div><button id="fullscreen-toggle" type="button" class="secondary-button">全画面表示</button></div></div><section class="panel"><span class="pill">'+esc(q.points)+'点</span><h2 style="margin-top:18px;line-height:1.8">'+esc(q.prompt)+'</h2><div>'+(q.type==="choice"?(q.options||[]).map(o=>'<label class="option-line"><input type="radio" name="ans" value="'+esc(o)+'" '+(value===o?"checked":"")+'>'+esc(o)+'</label>').join(""):'<textarea id="text-answer" class="search-input" rows="5">'+esc(value)+'</textarea>')+'</div><div class="form-actions"><button id="prev" class="secondary-button" '+(i===0?"disabled":"")+'>前の問題</button>'+(i<questions.length-1?'<button id="next" class="primary-button">次の問題</button>':'<button id="submit" class="primary-button">答案を提出</button>')+'</div></section>';
    $("view").querySelectorAll('input[name="ans"]').forEach(x=>x.onchange=()=>state.answers[q.id]=x.value);$("text-answer")?.addEventListener("input",e=>state.answers[q.id]=e.target.value);$("prev").onclick=()=>renderQuestion(i-1);$("next")?.addEventListener("click",()=>renderQuestion(i+1));$("submit")?.addEventListener("click",()=>submitExam(false));$("timer").textContent=Math.floor(state.remaining/60)+":"+String(state.remaining%60).padStart(2,"0");$("fullscreen-toggle").onclick=async()=>{try{if(!document.fullscreenElement){await $("view").requestFullscreen();$("fullscreen-toggle").textContent="全画面を終了"}else{await document.exitFullscreen();$("fullscreen-toggle").textContent="全画面表示"}}catch(e){toast("全画面表示を開始できませんでした。")}};
  }
  async function submitExam(auto){
    if(!state.exam)return;if(!auto&&!confirm("答案を提出します。提出後は変更できません。よろしいですか？"))return;clearInterval(state.timer);
    const {exam,questions,attemptId}=state.exam;
    try{
      const batch=state.db.batch();questions.forEach(q=>batch.set(state.db.collection("attempts").doc(attemptId).collection("responses").doc(q.id),{questionId:q.id,answerText:String(state.answers[q.id]||""),status:"pending",score:null}));
      batch.update(state.db.collection("attempts").doc(attemptId),{status:"submitted",submittedAt:firebase.firestore.FieldValue.serverTimestamp(),autoSubmitted:!!auto});await batch.commit();state.exam=null;toast(auto?"時間切れのため答案を提出しました":"答案を提出しました");navigate("history");
    }catch(e){toast("提出に失敗しました: "+e.message)}
  }
  async function historyPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>受験履歴</h1><p>これまでに提出した試験</p></div></div><div id="history" class="list"><div class="empty-state">読み込み中…</div></div>';
    try{const s=await state.db.collection("attempts").where("studentId","==",state.user.uid).get();const sortedDocs=s.docs.sort((a,b)=>{const av=a.data().createdAt?.toMillis?.()||0,bv=b.data().createdAt?.toMillis?.()||0;return bv-av});const items=await Promise.all(sortedDocs.map(async d=>{const a=d.data(),ex=await state.db.collection("exams").doc(a.examId).get();return '<article class="exam-card"><div><h3>'+esc(ex.data()?.title||"試験")+'</h3><p>'+esc(a.status==="submitted"?"提出済み":"受験中")+'</p></div><span class="pill">'+esc(a.status)+'</span></article>'}));$("history").innerHTML=items.join("")||'<div class="panel empty-state">受験履歴はありません。</div>'}catch(e){$("history").textContent=e.message}
  }
  async function resultsPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>受験結果</h1><p>提出された答案の確認</p></div></div><div id="results" class="list"><div class="empty-state">読み込み中…</div></div>';
    try{const s=await state.db.collection("attempts").orderBy("createdAt","desc").get();const items=await Promise.all(s.docs.map(async d=>{const a=d.data(),[ex,u]=await Promise.all([state.db.collection("exams").doc(a.examId).get(),state.db.collection("users").doc(a.studentId).get()]);return '<article class="exam-card"><div><h3>'+esc(ex.data()?.title||"試験")+'</h3><p>'+esc(u.data()?.displayName||a.studentId)+'</p></div><span class="pill">'+esc(a.status==="submitted"?"提出済み":"受験中")+'</span></article>'}));$("results").innerHTML=items.join("")||'<div class="panel empty-state">結果はありません。</div>'}catch(e){$("results").textContent=e.message}
  }
  async function usersPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>利用者管理・権限登録</h1><p>利用者ごとに管理者・先生・受験者の権限と利用状態を設定します。</p></div></div><div id="users" class="panel"><div class="empty-state">読み込み中…</div></div>';
    try{
      const s=await state.db.collection("users").get();
      const docs=s.docs.sort((a,b)=>String(a.data().displayName||a.data().email||"").localeCompare(String(b.data().displayName||b.data().email||""),"ja"));
      $("users").innerHTML=docs.length?'<div class="table-wrap"><table><thead><tr><th>利用者</th><th>権限</th><th>利用状態</th><th>操作</th></tr></thead><tbody>'+docs.map(d=>{const u=d.data();return '<tr data-user-row="'+d.id+'"><td><strong>'+esc(u.displayName||"名前未設定")+'</strong><br><small>'+esc(u.email||d.id)+'</small></td><td><select class="role-select" aria-label="権限"><option value="student" '+(u.role==="student"?"selected":"")+'>受験者</option><option value="teacher" '+(u.role==="teacher"?"selected":"")+'>先生</option><option value="admin" '+(u.role==="admin"?"selected":"")+'>管理者</option></select></td><td><select class="active-select" aria-label="利用状態"><option value="true" '+(u.active!==false?"selected":"")+'>有効</option><option value="false" '+(u.active===false?"selected":"")+'>停止</option></select></td><td><button class="secondary-button save-user" data-uid="'+d.id+'">保存</button></td></tr>'}).join("")+'</tbody></table></div>':'<div class="empty-state">利用者がまだ登録されていません。</div>';
      $("users").querySelectorAll(".save-user").forEach(btn=>btn.onclick=async()=>{const row=btn.closest("tr"),uid=btn.dataset.uid,role=row.querySelector(".role-select").value,active=row.querySelector(".active-select").value==="true";btn.disabled=true;btn.textContent="保存中…";try{await state.db.collection("users").doc(uid).update({role,active,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});btn.textContent="保存済み";toast("利用権限を更新しました");if(uid===state.user.uid){if(!active){await state.auth.signOut();return}await enter(state.user)}}catch(e){btn.disabled=false;btn.textContent="保存";toast("保存できませんでした: "+e.message)}});
    }catch(e){$("users").textContent="利用者一覧の取得に失敗しました: "+e.message}
  }
  async function surveysPage(){
    const isStaff=["admin","teacher"].includes(state.profile.role);
    $("view").innerHTML='<div class="page-heading"><div><h1>アンケート</h1><p>'+(isStaff?'作成済みアンケートの管理です。':'回答できるアンケートです。')+'</p></div>'+(isStaff?'<button id="survey-new" class="primary-button">アンケートを作成</button>':'')+'</div><div id="survey-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    $("survey-new")?.addEventListener("click",()=>navigate("surveyCreate"));
    try{const snap=isStaff?await state.db.collection("surveys").get():await state.db.collection("surveys").where("status","==","published").get();const docs=snap.docs;$("survey-list").innerHTML=docs.length?docs.map(d=>{const v=d.data();return '<article class="exam-card"><div><h3>'+esc(v.title)+'</h3><p>'+esc(v.description||"")+' / '+(v.questions||[]).length+'問</p></div><div><span class="pill">'+(v.status==="published"?"公開中":"下書き")+'</span> <button class="secondary-button" data-survey="'+d.id+'">'+(isStaff?"詳細・公開":"回答する")+'</button></div></article>'}).join(""):'<div class="panel empty-state">アンケートはありません。</div>';$("survey-list").querySelectorAll("[data-survey]").forEach(b=>b.onclick=()=>isStaff?surveyDetail(b.dataset.survey):answerSurvey(b.dataset.survey));}catch(e){$("survey-list").textContent="取得失敗: "+e.message}
  }
  function surveyCreatePage(){
    if(!["admin","teacher"].includes(state.profile.role))return;
    $("view").innerHTML='<div class="page-heading"><div><h1>フォームを作成</h1><p>質問を追加し、形式・必須設定・表示順を調整できます。</p></div><button id="form-preview" class="secondary-button" type="button">プレビュー</button></div><section class="panel"><form id="survey-form" class="form-stack"><label class="field">フォーム名<input name="title" maxlength="120" required placeholder="例：授業アンケート"></label><label class="field">説明<textarea name="description" placeholder="回答者に伝える説明"></textarea></label><div id="survey-questions"></div><div class="form-actions" style="justify-content:flex-start"><button type="button" id="add-survey-question" class="secondary-button">＋ 質問を追加</button></div><div class="form-actions"><button type="button" id="survey-save-draft" class="secondary-button">下書き保存</button><button class="primary-button">作成して公開</button></div></form></section>';
    const typeOptions=[["single","単一選択"],["multiple","複数選択"],["dropdown","プルダウン"],["text","短文記述"],["paragraph","長文記述"],["number","数値"],["date","日付"],["time","時刻"],["rating","5段階評価"],["scale","10段階評価"]];
    const container=$("survey-questions");
    const updateCard=el=>{const type=el.querySelector(".survey-qtype").value;el.querySelector(".survey-options-wrap").classList.toggle("hidden",!["single","multiple","dropdown"].includes(type));el.querySelector(".survey-placeholder-wrap").classList.toggle("hidden",!["text","paragraph"].includes(type));};
    const add=(data={},focus=true)=>{
      const el=document.createElement("article");el.className="survey-question";el.innerHTML='<div class="form-grid"><label class="field full">質問文<input class="survey-qtext" maxlength="500" required placeholder="質問を入力"></label><label class="field">回答形式<select class="survey-qtype">'+typeOptions.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join("")+'</select></label><label class="field survey-required-wrap"><span>回答設定</span><span><input class="survey-required" type="checkbox" checked> 必須回答</span></label><label class="field full survey-options-wrap">選択肢（1行に1つ）<textarea class="survey-qoptions" rows="4" placeholder="選択肢A&#10;選択肢B"></textarea></label><label class="field full survey-placeholder-wrap">入力例<input class="survey-placeholder" maxlength="120" placeholder="回答例や入力のヒント"></label><label class="field full">質問の説明<textarea class="survey-qdescription" rows="2" placeholder="任意"></textarea></label></div><div class="form-actions" style="justify-content:flex-start"><button type="button" class="secondary-button survey-up">↑ 上へ</button><button type="button" class="secondary-button survey-down">↓ 下へ</button><button type="button" class="secondary-button survey-duplicate">複製</button><button type="button" class="danger-button survey-remove">削除</button></div>';
      el.querySelector(".survey-qtext").value=data.text||"";el.querySelector(".survey-qtype").value=data.type||"single";el.querySelector(".survey-required").checked=data.required!==false;el.querySelector(".survey-qoptions").value=(data.options||[]).join("\n");el.querySelector(".survey-placeholder").value=data.placeholder||"";el.querySelector(".survey-qdescription").value=data.description||"";
      el.querySelector(".survey-qtype").onchange=()=>updateCard(el);
      el.querySelector(".survey-remove").onclick=()=>{el.remove();renumber()};
      el.querySelector(".survey-duplicate").onclick=()=>{const clone=readCard(el);const next=add(clone,false);el.after(next);renumber()};
      el.querySelector(".survey-up").onclick=()=>{if(el.previousElementSibling)container.insertBefore(el,el.previousElementSibling);renumber()};
      el.querySelector(".survey-down").onclick=()=>{if(el.nextElementSibling)container.insertBefore(el.nextElementSibling,el);renumber()};
      updateCard(el);container.appendChild(el);renumber();if(focus)el.querySelector(".survey-qtext").focus();return el;
    };
    const readCard=el=>({text:el.querySelector(".survey-qtext").value.trim(),type:el.querySelector(".survey-qtype").value,required:el.querySelector(".survey-required").checked,options:["single","multiple","dropdown"].includes(el.querySelector(".survey-qtype").value)?el.querySelector(".survey-qoptions").value.split("\n").map(x=>x.trim()).filter(Boolean):[],placeholder:el.querySelector(".survey-placeholder").value.trim(),description:el.querySelector(".survey-qdescription").value.trim()});
    const renumber=()=>[...container.children].forEach((el,i)=>{el.querySelector(".survey-qtext").parentElement.firstChild.textContent="質問 "+(i+1)});
    add();
    $("add-survey-question").onclick=()=>add();
    $("form-preview").onclick=()=>{const title=$('survey-form').elements.title.value||"フォームのプレビュー";const questions=[...container.children].map(readCard);const win=window.open("","_blank");if(!win)return toast("ポップアップを許可してください。");const safe=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));win.document.write('<!doctype html><html lang="ja"><meta charset="utf-8"><title>'+safe(title)+'</title><body style="font-family:Arial,sans-serif;max-width:760px;margin:40px auto;padding:20px;background:#f5f7fb"><h1>'+safe(title)+'</h1><p>'+safe($('survey-form').elements.description.value)+'</p>'+questions.map((q,i)=>'<section style="background:white;padding:20px;margin:14px 0;border:1px solid #ddd;border-radius:10px"><h3>'+(i+1)+'. '+safe(q.text)+(q.required?' <small style="color:#c33">必須</small>':'')+'</h3><p>'+safe(q.description)+'</p>'+(["single","multiple","dropdown"].includes(q.type)?q.options.map(o=>'<p>○ '+safe(o)+'</p>').join(""):'<p style="color:#888">回答欄</p>')+'</section>').join("")+'</body></html>');win.document.close()};
    const save=async publish=>{
      const form=$("survey-form"),f=new FormData(form),questions=[...container.children].map(readCard);
      if(!form.reportValidity())return;
      if(!questions.length||questions.some(q=>!q.text||(["single","multiple","dropdown"].includes(q.type)&&q.options.length<2))){toast("質問文と選択式の選択肢（2つ以上）を確認してください。");return}
      const btn=publish?form.querySelector('button[type="submit"]'):$("survey-save-draft");btn.disabled=true;btn.textContent="保存中…";
      try{await state.db.collection("surveys").add({title:String(f.get("title")).trim(),description:String(f.get("description")||"").trim(),questions,status:publish?"published":"draft",createdBy:state.user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp(),schemaVersion:2});toast(publish?"フォームを公開しました":"下書きを保存しました");navigate("surveys")}
      catch(e){toast("保存失敗: "+e.message);btn.disabled=false;btn.textContent=publish?"作成して公開":"下書き保存"}
    };
    $("survey-form").onsubmit=e=>{e.preventDefault();save(true)};$("survey-save-draft").onclick=()=>save(false);
  }
  async function surveyDetail(id){
    try{const d=await state.db.collection("surveys").doc(id).get();if(!d.exists)return toast("アンケートが見つかりません");const v=d.data();$("view").innerHTML='<div class="page-heading"><div><h1>'+esc(v.title)+'</h1><p>'+esc(v.description||"")+'</p></div><button id="survey-back" class="secondary-button">一覧へ戻る</button></div><section class="panel"><h2>質問内容</h2>'+v.questions.map((q,i)=>'<div class="question-row"><b>'+(i+1)+'. '+esc(q.text)+'</b><p>'+esc(q.type==="text"?"自由記述":q.type==="single"?"単一選択":"複数選択")+' / '+esc((q.options||[]).join("・"))+'</p></div>').join("")+'</section><div class="form-actions"><button id="survey-publish" class="primary-button" '+(v.status==="published"?"disabled":"")+'>'+(v.status==="published"?"公開済み":"公開する")+'</button><button id="survey-show-results" class="secondary-button">集計を見る</button></div>';$("survey-back").onclick=()=>navigate("surveys");$("survey-publish").onclick=async()=>{await d.ref.update({status:"published"});toast("公開しました");surveyDetail(id)};$("survey-show-results").onclick=()=>surveyResultsPage(id)}catch(e){toast(e.message)}
  }
  async function answerSurvey(id){
    try{
      const ref=state.db.collection("surveys").doc(id),d=await ref.get();
      if(!d.exists||d.data().status!=="published")return toast("このフォームは公開されていません。");
      const v=d.data(),priorId=id+"_"+state.user.uid,prior=await state.db.collection("surveyResponses").doc(priorId).get();
      if(prior.exists)return toast("このフォームには回答済みです。");
      const questions=v.questions||[];
      const inputFor=(q,i)=>{
        const common='data-index="'+i+'"';
        if(q.type==="single")return (q.options||[]).map(o=>'<label class="option-line"><input '+common+' type="radio" name="sq'+i+'" value="'+esc(o)+'"> '+esc(o)+'</label>').join("");
        if(q.type==="multiple")return (q.options||[]).map(o=>'<label class="option-line"><input '+common+' type="checkbox" name="sq'+i+'" value="'+esc(o)+'"> '+esc(o)+'</label>').join("");
        if(q.type==="dropdown")return '<select class="search-input" '+common+'><option value="">選択してください</option>'+(q.options||[]).map(o=>'<option value="'+esc(o)+'">'+esc(o)+'</option>').join("")+'</select>';
        if(q.type==="paragraph")return '<textarea class="search-input" '+common+' rows="5" placeholder="'+esc(q.placeholder||"")+'"></textarea>';
        if(q.type==="number")return '<input class="search-input" '+common+' type="number">';
        if(q.type==="date")return '<input class="search-input" '+common+' type="date">';
        if(q.type==="time")return '<input class="search-input" '+common+' type="time">';
        if(q.type==="rating"||q.type==="scale"){const max=q.type==="rating"?5:10;return '<select class="search-input" '+common+'><option value="">選択してください</option>'+Array.from({length:max},(_,n)=>'<option value="'+(n+1)+'">'+(n+1)+(q.type==="rating"?" / 5":"")+'</option>').join("")+'</select>'}
        return '<input class="search-input" '+common+' type="text" maxlength="500" placeholder="'+esc(q.placeholder||"")+'">';
      };
      $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(v.title)+'</h1><p>'+esc(v.description||"")+'</p></div></div><form id="survey-answer" class="panel form-stack">'+questions.map((q,i)=>'<div class="question-row"><h3>'+(i+1)+'. '+esc(q.text)+(q.required===false?'':' <span style="color:#c33">＊</span>')+'</h3>'+(q.description?'<p>'+esc(q.description)+'</p>':'')+inputFor(q,i)+'</div>').join("")+'<div class="form-actions"><button class="primary-button">回答を送信</button></div></form>';
      $("survey-answer").onsubmit=async e=>{
        e.preventDefault();const answers=questions.map((q,i)=>{const els=[...$("survey-answer").querySelectorAll('[data-index="'+i+'"]')];if(q.type==="multiple")return els.filter(x=>x.checked).map(x=>x.value);if(q.type==="single")return els.find(x=>x.checked)?.value||"";return els[0]?.value?.trim?.()??""});
        const missing=questions.some((q,i)=>q.required!==false&&(Array.isArray(answers[i])?!answers[i].length:answers[i]===""));
        if(missing)return toast("必須項目に回答してください。");
        const submit=$("survey-answer").querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="送信中…";
        try{await state.db.collection("surveyResponses").doc(priorId).set({surveyId:id,studentId:state.user.uid,answers,submittedAt:firebase.firestore.FieldValue.serverTimestamp(),schemaVersion:v.schemaVersion||1});toast("回答を送信しました");navigate("surveys")}
        catch(err){submit.disabled=false;submit.textContent="回答を送信";toast("送信失敗: "+err.message)}
      };
    }catch(e){toast("フォームを開けません: "+e.message)}
  }
  async function surveyResultsPage(selectedId){
    if(!["admin","teacher"].includes(state.profile.role))return;
    $("view").innerHTML='<div class="page-heading"><div><h1>フォーム集計</h1><p>回答数、設問別の集計、自由記述、CSV出力を確認できます。</p></div><button id="responses-csv" class="secondary-button" disabled>CSVを書き出す</button></div><div id="survey-results" class="panel">読み込み中…</div>';
    try{
      let d;if(selectedId)d=await state.db.collection("surveys").doc(selectedId).get();else{const ss=await state.db.collection("surveys").orderBy("createdAt","desc").limit(1).get();if(ss.empty){$("survey-results").textContent="フォームはありません。";return}d=ss.docs[0]}
      if(!d.exists)return;const v=d.data(),rs=await state.db.collection("surveyResponses").where("surveyId","==",d.id).get(),responses=rs.docs.map(x=>x.data()),questions=v.questions||[];
      $("survey-results").innerHTML='<h2>'+esc(v.title)+'</h2><p>回答数：'+responses.length+'件</p>'+questions.map((q,i)=>'<section class="survey-result-question"><h3>'+(i+1)+'. '+esc(q.text)+'</h3><div id="survey-result-'+i+'"></div></section>').join("");
      questions.forEach((q,i)=>{
        const vals=responses.map(x=>(x.answers||[])[i]).filter(x=>x!==undefined&&x!==null&&x!==""&&(!Array.isArray(x)||x.length));
        const box=$("survey-result-"+i);
        if(["text","paragraph"].includes(q.type)){box.innerHTML=vals.length?'<ul>'+vals.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':'<p>回答はありません。</p>';return}
        const opts=["single","multiple","dropdown"].includes(q.type)?(q.options||[]):[...new Set(vals.flatMap(x=>Array.isArray(x)?x:[String(x)]))].sort((a,b)=>String(a).localeCompare(String(b),"ja"));
        box.innerHTML=opts.map(o=>{const n=vals.reduce((sum,x)=>sum+(Array.isArray(x)?(x.includes(o)?1:0):(String(x)===String(o)?1:0)),0),pct=vals.length?Math.round(n/vals.length*100):0;return '<div class="survey-bar-row"><div><span>'+esc(o)+'</span><b>'+n+'件（'+pct+'%）</b></div><div class="survey-bar"><span style="width:'+pct+'%"></span></div></div>'}).join("")+'<small>有効回答 '+vals.length+'件</small>';
        if(["rating","scale","number"].includes(q.type)&&vals.length){const nums=vals.map(Number).filter(Number.isFinite);if(nums.length)box.innerHTML+='<p>平均：<strong>'+(nums.reduce((a,b)=>a+b,0)/nums.length).toFixed(2)+'</strong> / 最大：'+Math.max(...nums)+' / 最小：'+Math.min(...nums)+'</p>'}
      });
      const csvCell=x=>'"'+String(x??"").replace(/"/g,'""')+'"';
      $("responses-csv").disabled=false;
      $("responses-csv").onclick=()=>{
        const rows=[["回答者ID","送信日時",...questions.map((q,i)=>"Q"+(i+1)+" "+q.text)]];
        responses.forEach(x=>rows.push([x.studentId||"",x.submittedAt?.toDate?.()?.toISOString?.()||"",...questions.map((q,i)=>{const val=(x.answers||[])[i];return Array.isArray(val)?val.join(" / "):val??""})]));
        const csv="\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n"),blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(v.title||"form-responses").replace(/[\\/:*?"<>|]/g,"_")+".csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
      };
    }catch(e){$("survey-results").textContent="集計に失敗しました: "+e.message}
  }
  async function tasksPage(){
    const staff=["admin","teacher"].includes(state.profile.role);
    $("view").innerHTML='<div class="page-heading"><div><h1>課題・宿題</h1><p>'+(staff?'課題の配信と提出状況を管理します。':'配信された課題と提出状況を確認します。')+'</p></div>'+(staff?'<button id="task-new" class="primary-button">課題を作成</button>':'')+'</div><div id="task-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    $("task-new")?.addEventListener("click",()=>createTaskPage());
    try{
      const q=staff?state.db.collection("tasks").orderBy("createdAt","desc"):state.db.collection("tasks").where("status","==","published");
      const snap=await q.get(),docs=snap.docs;
      $("task-list").innerHTML=docs.length?docs.map(d=>{const v=d.data();return '<article class="exam-card"><div><h3>'+esc(v.title)+'</h3><p>'+esc(v.description||"")+' / 期限：'+esc(v.dueAt?.toDate?.()?.toLocaleString?.("ja-JP")||"指定なし")+'</p></div><button class="secondary-button" data-task="'+d.id+'">'+(staff?"提出状況":"課題を開く")+'</button></article>'}).join(""):'<div class="panel empty-state">課題はありません。</div>';
      $("task-list").querySelectorAll("[data-task]").forEach(b=>b.onclick=()=>openTask(b.dataset.task));
    }catch(e){$("task-list").textContent="課題の取得に失敗しました: "+e.message}
  }
  function createTaskPage(){
    if(!["admin","teacher"].includes(state.profile.role))return;
    $("view").innerHTML='<div class="page-heading"><div><h1>課題を作成</h1><p>課題を作成して生徒に配信します。</p></div></div><section class="panel"><form id="task-form" class="form-stack"><label class="field">課題名<input name="title" maxlength="120" required></label><label class="field">説明・指示<textarea name="description" rows="6" required></textarea></label><label class="field">提出期限<input name="due" type="datetime-local"></label><div class="form-actions"><button type="button" id="task-cancel" class="secondary-button">戻る</button><button type="submit" class="primary-button">課題を配信</button></div></form></section>';
    $("task-cancel").onclick=()=>tasksPage();
    $("task-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),title=String(f.get("title")).trim(),description=String(f.get("description")).trim();if(!title||!description)return;const btn=e.currentTarget.querySelector('button[type="submit"]');btn.disabled=true;btn.textContent="配信中…";try{await state.db.collection("tasks").add({title,description,dueAt:f.get("due")?firebase.firestore.Timestamp.fromDate(new Date(f.get("due"))):null,status:"published",createdBy:state.user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});toast("課題を配信しました");tasksPage()}catch(err){btn.disabled=false;btn.textContent="課題を配信";toast("配信失敗: "+err.message)}};
  }
  async function openTask(id){
    try{
      const ref=state.db.collection("tasks").doc(id),snap=await ref.get();if(!snap.exists)return toast("課題が見つかりません。");
      const task=snap.data(),staff=["admin","teacher"].includes(state.profile.role);
      if(!staff&&task.status!=="published")return toast("この課題は公開されていません。");
      if(staff){
        const subs=await state.db.collection("taskSubmissions").where("taskId","==",id).get();
        const rows=await Promise.all(subs.docs.map(async d=>{const v=d.data(),u=await state.db.collection("users").doc(v.studentId).get();return '<tr><td>'+esc(u.data()?.displayName||v.studentId)+'</td><td>'+esc(v.status==="reviewed"?"確認済み":"提出済み")+'</td><td>'+esc(v.answer||"")+'</td><td><input class="task-score" type="number" min="0" max="100" value="'+esc(v.score??"")+'" placeholder="点数"></td><td><input class="task-comment" value="'+esc(v.teacherComment||"")+'" placeholder="コメント"></td><td><button class="secondary-button task-review" data-id="'+d.id+'">保存</button></td></tr>'}));
        $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(task.title)+'</h1><p>'+esc(task.description||"")+'</p></div><button id="task-back" class="secondary-button">一覧へ戻る</button></div><section class="panel"><h2>提出状況（'+subs.size+'件）</h2><div class="table-wrap"><table><thead><tr><th>生徒</th><th>状態</th><th>回答</th><th>点数</th><th>先生のコメント</th><th>操作</th></tr></thead><tbody>'+rows.join("")+'</tbody></table></div></section>';
        $("task-back").onclick=()=>tasksPage();
        $("view").querySelectorAll(".task-review").forEach(b=>b.onclick=async()=>{const row=b.closest("tr");b.disabled=true;try{await state.db.collection("taskSubmissions").doc(b.dataset.id).update({score:row.querySelector(".task-score").value===""?null:Number(row.querySelector(".task-score").value),teacherComment:row.querySelector(".task-comment").value.trim(),status:"reviewed",reviewedAt:firebase.firestore.FieldValue.serverTimestamp(),reviewedBy:state.user.uid});b.textContent="保存済み";toast("確認結果を保存しました")}catch(e){b.disabled=false;toast("保存失敗: "+e.message)}});
      }else{
        const sid=id+"_"+state.user.uid,sub=await state.db.collection("taskSubmissions").doc(sid).get(),v=sub.exists?sub.data():{};
        $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(task.title)+'</h1><p>提出期限：'+esc(task.dueAt?.toDate?.()?.toLocaleString?.("ja-JP")||"指定なし")+'</p></div></div><section class="panel"><p style="white-space:pre-wrap;line-height:1.8">'+esc(task.description||"")+'</p></section><form id="task-submit" class="panel form-stack"><label class="field">回答・提出内容<textarea name="answer" rows="8" required placeholder="ここに回答を入力">'+esc(v.answer||"")+'</textarea></label><p class="muted">'+(v.status==="reviewed"?"先生が確認済みです。再提出すると確認状態が戻ります。":v.status==="submitted"?"提出済みです。期限前であれば内容を更新できます。":"未提出です。")+'</p><div class="form-actions"><button class="primary-button">'+(v.status?"提出内容を更新":"提出する")+'</button></div></form>'+(v.teacherComment?'<section class="panel"><h2>先生からのコメント</h2><p>'+esc(v.teacherComment)+'</p>'+(v.score!==null&&v.score!==undefined?'<strong>評価：'+esc(v.score)+'点</strong>':'')+'</section>':'');
        $("task-submit").onsubmit=async e=>{e.preventDefault();const answer=new FormData(e.currentTarget).get("answer").trim();if(!answer)return;const btn=e.currentTarget.querySelector("button");btn.disabled=true;btn.textContent="提出中…";try{await state.db.collection("taskSubmissions").doc(sid).set({taskId:id,studentId:state.user.uid,answer,status:"submitted",submittedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});toast("課題を提出しました");tasksPage()}catch(err){btn.disabled=false;btn.textContent="提出する";toast("提出失敗: "+err.message)}};
      }
    }catch(e){toast("課題を開けません: "+e.message)}
  }
  async function passwordPage(){
    const hasPassword=state.user.providerData?.some(p=>p.providerId==="password");
    $("page-title").textContent="パスワード変更";
    $("view").innerHTML='<div class="page-heading"><div><h1>パスワード変更</h1><p>ログイン中のアカウントのパスワードを変更します。</p></div></div>'+(hasPassword?'<section class="panel"><form id="password-form" class="form-stack"><label>現在のパスワード<input name="current" type="password" autocomplete="current-password" required></label><label>新しいパスワード（6文字以上）<input name="next" type="password" minlength="6" autocomplete="new-password" required></label><label>新しいパスワード（確認）<input name="confirm" type="password" minlength="6" autocomplete="new-password" required></label><div id="password-error" class="error-message"></div><div class="form-actions"><button class="primary-button">パスワードを変更</button></div></form></section>':'<section class="panel"><p>このアカウントはGoogleログインを使用しています。パスワードはGoogleアカウント側で管理・変更してください。</p><a href="https://myaccount.google.com/security" target="_blank" rel="noopener">Googleアカウントのセキュリティ設定</a></section>');
    $("password-form")?.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget),current=String(f.get("current")),next=String(f.get("next")),confirm=String(f.get("confirm")),err=$("password-error");err.textContent="";if(next!==confirm){err.textContent="新しいパスワードが一致しません。";return}if(current===next){err.textContent="現在と異なるパスワードを設定してください。";return}try{const credential=firebase.auth.EmailAuthProvider.credential(state.user.email,current);await state.user.reauthenticateWithCredential(credential);await state.user.updatePassword(next);toast("パスワードを変更しました");e.currentTarget.reset()}catch(error){err.textContent=error.code==="auth/wrong-password"||error.code==="auth/invalid-credential"?"現在のパスワードが正しくありません。":error.code==="auth/requires-recent-login"?"再ログインしてから、もう一度お試しください。":"変更に失敗しました: "+error.message}});
  }
  $("login-form").addEventListener("submit",async e=>{e.preventDefault();$("auth-error").textContent="";try{await state.auth.signInWithEmailAndPassword($("email").value.trim(),$("password").value)}catch(err){fail("ログインできませんでした。入力内容を確認してください。")}});
  $("signup-form").addEventListener("submit",async e=>{e.preventDefault();fail("");const f=new FormData(e.currentTarget),name=String(f.get("name")).trim(),email=String(f.get("email")).trim(),password=String(f.get("password")),confirm=String(f.get("confirm"));if(password!==confirm){fail("パスワードが一致しません。");return}if(password.length<6){fail("パスワードは6文字以上で入力してください。");return}state.pendingDisplayName=name;try{await state.auth.createUserWithEmailAndPassword(email,password)}catch(err){state.pendingDisplayName="";fail(err.code==="auth/email-already-in-use"?"このメールアドレスは既に登録されています。":err.code==="auth/weak-password"?"パスワードを6文字以上にしてください。":"登録できませんでした: "+err.message)}});
  $("reset-form").addEventListener("submit",async e=>{e.preventDefault();fail("");const email=$("reset-email").value.trim();try{await state.auth.sendPasswordResetEmail(email);fail("再設定用メールを送信しました。メールをご確認ください。")}catch(err){fail("メールを送信できませんでした: "+err.message)}});
  $("google-login").addEventListener("click",async()=>{fail("");try{const provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});await state.auth.signInWithPopup(provider)}catch(err){fail(err.code==="auth/popup-closed-by-user"?"Googleログインをキャンセルしました。":"Googleログインに失敗しました: "+err.message)}});
  document.querySelectorAll("[data-auth-route]").forEach(link=>link.addEventListener("click",e=>{e.preventDefault();const route=link.dataset.authRoute;setPath(route==="signup"?"/signup":route==="reset"?"/forgot-password":"/login");renderAuthRoute()}));
  $("logout-button").onclick=()=>{setPath("/login");state.auth.signOut()};$("menu-toggle").onclick=()=>$("sidebar").classList.toggle("open");
  $("sidebar-home").addEventListener("click",e=>{e.preventDefault();navigate("dashboard")});
  window.addEventListener("popstate",()=>{if(state.user)dispatchRoute();else{show("auth-screen");renderAuthRoute()}});
  init().catch(e=>{show("auth-screen");fail("起動エラー: "+e.message)});
})();