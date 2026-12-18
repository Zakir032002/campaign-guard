// Isolated headless Chromium over local pipes. No driver download or TCP port.
import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'

export function executable(name){
  return spawnSync('which',[name],{encoding:'utf8'}).status===0
}
export async function browser(){
  const profile=mkdtempSync(join(tmpdir(),'guard-browser-'))
  const chrome=spawn('chromium',[
    '--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
    '--disable-background-networking','--disable-component-update','--disable-extensions',
    '--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-first-run','--no-default-browser-check',
    '--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'
  ],{stdio:['ignore','ignore','ignore','pipe','pipe']})
  // The managed browser blocks file navigation. Serve the same static bytes
  // over an isolated loopback socket for tests and capture only.
  let body=Buffer.alloc(0)
  const server=createServer((req,res)=>{
    if(req.method!=='GET'||req.url!=='/operator.html'){
      res.writeHead(404).end()
      return
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end(body)
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const local='http://127.0.0.1:'+server.address().port+'/operator.html'
  const waiting=new Map(),listeners=new Set()
  let sequence=0,buffer=Buffer.alloc(0),ended=false
  function cancel(e){
    ended=true
    for(const p of waiting.values()){clearTimeout(p.timer);p.reject(e)}
    waiting.clear()
  }
  chrome.once('error',cancel)
  const closed=new Promise(resolve=>chrome.once('close',()=>{
    cancel(Error('LOCAL_BROWSER_CLOSED'))
    resolve()
  }))
  chrome.stdio[3].on('error',cancel)
  chrome.stdio[4].on('data',bytes=>{
    buffer=Buffer.concat([buffer,bytes])
    let i
    while((i=buffer.indexOf(0))!==-1){
      const msg=JSON.parse(buffer.subarray(0,i).toString())
      buffer=buffer.subarray(i+1)
      if(msg.id){
        const p=waiting.get(msg.id)
        if(!p)continue
        clearTimeout(p.timer)
        waiting.delete(msg.id)
        if(msg.error)p.reject(Error('CDP '+p.method+' '+msg.error.message))
        else p.resolve(msg.result)
      }else for(const f of listeners)f(msg)
    }
  })
  function send(method,params={},sessionId){
    if(ended)return Promise.reject(Error('LOCAL_BROWSER_CLOSED'))
    const id=++sequence
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{waiting.delete(id);reject(Error('CDP_TIMEOUT '+method))},12000)
      waiting.set(id,{method,resolve,reject,timer})
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
    })
  }
  async function close(){
    if(!ended){
      await Promise.race([send('Browser.close').catch(()=>{}),new Promise(r=>setTimeout(r,1000))])
      if(!ended)chrome.kill()
    }
    await closed
    await new Promise(resolve=>server.close(resolve))
    rmSync(profile,{recursive:true,force:true})
  }
  try{
    const {targetId}=await send('Target.createTarget',{url:'about:blank'})
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
    const page=(method,params)=>send(method,params,sessionId)
    const requested=[],errors=[]
    listeners.add(msg=>{
      if(msg.sessionId!==sessionId)return
      if(msg.method==='Network.requestWillBeSent')requested.push(msg.params.request.url)
      if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.text)
      if(msg.method==='Fetch.requestPaused'){
        const allowed=msg.params.request.url===local||/^(about|blob|data):/.test(msg.params.request.url)
        page(allowed?'Fetch.continueRequest':'Fetch.failRequest',{
          requestId:msg.params.requestId,...(allowed?{}:{errorReason:'BlockedByClient'})
        }).catch(()=>{})
      }
    })
    for(const method of ['Page.enable','Runtime.enable','Network.enable','Fetch.enable'])await page(method)
    async function open(file){
      body=readFileSync(file)
      let callback
      const loaded=new Promise(resolve=>{
        callback=msg=>{if(msg.method==='Page.loadEventFired'&&msg.sessionId===sessionId)resolve()}
        listeners.add(callback)
      })
      let timer
      try{
        const result=await page('Page.navigate',{url:local})
        if(result.errorText)throw Error('LOCAL_NAVIGATION_FAILED '+result.errorText)
        await Promise.race([loaded,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('NAVIGATION_TIMEOUT')),10000)})])
      }finally{clearTimeout(timer);listeners.delete(callback)}
    }
    async function evaluate(expression){
      const x=await page('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true})
      if(x.exceptionDetails)throw Error('BROWSER_EVALUATION '+(x.exceptionDetails.exception?.description??x.exceptionDetails.text))
      return x.result.value
    }
    async function viewport(width,height){
      await page('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
    }
    async function key(name,modifiers=0){
      const codes={Tab:9,Enter:13,Escape:27}
      for(const type of ['keyDown','keyUp'])await page('Input.dispatchKeyEvent',{
        type,key:name,code:name,windowsVirtualKeyCode:codes[name],nativeVirtualKeyCode:codes[name],modifiers,
        ...(name==='Enter'&&type==='keyDown'?{text:'\r',unmodifiedText:'\r'}:{})
      })
    }
    const screenshot=async()=>Buffer.from((await page('Page.captureScreenshot',{format:'png',fromSurface:true})).data,'base64')
    return {close,open,evaluate,viewport,key,screenshot,requested,errors,local,downloads:path=>send(
      'Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path})}
  }catch(e){await close();throw e}
}
