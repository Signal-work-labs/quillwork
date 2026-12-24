const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const me={id:1,email:'editor@example.test',name:'Elena Vance (demo)',timezone:'Asia/Kolkata',has_gemini_key:true,gemini_key_hint:'test',linkedin_connected:true,linkedin_name:'Editorial demo',google_connected:true,email_alerts:false,email_alerts_available:false,slack_connected:false}
const profile={about:'Synthetic engineering writing example',voice:'Direct and specific',audience:'Engineering leaders',formatting:'',hashtags:'',avoid:'',topics:['Engineering leadership','Applied AI'],days:['Mon'],times:['10:00'],draft_hours_ahead:12,auto_suggest_ideas:false,link_in_comment:false,model:'test',image_model:'test'}
const post=(id,status,idea,text,topic='Engineering leadership')=>({id,status,slot:'2026-12-28T04:30:00Z',idea,text,topic,x_text:status==='published'?'A short fictional X adaptation.':null,has_image:false,image_url:null,error:status==='failed'?'LinkedIn connection expired.':status==='needs_verification'?'Confirmation timed out':null,linkedin_url:status==='published'?'https://www.linkedin.com/feed/update/urn:li:share:123/':null,published_at:status==='published'?'2026-12-22T04:30:00Z':null})
const fixture=()=>[
 post(1,'draft','The hidden cost of premature abstraction','Most teams reach for a shared library the second two services need similar logic.\n\nSix months later, that simple helper has fourteen boolean flags. Duplication can be cheaper than the wrong abstraction.\n\nBefore extracting a shared package, ask who owns breaking changes.'),
 post(2,'failed','Why we stopped writing post-mortems in Slack','Incident decisions get buried in long threads. Moving reflections into structured notes keeps context visible.'),
 post(3,'needs_verification','How we reduced CI queue times','An example about measuring queue times.'),
 post(4,'publishing','Latency budgets that teams actually respect','A fictional post awaiting confirmation.'),
 post(5,'approved','What I learned reading systems papers','Example approved draft.'),
 post(6,'published','Read-only replicas are not a caching strategy','A fictional example published on LinkedIn.'),
 post(7,'draft','Evaluating local models for code review','Fictional evaluation with [missing metric].','Applied AI')
]
const base=process.env.QUILLWORK_PREVIEW_URL || 'http://127.0.0.1:43992'
const screenshotDir=process.env.SCREENSHOT_DIR || require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'quillwork-ui-'))
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('Use a loopback-only preview')
;(async()=>{const browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE ? {executablePath:process.env.CHROME_EXECUTABLE} : {channel:'chrome'}),headless:true})
try{
 for(const width of [1440,390]){
  const height=width===1440?1024:844
  let posts=fixture(), mode='signed', actions=[], errors=[], external=[], unexpected=[]
  const page=await browser.newPage({viewport:{width,height},colorScheme:'light'})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1'){external.push(u.hostname);return route.abort()}
   const p=u.pathname;if(!p.startsWith('/api/v1/'))return route.continue()
   const send=data=>route.fulfill({status:200,json:data})
   if(p.endsWith('/account'))return mode==='signedout'?route.fulfill({status:401,json:{detail:'Signed out'}}):send({...me,has_gemini_key:mode!=='onboarding'})
   if(p.endsWith('/profile'))return send(profile)
   if(p.endsWith('/posts'))return send(u.searchParams.get('view')==='history'?posts.filter(x=>x.status==='published'):posts.filter(x=>x.status!=='published'))
   if(p.endsWith('/ideas')&&route.request().method()==='GET')return send([{id:1,text:'When to retire a feature flag'},{id:2,text:'API latency budgets for product teams'}])
   if(p.endsWith('/ideas/next'))return send({ready:true,blockers:[],warnings:[],next_slot:'2026-12-28T04:30:00Z',draft_at:'2026-12-27T04:30:00Z',source:'idea',preview:'When to retire a feature flag',queued_ideas:2,auto_suggest_ideas:false,draft_hours_ahead:12})
   if(p.endsWith('/feedback'))return send([{id:1,text:'Use concrete examples.'}])
   if(p.endsWith('/calendar')){
    const n=Number(u.searchParams.get('weeks'))*7
    return send({timezone:'Asia/Kolkata',today:'2026-12-24',days:Array.from({length:n},(_,i)=>{
     const d=new Date(Date.UTC(2026,11,21+i)).toISOString().slice(0,10)
     const entry=i===1?posts[5]:i===3?posts[0]:i===4?posts[4]:null
     return {date:d,entries:entry?[{time:'10:00',status:entry.status,post_id:entry.id,label:entry.idea,post:entry}]:i>=3?[{time:'10:00',status:'open',post_id:null,label:'Open slot',post:null}]:[]}
    })})
   }
   let m=p.match(/\/posts\/(\d+)$/);if(m)return send(posts.find(x=>x.id===+m[1]))
   m=p.match(/\/posts\/(\d+)\/(confirm_published|confirm_not_published|approve|save|reschedule)$/)
   if(m){const body=route.request().postDataJSON();actions.push({id:+m[1],action:m[2],body});posts=posts.map(x=>x.id===+m[1]?{...x,status:m[2]==='confirm_published'?'published':m[2]==='confirm_not_published'?'draft':m[2]==='approve'?'approved':x.status,linkedin_url:body.linkedin_url??x.linkedin_url,text:body.text??x.text,error:null}:x);return send({message:'Synthetic update recorded',post:posts.find(x=>x.id===+m[1])})}
   unexpected.push(p);return route.fulfill({status:404,json:{detail:'Unexpected synthetic request: '+p}})
  })
  const snap=async name=>{await page.evaluate(()=>document.fonts.ready);if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)){console.log(name,await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>[e.tagName,e.className,Math.round(e.getBoundingClientRect().right)])));throw Error(name+' overflow')};await page.screenshot({path:path.join(screenshotDir,name+'-'+width+'.png')})}
  await page.goto(base+'/',{waitUntil:'networkidle'})
  await page.getByRole('heading',{name:'Posts',exact:true}).waitFor();await snap('posts')
  assert.equal(await page.locator('#post-7').getByRole('button',{name:'Approve',exact:true}).isDisabled(),true)
  await page.locator('#post-1').getByRole('button',{name:'Approve',exact:true}).click();const approval=page.getByRole('dialog');await approval.getByText(/Before extracting a shared package/).waitFor();await approval.getByRole('button',{name:'Cancel'}).click();assert.equal(actions.length,0)
  await page.locator('#post-1').getByRole('link',{name:'Review & edit'}).click()
  await page.getByRole('heading',{name:'Review & edit post'}).waitFor()
  await page.getByLabel('Post text').fill('Synthetic editable draft. Preview should update now.')
  await snap('editor')
  if(width===390)await page.getByRole('button',{name:'LinkedIn preview',exact:true}).click()
  await page.getByText('Synthetic editable draft. Preview should update now.',{exact:true}).last().waitFor()
  if(width===390)await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Post now',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Cancel'}).click()
  await page.getByRole('button',{name:'Save edit'}).click();await page.waitForTimeout(350)
  await page.getByRole('link',{name:'Back to posts'}).click()
  await page.locator('#post-3').getByRole('link',{name:'Verify delivery'}).click()
  assert(await page.getByRole('button',{name:'Mark as published'}).isDisabled())
  assert.equal(await page.getByRole('button',{name:'Post now'}).count(),0)
  await page.getByRole('textbox',{name:'LinkedIn post link'}).fill('https://www.linkedin.com/feed/update/urn:li:share:123/')
  await page.getByRole('button',{name:'Mark as published'}).click()
  await page.getByRole('link',{name:'Back to posts'}).click()
  await page.getByRole('button',{name:/History/}).click();await page.getByRole('link',{name:'View on LinkedIn'}).first().waitFor();await snap('history')
  await page.goto(base+'/#post-99999',{waitUntil:'networkidle'});await page.getByText('This post is no longer in your workspace.').waitFor();await page.getByRole('link',{name:'Back to posts'}).click();
  await page.goto(base+'/ideas',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Up next queue'}).waitFor();await snap('ideas')
  await page.goto(base+'/calendar',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Publishing calendar'}).waitFor();await snap('calendar')
  await page.getByRole('button',{name:/month/i}).click();await page.waitForTimeout(400);await snap('month')
  await page.getByRole('group',{name:'Planner view'}).getByRole('button',{name:/week/i}).click()
  await page.getByRole('button',{name:/Schedule post on/}).first().click();await page.getByRole('dialog').waitFor();await page.waitForTimeout(350);await snap('schedule');await page.keyboard.press('Escape')
  await page.goto(base+'/settings',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();await snap('settings')
  for(const [route,title] of [['/privacy','Privacy Policy'],['/terms','Terms of Service']]){await page.goto(base+route,{waitUntil:'networkidle'});await page.getByRole('heading',{name:title,exact:true}).waitFor();await snap(route.slice(1))}
  mode='onboarding';await page.goto(base+'/welcome',{waitUntil:'networkidle'});await page.getByText('Add Gemini key',{exact:true}).first().waitFor();await snap('onboarding')
  mode='signedout';await page.goto(base+'/signin',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Sign in to your studio'}).waitFor();assert.equal(await page.getByRole('link',{name:/Continue with/}).count(),2);await snap('signin')
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(unexpected,[])
  assert(actions.some(x=>x.action==='save'&&x.body.text==='Synthetic editable draft. Preview should update now.'));assert(actions.some(x=>x.action==='confirm_published'))
  await page.close();console.log(width+': route, editor, preview, verification, calendar, settings, auth, fonts and overflow checks passed')
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
