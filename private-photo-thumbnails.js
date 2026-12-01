/* Serve Drive thumbnails through the authenticated Development GAS bridge. */
(function(){
  'use strict';
  if(window.__nticPrivatePhotoThumbs)return;
  window.__nticPrivatePhotoThumbs=true;
  var cache=new Map(),pending=new Map(),queue=[],active=0,maxActive=4;
  function driveId(url){
    var text=String(url||'');
    if(!/drive\.google\.com/i.test(text)&&!/^ntic-private-photo:/i.test(text))return '';
    var match=text.match(/(?:[?&]id=|\/d\/)([A-Za-z0-9_-]+)/);
    if(!match&&text.indexOf('ntic-private-photo://')===0)match=[text,text.slice('ntic-private-photo://'.length).split(/[?&#]/)[0]];
    return match?match[1]:'';
  }
  function widthOf(sizeOrUrl){var text=String(sizeOrUrl||''),match=text.match(/[?&](?:sz|w)=w?(\d{2,4})/i)||text.match(/^w?(\d{2,4})$/i);return Math.max(100,Math.min(600,match?parseInt(match[1],10):240));}
  function runQueued(task){return new Promise(function(resolve,reject){queue.push({task:task,resolve:resolve,reject:reject});pump();});}
  function pump(){while(active<maxActive&&queue.length){var job=queue.shift();active++;Promise.resolve().then(job.task).then(job.resolve,job.reject).finally(function(){active--;pump();});}}
  function call(method,args){return new Promise(function(resolve,reject){google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[method].apply(google.script.run,args);});}
  function validImage(result){return !!(result&&/^image\//i.test(result.mimeType||'')&&result.base64);}
  function load(id,width){
    var key=id+':'+width;
    if(cache.has(key)){var value=cache.get(key);cache.delete(key);cache.set(key,value);return Promise.resolve(value);}
    if(pending.has(key))return pending.get(key);
    var request=runQueued(function(){return call('getPhotoThumbnail',[id,width]).then(function(result){if(!validImage(result))throw Error('Invalid thumbnail');return result;}).catch(function(){return call('getOriginalViewerPhoto',[id]).then(function(result){if(!validImage(result))throw Error('Invalid photo');return result;});}).then(function(result){return 'data:'+result.mimeType+';base64,'+result.base64;});}).then(function(data){cache.set(key,data);while(cache.size>80)cache.delete(cache.keys().next().value);return data;}).finally(function(){pending.delete(key);});
    pending.set(key,request);return request;
  }
  var originalThumbnailUrl=window.toThumbnailUrl;
  if(typeof originalThumbnailUrl==='function')window.toThumbnailUrl=function(url,size){
    var id=driveId(url);if(!id)return originalThumbnailUrl.apply(this,arguments);
    return 'ntic-private-photo://'+id+'?w='+widthOf(size||url);
  };
  window.loadPrivatePhotoThumbnail=function(image){
    if(!(image instanceof HTMLImageElement)||image.dataset.privateThumbStarted)return;
    var source=image.getAttribute('src')||image.currentSrc||image.src,id=driveId(source);if(!id)return;
    image.dataset.privateThumbStarted='1';
    load(id,widthOf(source)).then(function(data){if(image.isConnected)image.src=data;}).catch(function(){image.dataset.privateThumbFailed='1';});
  };
  document.addEventListener('error',function(event){var image=event.target;if(image instanceof HTMLImageElement)window.loadPrivatePhotoThumbnail(image);},true);
  var originalWarm=window.warmThumbnail;
  if(typeof originalWarm==='function')window.warmThumbnail=function(url,priority,valid){
    var id=driveId(url);if(!id)return originalWarm.apply(this,arguments);
    var width=widthOf(url);
    return originalWarm.apply(this,arguments).then(function(){return load(id,width).then(function(){return true;});});
  };
})();
