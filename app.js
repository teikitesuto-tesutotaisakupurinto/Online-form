/* Online-form application. Supabase credentials are configured in config.js. */
(() => {
  const cfg = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const state = { client:null, user:null, profile:null, exams:[], currentExam:null, answers:{}, timer:null, remaining:0 };
  const roleLabels = { admin:"管理者", teacher:"先生", student:"受験者" };
  const navItems = {
    admin:[["dashboard","ダッシュボード"],["exams","試験管理"],["users","利用者管理"]],
    teacher:[["dashboard","ダッシュボード"],["exams","試験管理"],["create","試験を作成"],["results","受験結果"]],
    student:[["dashboard","ダッシュボード"],["exams","受験できる試験"],["history","受験履歴"]]
  };
  function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
  function show(id){["loading","auth-screen","app-shell"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
  function fail(message){$("auth-error").textContent=message}
  function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
  function requireConfig(){return cfg.supabaseUrl&&cfg.supabaseAnonKey&&window.supabase}
  async function init(){
    if(!requireConfig()){show("auth-screen");fail("Supabaseの接続設定がありません。config.jsにURLと公開anon keyを設定してください。");$("login-form").addEventListener("submit",e=>e.preventDefault());return}
    state.client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
    const {data:{session},error}=await state.client.auth.getSession();
    if(error){show("auth-screen");fail(error.message);return}
    if(session) await enter(session.user); else show("auth-screen");
    state.client.auth.onAuthStateChange((_event,session)=>{if(session)enter(session.user);else{state.user=null;state.profile=null;show("auth-screen")}});
  }
  async function enter(user){
    state.user=user;
    const {data:profile,error}=await state.client.from("profiles").select("id,display_name,role,active").eq("id",user.id).single();
    if(error||!profile||!profile.active){await state.client.auth.signOut();show("auth-screen");fail("利用者情報が見つからないか、アカウントが無効です。管理者に確認してください。");return}
    state.profile=profile;$("user-name").textContent=profile.display_name||user.email;$("user-role").textContent=roleLabels[profile.role]||profile.role;$("user-initial").textContent=(profile.display_name||user.email||"U").slice(0,1).toUpperCase();
    buildNav();show("app-shell");await navigate("dashboard");
  }
  function buildNav(){
    $("navigation").innerHTML=(navItems[state.profile.role]||navItems.student).map(([key,label])=>'<button class="nav-item" data-page="'+key+'">'+label+'</button>').join("");
    $("navigation").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
  }
  function titleFor(page){const item=(navItems[state.profile.role]||[]).find(x=>x[0]===page);return item?item[1]:"ダッシュボード"}
  async function navigate(page){
    $("page-title").textContent=titleFor(page);
    $("navigation").querySelectorAll("button").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
    $("sidebar").classList.remove("open");
    if(page==="dashboard")return dashboard();
    if(page==="exams")return examsPage();
    if(page==="create")return createPage();
    if(page==="results")return resultsPage();
    if(page==="history")return historyPage();
    if(page==="users")return usersPage();
  }
  async function fetchExams(){
    let q=state.client.from("exams").select("id,title,description,status,starts_at,ends_at,duration_minutes,access_code,created_at").order("created_at",{ascending:false});
    if(state.profile.role==="student")q=q.eq("status","published");
    const {data,error}=await q; if(error)throw error;state.exams=data||[];return state.exams;
  }
  async function dashboard(){
    const v=$("view");v.innerHTML='<div class="page-heading"><div><h1>ダッシュボード</h1><p>オンライン試験システムの利用状況</p></div></div><div class="stats-grid"><div class="stat-card"><span>登録試験</span><strong id="stat-exams">—</strong></div><div class="stat-card"><span>アカウント</span><strong>'+esc(roleLabels[state.profile.role])+'</strong></div><div class="stat-card"><span>ログイン状態</span><strong>有効</strong></div></div><section class="panel"><h2>最近の試験</h2><div id="recent-exams" class="list"><div class="empty-state">読み込み中…</div></div></section>';
    try{const exams=await fetchExams();$("stat-exams").textContent=exams.length;$("recent-exams").innerHTML=exams.slice(0,5).map(examCard).join("")||'<div class="empty-state">表示できる試験はありません。</div>';wireExamButtons()}catch(e){$("recent-exams").innerHTML='<div class="empty-state">試験情報を取得できません: '+esc(e.message)+'</div>'}
  }
  function examCard(e){return '<article class="exam-card"><div><h3>'+esc(e.title)+'</h3><p>'+esc(e.description||"説明はありません")+'</p></div><div><span class="pill">'+esc(e.status==="published"?"公開中":e.status==="draft"?"下書き":"終了")+'</span> <button class="secondary-button" data-open-exam="'+e.id+'">'+(state.profile.role==="student"?"受験する":"詳細")+'</button></div></article>'}
  async function examsPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(titleFor("exams"))+'</h1><p>登録されている試験を確認します。</p></div>'+(state.profile.role==="teacher"?'<button id="new-exam" class="primary-button">試験を作成</button>':"")+'</div><div id="exam-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    $("new-exam")?.addEventListener("click",()=>navigate("create"));
    try{const data=await fetchExams();$("exam-list").innerHTML=data.map(examCard).join("")||'<div class="panel empty-state">試験はまだありません。</div>';wireExamButtons()}catch(e){$("exam-list").innerHTML='<div class="panel empty-state">'+esc(e.message)+'</div>'}
  }
  function wireExamButtons(){$("view").querySelectorAll("[data-open-exam]").forEach(b=>b.addEventListener("click",()=>openExam(b.dataset.openExam)))}
  function createPage(){
    if(!["teacher","admin"].includes(state.profile.role))return;
    $("view").innerHTML='<div class="page-heading"><div><h1>試験を作成</h1><p>試験の基本情報を登録します。問題は作成後に追加できます。</p></div></div><section class="panel"><form id="exam-form"><div class="form-grid"><label class="field full">試験名<input name="title" maxlength="120" required></label><label class="field full">説明<textarea name="description" maxlength="1000"></textarea></label><label class="field">制限時間（分）<input name="duration" type="number" min="1" max="600" value="50" required></label><label class="field">受験コード<input name="access_code" minlength="4" maxlength="20" placeholder="例：MATH2026" required></label><label class="field">開始日時<input name="starts_at" type="datetime-local"></label><label class="field">終了日時<input name="ends_at" type="datetime-local"></label></div><div class="form-actions"><button class="primary-button" type="submit">下書きで作成</button></div></form></section>';
    $("exam-form").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const row={title:f.get("title").trim(),description:f.get("description").trim(),duration_minutes:Number(f.get("duration")),access_code:f.get("access_code").trim(),status:"draft",created_by:state.user.id,starts_at:f.get("starts_at")?new Date(f.get("starts_at")).toISOString():null,ends_at:f.get("ends_at")?new Date(f.get("ends_at")).toISOString():null};const {error}=await state.client.from("exams").insert(row);if(error)return toast("作成に失敗しました: "+error.message);toast("試験を作成しました");navigate("exams")});
  }
  async function openExam(id){
    const {data:exam,error}=await state.client.from("exams").select("*").eq("id",id).single();if(error)return toast(error.message);
    if(state.profile.role==="student")return takeExam(exam);
    const {data:questions}=await state.client.from("questions").select("*").eq("exam_id",id).order("sort_order");
    $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(exam.title)+'</h1><p>試験コード：'+esc(exam.access_code)+' / 状態：'+esc(exam.status)+'</p></div><button id="back-exams" class="secondary-button">一覧へ戻る</button></div><section class="panel"><h2>問題一覧</h2><div id="question-list">'+(questions||[]).map((q,i)=>'<div class="question-row"><p><b>Q'+(i+1)+'.</b> '+esc(q.prompt)+'</p><span class="pill">'+esc(q.question_type==="choice"?"選択式":"記述式")+' / '+esc(q.points)+'点</span></div>').join("")+'</div><form id="question-form" class="form-stack"><h2>問題を追加</h2><label class="field">問題文<textarea name="prompt" required></textarea></label><div class="form-grid"><label class="field">形式<select name="type"><option value="choice">選択式</option><option value="text">記述式</option></select></label><label class="field">配点<input name="points" type="number" min="1" value="1" required></label></div><label class="field">選択肢（選択式の場合、1行に1つ）<textarea name="options" placeholder="選択肢A&#10;選択肢B"></textarea></label><label class="field">正解（選択式は選択肢と完全一致）<input name="answer" required></label><div class="form-actions"><button type="submit" class="primary-button">問題を追加</button></div></form><div class="form-actions"><button id="publish-exam" class="primary-button">試験を公開</button></div></section>';
    $("back-exams").onclick=()=>navigate("exams");
    $("question-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const type=f.get("type");const options=String(f.get("options")).split("\n").map(x=>x.trim()).filter(Boolean);const {error}=await state.client.from("questions").insert({exam_id:id,prompt:f.get("prompt"),question_type:type,points:Number(f.get("points")),options:type==="choice"?options:[],correct_answer:f.get("answer"),sort_order:(questions||[]).length+1});if(error)return toast(error.message);toast("問題を追加しました");openExam(id)};
    $("publish-exam").onclick=async()=>{const {error}=await state.client.from("exams").update({status:"published"}).eq("id",id);if(error)return toast(error.message);toast("試験を公開しました");navigate("exams")};
  }
  async function takeExam(exam){
    if(exam.status!=="published")return toast("この試験は公開されていません。");
    if(exam.starts_at&&new Date(exam.starts_at)>new Date())return toast("試験開始前です。");
    if(exam.ends_at&&new Date(exam.ends_at)<new Date())return toast("試験期間が終了しています。");
    const code=prompt("受験コードを入力してください");if(code===null)return;if(code.trim()!==exam.access_code)return toast("受験コードが一致しません。");
    const {data:existing}=await state.client.from("attempts").select("id,status").eq("exam_id",exam.id).eq("student_id",state.user.id).maybeSingle();if(existing)return toast(existing.status==="submitted"?"この試験は提出済みです。":"受験中の答案があります。");
    const {data:qs,error}=await state.client.from("questions").select("*").eq("exam_id",exam.id).order("sort_order");if(error)return toast(error.message);if(!qs?.length)return toast("この試験には問題が登録されていません。");
    const {data:attempt,error:ae}=await state.client.from("attempts").insert({exam_id:exam.id,student_id:state.user.id,status:"in_progress"}).select().single();if(ae)return toast(ae.message);
    state.currentExam={exam,questions:qs,attempt};state.answers={};state.remaining=exam.duration_minutes*60;renderQuestion(0);startTimer();
  }
  let questionIndex=0;
  function startTimer(){clearInterval(state.timer);const update=()=>{const el=$("timer");if(el)el.textContent=Math.floor(state.remaining/60)+":"+String(state.remaining%60).padStart(2,"0");if(state.remaining<=0){clearInterval(state.timer);submitExam(true);return}state.remaining--};update();state.timer=setInterval(update,1000)}
  function renderQuestion(index){
    questionIndex=index;const {exam,questions}=state.currentExam;const q=questions[index];const val=state.answers[q.id]||"";
    $("page-title").textContent="試験受験中";
    $("view").innerHTML='<div class="page-heading"><div><h1>'+esc(exam.title)+'</h1><p>問題 '+(index+1)+' / '+questions.length+'</p></div><div class="exam-timer" id="timer"></div></div><section class="panel"><span class="pill">'+esc(q.points)+'点</span><h2 style="margin-top:18px;line-height:1.8">'+esc(q.prompt)+'</h2><div id="answer-area">'+(q.question_type==="choice"?(q.options||[]).map((o,i)=>'<label class="option-line"><input type="radio" name="answer" value="'+esc(o)+'" '+(val===o?"checked":"")+'>'+esc(o)+'</label>').join(""):'<textarea id="text-answer" class="search-input" rows="5" placeholder="解答を入力">'+esc(val)+'</textarea>')+'</div><div class="form-actions"><button id="prev-question" class="secondary-button" '+(index===0?"disabled":"")+'>前の問題</button>'+(index<questions.length-1?'<button id="next-question" class="primary-button">次の問題</button>':'<button id="submit-exam" class="primary-button">答案を提出</button>')+'</div></section>';
    $("view").querySelectorAll('input[name="answer"]').forEach(el=>el.onchange=()=>state.answers[q.id]=el.value);$("text-answer")?.addEventListener("input",e=>state.answers[q.id]=e.target.value);
    $("prev-question").onclick=()=>renderQuestion(index-1);$("next-question")?.addEventListener("click",()=>renderQuestion(index+1));$("submit-exam")?.addEventListener("click",()=>submitExam(false));if(state.remaining>=0){const timer=$("timer");if(timer)timer.textContent=Math.floor(state.remaining/60)+":"+String(state.remaining%60).padStart(2,"0")}
  }
  async function submitExam(auto){
    if(!state.currentExam)return;if(!auto&&!confirm("答案を提出します。提出後は変更できません。よろしいですか？"))return;
    clearInterval(state.timer);const {exam,questions,attempt}=state.currentExam;let total=0,allAuto=true;
    const rows=questions.map(q=>{const answer=String(state.answers[q.id]||"").trim();const autoMarked=q.question_type==="choice";const score=autoMarked?(answer===String(q.correct_answer).trim()?Number(q.points):0):null;if(autoMarked)total+=score;else allAuto=false;return{attempt_id:attempt.id,question_id:q.id,answer_text:answer,score,status:autoMarked?"marked":"pending"}});
    const {error}=await state.client.from("responses").insert(rows);if(error){toast("提出に失敗しました: "+error.message);return}
    const {error:up}=await state.client.from("attempts").update({status:"submitted",submitted_at:new Date().toISOString(),auto_score:total,grading_status:allAuto?"graded":"pending"}).eq("id",attempt.id);if(up){toast("回答は保存されましたが提出状態の更新に失敗: "+up.message);return}
    state.currentExam=null;toast(auto?"制限時間により自動提出しました":"答案を提出しました");await navigate("history");
  }
  async function historyPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>受験履歴</h1><p>これまでに提出した試験を確認できます。</p></div></div><div id="history-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    const {data,error}=await state.client.from("attempts").select("id,status,auto_score,submitted_at,exams(title)").eq("student_id",state.user.id).order("submitted_at",{ascending:false});if(error){$("history-list").textContent=error.message;return}
    $("history-list").innerHTML=(data||[]).map(a=>'<article class="exam-card"><div><h3>'+esc(a.exams?.title||"試験")+'</h3><p>'+esc(a.submitted_at?new Date(a.submitted_at).toLocaleString("ja-JP"):"未提出")+'</p></div><span class="pill">'+esc(a.status==="submitted"?"提出済み":"受験中")+'</span><strong>'+esc(a.auto_score??"採点待ち")+'</strong></article>').join("")||'<div class="panel empty-state">受験履歴はありません。</div>';
  }
  async function resultsPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>受験結果</h1><p>提出された答案の採点状況です。</p></div></div><div id="result-list" class="list"><div class="empty-state">読み込み中…</div></div>';
    const {data,error}=await state.client.from("attempts").select("id,status,auto_score,submitted_at,profiles(display_name),exams(title)").order("submitted_at",{ascending:false});if(error){$("result-list").textContent=error.message;return}
    $("result-list").innerHTML=(data||[]).map(a=>'<article class="exam-card"><div><h3>'+esc(a.exams?.title||"試験")+'</h3><p>'+esc(a.profiles?.display_name||"受験者")+" / "+esc(a.submitted_at?new Date(a.submitted_at).toLocaleString("ja-JP"):"")+'</p></div><span class="pill">'+esc(a.status==="submitted"?"提出済み":"受験中")+'</span><strong>'+esc(a.auto_score??0)+'点</strong></article>').join("")||'<div class="panel empty-state">結果はありません。</div>';
  }
  async function usersPage(){
    $("view").innerHTML='<div class="page-heading"><div><h1>利用者管理</h1><p>登録済みアカウントの一覧です。アカウント作成はSupabase管理画面から行います。</p></div></div><div id="users-list" class="panel"><div class="empty-state">読み込み中…</div></div>';
    const {data,error}=await state.client.from("profiles").select("display_name,role,active,created_at").order("created_at",{ascending:false});if(error){$("users-list").textContent=error.message;return}
    $("users-list").innerHTML='<div class="table-wrap"><table><thead><tr><th>表示名</th><th>権限</th><th>状態</th><th>登録日</th></tr></thead><tbody>'+(data||[]).map(p=>'<tr><td>'+esc(p.display_name)+'</td><td>'+esc(roleLabels[p.role]||p.role)+'</td><td>'+esc(p.active?"有効":"無効")+'</td><td>'+esc(p.created_at?new Date(p.created_at).toLocaleDateString("ja-JP"):"")+'</td></tr>').join("")+'</tbody></table></div>';
  }
  $("login-form").addEventListener("submit",async e=>{e.preventDefault();fail("");if(!state.client)return fail("接続設定を確認してください。");const {error}=await state.client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)fail("ログインできませんでした。メールアドレスとパスワードを確認してください。")});
  $("logout-button").addEventListener("click",()=>state.client.auth.signOut());
  $("menu-toggle").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
  init().catch(e=>{show("auth-screen");fail("起動エラー: "+e.message)});
})();