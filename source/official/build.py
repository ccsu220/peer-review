# 由示範版 ../index.html 取出畫面樣式與後台畫面，組成正式版 Index.html
import re,base64,hashlib,sys
d=open('../index.html',encoding='utf8').read()
css=re.search(r'<style>(.*?)</style>',d,re.S)[1]
css=re.sub(r':root\[data-c=\w+\]\{.*?\n?(?=:root|\.|\*)','',css) if ':root[data-c' in css else css
views=d[d.index('function home(){'):d.index('/* ---- 學生端 ---- */')]
def R(a,b):
    global views
    assert views.count(a)==1,(views.count(a),a[:60]); views=views.replace(a,b)
R('<button data-a="rosDemo">填入虛構範例</button>','')
R('<small>（示範版不會真的寄信）</small></p>','</p>${m?`<div class="row"><button data-a="test">寄測試信給我自己</button><small>今天還可以寄 ${S.quota} 封信</small></div>`:\'\'}')
R("`<h1>${h(ui.sem)} 學期課程</h1>" if False else '<h1>${h(ui.sem)} 學期課程</h1>','<h1>${S.sems.length?h(ui.sem)+\' 學期課程\':\'先新增第一個學期\'}</h1>')
R('<button data-a="dCopy">','<button data-a="dCopy" ${S.courses.length?\'\':\'hidden\'}>')
R('<button class="go" data-a="dCourse">','<button class="go" data-a="dCourse" ${S.sems.length?\'\':\'hidden\'}>')
R('這個學期還沒有課程。可以新增課程，或複製其他學期的設定。','還沒有課程。新增學期後，就可以新增課程。')
R('<h2>目前名單${c.roster.length?`（${c.roster.length} 人）`:\'\'}</h2>','<h2>目前名單${c.roster.length?`（${c.roster.length} 人）`:\'\'}</h2>${c.roster.length?\'<button data-a="pEdit">新增一位</button>\':\'\'}')
R('<small>${h(r.id)}</small></span><span></span></div>','<small>${h(r.id)}${r.mail?` ${h(r.mail)}`:\'\'}</small></span><button data-a="pEdit:${h(r.id)}">修改</button></div>')
R('<div><h3>${h(g)}</h3>${c.roster.filter(r=>r.g===g).map(r=>','<div><h3>${h(g)}</h3>${c.roster.filter(r=>r.g===g).length<2?\'<p class="err">這組只有 1 人，無法互評，請補上組員。</p>\':\'\'}${c.roster.filter(r=>r.g===g).map(r=>')
R('<h2>貼上分組名單</h2><p>','<h2>${c.roster.length?\'整批更換名單\':\'貼上分組名單\'}</h2><p>${c.roster.length?\'只改一兩位時，請直接在「目前名單」按「修改」。這裡會取代整份名單。\':\'\'}')
i=views.index("\nqr(c){");j=views.index("\nexp(c){",i)
views=views[:i]+r'''
qr(c){if(!S.url)return`<div class="box st"><h2>先貼上平台網址</h2><p>到 Apps Script 按「部署」→「管理部署作業」，複製「網頁應用程式」的網址（結尾是 /exec），貼在這裡。只需要做一次。</p><label>網頁應用程式網址<input id="burl" autocapitalize="off"></label><div><button class="go" data-a="setUrl">儲存，產生 QR Code</button></div></div>`;const u=S.url+'?c='+c.id;let q='';try{const z=qrcode(0,'M');z.addData(u);z.make();q=z.createSvgTag({scalable:true,margin:2})}catch{q='<p style="color:#222">QR Code 暫時無法顯示，請改用右側網址</p>'}
  return`<div class="row" style="gap:28px;align-items:start"><div class="qr" style="width:260px">${q}</div><div class="st" style="flex:1 1 260px"><h2>${h(c.name)}（${h(c.cls)}）</h2><p>投影在教室讓學生掃描，或把網址貼到課程群組。每門課的網址都不同，更換名單後仍可沿用。</p><blockquote>${h(u)}</blockquote><div class="row"><button class="go" data-a="copyUrl">複製網址</button><button data-a="qrDl">下載 QR Code</button></div>
  <details ${API?"hidden":""}><summary>網址打不開時</summary><div class="st sm" style="padding-top:10px"><label>貼上部署時顯示的網頁應用程式網址<input id="burl" value="${h(S.url)}" autocapitalize="off"></label><div><button data-a="setUrl">儲存網址</button></div></div></details></div></div>`},'''+views[j:]
act=''.join(l+'\n' for l in d.split('\n') if re.match(r'  (dSem|dCourse|dCopy|dDel|dBack|slips|slipDl|copyMiss|copyX|dl)\(',l))
assert act.count('\n')==10,act.count('\n')
act=act.replace("nextSem(S.sems[0])}\"></label><p","nextSem(S.sems[0]||'')}\"></label><p").replace("value=\"${h(nextSem(S.sems[0]))}\"","value=\"${h(nextSem(S.sems[0]||''))}\" placeholder=\"例如 115-2\"")
lib=open(sys.argv[1],'rb').read();sri='sha384-'+base64.b64encode(hashlib.sha384(lib).digest()).decode()
slip=d[d.index('const slip=c=>'):d.index('\n',d.index('const slip=c=>'))]
t=open('src.html',encoding='utf8').read()
for k,v in {'%%CSS%%':css,'%%VIEWS%%':views,'%%ACT%%':act,'%%SRI%%':sri,'%%SLIP%%':slip}.items():
    assert k in t,k; t=t.replace(k,v)
open('Index.html','w',encoding='utf8').write(t)

# GitHub Pages 版：直接用 fetch 呼叫 Apps Script，不受 Google 多帳號改寫網址影響
import os
url=open('api-url.txt').read().strip()
p=t.replace("const API='';","const API='"+url+"';").replace('const BOOT=__BOOT__;',"const BOOT=(q=>({admin:q.get('p')==='admin',cid:/^[a-z0-9]{6,20}$/.test(q.get('c')||'')?q.get('c'):''}))(new URLSearchParams(location.search));")
p=p.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">',1)
assert '__BOOT__' not in p and url in p
os.makedirs('../pages',exist_ok=True);open('../pages/index.html','w',encoding='utf8').write(p)
