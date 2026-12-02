/* Username/password sign-in uses a revocable 30-day device session. */
(() => {
  'use strict';
  let token='',expires=0,waiters=[],validator,initializing=false,accessTransport,pendingToken='',pollTimer,checking=false,accountOutsideHandler,currentUser=null;
  function overlay() {
    let dialog=document.getElementById('reportLogin');if(dialog)return dialog;
    dialog=document.createElement('section');dialog.id='reportLogin';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','reportLoginTitle');
    dialog.style.cssText='position:fixed;inset:0;z-index:30000;background:#f8fafc;display:grid;place-items:center;padding:20px;font:15px/1.6 Inter,system-ui;color:#0f172a';
    const card=document.createElement('div');card.style.cssText='width:min(100%,420px);padding:28px;background:white;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 8px 24px #0f172a0d;text-align:center';
    card.innerHTML='<h1 id="reportLoginTitle" style="font-size:20px;margin:0 0 12px">NTIC 報告記録</h1><p id="reportLoginIntro">Googleアカウントでログインしてください。初めての方はログイン後にアクセスを申請できます。<br>Sign in with Google. New users can request access after signing in.</p><div id="reportGoogleButton" style="display:flex;justify-content:center;min-height:44px"></div><div id="reportLoginStatus" style="min-height:28px;margin:10px 0;display:flex;align-items:center;justify-content:center;gap:9px;color:#64748b"><span id="reportLoginSpinner" aria-hidden="true" hidden style="width:16px;height:16px;flex:0 0 16px;border:2px solid #cbd5e1;border-top-color:#14b8a6;border-radius:50%;animation:reportAuthSpin .8s linear infinite"></span><p id="reportLoginMessage" role="status" aria-live="polite" style="font-size:13px;margin:0"></p></div><div id="reportRequestAccessHost" style="display:flex;justify-content:center;min-height:0"></div><style>#reportRequestAccess:not([hidden]){display:block;width:min(100%,260px);min-height:46px;margin:10px auto 0;padding:10px 18px;border:0;border-radius:8px;background:#0f766e;color:#fff;font:600 14px/1.3 Inter,system-ui,sans-serif;box-shadow:0 2px 5px #0f172a1a;cursor:pointer;transition:background-color .15s,box-shadow .15s}#reportRequestAccess:not([hidden]):hover{background:#0d655e;box-shadow:0 3px 8px #0f172a24}#reportRequestAccess:not([hidden]):focus-visible{outline:3px solid #99f6e4;outline-offset:2px}#reportRequestAccess:disabled{opacity:.65;cursor:wait}@media(max-width:480px){#reportRequestAccess:not([hidden]){width:100%}}@keyframes reportAuthSpin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){#reportLoginSpinner{animation:none}}</style><button id="reportLoginReload" type="button" hidden style="min-height:44px;margin:0 0 12px;padding:8px 16px">再読み込み / Reload</button><br><a href="privacy.html" style="font-size:12px;color:#64748b">プライバシー / Privacy</a>';
    card.querySelector('#reportLoginReload').onclick=()=>location.reload();
    const request=document.createElement('button');request.id='reportRequestAccess';request.type='button';request.hidden=true;request.textContent='アクセス申請 / Request access';request.style.cssText='box-sizing:border-box';
    request.onclick=async()=>{request.disabled=true;message('申請を送信しています… / Sending your request…',false,true);try{const state=await accessTransport('requestReportAccess',[],pendingToken);showPending(state);if(state.notificationSent===false)message('申請は保存されましたが、管理者への通知を送信できませんでした。5分後にもう一度申請してください。 / Your request was saved, but the notification could not be sent. Try requesting again in 5 minutes.');}catch(error){message('アクセスを申請できませんでした。時間をおいて再度お試しいただくか、管理者にお問い合わせください。 / Could not request access. Try again later or contact the administrator.',true);}finally{request.disabled=false;}};
    card.querySelector('#reportRequestAccessHost').append(request);
    dialog.append(card);document.body.append(dialog);return dialog;
  }
  function message(text,retry=false,loading=false){const box=overlay();box.querySelector('#reportLoginMessage').textContent=text;box.querySelector('#reportLoginSpinner').hidden=!loading;box.querySelector('#reportLoginStatus').style.visibility=text?'visible':'hidden';const intro=box.querySelector('#reportLoginIntro');if(loading)intro.hidden=true;else if(!pendingToken)intro.hidden=false;const googleButton=box.querySelector('#reportGoogleButton');googleButton.style.visibility=loading?'hidden':'visible';box.querySelector('#reportLoginReload').hidden=!retry;}
  function lock(){token='';expires=0;pendingToken='';clearTimeout(pollTimer);document.getElementById('reportAccountMenu')?.remove();if(accountOutsideHandler){document.removeEventListener('click',accountOutsideHandler);accountOutsideHandler=null;}document.getElementById('reportAccessAdminButton')?.remove();document.getElementById('reportAccessPanel')?.remove();const box=overlay();box.querySelector('#reportRequestAccess').hidden=true;box.hidden=false;box.style.display='grid';document.querySelector('.container')?.setAttribute('inert','');}
  function clearSavedSession(){try{localStorage.removeItem('nticReportSession');}catch(_){}}
  function finishSignIn(user,sessionToken,expiresAt){
    currentUser=user;token=sessionToken;expires=Number(expiresAt)||0;
    try{localStorage.setItem('nticReportSession',sessionToken);}catch(_){}
    pendingToken='';clearTimeout(pollTimer);overlay().querySelector('#reportRequestAccess').hidden=true;
    const box=overlay();box.hidden=true;box.style.display='none';document.querySelector('.container')?.removeAttribute('inert');document.querySelector('.container')?.style.removeProperty('visibility');
    for(const job of waiters.splice(0))job.resolve(token);
    document.getElementById('singleInput')?.focus();
    window.dispatchEvent(new CustomEvent('report-login',{detail:{email:user.email,role:user.role}}));
    accountMenu(user);
  }
  function showPending(user){
    const request=overlay().querySelector('#reportRequestAccess');request.hidden=user.status!=='none';
    const googleButton=overlay().querySelector('#reportGoogleButton');if(googleButton)googleButton.hidden=user.status==='pending';
    message(user.status==='rejected'?'アクセスは許可されていません。管理者にお問い合わせください。 / Access has not been granted. Please contact the administrator.':user.status==='pending'?'管理者の承認を待っています。承認後、自動的にアプリが開きます。 / Awaiting administrator approval. The app will open automatically once approved.':user.email+' のアクセスはまだ許可されていません。「アクセス申請」を押してください。 / This account is not yet authorized. Select Request access to contact the administrator.');
    clearTimeout(pollTimer);if(user.status==='pending')pollTimer=setTimeout(checkPending,20000);
  }
  async function checkPending(){
    if(!pendingToken||checking)return;
    if(document.hidden){pollTimer=setTimeout(checkPending,20000);return;}
    checking=true;
    try{await credential({credential:pendingToken});}finally{checking=false;}
  }
  async function credential(response){
    message('ログインを確認しています… / Verifying your account…',false,true);
    try{
      const user=await validator(response.credential);
      if(user.role==='pending'){token='';expires=0;pendingToken=response.credential;showPending(user);return;}
      if(!user.sessionToken||!user.expiresAt)throw new Error('SESSION_CREATE_FAILED');
      finishSignIn(user,user.sessionToken,user.expiresAt);
    }catch(error){
      token='';expires=0;clearTimeout(pollTimer);
      if(/AUTH_(?:INVALID|EXPIRED|REQUIRED)|ACCESS_DENIED/.test(String(error&&error.message||error)))clearSavedSession();
      window.google?.accounts?.id?.disableAutoSelect();
      const button=overlay().querySelector('#reportGoogleButton');if(button)button.hidden=false;
      overlay().querySelector('#reportRequestAccess').hidden=true;
      message('ログインを確認できませんでした。Googleボタンを押して再試行してください。 / Could not verify your sign-in. Select Google to try again.',true);
    }
  }
  function accountMenu(user){
    document.getElementById('reportAccountMenu')?.remove();
    const host=document.querySelector('.header-card');if(!host)return;
    const wrap=document.createElement('div');wrap.id='reportAccountMenu';wrap.style.cssText='position:relative;flex:0 0 auto;z-index:10';
    const trigger=document.createElement('button');trigger.type='button';trigger.id='reportAccountMenuButton';trigger.className='report-account-trigger';trigger.setAttribute('aria-haspopup','true');trigger.setAttribute('aria-expanded','false');
    trigger.textContent=String(user.initials||'').slice(0,4)||'•';trigger.setAttribute('aria-label',(user.displayName||'Account')+' menu');
    trigger.style.cssText='display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:38px;height:38px;min-width:38px;padding:0;border:1px solid #64748b;border-radius:50%;background:#334155;color:#fff;font:700 13px/1 system-ui,sans-serif;letter-spacing:.2px;cursor:pointer;transition:background-color .15s,box-shadow .15s';
    trigger.addEventListener('mouseenter',()=>{trigger.style.backgroundColor='#475569';});trigger.addEventListener('mouseleave',()=>{trigger.style.backgroundColor='#334155';});
    trigger.addEventListener('focus',()=>{trigger.style.boxShadow='0 0 0 2px #94a3b8';});trigger.addEventListener('blur',()=>{trigger.style.boxShadow='none';});
    const menu=document.createElement('div');menu.hidden=true;menu.setAttribute('role','menu');menu.style.cssText='position:absolute;right:0;top:calc(100% + 8px);width:min(280px,calc(100vw - 32px));padding:10px;background:#fff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 8px 28px #0002;color:#0f172a';
    function item(label,action){const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.textContent=label;button.style.cssText='display:block;width:100%;min-height:44px;text-align:left;padding:9px 12px;border:0;border-radius:8px;background:#fff;color:#0f172a;font:inherit;cursor:pointer';button.onmouseenter=()=>button.style.background='#f1f5f9';button.onmouseleave=()=>button.style.background='#fff';button.onclick=()=>{close();action();};menu.append(button);return button;}
    const adminMenuItem=user.role==='admin'?item(typeof currentLang!=='undefined'&&currentLang==='en'?'Users':'利用者',openAccessPanel):null;
    const changePasswordMenuItem=item(typeof currentLang!=='undefined'&&currentLang==='en'?'Change password':'パスワード変更',changePasswordDialog);
    const logoutMenuItem=item(typeof currentLang!=='undefined'&&currentLang==='en'?'Log out':'ログアウト',()=>window.ReportAuth.signOut());
    function syncMenuLanguage(){const english=typeof currentLang!=='undefined'&&currentLang==='en';trigger.setAttribute('aria-label',(user.displayName||'Account')+' menu');if(adminMenuItem)adminMenuItem.textContent=english?'Users':'利用者';changePasswordMenuItem.textContent=english?'Change password':'パスワード変更';logoutMenuItem.textContent=english?'Log out':'ログアウト';}
    window.addEventListener('report-language-change',syncMenuLanguage);syncMenuLanguage();
    function close(){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(accountOutsideHandler){document.removeEventListener('click',accountOutsideHandler);accountOutsideHandler=null;}}
    trigger.onclick=()=>{const opening=menu.hidden;menu.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening));if(opening){accountOutsideHandler=event=>{if(!wrap.contains(event.target))close();};setTimeout(()=>document.addEventListener('click',accountOutsideHandler),0);}};
    wrap.append(trigger,menu);const actions=document.getElementById('headerActions')||host;const languageButton=document.getElementById('langToggleBtn');if(languageButton&&languageButton.parentElement===actions)languageButton.after(wrap);else actions.append(wrap);
    if(user.role==='admin'&&new URL(location.href).searchParams.get('access')==='1')openAccessPanel();
  }
  async function openAccessPanel(){
    let panel=document.getElementById('reportAccessPanel');if(panel)return;
    const priorFocus=document.activeElement;
    panel=document.createElement('section');panel.id='reportAccessPanel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Pengguna dan permintaan akses');panel.style.cssText='position:fixed;inset:0;z-index:30001;background:#f8fafc;padding:20px;overflow:auto;font:16px/1.6 system-ui;color:#0f172a';
    const card=document.createElement('div');card.style.cssText='max-width:760px;margin:auto';
    const heading=document.createElement('h2');heading.textContent='Pengguna dan permintaan akses';
    const close=document.createElement('button');close.type='button';close.textContent='Tutup';close.style.cssText='min-height:44px;padding:8px 16px';close.onclick=()=>{panel.remove();priorFocus?.focus();};
    const reload=document.createElement('button');reload.type='button';reload.textContent='Muat ulang';reload.style.cssText='min-height:44px;margin:8px;padding:8px 16px';
    const status=document.createElement('p');status.setAttribute('role','status');const list=document.createElement('div');
    card.append(heading,close,reload,status,list);panel.append(card);document.body.append(panel);close.focus();
    panel.onkeydown=e=>{if(e.key==='Escape')close.click();if(e.key==='Tab'){const buttons=Array.from(panel.querySelectorAll('button:not(:disabled)'));const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
    async function refresh(){
      reload.disabled=true;status.textContent='Memuat…';
      try{
        const adminToken=await window.ReportAuth.token();
        const [data,resetRequests]=await Promise.all([
          accessTransport('listReportAccess',[],adminToken),
          accessTransport('listReportPasswordResets',[],adminToken)
        ]);list.replaceChildren();
        function title(text){const h=document.createElement('h3');h.textContent=text;list.append(h);}
        function row(text){const box=document.createElement('div');box.style.cssText='padding:14px 0;border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere';const p=document.createElement('p');p.style.margin='0 0 8px';p.textContent=text;box.append(p);list.append(box);return box;}
        function action(box,label,method,args,question){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='min-height:44px;padding:8px 16px;margin-right:8px';b.onclick=async()=>{if(question&&!confirm(question))return;box.querySelectorAll('button').forEach(x=>x.disabled=true);try{await accessTransport(method,args,await window.ReportAuth.token());await refresh();}catch(error){status.textContent=error.message;box.querySelectorAll('button').forEach(x=>x.disabled=false);}};box.append(b);}
        const requests=data.requests.filter(x=>x.status==='pending');title('Menunggu persetujuan ('+requests.length+')');
        if(!requests.length)row('Tidak ada permintaan baru.');
        for(const request of requests){const box=row((request.name?request.name+' — ':'')+request.email);action(box,'Izinkan','decideReportAccess',[request.email,request.id,'approve'],'Izinkan '+request.email+' membaca dan menggunakan laporan sebagai member?');action(box,'Tolak','decideReportAccess',[request.email,request.id,'reject']);}
        const resetsByUser=new Map(resetRequests.map(reset=>[reset.username,reset]));
        title('Sudah diizinkan');for(const user of data.users){
          const box=row(user.email+' · '+user.role),fields=document.createElement('div');fields.style.cssText='display:grid;grid-template-columns:minmax(150px,1fr) 90px auto;gap:8px;align-items:center;margin:8px 0';
          const name=document.createElement('input');name.type='text';name.maxLength=60;name.value=user.displayName||'';name.placeholder='Nama tampilan';name.setAttribute('aria-label','Nama tampilan');
          const initials=document.createElement('input');initials.type='text';initials.maxLength=4;initials.value=user.initials||'';initials.placeholder='Inisial';initials.setAttribute('aria-label','Inisial');
          [name,initials].forEach(input=>input.style.cssText='box-sizing:border-box;min-width:0;width:100%;min-height:42px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit');
          const save=document.createElement('button');save.type='button';save.textContent='Simpan nama';save.style.cssText='min-height:42px;padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer';
          save.onclick=async()=>{save.disabled=true;try{await accessTransport('updateReportUserProfile',[user.email,name.value,initials.value],await window.ReportAuth.token());if(currentUser&&currentUser.email===user.email){currentUser={...currentUser,displayName:name.value.trim(),initials:initials.value.trim()};const avatar=document.getElementById('reportAccountMenuButton');if(avatar){avatar.textContent=currentUser.initials||'•';avatar.setAttribute('aria-label',(currentUser.displayName||'Account')+' menu');}}await refresh();}catch(error){status.textContent=error.message;save.disabled=false;}};
          fields.append(name,initials,save);box.append(fields);
          const reset=resetsByUser.get(user.email);
          if(reset){
            const issue=document.createElement('button');issue.type='button';issue.textContent='Reset password';issue.style.cssText='min-height:44px;padding:8px 16px';
            issue.onclick=async()=>{
              if(!confirm('Aktifkan kode reset selama 3 jam? Pastikan identitas pengguna sudah diverifikasi.'))return;
              issue.disabled=true;
              try{
                const issued=await accessTransport('issueReportPasswordReset',[reset.username],await window.ReportAuth.token());
                await refresh();
                status.textContent='Kode reset aktif untuk '+issued.username+': '+issued.code+' — bagikan kepada pengguna melalui cara yang aman. Dibuat: '+new Date(issued.issuedAt).toLocaleString()+'; berlaku sampai: '+new Date(issued.expiresAt).toLocaleString()+'.';
              }catch(error){status.textContent=error.message;issue.disabled=false;}
            };
            box.append(issue);
          }
          if(user.role==='member')action(box,'Cabut akses','revokeReportAccess',[user.email],'Cabut akses '+user.email+'?');
        }
        status.textContent='Pengguna baru yang kamu izinkan mendapat akses member.';
      }catch(error){status.textContent=error.message;}finally{reload.disabled=false;}
    }
    reload.onclick=refresh;await refresh();
  }
  let restoreGeneration=0,restoreStartedAt=0,restoreDeadlineTimer=0,hiddenSince=0,resumeReloadPending=false,authStarted=false,authClientId='',validatorWaitTimer=0;
  function readSavedSession(){try{return localStorage.getItem('nticReportSession')||'';}catch(_){return '';}}
  function fallbackToGoogle(id,text,dropSession=false){
    if(dropSession)clearSavedSession();
    lock();window.google?.accounts?.id?.disableAutoSelect();
    const button=overlay().querySelector('#reportGoogleButton');if(button)button.hidden=false;
    loadGoogleSignIn(id);message(text,!dropSession,false);
  }
  function restoreSavedSession(id,force){
    const saved=readSavedSession();if(!saved)return loadGoogleSignIn(id);
    if(!validator)return;
    if(!force&&restoreStartedAt&&Date.now()-restoreStartedAt<25000)return;
    const attempt=++restoreGeneration;restoreStartedAt=Date.now();clearTimeout(restoreDeadlineTimer);
    restoreDeadlineTimer=setTimeout(()=>{
      if(attempt!==restoreGeneration)return;restoreStartedAt=0;restoreGeneration++;
      fallbackToGoogle(id,'保存されたログインを復元できませんでした。Googleでログインするか再読み込みしてください。 / Could not restore the saved session. Sign in with Google or reload.',false);
    },25000);
    Promise.resolve().then(()=>validator(saved)).then(function(user){
      if(attempt!==restoreGeneration)return;clearTimeout(restoreDeadlineTimer);restoreStartedAt=0;
      if(user&&user.sessionToken&&user.role!=='pending'){finishSignIn(user,user.sessionToken,user.expiresAt);return;}
      fallbackToGoogle(id,'Sesi tersimpan tidak dapat dipakai. Silakan login dengan Google. / The saved session could not be used. Please sign in with Google.',true);
    }).catch(function(error){
      if(attempt!==restoreGeneration)return;clearTimeout(restoreDeadlineTimer);restoreStartedAt=0;
      const invalid=/AUTH_(?:INVALID|EXPIRED|REQUIRED)|ACCESS_DENIED/.test(String(error&&error.message||error));
      fallbackToGoogle(id,invalid?'Sesi tersimpan sudah tidak berlaku. Silakan login dengan Google. / The saved session is no longer valid. Please sign in with Google.':'Sesi tersimpan tidak dapat diperiksa. Periksa koneksi atau login dengan Google. / The saved session could not be checked. Check connection or sign in with Google.',invalid);
    });
  }
  function resumeSessionCheck(){
    if(document.hidden||token&&expires>Date.now()+30000)return;
    const box=document.getElementById('reportLogin');if(box&&box.hidden)return;
    if(!readSavedSession()||resumeReloadPending)return;
    resumeReloadPending=true;
    location.reload();
  }
  function initialize(){
    authStarted=true;document.querySelector('.container')?.setAttribute('inert','');document.querySelector('.container')?.style.setProperty('visibility','hidden');
    authClientId=window.REPORT_CONFIG?.googleClientId||'';
    if(!authClientId){message('Googleログインはまだ設定されていません。管理者にお問い合わせください。 / Google sign-in is not configured. Please contact the administrator.',true);return;}
    if(readSavedSession()){
      if(validator)restoreSavedSession(authClientId,false);
      else{
        clearTimeout(validatorWaitTimer);validatorWaitTimer=setTimeout(()=>{
          if(validator||!readSavedSession())return;
          fallbackToGoogle(authClientId,'保存されたログインを復元できませんでした。Googleでログインしてください。 / Could not restore the saved session. Please sign in with Google.',false);
        },8000);
      }
      return;
    }
    loadGoogleSignIn(authClientId);
  }
  function renderGoogleButton(id){
    const btnHost=document.getElementById('reportGoogleButton');if(!btnHost)return;
    btnHost.replaceChildren();
    google.accounts.id.initialize({client_id:id,callback:credential,auto_select:false,ux_mode:'popup',itp_support:true,use_fedcm_for_button:false});
    google.accounts.id.renderButton(btnHost,{theme:'outline',size:'medium',text:'signin_with',shape:'rectangular',width:200});
  }
  function loadGoogleSignIn(id){
    if(initializing)return;message('',false,false);initializing=true;
    if(window.google&&window.google.accounts&&window.google.accounts.id){initializing=false;renderGoogleButton(id);return;}
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
    script.onerror=()=>{initializing=false;message('Googleログインを読み込めませんでした。再読み込みしてください。 / Could not load Google sign-in. Please reload the page.',true);};
    script.onload=()=>{
      initializing=false;
      renderGoogleButton(id);
    };document.head.append(script);
  }
  window.ReportAuth={
    setValidator(fn){validator=fn;if(validator){clearTimeout(validatorWaitTimer);if(authStarted&&readSavedSession()&&authClientId&&!token)restoreSavedSession(authClientId,false);}},
    setAccessTransport(fn){accessTransport=fn;},
    token(){
      if(token&&expires>Date.now()+30000)return Promise.resolve(token);
      const pending=new Promise((resolve,reject)=>waiters.push({resolve,reject}));
      const saved=readSavedSession();
      if(saved){
        if(validator&&authClientId)restoreSavedSession(authClientId,false);
        else if(!authStarted)initialize();
        return pending;
      }
      lock();if(authClientId)loadGoogleSignIn(authClientId);
      return pending;
    },
    invalidate(){clearSavedSession();lock();message('ログインし直してください。 / Please sign in again.');},
    async signOut(){const previous=token;try{if(previous&&accessTransport)await accessTransport('logoutReportSession',[],previous);}catch(_){}clearSavedSession();google.accounts?.id?.disableAutoSelect();lock();location.reload();}
  };
  // The password-auth flow keeps the existing account and admin-panel helpers.
  let pendingUsername='',pendingPassword='';
  function passwordOverlay(){
    let dialog=document.getElementById('reportLogin');if(dialog)return dialog;
    dialog=document.createElement('section');dialog.id='reportLogin';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','reportLoginTitle');
    dialog.style.cssText='position:fixed;inset:0;z-index:30000;background:#f8fafc;display:grid;place-items:safe center;overflow-y:auto;box-sizing:border-box;padding:20px;font:15px/1.6 Inter,system-ui;color:#0f172a';
    const card=document.createElement('div');card.style.cssText='box-sizing:border-box;width:min(100%,420px);padding:clamp(16px,5vw,28px);background:white;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 8px 24px #0f172a0d;text-align:center';
    card.innerHTML='<h1 id="reportLoginTitle" style="font-size:20px;margin:0 0 12px">NTIC 報告記録</h1><p id="reportLoginIntro">ログインする場合は登録した名前とパスワードを入力してください。アクセス申請の場合は、確認用パスワードも入力してください。<br>To log in, enter your registered name and password. To request access, enter the confirmation password as well.</p><form id="reportLoginForm" style="display:grid;gap:8px;text-align:left"><label for="reportLoginUsername">名前 / Name</label><small style="color:#64748b;font-size:12px">Gunakan huruf Latin, bukan Jepang. Huruf besar/kecil tidak dibedakan.</small><input id="reportLoginUsername" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required style="box-sizing:border-box;width:100%;min-height:44px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"><label for="reportLoginPassword">パスワード（4〜6文字） / Password (4–6 characters)</label><input id="reportLoginPassword" type="password" autocomplete="current-password" minlength="4" maxlength="6" required style="box-sizing:border-box;width:100%;min-height:44px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"><label for="reportConfirmPassword">確認用パスワード（申請時のみ） / Confirm password (request only)</label><input id="reportConfirmPassword" type="password" autocomplete="new-password" maxlength="6" style="box-sizing:border-box;width:100%;min-height:44px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"><button id="reportLoginSubmit" type="submit" style="min-height:46px;padding:10px;border:0;border-radius:8px;background:#0f766e;color:white;font:600 14px Inter,system-ui;cursor:pointer">ログイン / Log in</button></form><button id="reportRequestAccess" type="button" style="min-height:44px;margin:10px auto 0;padding:8px 16px;border:1px solid #0f766e;border-radius:8px;background:white;color:#0f766e;font:600 14px Inter,system-ui;cursor:pointer">アクセスを申請 / Request access</button><div id="reportLoginStatus" style="min-height:28px;margin:10px 0;display:flex;align-items:center;justify-content:center;gap:9px;color:#64748b"><span id="reportLoginSpinner" hidden aria-hidden="true" style="width:16px;height:16px;border:2px solid #cbd5e1;border-top-color:#0f766e;border-radius:50%;animation:reportAuthSpin .8s linear infinite"></span><p id="reportLoginMessage" role="status" aria-live="polite" style="font-size:13px;margin:0"></p></div><style>@keyframes reportAuthSpin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){#reportLoginSpinner{animation:none}}#reportLogin button:disabled{opacity:.6;cursor:wait}</style><button id="reportLoginReload" type="button" hidden>再読み込み / Reload</button><br><a href="privacy.html" style="font-size:12px;color:#64748b">プライバシー / Privacy</a>';
    const form=card.querySelector('#reportLoginForm'),request=card.querySelector('#reportRequestAccess'),confirm=card.querySelector('#reportConfirmPassword'),submit=card.querySelector('#reportLoginSubmit');
    const forgotButton=document.createElement('button');forgotButton.id='reportForgotPasswordButton';forgotButton.type='button';forgotButton.textContent='パスワードをお忘れですか？ / Forgot password?';forgotButton.style.cssText='display:block;min-height:44px;margin:6px auto 0;padding:8px 12px;border:0;background:transparent;color:#0f766e;font:inherit;text-decoration:underline;cursor:pointer';
    const resetPanel=document.createElement('section');
    resetPanel.id='reportForgotPanel';
    resetPanel.hidden=true;
    resetPanel.style.cssText='display:none;gap:12px;text-align:left';
    resetPanel.innerHTML=
      '<h2 style="margin:0;font-size:19px">パスワード再設定 / Reset password</h2>'+
      '<p id="reportResetHelp" style="margin:0;color:#475569"></p>'+
      '<form id="reportResetForm" class="report-reset-form">'+
        '<label for="reportResetUsername">登録名 / Registered name</label>'+
        '<input id="reportResetUsername" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required>'+
        '<fieldset id="reportResetCodeFields" hidden disabled>'+
          '<label for="reportResetCode">4桁コード / 4-digit code</label>'+
          '<input id="reportResetCode" inputmode="numeric" autocomplete="one-time-code" maxlength="4" required>'+
          '<label for="reportResetPassword">新しいパスワード / New password (4–6 characters)</label>'+
          '<input id="reportResetPassword" type="password" autocomplete="new-password" minlength="4" maxlength="6" required>'+
          '<label for="reportResetConfirm">新しいパスワード（確認） / Confirm new password</label>'+
          '<input id="reportResetConfirm" type="password" autocomplete="new-password" minlength="4" maxlength="6" required>'+
        '</fieldset><button id="reportResetSubmit" type="submit"></button>'+
      '</form><p id="reportResetStatus" role="status" aria-live="polite" style="margin:0;color:#475569"></p>'+
      '<button id="reportResetMode" type="button"></button>'+
      '<button id="reportResetBack" type="button">ログインに戻る / Back to log in</button>'+
      '<style>#reportLogin{box-sizing:border-box;overflow:auto;align-items:safe center}'+
      '#reportLogin>div{box-sizing:border-box}'+
      '.report-reset-form,.report-reset-form fieldset:not([hidden]){display:grid;gap:8px}'+
      '.report-reset-form fieldset{border:0;padding:0;margin:0;min-width:0}'+
      '.report-reset-form input,#reportForgotPanel button{box-sizing:border-box;width:100%;min-height:44px;padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:inherit;font:inherit}'+
      '#reportForgotPanel #reportResetSubmit{background:#0f766e;border-color:#0f766e;color:white;font-weight:600}</style>';
    request.after(forgotButton);
    forgotButton.after(resetPanel);
    const resetFind=id=>resetPanel.querySelector('#'+id);
    const resetForm=resetFind('reportResetForm'),resetUsername=resetFind('reportResetUsername');
    const resetCode=resetFind('reportResetCode'),resetPassword=resetFind('reportResetPassword'),resetConfirm=resetFind('reportResetConfirm');
    const codeFields=resetFind('reportResetCodeFields'),resetSubmit=resetFind('reportResetSubmit');
    const resetStatus=resetFind('reportResetStatus'),modeButton=resetFind('reportResetMode'),back=resetFind('reportResetBack');
    let enterCode=false;
    function setResetMode(useCode){
      enterCode=useCode;
      codeFields.hidden=!useCode;
      codeFields.disabled=!useCode;
      resetSubmit.textContent=useCode?'パスワードを再設定 / Reset password':'管理者に依頼 / Request reset';
      modeButton.textContent=useCode?'コードを依頼する / Request a code':'コードを入力する / Enter a code';
      resetFind('reportResetHelp').textContent=useCode
        ?'管理者から受け取ったコードを入力してください。承認から3時間有効です。 / Enter the code from your admin. It is valid for 3 hours after approval.'
        :'登録名を入力すると、管理者に再設定を依頼できます。 / Enter your registered name to request a reset.';
      resetStatus.textContent='';
      (useCode&&resetUsername.value?resetCode:resetUsername).focus();
    }
    function showReset(show){
      resetPanel.hidden=!show;
      resetPanel.style.display=show?'grid':'none';
      form.hidden=request.hidden=forgotButton.hidden=show;
      form.style.display=show?'none':'grid';
      request.style.display=show?'none':'';
      forgotButton.style.display=show?'none':'block';
      card.querySelector('#reportLoginIntro').hidden=show;
    }
    forgotButton.onclick=()=>{
      resetForm.reset();
      resetUsername.value=card.querySelector('#reportLoginUsername').value.trim().toLowerCase();
      showReset(true);
      passwordMessage('');
      setResetMode(false);
    };
    modeButton.onclick=()=>setResetMode(!enterCode);
    back.onclick=()=>{resetForm.reset();showReset(false);forgotButton.focus();};
    resetForm.onsubmit=async event=>{
      event.preventDefault();
      const username=resetUsername.value.trim().toLowerCase();
      const code=resetCode.value.normalize('NFKC').trim(),password=resetPassword.value;
      if(!/^[a-z0-9][a-z0-9._@+-]{2,99}$/.test(username)){
        resetStatus.textContent='登録名を確認してください。 / Check your registered name.';
        resetUsername.focus();return;
      }
      if(enterCode&&!/^[0-9]{4}$/.test(code)){
        resetStatus.textContent='4桁のコードを入力してください。 / Enter a 4-digit code.';
        resetCode.focus();return;
      }
      if(enterCode&&password!==resetConfirm.value){
        resetStatus.textContent='新しいパスワードが一致しません。 / The passwords do not match.';
        resetConfirm.focus();return;
      }
      resetSubmit.disabled=modeButton.disabled=back.disabled=true;
      resetStatus.textContent=enterCode?'保存中… / Saving…':'送信中… / Sending…';
      try{
        if(!enterCode){
          await accessTransport('requestReportPasswordReset',[username],'');
          setResetMode(true);
          resetStatus.textContent='登録済みの場合、管理者に依頼が届きます。承認されたコードを管理者から受け取ってください。 / If the account is registered, your admin will receive the request. Ask them for the approved code.';
          return;
        }
        await accessTransport('resetReportPassword',[username,code,password],'');
        resetForm.reset();
        showReset(false);
        card.querySelector('#reportLoginUsername').value=username;
        const loginPassword=card.querySelector('#reportLoginPassword');
        loginPassword.value='';
        confirm.value='';
        passwordMessage('パスワードを再設定しました。 / Password updated. Sign in with your new password.');
        loginPassword.focus();
      }catch(error){
        const details=String(error?.message||error);
        resetStatus.textContent=/RESET_CODE_INVALID/.test(details)
          ?'コードが無効です。承認済みか管理者に確認してください。 / Invalid or expired code. Check with your admin.'
          :enterCode?'保存結果を確認できませんでした。ログインを試してください。 / Could not confirm the update. Try signing in.'
          :'送信結果を確認できませんでした。管理者に確認してください。 / Could not confirm delivery. Check with your admin.';
      }finally{resetSubmit.disabled=modeButton.disabled=back.disabled=false;}
    };
    async function authenticate(requestAccess){
      if(submit.disabled)return;
      confirm.required=requestAccess;
      const valid=form.reportValidity();
      confirm.required=false;
      if(!valid)return;
      const username=card.querySelector('#reportLoginUsername').value.trim().toLowerCase(),password=card.querySelector('#reportLoginPassword').value;
      if(password.length<4||password.length>6){passwordMessage('パスワードは4〜6文字で入力してください。');card.querySelector('#reportLoginPassword').focus();return;}
      if(requestAccess&&password!==confirm.value){passwordMessage('パスワードと確認用パスワードが一致しません。');confirm.focus();return;}
      pendingUsername=username;pendingPassword=password;submit.disabled=request.disabled=forgotButton.disabled=true;passwordMessage(requestAccess?'アクセスを申請しています…':'ログインしています…',false,true);

      try{
        const state=await accessTransport(requestAccess?'requestReportAccess':'loginReportUser',[username,password],'');
        if(state&&state.sessionToken&&state.expiresAt){passwordFinishSignIn(state,state.sessionToken,state.expiresAt);return;}
        passwordShowPending(Object.assign({username:username,email:username},state||{status:'none'}));
        if(requestAccess&&state&&state.notificationSent===false){
          passwordMessage('申請は保存済みです。通知を確認できません。5分後に再通知できます。 / Request saved. If needed, retry the notification after 5 minutes.');
          request.hidden=false;request.style.display='';
        }
      }catch(error){
        const detail=String(error&&error.message||error);
        form.hidden=false;request.hidden=false;
        if(requestAccess&&/server did not respond/i.test(detail)){
          // Read the result without submitting another access request or email.
          try{
            const verified=await accessTransport('loginReportUser',[username,password],'');
            if(verified?.sessionToken&&verified.expiresAt){passwordFinishSignIn(verified,verified.sessionToken,verified.expiresAt);return;}
            if(verified?.status==='pending'){passwordShowPending(verified);return;}
          }catch(_){}
          passwordMessage('申請結果を確認できませんでした。ログインで状態を確認するか、再申請してください。 / Delivery unconfirmed. Sign in to check, or retry the request.');
        }else if(/LOGIN_THROTTLED/.test(detail))passwordMessage('試行回数が多すぎます。10分後にお試しください。 / Too many attempts. Try again in 10 minutes.');
        else if(!requestAccess&&!/AUTH_INVALID|Invalid name/i.test(detail))passwordMessage('ログインを確認できませんでした。 / Could not verify login. Try again.');
        else passwordMessage(requestAccess?'申請を送信できませんでした。入力内容を確認して、もう一度お試しください。':'名前またはパスワードが正しくありません。');
      }finally{submit.disabled=request.disabled=forgotButton.disabled=false;}
    }
    request.onclick=()=>authenticate(true);
    form.onsubmit=event=>{event.preventDefault();authenticate(false);};
    card.querySelector('#reportLoginReload').onclick=()=>location.reload();
    dialog.append(card);document.body.append(dialog);return dialog;
  }
  function passwordMessage(text,retry=false,loading=false){const box=passwordOverlay();box.querySelector('#reportLoginMessage').textContent=text;box.querySelector('#reportLoginSpinner').hidden=!loading;box.querySelector('#reportLoginStatus').style.visibility=text?'visible':'hidden';box.querySelector('#reportLoginReload').hidden=!retry;}
  function passwordLock(){token='';expires=0;pendingUsername='';pendingPassword='';clearTimeout(pollTimer);document.getElementById('reportAccountMenu')?.remove();document.getElementById('reportAccessPanel')?.remove();const box=passwordOverlay(),form=box.querySelector('#reportLoginForm'),request=box.querySelector('#reportRequestAccess'),forgot=box.querySelector('#reportForgotPasswordButton'),reset=box.querySelector('#reportForgotPanel');form.reset();box.hidden=false;box.style.display='grid';form.hidden=false;form.style.display='grid';request.hidden=false;request.style.display='';forgot.hidden=false;forgot.style.display='block';reset.hidden=true;reset.style.display='none';document.querySelector('.container')?.setAttribute('inert','');}
  function passwordFinishSignIn(user,sessionToken,expiresAt){user=Object.assign({},user,{email:user.username||user.email});currentUser=user;token=sessionToken;expires=Number(expiresAt)||0;try{localStorage.setItem('nticReportSession',sessionToken);}catch(_){}pendingUsername='';pendingPassword='';clearTimeout(pollTimer);const box=passwordOverlay();box.querySelector('#reportLoginForm').reset();box.hidden=true;box.style.display='none';document.querySelector('.container')?.removeAttribute('inert');document.querySelector('.container')?.style.removeProperty('visibility');for(const job of waiters.splice(0))job.resolve(token);document.getElementById('singleInput')?.focus();window.dispatchEvent(new CustomEvent('report-login',{detail:{email:user.email,username:user.username||user.email,role:user.role}}));accountMenu(user);}
  function passwordShowPending(user){const box=passwordOverlay();const pending=user.status==='pending',form=box.querySelector('#reportLoginForm'),request=box.querySelector('#reportRequestAccess'),forgot=box.querySelector('#reportForgotPasswordButton'),reset=box.querySelector('#reportForgotPanel');form.hidden=pending;form.style.display=pending?'none':'grid';request.hidden=pending;request.style.display=pending?'none':'';forgot.hidden=pending;forgot.style.display=pending?'none':'block';if(pending){reset.hidden=true;reset.style.display='none';}passwordMessage(pending?'管理者の承認待ちです。承認されると自動的にログインします。':'この名前はまだ許可されていません。アクセスを申請してください。');clearTimeout(pollTimer);if(pending)pollTimer=setTimeout(passwordCheckPending,20000);}
  async function passwordCheckPending(){if(!pendingUsername||!pendingPassword||checking)return;if(document.hidden){pollTimer=setTimeout(passwordCheckPending,20000);return;}checking=true;try{const state=await accessTransport('loginReportUser',[pendingUsername,pendingPassword],'');if(state&&state.sessionToken&&state.expiresAt){passwordFinishSignIn(state,state.sessionToken,state.expiresAt);return;}passwordShowPending(Object.assign({username:pendingUsername,email:pendingUsername},state||{status:'pending'}));}catch(_){pollTimer=setTimeout(passwordCheckPending,20000);}finally{checking=false;}}
  function passwordFallback(text,dropSession=false){if(dropSession)clearSavedSession();passwordLock();passwordMessage(text,!dropSession,false);}
  function restorePasswordSession(force){const saved=readSavedSession();if(!saved||!validator)return;if(!force&&restoreStartedAt&&Date.now()-restoreStartedAt<25000)return;const attempt=++restoreGeneration;restoreStartedAt=Date.now();clearTimeout(restoreDeadlineTimer);restoreDeadlineTimer=setTimeout(()=>{if(attempt!==restoreGeneration)return;restoreStartedAt=0;restoreGeneration++;passwordFallback('ログイン状態を復元できませんでした。再度ログインしてください。');},25000);Promise.resolve().then(()=>validator(saved)).then(user=>{if(attempt!==restoreGeneration)return;clearTimeout(restoreDeadlineTimer);restoreStartedAt=0;if(user&&user.sessionToken&&user.role!=='pending'){passwordFinishSignIn(user,user.sessionToken,user.expiresAt);return;}passwordFallback('保存されたログイン情報は無効です。',true);}).catch(error=>{if(attempt!==restoreGeneration)return;clearTimeout(restoreDeadlineTimer);restoreStartedAt=0;const invalid=/AUTH_(?:INVALID|EXPIRED|REQUIRED)|ACCESS_DENIED/.test(String(error&&error.message||error));passwordFallback(invalid?'セッションの有効期限が切れました。再度ログインしてください。':'セッションを確認できませんでした。通信状態を確認してください。',invalid);});}
  function initializePasswordAuth(){authStarted=true;document.querySelector('.container')?.setAttribute('inert','');document.querySelector('.container')?.style.setProperty('visibility','hidden');if(readSavedSession()){if(validator)restorePasswordSession(false);else validatorWaitTimer=setTimeout(()=>{if(validator&&readSavedSession())restorePasswordSession(false);},8000);return;}passwordOverlay();passwordMessage('',false,false);}
  async function changePasswordDialog(){
    const panel=document.createElement('section');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Change password');panel.style.cssText='position:fixed;inset:0;z-index:30002;background:#0f172a88;display:grid;place-items:center;padding:16px';
    const form=document.createElement('form');form.style.cssText='width:min(100%,400px);display:grid;gap:10px;padding:20px;background:white;border-radius:12px;font:14px/1.5 system-ui;color:#0f172a';
    form.innerHTML='<h2 style="margin:0">パスワード変更 / Change password</h2><label>現在のパスワード / Current password<input name="current" type="password" autocomplete="current-password" minlength="4" maxlength="6" required style="display:block;box-sizing:border-box;width:100%;min-height:44px;padding:8px"></label><label>新しいパスワード（4〜6文字） / New password (4–6 characters)<input name="next" type="password" autocomplete="new-password" minlength="4" maxlength="6" required style="display:block;box-sizing:border-box;width:100%;min-height:44px;padding:8px"></label><label>確認 / Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="4" maxlength="6" required style="display:block;box-sizing:border-box;width:100%;min-height:44px;padding:8px"></label><p role="status" style="margin:0"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-cancel>キャンセル / Cancel</button><button type="submit">変更 / Change</button></div>';
    panel.append(form);document.body.append(panel);form.querySelector('[data-cancel]').onclick=()=>panel.remove();
    form.onsubmit=async event=>{event.preventDefault();const status=form.querySelector('[role=status]'),current=form.elements.current.value,next=form.elements.next.value;if(next!==form.elements.confirm.value){status.textContent='新しいパスワードが一致しません。';return;}const submit=form.querySelector('[type=submit]');submit.disabled=true;status.textContent='更新しています…';try{await accessTransport('changeReportPassword',[current,next],await window.ReportAuth.token());status.textContent='パスワードを変更しました。';form.reset();setTimeout(()=>panel.remove(),900);}catch(error){status.textContent='パスワードを変更できませんでした。入力内容と通信状態を確認してください。';}finally{submit.disabled=false;}};
    form.elements.current.focus();
  }
  window.ReportAuth={
    setValidator(fn){validator=fn;if(validator&&authStarted&&readSavedSession()&&!token)restorePasswordSession(false);},
    setAccessTransport(fn){accessTransport=fn;},
    token(){if(token&&expires>Date.now()+30000)return Promise.resolve(token);const pending=new Promise((resolve,reject)=>waiters.push({resolve,reject}));if(readSavedSession()&&validator)restorePasswordSession(false);else if(!authStarted)initializePasswordAuth();else{passwordLock();passwordMessage('',false,false);}return pending;},
    invalidate(){clearSavedSession();passwordLock();passwordMessage('再度ログインしてください。');},
    async signOut(){const previous=token;try{if(previous&&accessTransport)await accessTransport('logoutReportSession',[],previous);}catch(_){}clearSavedSession();passwordLock();location.reload();}
  };
  window.addEventListener('pageshow',event=>{if(event.persisted)resumeSessionCheck();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){hiddenSince=Date.now();return;}
    if(hiddenSince){hiddenSince=0;resumeSessionCheck();}
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initializePasswordAuth,{once:true});else initializePasswordAuth();
})();
